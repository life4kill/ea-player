'use strict';
/* Altyazı (TV): SRT/VTT/ASS çözümleme, Netflix tarzı yazım, OpenSubtitles'tan otomatik Türkçe altyazı.
   Masaüstü sürümle aynı çözümleyici (src/renderer/js/subs.js) kullanılır. TV oynatıcısı (AVPlay) sesi
   uygulamaya vermediği için sese göre otomatik senkron yok; yerine kumandayla kolay kaydırma var. */

const SubParse = {
  time(h, m, s, ms) { return (+h || 0) * 3600 + (+m) * 60 + (+s) + (+String(ms || 0).padEnd(3, '0').slice(0, 3)) / 1000; },
  clean(t) {
    return t.replace(/\{\\[^}]*\}/g, '')                        // {\an8} gibi ASS etiketleri
      .replace(/<(?!\/?(i|b|u)>)[^>]*>/gi, '')                   // i/b/u dışındaki etiketler
      .replace(/\\N/g, '\n').replace(/\\n/g, '\n').replace(/\\h/g, ' ')
      .replace(/[ \t]+\n/g, '\n').trim();
  },
  parse(text) {
    text = String(text || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    if (/^\s*\[Script Info\]/i.test(text) || /^Dialogue:/m.test(text)) return this.ass(text);
    const cues = [];
    const re = /(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})\s*-->\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})[^\n]*\n([\s\S]*?)(?=\n\s*\n|\n*$)/g;
    let m;
    while ((m = re.exec(text))) {
      const s = this.time(m[1], m[2], m[3], m[4]), e = this.time(m[5], m[6], m[7], m[8]);
      const body = this.clean(m[9]);
      if (body && e > s) cues.push({ s, e, t: body, top: /\{\\an[789]\}/.test(m[9]) });
    }
    if (!cues.length) return this.microdvd(text);
    return this.finish(cues);
  },
  ass(text) {
    const cues = [];
    let fmt = ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text'];
    for (const line of text.split('\n')) {
      if (/^Format:/i.test(line) && /start/i.test(line)) fmt = line.slice(7).split(',').map(x => x.trim().toLowerCase());
      if (!/^Dialogue:/i.test(line)) continue;
      const parts = line.slice(9).split(',');
      const f = {}; fmt.forEach((k, i) => { f[k] = i === fmt.length - 1 ? parts.slice(i).join(',') : parts[i]; });
      const tm = x => { const r = /(\d+):(\d{2}):(\d{2})[.:](\d{1,3})/.exec(x || ''); return r ? this.time(r[1], r[2], r[3], r[4].length === 2 ? r[4] + '0' : r[4]) : NaN; };
      const s = tm(f.start), e = tm(f.end), t = this.clean(f.text || '');
      if (t && e > s) cues.push({ s, e, t, top: /\\an[789]/.test(f.text || '') });
    }
    return this.finish(cues);
  },
  microdvd(text, fps = 23.976) {      // {100}{200}Metin|ikinci satır
    const cues = [];
    for (const line of text.split('\n')) {
      const m = /^\{(\d+)\}\{(\d+)\}(.*)$/.exec(line.trim());
      if (m) cues.push({ s: m[1] / fps, e: m[2] / fps, t: this.clean(m[3].replace(/\|/g, '\n')) });
    }
    return this.finish(cues);
  },
  finish(cues) {
    cues.sort((a, b) => a.s - b.s);
    // reklam / imza satırlarını at (OpenSubtitles, "çeviri: ..." vb.)
    cues = cues.filter(c => !/opensubtitles|osdb\.link|www\.|altyazı(yı)?\s*(çeviren|hazırlayan)/i.test(c.t) || c.t.length > 120);
    for (let i = 0; i < cues.length; i++) {
      const c = cues[i], nx = cues[i + 1];
      // çok kısa satırlar okunacak kadar kalsın (en az 0,8 sn), art arda gelen satırlar arasında yanıp sönme olmasın
      if (c.e - c.s < 0.8) c.e = nx ? Math.max(c.e, Math.min(c.s + 0.8, nx.s)) : c.s + 0.8;
      if (nx && nx.s > c.e && nx.s - c.e < 0.3) c.e = nx.s;
      SubText.prepare(c);
    }
    return cues;
  }
};

/* Netflix tarzı yazım ve satır düzeni:
   - satır başına en fazla 42 karakter; uzun cümle iki dengeli satıra bölünür (noktalamadan bölmek tercih edilir, alt satır biraz uzun)
   - iki kişilik diyalog: her satır tireyle başlar, blok sola hizalı
   - tipografi: ... → …, "tırnak" → “tırnak”, kesme ’, noktalamadan önceki boşluklar silinir */
const SubText = {
  MAX: 42,
  vis(t) { return t.replace(/<\/?(i|b|u)>/gi, '').length; },
  typo(t) {
    return t
      .replace(/\.\s?\.\s?\./g, '…')
      .replace(/"([^"\n]*)"/g, '“$1”').replace(/"/g, '”')
      .replace(/([\p{L}\d])'([\p{L}])/gu, '$1’$2')
      .replace(/(^|[\s(“])'([^'\n]+)'/g, '$1‘$2’')
      .replace(/[ \t]+([,.!?;:])/g, '$1')
      .replace(/([,!?;:])(?=[\p{L}])/gu, '$1 ')
      .replace(/[ \t]{2,}/g, ' ');
  },
  balance(text) {
    const n = this.vis(text);
    if (n <= this.MAX) return [text];
    const parts = text.split(' ');
    if (parts.length < 2) return [text];
    const lines = n > this.MAX * 2 ? 3 : 2;
    if (lines === 3) {                                    // nadir: çok uzun satır, eşit üçe böl
      const out = []; let cur = ''; const target = n / 3;
      for (const w of parts) { if (cur && this.vis(cur) + 1 + this.vis(w) > target + 6 && out.length < 2) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w; }
      out.push(cur); return out;
    }
    let best = null;
    for (let i = 1; i < parts.length; i++) {
      const a = parts.slice(0, i).join(' '), b = parts.slice(i).join(' ');
      const la = this.vis(a), lb = this.vis(b);
      let cost = Math.abs(la - lb);
      if (la > this.MAX || lb > this.MAX) cost += 100;
      if (/[,.;:!?…]$/.test(a)) cost -= 8;                 // noktalamadan sonra böl
      if (la > lb) cost += 2;                               // alt satır biraz uzun olsun (piramit)
      if (/^(ve|ile|ama|fakat|çünkü|ki|da|de|bir|bu|şu|o)$/i.test(parts[i - 1])) cost += 6;   // bağlaçla satır bitirme
      if (!best || cost < best.cost) best = { cost, a, b };
    }
    return [best.a, best.b];
  },
  /** işitme engelli notları: [MÜZİK], (GÜLER), AHMET: gibi konuşmacı etiketleri */
  stripHI(line) {
    return line
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\(([^)a-zçğıöşü]*)\)/g, (m, x) => /[A-ZÇĞİÖŞÜ]{2}/.test(x) ? '' : m)
      .replace(/^(<i>)?\s*[A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜ0-9 .'’-]{1,24}:\s*/, '$1')
      .replace(/^(<i>)?\s*[-–—]\s*(<\/i>)?$/, '')
      .trim();
  },
  prepare(c) {
    let lines = c.t.split('\n').map(l => l.trim()).filter(Boolean);
    if (App.settings.subHideHI !== false) {
      lines = lines.map(l => this.stripHI(l)).filter(l => l && !/^(<\/?i>|[-–—\s])*$/.test(l));
      if (!lines.length) { c.html = ''; return; }
    }
    const dash = /^[-–—]\s*/;
    const dialog = lines.length >= 2 && lines.filter(l => dash.test(l)).length >= 2 || (lines.length === 2 && dash.test(lines[1]));
    if (dialog) lines = lines.map(l => this.typo(l.replace(dash, '-')));
    else lines = this.balance(this.typo(lines.join(' ')));
    const html = lines.map(l => esc(l).replace(/&lt;(\/?)(i|b|u)&gt;/gi, '<$1$2>')).join('<br>');
    c.html = `<div class="sub-cue${dialog ? ' dlg' : ''}">${html}</div>`;
    c.lines = lines.length;
  }
};

/* ---------- OpenSubtitles.com REST v1 ---------- */
const OS = {
  BASE: 'https://api.opensubtitles.com/api/v1',
  token: null, tokenBase: null, tokenAt: 0, last: 0, chain: Promise.resolve(), searchCache: {},

  cleanTitle(name) {
    let s = String(name || '');
    s = s.replace(/^\s*(\[[^\]]{1,10}\]|\|[^|]{1,10}\||\([A-Z]{2,4}\))\s*[-:]?\s*/, '');
    s = s.replace(/^\s*[A-Z]{2,4}\s*[:|]\s*/, '');
    s = s.replace(/\b(4K|UHD|FHD|1080p|720p|HDR|HEVC|x265|x264|H\.?26[45]|WEB-?DL|BluRay|Dublaj|Türkçe\s*Dublaj|Altyazılı|TR\s*Dublaj|Multi|DUAL|TRDUB|TRALT)\b/gi, '');
    s = s.replace(/[\(\[]\s*(19[2-9]\d|20[0-4]\d)\s*[\)\]]/g, '');
    s = s.replace(/\bS\d{1,2}\s*E\d{1,3}\b.*$/i, '');
    s = s.replace(/[\[\(][^\]\)]*[\]\)]/g, '');
    s = s.replace(/[_.]+/g, ' ').replace(/\s{2,}/g, ' ').replace(/[\s\-–:|]+$/, '').trim();
    return s || String(name || '').trim();
  },

  /* API kuralı: saniyede en fazla 1 istek */
  throttled(fn) {
    const run = this.chain.then(async () => {
      const wait = this.last + 1100 - Date.now();
      if (wait > 0) await sleep(wait);
      this.last = Date.now();
      return fn();
    });
    this.chain = run.catch(() => {});
    return run;
  },

  async call(method, path, o) {
    o = o || {};
    const key = (App.settings.osApiKey || '').trim();
    if (!key) { const e = new Error('Altyazı için Ayarlar’a OpenSubtitles API anahtarı girin'); e.code = 'NOKEY'; throw e; }
    let url = (o.base || DB.get('devOsBase', '') || this.BASE) + path;     // devOsBase: yalnızca test sunucusu için
    if (o.query) {
      const q = Object.keys(o.query).filter(k => o.query[k] !== undefined && o.query[k] !== '' && o.query[k] !== null).sort()
        .map(k => k + '=' + encodeURIComponent(String(o.query[k]).toLowerCase())).join('&');
      if (q) url += '?' + q;
    }
    const headers = { 'Api-Key': key, 'X-User-Agent': 'EAPlayer v' + App.version, Accept: 'application/json' };
    if (o.body) headers['Content-Type'] = 'application/json';
    if (o.auth && this.token) headers.Authorization = 'Bearer ' + this.token;
    return this.throttled(async () => {
      try { return await http(url, { method, headers, body: o.body ? JSON.stringify(o.body) : undefined, timeout: 20000 }); }
      catch (e) {
        let msg = ''; try { const b = JSON.parse(e.body || '{}'); msg = b.message || (b.errors || []).join(', '); } catch (x) {}
        if (e.status === 401 || e.status === 403) e.message = 'OpenSubtitles anahtarı veya hesap bilgisi geçersiz';
        else if (e.status === 406 || e.status === 429) e.message = e.status === 406 ? 'Bugünkü altyazı indirme hakkı doldu' : 'Çok sık istek yapıldı, biraz sonra deneyin';
        else if (e.status) e.message = 'OpenSubtitles hatası (HTTP ' + e.status + ')' + (msg ? ': ' + msg : '');
        throw e;
      }
    });
  },

  async login() {
    const s = App.settings;
    if (!s.osUser || !s.osPass) return;
    if (this.token && Date.now() - this.tokenAt < 20 * 3600e3) return;
    const r = await this.call('POST', '/login', { body: { username: s.osUser, password: s.osPass } });
    this.token = r.token; this.tokenAt = Date.now();
    this.tokenBase = r.base_url ? 'https://' + String(r.base_url).replace(/^https?:\/\//, '') + '/api/v1' : null;
  },

  norm(r) {
    const a = r.attributes || {}, f = (a.files || [])[0] || {};
    return {
      fileId: f.file_id, release: a.release || f.file_name || '', downloads: a.download_count || 0, hi: !!a.hearing_impaired,
      ai: !!a.ai_translated || !!a.machine_translated, trusted: !!a.from_trusted, fps: a.fps || 0, ratings: a.ratings || 0
    };
  },
  score(x) { let s = Math.log10(1 + x.downloads) * 10; if (x.trusted) s += 8; if (x.ai) s -= 40; if (x.hi) s -= 6; return s + Math.min(5, x.ratings); },

  /* req: {kind:'movie'|'episode', title, year, tmdbId, season, episode} */
  async search(req) {
    const langs = App.settings.subLang || 'tr';
    const tm = id => (id && /^\d+$/.test(String(id)) ? String(Number(id)) : '');
    const tries = [];
    if (req.kind === 'episode') {
      const se = { season_number: req.season, episode_number: req.episode, languages: langs };
      if (tm(req.tmdbId)) tries.push(Object.assign({ parent_tmdb_id: tm(req.tmdbId) }, se));
      tries.push(Object.assign({ query: this.cleanTitle(req.title), type: 'episode' }, se));
    } else {
      if (tm(req.tmdbId)) tries.push({ tmdb_id: tm(req.tmdbId), languages: langs });
      const q = { query: this.cleanTitle(req.title), languages: langs, type: 'movie' };
      if (req.year) tries.push(Object.assign({ year: req.year }, q));
      tries.push(q);
    }
    for (const q of tries) {
      const ck = JSON.stringify(q);
      if (this.searchCache[ck]) { if (this.searchCache[ck].length) return this.searchCache[ck]; continue; }
      const r = await this.call('GET', '/subtitles', { query: q });
      const list = ((r && r.data) || []).map(x => this.norm(x)).filter(x => x.fileId);
      list.sort((a, b) => this.score(b) - this.score(a));
      this.searchCache[ck] = list;
      if (list.length) return list;
    }
    return [];
  },

  decode(buf) {
    const b = new Uint8Array(buf);
    if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return new TextDecoder('utf-8').decode(b.subarray(3));
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2));
    if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2));
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { return new TextDecoder('windows-1254').decode(b); }
  },

  /* indirilen altyazılar TV'de saklanır (günlük indirme hakkı az) */
  cacheGet(id) { const c = DB.get('subcache', []); const x = c.find(e => e.id === id); return x ? DB.get('sub:' + id, null) : null; },
  cachePut(id, text) {
    let c = DB.get('subcache', []).filter(e => e.id !== id);
    c.unshift({ id, at: Date.now() });
    while (c.length > 25) DB.del('sub:' + c.pop().id);
    try { DB.set('sub:' + id, text); DB.set('subcache', c); } catch (e) {}
  },

  async download(fileId) {
    fileId = String(fileId);
    const cached = this.cacheGet(fileId);
    if (cached) return { text: cached, cached: true };
    try { await this.login(); } catch (e) { if (App.settings.osUser) throw e; }
    const r = await this.call('POST', '/download', { body: { file_id: Number(fileId) }, base: this.tokenBase || undefined, auth: true });
    if (!r || !r.link) throw new Error('Altyazı indirme bağlantısı alınamadı');
    const res = await http(r.link, { raw: true, timeout: 20000 });
    if (!res.ok) throw new Error('Altyazı dosyası indirilemedi (HTTP ' + res.status + ')');
    const text = this.decode(await res.arrayBuffer());
    this.cachePut(fileId, text);
    return { text, remaining: r.remaining };
  }
};

/* ---------- Ekranda gösterim ---------- */
const SubView = {
  cues: [], manual: 0, active: false, label: '', lastSig: -2, embedded: false,

  init(root) {
    this.box = h('<div class="subs"><div class="subs-in"></div></div>');
    this.top = h('<div class="subs top"><div class="subs-in"></div></div>');
    root.appendChild(this.box); root.appendChild(this.top);
    this.applyStyle();
  },
  applyStyle() {
    const size = { s: 0.8, m: 1, l: 1.2, xl: 1.45 }[App.settings.subSize] || 1;
    // Netflix ölçüsü: yazı yüksekliği görüntünün ~%4,6'sı (1080'de ~50px)
    this.box.style.fontSize = this.top.style.fontSize = Math.round(1080 * 0.046 * size) + 'px';
    this.box.dataset.style = this.top.dataset.style = App.settings.subStyle || 'netflix';
    this.lastSig = -2;
  },
  clear() {
    this.cues = []; this.active = false; this.label = ''; this.manual = 0; this.embedded = false; this.lastSig = -2;
    this.paint('', '');
  },
  load(text, label) {
    const cues = SubParse.parse(text);
    if (!cues.length) return false;
    this.cues = cues; this.label = label; this.active = true; this.embedded = false; this.lastSig = -2;
    return true;
  },
  reprepare() { this.cues.forEach(c => SubText.prepare(c)); this.lastSig = -2; },
  paint(bottom, top) {
    $('.subs-in', this.box).innerHTML = bottom;
    $('.subs-in', this.top).innerHTML = top;
  },
  /* gömülü altyazı (AVPlay onsubtitlechange) */
  showEmbedded(text, durMs) {
    clearTimeout(this.embT);
    if (!this.active || !this.embedded) return;
    const c = { t: SubParse.clean(String(text || '').replace(/\r/g, '')) };
    if (!c.t) { this.paint('', ''); return; }
    SubText.prepare(c);
    this.paint(c.html || '', '');
    this.embT = setTimeout(() => this.paint('', ''), Math.max(800, +durMs || 3000));
  },
  /* t: video zamanı (sn) */
  render(t) {
    if (this.embedded) return;
    if (!this.active || !this.cues.length) { if (this.lastSig !== -2) { this.paint('', ''); this.lastSig = -2; } return; }
    const st = t - this.manual, c = this.cues;
    let lo = 0, hi = c.length - 1, idx = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (c[mid].s <= st) { idx = mid; lo = mid + 1; } else hi = mid - 1; }
    const on = [];
    for (let i = idx; i >= 0 && i > idx - 4; i--) if (c[i].e > st && c[i].html) on.unshift(i);
    const sig = on.join(',') || -1;
    if (sig === this.lastSig) return;
    this.lastSig = sig;
    this.paint(on.filter(i => !c[i].top).map(i => c[i].html).join(''), on.filter(i => c[i].top).map(i => c[i].html).join(''));
  },
  setRaised(on) { this.box.classList.toggle('raised', !!on); }
};
