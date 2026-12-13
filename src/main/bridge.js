'use strict';
/*
 * Local stream bridge (127.0.0.1 only).
 * Opens ONE upstream connection per playback, sniffs the MPEG-TS program map and decides:
 *   - passthrough  : audio/video already playable by Chromium (H.264/HEVC + AAC/MP3)  -> bytes forwarded untouched
 *   - audio        : audio is MP2 / AC-3 / E-AC-3 / LATM etc. -> FFmpeg copies video, re-encodes audio to AAC
 *                    and repairs audio timestamp gaps (aresample async) -> no more stutter / crackle
 *   - full         : video is MPEG-2 (not decodable by Chromium) -> FFmpeg re-encodes video to H.264 as well
 */
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { net } = require('electron');
const path = require('path');
const fs = require('fs');

let server = null, port = 0;
let active = null, lastEnded = 0;      // the single live upstream connection
const RELEASE_MS = 700;               // pause between closing one stream and opening the next
const token = crypto.randomBytes(12).toString('hex');
const sessions = new Map();          // id -> {url, ua, info}
let listeners = [];
let getSettings = () => ({});

function ffmpegPath() {
  let p = '';
  try { p = require('ffmpeg-static'); } catch { return ''; }
  if (!p) return '';
  p = p.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
  return fs.existsSync(p) ? p : '';
}

// ------------------------------------------------------------------ MPEG-TS sniffer
const AUDIO_NATIVE = new Set([0x0f]);               // AAC ADTS
const AUDIO_MPEG = new Set([0x03, 0x04]);           // MPEG-1/2 audio (layer decided from frame header)
const AUDIO_NEEDS = { 0x81: 'AC-3', 0x87: 'E-AC-3', 0x11: 'AAC-LATM', 0x80: 'LPCM', 0x82: 'DTS', 0x85: 'DTS-HD', 0x86: '' };
const VIDEO = { 0x1b: 'H.264', 0x24: 'HEVC', 0x02: 'MPEG-2', 0x01: 'MPEG-1', 0x10: 'MPEG-4', 0x42: 'AVS' };

function sniff(buf) {
  let off = -1;
  for (let i = 0; i + 376 < buf.length && i < 4096; i++) if (buf[i] === 0x47 && buf[i + 188] === 0x47 && buf[i + 376] === 0x47) { off = i; break; }
  if (off < 0) return buf.length > 64 * 1024 ? { notTs: true } : null;
  const pmtPids = new Set();
  const es = {};                          // pid -> {st, kind, codec}
  let pmtSeen = false;
  for (let p = off; p + 188 <= buf.length; p += 188) {
    if (buf[p] !== 0x47) continue;
    const pusi = buf[p + 1] & 0x40, pid = ((buf[p + 1] & 0x1f) << 8) | buf[p + 2], afc = (buf[p + 3] >> 4) & 3;
    if (!(afc & 1)) continue;
    let q = p + 4;
    if (afc & 2) q += 1 + buf[p + 4];
    if (q >= p + 188) continue;
    try {
      if (pid === 0 && pusi) {
        q += 1 + buf[q];
        const sl = ((buf[q + 1] & 0xf) << 8) | buf[q + 2];
        for (let i = q + 8; i < Math.min(q + 3 + sl - 4, p + 184); i += 4) if (buf.readUInt16BE(i)) pmtPids.add(buf.readUInt16BE(i + 2) & 0x1fff);
      } else if (pmtPids.has(pid) && pusi && !pmtSeen) {
        q += 1 + buf[q];
        const sl = ((buf[q + 1] & 0xf) << 8) | buf[q + 2];
        const pil = ((buf[q + 10] & 0xf) << 8) | buf[q + 11];
        let i = q + 12 + pil;
        const end = Math.min(q + 3 + sl - 4, p + 188);
        while (i + 5 <= end) {
          let st = buf[i]; const epid = ((buf[i + 1] & 0x1f) << 8) | buf[i + 2], esl = ((buf[i + 3] & 0xf) << 8) | buf[i + 4];
          let codec = '';
          for (let d = i + 5; d + 2 <= i + 5 + esl;) { const tag = buf[d]; if (st === 0x06 && tag === 0x6a) codec = 'AC-3'; if (st === 0x06 && tag === 0x7a) codec = 'E-AC-3'; if (st === 0x06 && tag === 0x7b) codec = 'DTS'; d += 2 + buf[d + 1]; }
          if (VIDEO[st]) es[epid] = { kind: 'video', codec: VIDEO[st] };
          else if (AUDIO_NATIVE.has(st)) es[epid] = { kind: 'audio', codec: 'AAC', ok: true, pid: epid };
          else if (AUDIO_MPEG.has(st)) es[epid] = { kind: 'audio', codec: 'MPEG', layer: 0, pid: epid };
          else if (st in AUDIO_NEEDS && AUDIO_NEEDS[st]) es[epid] = { kind: 'audio', codec: AUDIO_NEEDS[st], ok: false, pid: epid };
          else if (st === 0x06 && codec) es[epid] = { kind: 'audio', codec, ok: false, pid: epid };
          i += 5 + esl;
        }
        pmtSeen = true;
      } else if (es[pid] && es[pid].codec === 'MPEG' && !es[pid].layer && pusi && buf[q] === 0 && buf[q + 1] === 0 && buf[q + 2] === 1) {
        const s = q + 9 + buf[q + 8];
        for (let k = s; k < p + 186; k++) if (buf[k] === 0xff && (buf[k + 1] & 0xe0) === 0xe0) { const layer = 4 - ((buf[k + 1] >> 1) & 3); if (layer >= 1 && layer <= 3) { es[pid].layer = layer; break; } }
      }
    } catch { /* truncated packet */ }
  }
  if (!pmtSeen) return null;
  const list = Object.values(es);
  const audio = list.filter(e => e.kind === 'audio');
  const video = list.find(e => e.kind === 'video');
  if (audio.some(a => a.codec === 'MPEG' && !a.layer)) return null;   // wait for the first audio frame
  audio.forEach(a => { if (a.codec === 'MPEG') { a.codec = a.layer === 3 ? 'MP3' : 'MP' + a.layer; a.ok = a.layer === 3; } });
  return { video, audio };
}

function decide(info, mode) {
  if (!info || info.notTs) return { mode: 'passthrough', reason: info && info.notTs ? 'not-ts' : 'unknown' };
  const vNeeds = info.video && /MPEG-2|MPEG-1|MPEG-4|AVS/.test(info.video.codec);
  const aNeeds = info.audio.length > 0 && !info.audio[0].ok;
  if (mode === 'always') return { mode: vNeeds ? 'full' : 'audio', reason: 'forced' };
  if (vNeeds) return { mode: 'full', reason: info.video.codec };
  if (aNeeds) return { mode: 'audio', reason: info.audio[0].codec };
  return { mode: 'passthrough', reason: 'native' };
}

function ffArgs(mode) {
  const a = ['-hide_banner', '-loglevel', 'error', '-nostdin',
    '-fflags', '+genpts+discardcorrupt+igndts', '-err_detect', 'ignore_err',
    '-analyzeduration', '1500000', '-probesize', '2000000',
    '-f', 'mpegts', '-i', 'pipe:0',
    '-map', '0:v:0?', '-map', '0:a:0?', '-sn', '-dn'];
  if (mode === 'full') a.push('-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-crf', '21', '-g', '50', '-pix_fmt', 'yuv420p');
  else a.push('-c:v', 'copy');
  a.push('-c:a', 'aac', '-b:a', '192k', '-ac', '2', '-ar', '48000',
    '-af', 'aresample=async=1000:min_hard_comp=0.100000:first_pts=0',
    '-max_interleave_delta', '0', '-muxdelay', '0', '-muxpreload', '0',
    '-f', 'mpegts', '-mpegts_flags', '+resend_headers', '-flush_packets', '1', 'pipe:1');
  return a;
}

// Watches the upstream audio PES timestamps and reports source-side discontinuities.
function ptsTracker(pid, onGap) {
  let rest = Buffer.alloc(0), last = -1, lastWall = 0, frameDur = 0;
  return chunk => {
    if (pid == null) return;
    let b = rest.length ? Buffer.concat([rest, chunk]) : chunk;
    let p = 0;
    while (p + 188 <= b.length) {
      if (b[p] !== 0x47) { const n = b.indexOf(0x47, p + 1); if (n < 0) { p = b.length; break; } p = n; continue; }
      const id = ((b[p + 1] & 0x1f) << 8) | b[p + 2];
      if (id === pid && (b[p + 1] & 0x40)) {
        const afc = (b[p + 3] >> 4) & 3; let q = p + 4; if (afc & 2) q += 1 + b[p + 4];
        if (q + 14 < p + 188 && b[q] === 0 && b[q + 1] === 0 && b[q + 2] === 1 && (b[q + 7] & 0x80)) {
          const x = q + 9;
          const pts = (((b[x] >> 1) & 7) * 1073741824 + b[x + 1] * 4194304 + (b[x + 2] >> 1) * 32768 + b[x + 3] * 128 + (b[x + 4] >> 1)) / 90;  // ms
          if (last >= 0) {
            let d = pts - last; if (d < -(2 ** 32) / 180) d += (2 ** 33) / 90;           // 33-bit wrap
            if (d > 0 && d < 400) frameDur = frameDur ? frameDur * 0.9 + d * 0.1 : d;
            if (d > Math.max(300, frameDur * 2.5) || d < -50) onGap(Math.round(d), Date.now());
          }
          last = pts; lastWall = Date.now();
        }
      }
      p += 188;
    }
    rest = b.slice(p);
  };
}

// ------------------------------------------------------------------ HTTP handler
async function handle(req, res) {
  const u = new URL(req.url, 'http://127.0.0.1');
  const m = u.pathname.match(/^\/([a-f0-9]+)\/s\/([a-f0-9]+)\.ts$/);
  if (!m || m[1] !== token || !sessions.has(m[2])) { res.writeHead(404); return res.end(); }
  const sid = m[2];
  const sess = sessions.get(sid);
  const ctrl = new AbortController();
  let ff = null, closed = false;
  const cleanup = () => {
    if (closed) return; closed = true;
    try { ctrl.abort(); } catch {}
    if (ff) { try { ff.stdin.destroy(); } catch {} try { ff.kill('SIGKILL'); } catch {} }
    try { res.end(); } catch {}
  };
  req.on('close', cleanup);
  res.on('error', cleanup);

  // ---- one upstream connection at a time (Xtream lines often allow only 1 simultaneous stream):
  // close whatever is still streaming, then give the panel a moment to release the slot.
  const mine = { sid, cleanup, done: null };
  mine.done = new Promise(r => { mine.resolve = r; });
  req.on('close', () => mine.resolve());
  const prev = active;
  active = mine;
  if (prev && prev !== mine) {
    prev.cleanup();
    await Promise.race([prev.done, new Promise(r => setTimeout(r, 1500))]);
    const since = Date.now() - (prev.endedAt || Date.now());
    if (since < RELEASE_MS) await new Promise(r => setTimeout(r, RELEASE_MS - since));
  } else if (Date.now() - lastEnded < RELEASE_MS) {
    await new Promise(r => setTimeout(r, RELEASE_MS - (Date.now() - lastEnded)));
  }
  req.on('close', () => { mine.endedAt = lastEnded = Date.now(); if (active === mine) active = null; });
  if (closed || active !== mine) return;

  let upstream;
  try {
    upstream = await net.fetch(sess.url, { signal: ctrl.signal, headers: { 'User-Agent': sess.ua, Accept: '*/*' }, cache: 'no-store' });
  } catch (e) { if (closed) return; emit(sid, { error: e.message }); res.writeHead(502); return res.end(); }
  // Xtream/XUI panels answer a refused stream (connection limit, expired line, panel in 'debug mode') with an HTML page,
  // sometimes even stuffed into the redirect Location. Never hand that to the player as video.
  const ctype = String(upstream.headers.get('content-type') || '');
  const badRedirect = /%3Chtml|<html/i.test(upstream.url || '');
  if (!upstream.ok || badRedirect) {
    let snippet = '';
    try { snippet = (await upstream.text()).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160); } catch {}
    emit(sid, { serverError: true, status: upstream.status, error: badRedirect ? 'Sunucu bozuk yönlendirme gönderdi' : ('HTTP ' + upstream.status + (snippet ? ' — ' + snippet : '')) });
    res.writeHead(503); return res.end();
  }

  const reader = upstream.body.getReader();
  const head = [];
  let headLen = 0, info = null;
  const t0 = Date.now();
  try {
    while (!info && Date.now() - t0 < 5000 && headLen < 3 * 1024 * 1024) {
      const { value, done } = await reader.read();
      if (done) break;
      head.push(Buffer.from(value)); headLen += value.length;
      if (headLen > 2048) info = sniff(Buffer.concat(head));
    }
  } catch { return cleanup(); }
  if (closed) return;

  // the body itself is an HTML/JSON error page instead of MPEG-TS?
  if (head.length) {
    const first = Buffer.concat(head).slice(0, 512);
    const txt = first.toString('utf8').trimStart();
    if (first[0] !== 0x47 && /^(<!doctype|<html|<\?xml|\{|<head|<body)/i.test(txt)) {
      emit(sid, { serverError: true, error: 'Sunucu yayın yerine hata sayfası gönderdi: ' + txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140) });
      try { reader.cancel(); } catch {}
      res.writeHead(503); return res.end();
    }
  }

  const settings = getSettings();
  const ff_path = ffmpegPath();
  let dec = decide(info, settings.audioBridge);
  if (settings.audioBridge === 'off' || !ff_path) dec = { mode: 'passthrough', reason: !ff_path ? 'no-ffmpeg' : 'disabled' };
  emit(sid, { mode: dec.mode, reason: dec.reason, video: info && info.video ? info.video.codec : '', audio: info && info.audio ? info.audio.map(a => a.codec).join(', ') : '' });

  res.writeHead(200, { 'Content-Type': 'video/mp2t', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
  let gaps = 0;
  const track = ptsTracker(info && info.audio && info.audio[0] ? info.audio[0].pid : null, (ms, at) => { gaps++; emit(sid, { sourceGaps: gaps, lastSourceGap: { ms, at } }); });

  const pump = async (write, finish) => {
    try {
      for (const b of head) { track(b); if (!closed && !(await write(b))) return; }
      while (!closed) {
        const { value, done } = await reader.read();
        if (done) break;
        const buf = Buffer.from(value); track(buf);
        if (!(await write(buf))) return;
      }
    } catch { /* aborted */ }
    finish();
  };
  const writer = stream => chunk => new Promise(resolve => {
    if (closed || stream.destroyed) return resolve(false);
    if (stream.write(chunk)) resolve(true); else stream.once('drain', () => resolve(!closed));
  });

  if (dec.mode === 'passthrough') {
    pump(writer(res), () => cleanup());
    return;
  }
  ff = spawn(ff_path, ffArgs(dec.mode), { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let errTxt = '';
  ff.stderr.on('data', d => { errTxt = (errTxt + d).slice(-2000); });
  ff.stdin.on('error', () => {});
  ff.stdout.pipe(res);
  ff.on('close', code => { if (code && !closed) emit(sid, { ffmpegError: errTxt.trim().split('\n').pop() }); cleanup(); });
  pump(writer(ff.stdin), () => { try { ff.stdin.end(); } catch {} });
}

function emit(sid, data) {
  const s = sessions.get(sid);
  if (s) s.info = { ...(s.info || {}), ...data };
  listeners.forEach(f => { try { f({ sid, ...data }); } catch {} });
}

function start(settingsGetter) {
  getSettings = settingsGetter || getSettings;
  return new Promise(resolve => {
    server = http.createServer((req, res) => { handle(req, res).catch(() => { try { res.end(); } catch {} }); });
    server.keepAliveTimeout = 1000;
    server.listen(0, '127.0.0.1', () => { port = server.address().port; resolve(port); });
  });
}

function open(url, ua) {
  const sid = crypto.randomBytes(8).toString('hex');
  sessions.set(sid, { url, ua, info: null, at: Date.now() });
  // keep the map small
  if (sessions.size > 40) { const old = [...sessions.keys()].slice(0, sessions.size - 40); old.forEach(k => sessions.delete(k)); }
  return { sid, url: `http://127.0.0.1:${port}/${token}/s/${sid}.ts` };
}

module.exports = { start, open, onInfo: f => listeners.push(f), info: sid => (sessions.get(sid) || {}).info || null, ffmpegPath, sniff, decide };
