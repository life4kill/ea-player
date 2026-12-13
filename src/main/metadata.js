'use strict';
// Film / dizi bilgileri: TMDB (poster, özet, oyuncular, fragman, IMDb ID) + OMDb (IMDb puanı, Rotten Tomatoes, Metascore)
const { fetchJSON } = require('./net');
const store = require('./store');

let cache = null;
let saveTimer = null;
const TTL = 14 * 86400e3;
function getCache() { if (!cache) cache = store.meta(); return cache; }
function put(k, v) {
  getCache()[k] = { v, at: Date.now() };
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => store.saveMeta(cache), 2000);
}
function get(k) { const e = getCache()[k]; return e && Date.now() - e.at < TTL ? e.v : undefined; }

function cleanTitle(name) {
  let s = String(name || '');
  s = s.replace(/^\s*(\[[^\]]{1,10}\]|\|[^|]{1,10}\||\([A-Z]{2,4}\))\s*[-:]?\s*/, '');
  s = s.replace(/^\s*[A-Z]{2,4}\s*[:|]\s*/, '');
  s = s.replace(/^\s*(TR|EN|DE|FR|NL|AR|VOD|4K|FHD|HD)\s*[-:|]\s*/i, '');
  s = s.replace(/\b(4K|UHD|FHD|1080p|720p|HDR|HEVC|x265|x264|H\.?26[45]|WEB-?DL|BluRay|Dublaj|Türkçe\s*Dublaj|Altyazılı|TR\s*Dublaj|Multi|DUAL|TRDUB|TRALT)\b/gi, '');
  s = s.replace(/[\(\[]\s*(19[2-9]\d|20[0-4]\d)\s*[\)\]]/g, '');
  s = s.replace(/\s[-–]\s*(19[2-9]\d|20[0-4]\d)\s*$/, '');
  s = s.replace(/[\[\(][^\]\)]*[\]\)]/g, '');
  s = s.replace(/[_.]+/g, ' ').replace(/\s{2,}/g, ' ').replace(/[\s\-–:|]+$/, '').trim();
  return s || String(name || '').trim();
}

function tmdbUrl(path, key, params = {}) {
  const q = new URLSearchParams(params);
  const isBearer = key.startsWith('eyJ');
  if (!isBearer) q.set('api_key', key);
  return { url: `https://api.themoviedb.org/3${path}?${q}`, headers: isBearer ? { Authorization: `Bearer ${key}` } : {} };
}
async function tmdb(path, key, params) {
  const { url, headers } = tmdbUrl(path, key, params);
  return fetchJSON(url, { timeout: 15000, retries: 1, headers });
}

const IMG = 'https://image.tmdb.org/t/p/';

async function tmdbLookup({ type, title, year, tmdbId }, key, lang) {
  const kind = type === 'series' ? 'tv' : 'movie';
  let id = tmdbId && /^\d+$/.test(String(tmdbId)) ? String(tmdbId) : '';
  const clean = cleanTitle(title);
  if (!id) {
    const ck = `s:${kind}:${clean.toLowerCase()}:${year || ''}`;
    id = get(ck);
    if (id === undefined) {
      const p = { query: clean, language: lang, include_adult: 'false' };
      if (year) p[kind === 'tv' ? 'first_air_date_year' : 'year'] = year;
      let r = await tmdb(`/search/${kind}`, key, p);
      if ((!r.results || !r.results.length) && year) { delete p.year; delete p.first_air_date_year; r = await tmdb(`/search/${kind}`, key, p); }
      id = r.results && r.results[0] ? String(r.results[0].id) : '';
      put(ck, id);
    }
  }
  if (!id) return null;
  const dk = `d:${kind}:${id}:${lang}`;
  let d = get(dk);
  if (d === undefined) {
    const raw = await tmdb(`/${kind}/${id}`, key, { language: lang, append_to_response: 'credits,videos,external_ids,release_dates,content_ratings', include_video_language: `${lang.slice(0, 2)},en,null` });
    let overview = raw.overview;
    if (!overview && lang !== 'en-US') {
      try { const en = await tmdb(`/${kind}/${id}`, key, { language: 'en-US' }); overview = en.overview; } catch {}
    }
    const vids = (raw.videos && raw.videos.results) || [];
    const trailer = vids.find(v => v.site === 'YouTube' && v.type === 'Trailer') || vids.find(v => v.site === 'YouTube');
    const crew = (raw.credits && raw.credits.crew) || [];
    d = {
      tmdbId: raw.id, kind,
      title: raw.title || raw.name, originalTitle: raw.original_title || raw.original_name,
      overview: overview || '', tagline: raw.tagline || '',
      poster: raw.poster_path ? IMG + 'w500' + raw.poster_path : '',
      backdrop: raw.backdrop_path ? IMG + 'w1280' + raw.backdrop_path : '',
      year: parseInt((raw.release_date || raw.first_air_date || '').slice(0, 4), 10) || null,
      releaseDate: raw.release_date || raw.first_air_date || '',
      runtime: raw.runtime || (raw.episode_run_time && raw.episode_run_time[0]) || 0,
      genres: (raw.genres || []).map(g => g.name),
      vote: raw.vote_average || 0, votes: raw.vote_count || 0,
      imdbId: raw.imdb_id || (raw.external_ids && raw.external_ids.imdb_id) || '',
      countries: (raw.production_countries || []).map(c => c.name).concat(raw.origin_country || []).slice(0, 3),
      seasons: raw.number_of_seasons || 0, episodes: raw.number_of_episodes || 0, status: raw.status || '',
      director: crew.filter(c => c.job === 'Director').map(c => c.name).slice(0, 2).join(', ') ||
        (raw.created_by || []).map(c => c.name).join(', '),
      cast: ((raw.credits && raw.credits.cast) || []).slice(0, 14).map(c => ({ name: c.name, character: c.character, photo: c.profile_path ? IMG + 'w185' + c.profile_path : '' })),
      trailer: trailer ? trailer.key : ''
    };
    put(dk, d);
  }
  return d;
}

async function omdbLookup({ imdbId, title, year, type }, key) {
  const ck = `o:${imdbId || cleanTitle(title).toLowerCase() + ':' + (year || '')}`;
  let v = get(ck);
  if (v !== undefined) return v;
  const q = new URLSearchParams({ apikey: key });
  if (imdbId) q.set('i', imdbId); else { q.set('t', cleanTitle(title)); if (year) q.set('y', year); q.set('type', type === 'series' ? 'series' : 'movie'); }
  const r = await fetchJSON(`https://www.omdbapi.com/?${q}`, { timeout: 12000, retries: 1 });
  if (r.Response === 'False') { put(ck, null); return null; }
  const rt = (r.Ratings || []).find(x => x.Source === 'Rotten Tomatoes');
  v = {
    imdbId: r.imdbID, imdbRating: r.imdbRating !== 'N/A' ? parseFloat(r.imdbRating) : null, imdbVotes: r.imdbVotes !== 'N/A' ? r.imdbVotes : '',
    metascore: r.Metascore !== 'N/A' ? r.Metascore : '', rotten: rt ? rt.Value : '', rated: r.Rated !== 'N/A' ? r.Rated : '',
    awards: r.Awards !== 'N/A' ? r.Awards : '', plot: r.Plot !== 'N/A' ? r.Plot : '', poster: r.Poster !== 'N/A' ? r.Poster : '',
    actors: r.Actors !== 'N/A' ? r.Actors : '', director: r.Director !== 'N/A' ? r.Director : '', genre: r.Genre !== 'N/A' ? r.Genre : '',
    runtime: r.Runtime !== 'N/A' ? r.Runtime : '', year: r.Year
  };
  put(ck, v);
  return v;
}

async function lookup(req, settings) {
  const out = { tmdb: null, omdb: null, errors: [] };
  const lang = settings.language || 'tr-TR';
  if (settings.tmdbKey) {
    try { out.tmdb = await tmdbLookup(req, settings.tmdbKey.trim(), lang); }
    catch (e) { out.errors.push('TMDB: ' + e.message); }
  }
  if (settings.omdbKey) {
    try { out.omdb = await omdbLookup({ ...req, imdbId: out.tmdb && out.tmdb.imdbId }, settings.omdbKey.trim()); }
    catch (e) { out.errors.push('OMDb: ' + e.message); }
  }
  out.cleanTitle = cleanTitle(req.title);
  return out;
}

async function testKeys(settings) {
  const res = {};
  if (settings.tmdbKey) { try { await tmdb('/configuration', settings.tmdbKey.trim(), {}); res.tmdb = true; } catch (e) { res.tmdb = e.message; } }
  if (settings.omdbKey) { try { const r = await fetchJSON(`https://www.omdbapi.com/?apikey=${encodeURIComponent(settings.omdbKey.trim())}&i=tt0111161`, { timeout: 10000 }); res.omdb = r.Response === 'True' ? true : (r.Error || 'Geçersiz'); } catch (e) { res.omdb = e.message; } }
  return res;
}

module.exports = { lookup, cleanTitle, testKeys };
