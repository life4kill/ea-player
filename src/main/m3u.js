'use strict';
// M3U / M3U_PLUS parser -> normalized content (live / movies / series)

const VOD_EXT = /\.(mp4|mkv|avi|mov|wmv|m4v|webm|mpg|mpeg|divx|flv|3gp|ts\?.*vod)$/i;
const EPISODE_RE = /^(.*?)[\s._\-|:]*\bS(\d{1,2})[\s._-]*E(\d{1,4})\b(.*)$/i;
const EPISODE_RE2 = /^(.*?)[\s._\-|:]*\b(\d{1,2})x(\d{1,3})\b(.*)$/i;

function parseAttrs(str) {
  const attrs = {};
  const re = /([a-zA-Z0-9_\-]+)\s*=\s*"([^"]*)"/g;
  let m;
  while ((m = re.exec(str))) attrs[m[1].toLowerCase()] = m[2];
  // unquoted attributes (rare)
  const re2 = /([a-zA-Z0-9_\-]+)=([^\s",]+)/g;
  while ((m = re2.exec(str))) if (!(m[1].toLowerCase() in attrs)) attrs[m[1].toLowerCase()] = m[2];
  return attrs;
}

function splitExtinf(line) {
  // #EXTINF:-1 tvg-id="x" tvg-name="a, b" group-title="g",Display Name
  const body = line.slice(line.indexOf(':') + 1);
  let inQ = false, idx = -1;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '"') inQ = !inQ;
    else if (ch === ',' && !inQ) { idx = i; break; }
  }
  if (idx === -1) return { attrs: parseAttrs(body), title: '' };
  return { attrs: parseAttrs(body.slice(0, idx)), title: body.slice(idx + 1).trim() };
}

function classify(url, title, group) {
  const u = url.toLowerCase().split('?')[0];
  if (/\/series\//.test(u)) return 'series';
  if (/\/movie\//.test(u)) return 'movie';
  if (/\/live\//.test(u)) return 'live';
  const isVodFile = VOD_EXT.test(u);
  if (isVodFile) {
    if (EPISODE_RE.test(title) || EPISODE_RE2.test(title)) return 'series';
    return 'movie';
  }
  const g = (group || '').toLowerCase();
  if (/\b(vod|film|filmler|movie|movies|sinema|cinema)\b/.test(g) && !/\.m3u8|\.ts$/.test(u)) return 'movie';
  if (/\b(dizi|diziler|series|tv shows?)\b/.test(g) && (EPISODE_RE.test(title) || EPISODE_RE2.test(title))) return 'series';
  return 'live';
}

function yearOf(name) {
  const m = name.match(/[\(\[\s\-](19[2-9]\d|20[0-4]\d)[\)\]]?\s*$/) || name.match(/\((19[2-9]\d|20[0-4]\d)\)/);
  return m ? parseInt(m[1], 10) : null;
}

function parseM3U(text) {
  const lines = text.split(/\r?\n/);
  let epgUrl = '';
  const first = lines.find(l => l.trim()) || '';
  if (/^#EXTM3U/i.test(first.trim())) {
    const a = parseAttrs(first);
    epgUrl = a['url-tvg'] || a['x-tvg-url'] || a['tvg-url'] || '';
  }

  const live = { cats: new Map(), items: [] };
  const movies = { cats: new Map(), items: [] };
  const seriesCats = new Map();
  const seriesMap = new Map();

  let cur = null;
  let extgrp = '';
  let opts = {};
  let liveNum = 0;
  let uid = 0;

  for (let raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#EXTINF')) {
      cur = splitExtinf(line.slice(0, 20000));
      continue;
    }
    if (line.startsWith('#EXTGRP:')) { extgrp = line.slice(8).trim(); continue; }
    if (line.startsWith('#EXTVLCOPT:')) {
      const kv = line.slice(11);
      const eq = kv.indexOf('=');
      if (eq > 0) opts[kv.slice(0, eq).trim().toLowerCase()] = kv.slice(eq + 1).trim();
      continue;
    }
    if (line.startsWith('#')) continue;

    // URL line
    const url = line;
    const attrs = cur ? cur.attrs : {};
    const title = ((cur && cur.title) || attrs['tvg-name'] || url.split('/').pop()).slice(0, 300);   // absurdly long names would freeze the patterns below
    const group = attrs['group-title'] || extgrp || 'Diğer';
    const logo = attrs['tvg-logo'] || attrs['logo'] || '';
    const kind = classify(url, title, group);
    const ua = opts['http-user-agent'] || attrs['user-agent'] || '';
    const ref = opts['http-referrer'] || opts['http-referer'] || '';
    uid++;

    if (kind === 'live') {
      if (!live.cats.has(group)) live.cats.set(group, { id: group, name: group, count: 0 });
      live.cats.get(group).count++;
      liveNum++;
      live.items.push({
        id: 'l' + uid, name: title, logo, cat: group, url,
        epgId: attrs['tvg-id'] || '', epgName: attrs['tvg-name'] || title,
        num: parseInt(attrs['tvg-chno'], 10) || liveNum,
        archive: attrs['catchup'] ? 1 : 0, ua, ref
      });
    } else if (kind === 'movie') {
      if (!movies.cats.has(group)) movies.cats.set(group, { id: group, name: group, count: 0 });
      movies.cats.get(group).count++;
      movies.items.push({ id: 'm' + uid, name: title, logo, cat: group, url, year: yearOf(title), rating: 0, added: 0, ua, ref });
    } else {
      const m = title.match(EPISODE_RE) || title.match(EPISODE_RE2);
      let show = title, season = 1, episode = uid;
      if (m) { show = m[1].replace(/[\s._\-|:]+$/, '').trim() || title; season = parseInt(m[2], 10); episode = parseInt(m[3], 10); }
      const key = group + '||' + show.toLowerCase();
      if (!seriesCats.has(group)) seriesCats.set(group, { id: group, name: group, count: 0 });
      if (!seriesMap.has(key)) {
        seriesCats.get(group).count++;
        seriesMap.set(key, { id: 's' + uid, name: show, logo, cat: group, year: yearOf(show), rating: 0, episodes: [] });
      }
      const s = seriesMap.get(key);
      if (!s.logo && logo) s.logo = logo;
      s.episodes.push({ id: 'e' + uid, season, episode, name: title, url, logo, ua, ref });
    }
    cur = null; extgrp = ''; opts = {};
  }

  const series = { cats: [...seriesCats.values()], items: [...seriesMap.values()] };
  series.items.forEach(s => s.episodes.sort((a, b) => a.season - b.season || a.episode - b.episode));

  return {
    epgUrl,
    live: { cats: [...live.cats.values()], items: live.items },
    movies: { cats: [...movies.cats.values()], items: movies.items },
    series
  };
}

// Detect Xtream credentials inside an m3u link: http://host:port/get.php?username=u&password=p&type=m3u_plus&output=mpegts
function detectXtream(url) {
  try {
    const u = new URL(url.trim());
    const user = u.searchParams.get('username');
    const pass = u.searchParams.get('password');
    if (user && pass && /(get|player_api|xmltv)\.php$/i.test(u.pathname)) {
      return { server: `${u.protocol}//${u.host}`, username: user, password: pass, output: u.searchParams.get('output') || 'ts' };
    }
  } catch {}
  return null;
}

module.exports = { parseM3U, detectXtream };
