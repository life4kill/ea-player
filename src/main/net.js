'use strict';
const { net } = require('electron');
const zlib = require('zlib');

let userAgent = 'VLC/3.0.21 LibVLC/3.0.21';
function setUserAgent(ua) { if (ua && ua.trim()) userAgent = ua.trim(); }
function getUserAgent() { return userAgent; }

// addresses inside playlists are untrusted: file:// etc. must not be readable through them
function assertHttp(url) { if (!/^https?:\/\//i.test(String(url || ''))) throw new Error('Yalnızca http:// ve https:// adresleri desteklenir'); }

async function request(url, { timeout = 60000, retries = 1, headers = {} } = {}) {
  assertHttp(url);
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await net.fetch(url, {
        signal: ctrl.signal,
        headers: { 'User-Agent': userAgent, Accept: '*/*', ...headers },
        redirect: 'follow',
        cache: 'no-store'
      });
      if (!res.ok) {
        const e = new Error(`HTTP ${res.status} ${res.statusText || ''}`.trim());
        e.status = res.status;
        throw e;
      }
      const buf = Buffer.from(await res.arrayBuffer());
      clearTimeout(timer);
      return buf;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err.name === 'AbortError' ? new Error('Zaman aşımı: sunucu yanıt vermedi') : err;
      if (err.status && err.status >= 400 && err.status < 500) break; // auth errors: do not retry
      if (attempt < retries) await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  throw lastErr;
}

function decodeBuffer(buf) {
  if (buf.length > 2 && buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf, { maxOutputLength: 512 * 1024 * 1024 });
  let text = buf.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return text;
}

async function fetchText(url, opts) { return decodeBuffer(await request(url, opts)); }

async function fetchJSON(url, opts) {
  const text = await fetchText(url, opts);
  try { return JSON.parse(text); }
  catch { throw new Error('Sunucu geçersiz JSON döndürdü'); }
}

module.exports = { request, assertHttp, fetchText, fetchJSON, decodeBuffer, setUserAgent, getUserAgent };
