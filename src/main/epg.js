'use strict';
// XMLTV EPG loader / index
const { fetchText } = require('./net');

function parseTime(s) {
  if (!s) return 0;
  const m = s.trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{4})?/);
  if (!m) return 0;
  const [, Y, M, D, h, mi, se = '00', tz] = m;
  let t = Date.UTC(+Y, +M - 1, +D, +h, +mi, +se);
  if (tz) {
    const sign = tz[0] === '-' ? -1 : 1;
    const off = (parseInt(tz.slice(1, 3), 10) * 60 + parseInt(tz.slice(3, 5), 10)) * 60000;
    t -= sign * off;
  }
  return t;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const cp = n => { try { return String.fromCodePoint(n); } catch { return ''; } };   // invalid code must not break the whole guide
function unescape(s) {
  return (s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (_, e) => {
      if (e[0] === '#') return cp(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
      return ENT[e.toLowerCase()] || _;
    }).trim();
}

// channel ids come from the guide file: "constructor", "__proto__" … must not hit built-in object members
const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

const normName = s => (s || '').toLowerCase()
  .replace(/\b(hd|fhd|uhd|4k|sd|hevc|h265|tr|turkey|türkiye)\b/g, '')
  .replace(/^[a-z]{2,3}\s*[:|]\s*/, '')
  .replace(/[^a-z0-9ğüşöçıİ]+/g, '');

function parseXMLTV(text) {
  const now = Date.now();
  const from = now - 6 * 3600e3, to = now + 3 * 86400e3;
  const channels = Object.create(null);
  const names = Object.create(null);
  const chRe = /<channel\b[^>]*\bid="([^"]*)"[^>]*>([\s\S]*?)<\/channel>/g;
  let m;
  while ((m = chRe.exec(text))) {
    const id = unescape(m[1]).toLowerCase();
    const dn = /<display-name[^>]*>([\s\S]*?)<\/display-name>/g;
    let d;
    while ((d = dn.exec(m[2]))) { const k = normName(unescape(d[1])); if (k && !names[k]) names[k] = id; }
  }
  const pRe = /<programme\b([^>]*)>([\s\S]*?)<\/programme>/g;
  let count = 0;
  while ((m = pRe.exec(text))) {
    const a = m[1];
    const start = parseTime((a.match(/\bstart="([^"]*)"/) || [])[1]);
    const stop = parseTime((a.match(/\bstop="([^"]*)"/) || [])[1]);
    if (!start || !stop || stop < from || start > to) continue;
    const ch = unescape((a.match(/\bchannel="([^"]*)"/) || [])[1] || '').toLowerCase();
    if (!ch) continue;
    const body = m[2];
    const title = unescape((body.match(/<title[^>]*>([\s\S]*?)<\/title>/) || [])[1]);
    let desc = unescape((body.match(/<desc[^>]*>([\s\S]*?)<\/desc>/) || [])[1]);
    if (desc.length > 600) desc = desc.slice(0, 600) + '…';
    (channels[ch] || (channels[ch] = [])).push([start, stop, title, desc]);
    count++;
  }
  Object.values(channels).forEach(l => l.sort((x, y) => x[0] - y[0]));
  return { updatedAt: now, channels, names, count };
}

async function loadXMLTV(url) {
  const text = await fetchText(url, { timeout: 300000, retries: 1 });
  if (!/<tv[\s>]/i.test(text.slice(0, 5000)) && !/<programme/i.test(text.slice(0, 200000))) throw new Error('Geçerli bir XMLTV dosyası değil');
  return parseXMLTV(text);
}

function resolveChannel(epg, epgId, name) {
  if (!epg) return null;
  if (epgId) { const k = epgId.toLowerCase(); if (own(epg.channels, k)) return k; }
  const n = normName(name);
  if (n && own(epg.names, n) && own(epg.channels, epg.names[n])) return epg.names[n];
  if (n && own(epg.channels, n)) return n;
  return null;
}

function nowNext(epg, epgId, name) {
  const k = resolveChannel(epg, epgId, name);
  if (!k) return null;
  const list = epg.channels[k];
  const t = Date.now();
  const i = list.findIndex(p => p[1] > t);
  if (i < 0) return null;
  const cur = list[i][0] <= t ? list[i] : null;
  const next = cur ? list[i + 1] : list[i];
  const fmt = p => p ? { start: p[0], stop: p[1], title: p[2], desc: p[3] } : null;
  return { now: fmt(cur), next: fmt(next) };
}

function schedule(epg, epgId, name) {
  const k = resolveChannel(epg, epgId, name);
  if (!k) return [];
  const t = Date.now() - 3 * 3600e3;
  return epg.channels[k].filter(p => p[1] > t).slice(0, 60).map(p => ({ start: p[0], stop: p[1], title: p[2], desc: p[3] }));
}

module.exports = { loadXMLTV, nowNext, schedule };
