'use strict';
/* IPTV kaynakları: Xtream Codes API ve M3U listesi.
   TV belleği sınırlı: Xtream'de içerik kategori kategori indirilir (hızlı açılış), arama için tam liste
   gerektiğinde arka planda bir kez alınır. */

const arr = v => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);
const num = v => { const n = parseFloat(v); return isNaN(n) ? 0 : n; };
const vYear = v => { const y = parseInt(String(v || '').slice(0, 4), 10); return y >= 1900 && y <= 2100 ? y : null; };
const vRating = v => { const n = num(v); return n > 0 && n <= 10 ? n : n > 10 && n <= 100 ? n / 10 : 0; };
function yearFromName(n) {
  const m = String(n || '').match(/\((19[2-9]\d|20[0-4]\d)\)|[\s\-](19[2-9]\d|20[0-4]\d)\s*$/);
  return m ? parseInt(m[1] || m[2], 10) : null;
}
function normServer(server) {
  let s = (server || '').trim();
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  try { const u = new URL(s); return u.protocol + '//' + u.host; } catch (e) { return s.replace(/\/+$/, ''); }
}

class XtreamSource {
  constructor(acc) {
    this.acc = acc;
    this.base = normServer(acc.server);
    this.u = acc.username; this.p = acc.password;
    this.cache = {};
  }
  url(params) {
    const q = new URLSearchParams(Object.assign({ username: this.u, password: this.p }, params));
    return this.base + '/player_api.php?' + q;
  }
  async api(action, extra, timeout) {
    let last;
    for (let i = 0; i < 2; i++) {
      try { return await http(this.url(Object.assign({ action }, extra || {})), { timeout: timeout || 60000 }); }
      catch (e) { last = e; if (e.status === 401 || e.status === 403) break; await sleep(800); }
    }
    throw last;
  }
  async auth() {
    const d = await http(this.url({}), { timeout: 20000 });
    if (!d || !d.user_info) throw new Error('Sunucu Xtream yanıtı vermedi. Adresi kontrol edin.');
    if (String(d.user_info.auth) === '0') throw new Error('Kullanıcı adı veya şifre hatalı');
    const ui = d.user_info;
    return {
      status: ui.status, expDate: ui.exp_date ? parseInt(ui.exp_date, 10) * 1000 : null,
      activeCons: parseInt(ui.active_cons, 10) || 0, maxCons: parseInt(ui.max_connections, 10) || 0,
      formats: ui.allowed_output_formats || []
    };
  }
  async memo(key, fn) {
    if (this.cache[key]) return this.cache[key];
    const p = fn();
    this.cache[key] = p;
    try { return await p; } catch (e) { delete this.cache[key]; throw e; }
  }

  cats(kind) {
    const action = { live: 'get_live_categories', movies: 'get_vod_categories', series: 'get_series_categories' }[kind];
    return this.memo('c:' + kind, async () => arr(await this.api(action)).map(c => ({ id: String(c.category_id), name: c.category_name || 'Kategori' })));
  }
  items(kind, catId) {
    const action = { live: 'get_live_streams', movies: 'get_vod_streams', series: 'get_series' }[kind];
    if (catId == null && this.cache['a:' + kind]) return this.cache['a:' + kind];
    if (catId != null && this.cache['a:' + kind] && !this.cache['i:' + kind + ':' + catId]) {
      // tam liste zaten varsa ondan süz
      return this.cache['a:' + kind].then(all => all.filter(x => x.cat === String(catId)));
    }
    const key = catId == null ? 'a:' + kind : 'i:' + kind + ':' + catId;
    return this.memo(key, async () => {
      const raw = arr(await this.api(action, catId == null ? {} : { category_id: catId }, catId == null ? 240000 : 90000));
      return raw.map((s, i) => this.mapItem(kind, s, i));
    });
  }
  mapItem(kind, s, i) {
    if (kind === 'live') return {
      kind, id: String(s.stream_id), name: s.name || 'Kanal', logo: s.stream_icon || '', cat: String(s.category_id == null ? '' : s.category_id),
      num: parseInt(s.num, 10) || i + 1, epgId: s.epg_channel_id || '', archive: num(s.tv_archive)
    };
    if (kind === 'movies') return {
      kind, id: String(s.stream_id), name: s.name || 'Film', logo: s.stream_icon || '', cat: String(s.category_id == null ? '' : s.category_id),
      ext: s.container_extension || 'mp4', rating: vRating(s.rating), year: vYear(s.year) || yearFromName(s.name), added: num(s.added), tmdb: s.tmdb || s.tmdb_id || ''
    };
    return {
      kind, id: String(s.series_id), name: s.name || 'Dizi', logo: s.cover || '', cat: String(s.category_id == null ? '' : s.category_id),
      rating: vRating(s.rating), year: vYear(s.releaseDate || s.release_date || s.year) || yearFromName(s.name),
      plot: s.plot || '', genre: s.genre || '', added: num(s.last_modified), backdrop: arr(s.backdrop_path)[0] || '', tmdb: s.tmdb || ''
    };
  }
  async vodInfo(item) {
    const d = await this.api('get_vod_info', { vod_id: item.id }, 30000);
    const i = (d && d.info) || {}, m = (d && d.movie_data) || {};
    return {
      plot: i.plot || i.description || '', cast: i.cast || i.actors || '', director: i.director || '', genre: i.genre || '',
      releaseDate: i.releasedate || i.release_date || '', rating: num(i.rating), duration: i.duration || '',
      backdrop: arr(i.backdrop_path)[0] || '', poster: i.movie_image || i.cover_big || '', tmdbId: i.tmdb_id || '', ext: m.container_extension || ''
    };
  }
  async seriesInfo(item) {
    const d = await this.api('get_series_info', { series_id: item.id }, 45000);
    const i = (d && d.info) || {};
    const episodes = [];
    const eps = (d && d.episodes) || {};
    Object.keys(eps).forEach(season => arr(eps[season]).forEach(e => {
      const info = e.info || {};
      episodes.push({
        id: String(e.id), season: parseInt(e.season || season, 10) || 1, episode: parseInt(e.episode_num, 10) || 0,
        name: e.title || ('Bölüm ' + e.episode_num), ext: e.container_extension || 'mp4', plot: info.plot || '',
        image: info.movie_image || info.cover_big || '', duration: info.duration || '', durationSecs: num(info.duration_secs)
      });
    }));
    episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
    return {
      plot: i.plot || '', cast: i.cast || '', director: i.director || '', genre: i.genre || '', releaseDate: i.releaseDate || i.release_date || '',
      rating: num(i.rating), poster: i.cover || '', backdrop: arr(i.backdrop_path)[0] || '', tmdbId: i.tmdb_id || i.tmdb || '', episodes
    };
  }
  async shortEpg(item, limit) {
    this.epgMemo = this.epgMemo || {};
    const mk = item.id + ':' + (limit || 4), hit = this.epgMemo[mk];
    if (hit && Date.now() - hit.at < 120000) return hit.p;
    const p = this.shortEpgRaw(item, limit).catch(e => { delete this.epgMemo[mk]; throw e; });
    this.epgMemo[mk] = { at: Date.now(), p };
    return p;
  }
  async shortEpgRaw(item, limit) {
    const d = await this.api('get_short_epg', { stream_id: item.id, limit: limit || 4 }, 15000);
    return arr(d && d.epg_listings).map(e => ({
      start: e.start_timestamp ? parseInt(e.start_timestamp, 10) * 1000 : Date.parse(e.start),
      stop: e.stop_timestamp ? parseInt(e.stop_timestamp, 10) * 1000 : Date.parse(e.end),
      title: b64(e.title), desc: b64(e.description)
    })).filter(e => e.start && e.stop && e.stop > Date.now() - 60000);
  }
  streamUrl(item, ep) {
    const u = encodeURIComponent(this.u), p = encodeURIComponent(this.p);
    if (item.kind === 'live') return this.base + '/live/' + u + '/' + p + '/' + item.id + '.' + (App.settings.liveFormat === 'ts' ? 'ts' : 'm3u8');
    if (item.kind === 'movies') return this.base + '/movie/' + u + '/' + p + '/' + item.id + '.' + (item.ext || 'mp4');
    return this.base + '/series/' + u + '/' + p + '/' + ep.id + '.' + (ep.ext || 'mp4');
  }
}

/* ---------- M3U ---------- */
const VOD_EXT = /\.(mp4|mkv|avi|mov|wmv|m4v|webm|mpg|mpeg|divx|flv|3gp)$/i;
const EPISODE_RE = /^(.*?)[\s._\-|:]*\bS(\d{1,2})[\s._-]*E(\d{1,4})\b(.*)$/i;
const EPISODE_RE2 = /^(.*?)[\s._\-|:]*\b(\d{1,2})x(\d{1,3})\b(.*)$/i;

function parseAttrs(str) {
  const attrs = {};
  const re = /([a-zA-Z0-9_\-]+)\s*=\s*"([^"]*)"/g;
  let m;
  while ((m = re.exec(str))) attrs[m[1].toLowerCase()] = m[2];
  return attrs;
}
function splitExtinf(line) {
  const body = line.slice(line.indexOf(':') + 1);
  let inQ = false, idx = -1;
  for (let i = 0; i < body.length; i++) { const ch = body[i]; if (ch === '"') inQ = !inQ; else if (ch === ',' && !inQ) { idx = i; break; } }
  if (idx === -1) return { attrs: parseAttrs(body), title: '' };
  return { attrs: parseAttrs(body.slice(0, idx)), title: body.slice(idx + 1).trim() };
}
function classify(url, title, group) {
  const u = url.toLowerCase().split('?')[0];
  if (/\/series\//.test(u)) return 'series';
  if (/\/movie\//.test(u)) return 'movies';
  if (/\/live\//.test(u)) return 'live';
  if (VOD_EXT.test(u)) return (EPISODE_RE.test(title) || EPISODE_RE2.test(title)) ? 'series' : 'movies';
  const g = (group || '').toLowerCase();
  if (/\b(vod|film|filmler|movie|movies|sinema|cinema)\b/.test(g) && !/\.m3u8|\.ts$/.test(u)) return 'movies';
  return 'live';
}

class M3USource {
  constructor(acc) { this.acc = acc; this.data = null; }
  async auth() { await this.load(); return { status: 'Active' }; }
  load() {
    if (this.data) return this.data;
    this.data = (async () => {
      const text = await http(this.acc.url, { text: true, timeout: 180000 });
      if (!/#EXTINF/i.test(text)) throw new Error('Bu bağlantı bir M3U listesi değil');
      return this.parse(text);
    })();
    this.data.catch(() => { this.data = null; });
    return this.data;
  }
  parse(text) {
    const out = { live: { cats: new Map(), items: [] }, movies: { cats: new Map(), items: [] }, series: { cats: new Map(), items: [] } };
    const seriesMap = new Map();
    let cur = null, extgrp = '', uid = 0, liveNum = 0;
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith('#EXTINF')) { cur = splitExtinf(line.slice(0, 20000)); continue; }
      if (line.startsWith('#EXTGRP:')) { extgrp = line.slice(8).trim(); continue; }
      if (line.startsWith('#')) continue;
      const a = cur ? cur.attrs : {};
      const title = ((cur && cur.title) || a['tvg-name'] || line.split('/').pop()).slice(0, 300);
      const group = a['group-title'] || extgrp || 'Diğer';
      const logo = a['tvg-logo'] || '';
      const kind = classify(line, title, group);
      uid++;
      const sec = out[kind];
      if (!sec.cats.has(group)) sec.cats.set(group, { id: group, name: group });
      if (kind === 'live') sec.items.push({ kind, id: 'l' + uid, name: title, logo, cat: group, url: line, num: parseInt(a['tvg-chno'], 10) || ++liveNum, epgId: a['tvg-id'] || '' });
      else if (kind === 'movies') sec.items.push({ kind, id: 'm' + uid, name: title, logo, cat: group, url: line, year: yearFromName(title), rating: 0 });
      else {
        const m = title.match(EPISODE_RE) || title.match(EPISODE_RE2);
        let show = title, season = 1, episode = uid;
        if (m) { show = m[1].replace(/[\s._\-|:]+$/, '').trim() || title; season = parseInt(m[2], 10); episode = parseInt(m[3], 10); }
        const key = group + '||' + show.toLowerCase();
        if (!seriesMap.has(key)) { const s = { kind, id: 's' + uid, name: show, logo, cat: group, year: yearFromName(show), rating: 0, episodes: [] }; seriesMap.set(key, s); sec.items.push(s); }
        const s = seriesMap.get(key);
        if (!s.logo && logo) s.logo = logo;
        s.episodes.push({ id: 'e' + uid, season, episode, name: title, url: line, image: logo });
      }
      cur = null; extgrp = '';
    }
    out.series.items.forEach(s => s.episodes.sort((a, b) => a.season - b.season || a.episode - b.episode));
    ['live', 'movies', 'series'].forEach(k => { out[k].cats = Array.from(out[k].cats.values()); });
    return out;
  }
  async cats(kind) { return (await this.load())[kind].cats; }
  async items(kind, catId) { const all = (await this.load())[kind].items; return catId == null ? all : all.filter(x => x.cat === catId); }
  async vodInfo() { return {}; }
  async seriesInfo(item) { return { episodes: item.episodes || [] }; }
  async shortEpg() { return []; }
  streamUrl(item, ep) { return ep ? ep.url : item.url; }
}

/* Bağlantıdan Xtream bilgisi çıkar: http://host:port/get.php?username=u&password=p&type=m3u_plus */
function detectXtream(url) {
  try {
    const u = new URL(url.trim());
    const user = u.searchParams.get('username'), pass = u.searchParams.get('password');
    if (user && pass && /(get|player_api|xmltv)\.php$/i.test(u.pathname)) return { server: u.protocol + '//' + u.host, username: user, password: pass };
  } catch (e) {}
  return null;
}

function makeSource(acc) { return acc.type === 'm3u' ? new M3USource(acc) : new XtreamSource(acc); }
