'use strict';
const { fetchJSON } = require('./net');

function normServer(server) {
  let s = (server || '').trim();
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  try { const u = new URL(s); return `${u.protocol}//${u.host}`; } catch { return s.replace(/\/+$/, ''); }
}

const arr = v => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);
const num = v => { const n = parseFloat(v); return isNaN(n) ? 0 : n; };
const vYear = v => { const y = parseInt(String(v || '').slice(0, 4), 10); return y >= 1900 && y <= 2100 ? y : null; };
const vRating = v => { const n = num(v); return n > 0 && n <= 10 ? n : n > 10 && n <= 100 ? n / 10 : 0; };

function b64(s) {
  if (!s) return '';
  try { return Buffer.from(s, 'base64').toString('utf8'); } catch { return s; }
}

class Xtream {
  constructor({ server, username, password }) {
    this.base = normServer(server);
    this.u = username;
    this.p = password;
  }
  url(params) {
    const q = new URLSearchParams({ username: this.u, password: this.p, ...params });
    return `${this.base}/player_api.php?${q}`;
  }
  api(action, extra = {}, timeout = 90000) { return fetchJSON(this.url({ action, ...extra }), { timeout, retries: 2 }); }

  async auth() {
    const data = await fetchJSON(this.url({}), { timeout: 20000, retries: 1 });
    if (!data || !data.user_info) throw new Error('Sunucu Xtream API yanıtı vermedi');
    if (String(data.user_info.auth) === '0') throw new Error('Kullanıcı adı veya şifre hatalı');
    const ui = data.user_info, si = data.server_info || {};
    return {
      status: ui.status, username: ui.username,
      expDate: ui.exp_date ? parseInt(ui.exp_date, 10) * 1000 : null,
      isTrial: String(ui.is_trial) === '1',
      activeCons: parseInt(ui.active_cons, 10) || 0,
      maxCons: parseInt(ui.max_connections, 10) || 0,
      created: ui.created_at ? parseInt(ui.created_at, 10) * 1000 : null,
      formats: ui.allowed_output_formats || [],
      timezone: si.timezone || '', serverTime: si.time_now || ''
    };
  }

  async loadAll(onProgress = () => {}) {
    onProgress('Kategoriler alınıyor…');
    const safe = p => p.catch(() => []);
    const [lc, vc, sc] = await Promise.all([
      safe(this.api('get_live_categories')), safe(this.api('get_vod_categories')), safe(this.api('get_series_categories'))
    ]);
    onProgress('Kanallar, filmler ve diziler indiriliyor…');
    const [ls, vs, ss] = await Promise.all([
      safe(this.api('get_live_streams', {}, 180000)), safe(this.api('get_vod_streams', {}, 240000)), safe(this.api('get_series', {}, 240000))
    ]);

    const mapCats = (cats, items) => {
      const counts = {};
      items.forEach(i => { counts[i.cat] = (counts[i.cat] || 0) + 1; });
      const out = arr(cats).map(c => ({ id: String(c.category_id), name: c.category_name || 'Kategori', count: counts[String(c.category_id)] || 0 }));
      const known = new Set(out.map(c => c.id));
      Object.keys(counts).forEach(id => { if (!known.has(id)) out.push({ id, name: 'Diğer', count: counts[id] }); });
      return out;
    };

    const liveItems = arr(ls).map((s, i) => ({
      id: String(s.stream_id), sid: s.stream_id, name: s.name || 'Kanal', logo: s.stream_icon || '',
      cat: String(s.category_id ?? ''), epgId: s.epg_channel_id || '', epgName: s.name || '', num: parseInt(s.num, 10) || i + 1,
      archive: num(s.tv_archive), archiveDays: num(s.tv_archive_duration), added: num(s.added)
    }));
    const vodItems = arr(vs).map(s => ({
      id: String(s.stream_id), sid: s.stream_id, name: s.name || 'Film', logo: s.stream_icon || '', cat: String(s.category_id ?? ''),
      ext: s.container_extension || 'mp4', rating: vRating(s.rating), year: vYear(s.year) || yearFromName(s.name),
      added: num(s.added), tmdb: s.tmdb || s.tmdb_id || ''
    }));
    const seriesItems = arr(ss).map(s => ({
      id: String(s.series_id), sid: s.series_id, name: s.name || 'Dizi', logo: s.cover || '', cat: String(s.category_id ?? ''),
      rating: vRating(s.rating), year: vYear(s.releaseDate || s.release_date || s.year) || yearFromName(s.name),
      plot: s.plot || '', genre: s.genre || '', added: num(s.last_modified), backdrop: arr(s.backdrop_path)[0] || '', tmdb: s.tmdb || ''
    }));

    return {
      epgUrl: `${this.base}/xmltv.php?username=${encodeURIComponent(this.u)}&password=${encodeURIComponent(this.p)}`,
      live: { cats: mapCats(lc, liveItems), items: liveItems },
      movies: { cats: mapCats(vc, vodItems), items: vodItems },
      series: { cats: mapCats(sc, seriesItems), items: seriesItems }
    };
  }

  async vodInfo(id) {
    const d = await this.api('get_vod_info', { vod_id: id }, 30000);
    const i = (d && d.info) || {};
    const m = (d && d.movie_data) || {};
    return {
      plot: i.plot || i.description || '', cast: i.cast || i.actors || '', director: i.director || '', genre: i.genre || '',
      releaseDate: i.releasedate || i.release_date || '', rating: num(i.rating), duration: i.duration || '', durationSecs: num(i.duration_secs),
      backdrop: arr(i.backdrop_path)[0] || '', poster: i.movie_image || i.cover_big || '', trailer: i.youtube_trailer || '',
      tmdbId: i.tmdb_id || '', country: i.country || '', ext: m.container_extension || '',
      video: i.video || null, audio: i.audio || null, bitrate: i.bitrate || 0, name: i.name || m.name || ''
    };
  }

  async seriesInfo(id) {
    const d = await this.api('get_series_info', { series_id: id }, 45000);
    const i = (d && d.info) || {};
    const seasonsMeta = arr(d && d.seasons);
    const episodes = [];
    const eps = (d && d.episodes) || {};
    Object.keys(eps).forEach(season => {
      arr(eps[season]).forEach(e => {
        const info = e.info || {};
        episodes.push({
          id: String(e.id), season: parseInt(e.season || season, 10) || 1, episode: parseInt(e.episode_num, 10) || 0,
          name: e.title || `Bölüm ${e.episode_num}`, ext: e.container_extension || 'mp4',
          plot: info.plot || '', image: info.movie_image || info.cover_big || '', duration: info.duration || '',
          durationSecs: num(info.duration_secs), rating: num(info.rating), airDate: info.releasedate || info.air_date || ''
        });
      });
    });
    episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
    return {
      name: i.name || '', plot: i.plot || '', cast: i.cast || '', director: i.director || '', genre: i.genre || '',
      releaseDate: i.releaseDate || i.release_date || '', rating: num(i.rating), poster: i.cover || '',
      backdrop: arr(i.backdrop_path)[0] || '', trailer: i.youtube_trailer || '', tmdbId: i.tmdb_id || i.tmdb || '',
      seasons: seasonsMeta.map(s => ({ season: parseInt(s.season_number, 10), name: s.name, cover: s.cover || s.cover_big || '', overview: s.overview || '' })),
      episodes
    };
  }

  async shortEpg(streamId, limit = 12) {
    const d = await this.api('get_short_epg', { stream_id: streamId, limit }, 20000);
    return arr(d && d.epg_listings).map(e => ({
      start: e.start_timestamp ? parseInt(e.start_timestamp, 10) * 1000 : Date.parse(e.start),
      stop: e.stop_timestamp ? parseInt(e.stop_timestamp, 10) * 1000 : Date.parse(e.end),
      title: b64(e.title), desc: b64(e.description)
    })).filter(e => e.start && e.stop);
  }
}

function yearFromName(n) {
  const m = String(n || '').match(/\((19[2-9]\d|20[0-4]\d)\)|[\s\-](19[2-9]\d|20[0-4]\d)\s*$/);
  return m ? parseInt(m[1] || m[2], 10) : null;
}

module.exports = { Xtream, normServer };
