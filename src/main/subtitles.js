'use strict';
// Online altyazı: OpenSubtitles.com REST API (v1).
// - Arama TMDB kimliğiyle (film: tmdb_id, dizi bölümü: parent_tmdb_id + sezon + bölüm), yoksa başlık + yıl ile yapılır.
// - İndirilen altyazılar diskte önbelleğe alınır (ücretsiz anahtarda günlük indirme hakkı az: tekrar indirmeyiz).
// - Kodlama: Türkçe altyazılar sıkça Windows-1254 gelir; UTF-8 değilse 1254 olarak çözülür.
const fs = require('fs');
const path = require('path');
const { app, net } = require('electron');
const store = require('./store');
const log = require('./log');

// test override: only when running from source, so a packaged app always talks to the real service
const DEV_BASE = app.isPackaged ? '' : process.env.NOVA_OS_BASE || '';
const BASE = () => (DEV_BASE || 'https://api.opensubtitles.com/api/v1').replace(/\/+$/, '');
const UA = () => `EAPlayer v${app.getVersion()}`;
const subsDir = () => path.join(app.getPath('userData'), 'subs');

let token = null, tokenBase = null, tokenAt = 0, tokenUser = '';
let lastReq = 0;
const searchCache = new Map();   // query string -> {at, results}

function cleanTitle(name) {
  let s = String(name || '');
  s = s.replace(/^\s*(\[[^\]]{1,10}\]|\|[^|]{1,10}\||\([A-Z]{2,4}\))\s*[-:]?\s*/, '');
  s = s.replace(/^\s*[A-Z]{2,4}\s*[:|]\s*/, '');
  s = s.replace(/\b(4K|UHD|FHD|1080p|720p|HDR|HEVC|x265|x264|H\.?26[45]|WEB-?DL|BluRay|Dublaj|Türkçe\s*Dublaj|Altyazılı|TR\s*Dublaj|Multi|DUAL|TRDUB|TRALT)\b/gi, '');
  s = s.replace(/[\(\[]\s*(19[2-9]\d|20[0-4]\d)\s*[\)\]]/g, '');
  s = s.replace(/\bS\d{1,2}\s*E\d{1,3}\b.*$/i, '');
  s = s.replace(/[\[\(][^\]\)]*[\]\)]/g, '');
  s = s.replace(/[_.]+/g, ' ').replace(/\s{2,}/g, ' ').replace(/[\s\-–:|]+$/, '').trim();
  return s || String(name || '').trim();
}

// API kuralı: 1 istek/saniye. Tüm istekleri sıraya koy.
let chain = Promise.resolve();
function throttled(fn) {
  const run = chain.then(async () => {
    const wait = lastReq + 1100 - Date.now();
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    lastReq = Date.now();
    return fn();
  });
  chain = run.catch(() => {});
  return run;
}

function friendly(status, body) {
  const msg = body && (body.message || (body.errors && body.errors.join(', '))) || '';
  if (status === 401 || status === 403) return 'OpenSubtitles API anahtarı veya kullanıcı bilgileri geçersiz';
  if (status === 406 || status === 429) return /download/i.test(msg) || status === 406 ? 'Bugünkü altyazı indirme hakkı doldu. ' + (msg || '') : 'Çok sık istek yapıldı, biraz sonra tekrar deneyin';
  return `OpenSubtitles hatası (HTTP ${status})${msg ? ': ' + msg : ''}`;
}

async function call(method, pathname, { query, body, base, auth = true } = {}) {
  const s = store.settings();
  const key = (s.osApiKey || '').trim();
  if (!key) { const e = new Error('Altyazı aramak için Ayarlar › Altyazı ve Ses bölümüne OpenSubtitles API anahtarı girin'); e.code = 'NOKEY'; throw e; }
  let url = (base || BASE()) + pathname;
  if (query) {
    // API önerisi: parametreler alfabetik sırada, küçük harf, varsayılan değerler gönderilmeden (yönlendirme olmasın)
    const q = Object.keys(query).filter(k => query[k] !== undefined && query[k] !== '' && query[k] !== null).sort()
      .map(k => `${k}=${encodeURIComponent(String(query[k]).toLowerCase())}`).join('&');
    if (q) url += '?' + q;
  }
  const headers = { 'Api-Key': key, 'User-Agent': UA(), Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (auth && token) headers.Authorization = 'Bearer ' + token;
  return throttled(async () => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 20000);
    try {
      const res = await net.fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: ctrl.signal, cache: 'no-store', redirect: 'follow' });
      const text = await res.text();
      let data = null; try { data = JSON.parse(text); } catch {}
      if (!res.ok) { const e = new Error(friendly(res.status, data)); e.status = res.status; throw e; }
      return data;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('OpenSubtitles yanıt vermedi (zaman aşımı)');
      throw e;
    } finally { clearTimeout(t); }
  });
}

/** isteğe bağlı giriş: ücretsiz hesapla günlük indirme hakkı artar */
async function ensureLogin() {
  const s = store.settings();
  const user = (s.osUser || '').trim(), pass = s.osPass || '';
  if (!user || !pass) { token = null; tokenBase = null; return; }
  if (token && tokenUser === user && Date.now() - tokenAt < 20 * 3600e3) return;
  try {
    const r = await call('POST', '/login', { body: { username: user, password: pass }, auth: false });
    token = r.token; tokenUser = user; tokenAt = Date.now();
    tokenBase = r.base_url ? `https://${String(r.base_url).replace(/^https?:\/\//, '')}/api/v1` : null;
    if (DEV_BASE) tokenBase = null;
  } catch (e) {
    token = null;
    log.warn('subs', 'login failed', e.message);
    throw new Error(e.status === 401 ? 'OpenSubtitles kullanıcı adı veya şifresi yanlış' : e.message);
  }
}

function norm(r) {
  const a = r.attributes || {};
  const f = (a.files || [])[0] || {};
  return {
    id: String(r.id || a.subtitle_id || ''), fileId: f.file_id, fileName: f.file_name || '', release: a.release || f.file_name || '',
    lang: a.language || '', downloads: a.download_count || 0, hi: !!a.hearing_impaired, ai: !!a.ai_translated, machine: !!a.machine_translated,
    trusted: !!a.from_trusted, fps: a.fps || 0, hashMatch: !!a.moviehash_match, uploader: (a.uploader && a.uploader.name) || '',
    votes: a.votes || 0, ratings: a.ratings || 0, title: (a.feature_details && (a.feature_details.title || a.feature_details.movie_name)) || ''
  };
}

function score(x) {
  let s = Math.log10(1 + x.downloads) * 10;
  if (x.hashMatch) s += 100;
  if (x.trusted) s += 8;
  if (x.ai || x.machine) s -= 40;          // makine çevirisi: kötü Türkçe
  if (x.hi) s -= 6;                         // [müzik] gibi işitme engelli notları
  s += Math.min(5, x.ratings || 0);
  return s;
}

/**
 * req: { kind: 'movie'|'episode', title, year, tmdbId, seriesTitle, seriesTmdbId, season, episode, langs: 'tr' }
 */
async function search(req) {
  const langs = String(req.langs || 'tr').split(',').map(x => x.trim().toLowerCase()).filter(Boolean).sort().join(',');
  const tries = [];
  const tm = id => (id && /^\d+$/.test(String(id)) ? String(Number(id)) : '');
  if (req.kind === 'episode') {
    const se = { season_number: req.season, episode_number: req.episode, languages: langs };
    if (tm(req.seriesTmdbId)) tries.push({ ...se, parent_tmdb_id: tm(req.seriesTmdbId) });
    tries.push({ ...se, query: cleanTitle(req.seriesTitle || req.title), type: 'episode' });
  } else {
    if (tm(req.tmdbId)) tries.push({ tmdb_id: tm(req.tmdbId), languages: langs });
    const q = { query: cleanTitle(req.title), languages: langs, type: 'movie' };
    if (req.year) q.year = req.year;
    tries.push(q);
    if (req.year) tries.push({ query: cleanTitle(req.title), languages: langs, type: 'movie' });
  }
  for (const q of tries) {
    const ck = JSON.stringify(q);
    const c = searchCache.get(ck);
    if (c && Date.now() - c.at < 6 * 3600e3) { if (c.results.length) return c.results; continue; }
    const r = await call('GET', '/subtitles', { query: q, auth: false });
    const results = (r && r.data || []).map(norm).filter(x => x.fileId);
    results.sort((a, b) => score(b) - score(a));
    searchCache.set(ck, { at: Date.now(), results });
    log.info('subs', 'search', { q, found: results.length });
    if (results.length) return results;
  }
  return [];
}

function decodeSub(buf) {
  if (buf.length > 2 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.slice(3).toString('utf8');
  if (buf.length > 1 && buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf.slice(2));
  if (buf.length > 1 && buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf.slice(2));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { return new TextDecoder('windows-1254').decode(buf); }
}

async function download(fileId) {
  fileId = String(fileId).replace(/\D/g, '');
  if (!fileId) throw new Error('Geçersiz altyazı');
  const file = path.join(subsDir(), fileId + '.srt');
  if (fs.existsSync(file)) return { text: fs.readFileSync(file, 'utf8'), cached: true };
  await ensureLogin().catch(e => { if (store.settings().osUser) throw e; });
  const r = await call('POST', '/download', { body: { file_id: Number(fileId) }, base: tokenBase || undefined });
  if (!r || !r.link) throw new Error('Altyazı indirme bağlantısı alınamadı');
  const res = await net.fetch(r.link, { headers: { 'User-Agent': UA() }, cache: 'no-store' });
  if (!res.ok) throw new Error(`Altyazı dosyası indirilemedi (HTTP ${res.status})`);
  const text = decodeSub(Buffer.from(await res.arrayBuffer()));
  fs.mkdirSync(subsDir(), { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
  log.info('subs', 'downloaded', { fileId, remaining: r.remaining, reset: r.reset_time });
  return { text, cached: false, remaining: r.remaining, resetTime: r.reset_time || '' };
}

function readLocal(file) {
  if (!/\.(srt|vtt|ass|ssa|sub|txt)$/i.test(String(file || ''))) throw new Error('Bu bir altyazı dosyası değil');
  const st = fs.statSync(file);
  if (st.size > 8 * 1024 * 1024) throw new Error('Altyazı dosyası çok büyük');
  return { text: decodeSub(fs.readFileSync(file)), name: path.basename(file) };
}

async function test() {
  token = null;
  const out = {};
  try { await call('GET', '/infos/languages', { auth: false }); out.key = true; } catch (e) { out.key = e.message; return out; }
  if (store.settings().osUser) {
    try { await ensureLogin(); const u = await call('GET', '/infos/user', {}); out.user = true; out.allowed = u && u.data && u.data.allowed_downloads; out.remaining = u && u.data && u.data.remaining_downloads; }
    catch (e) { out.user = e.message; }
  }
  return out;
}

function resetAuth() { token = null; tokenBase = null; }

module.exports = { search, download, readLocal, test, resetAuth, cleanTitle, decodeSub };
