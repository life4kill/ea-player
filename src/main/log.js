'use strict';
// Persistent diagnostic log: %APPDATA%/EA Player/logs/ea-player.log (rotated at 2 MB, one backup).
// Credentials are masked before anything is written.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

let dir = '', file = '', secrets = [];
const MAX = 2 * 1024 * 1024;

function init() {
  dir = path.join(app.getPath('userData'), 'logs');
  file = path.join(dir, 'ea-player.log');
  try { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); } catch {}
}
function setSecrets(list) { secrets = [...new Set((list || []).filter(s => s && String(s).length >= 3).map(String))].sort((a, b) => b.length - a.length); }
// Stream addresses carry the account in their path, in more than one shape ("/live/user/pass/1.ts", "/user/pass/1"),
// so only the scheme and the file type of an address are kept. file: = the app's own pages in stack traces.
const URL_RE = /([a-z][a-z0-9+.-]{1,14}):\/\/[^\s"<>]+/gi;
const EXT_RE = /\/[^/]*(\.(?:ts|m3u8?|mp4|mkv|avi|php|xml|srt|gz))$/i;
function maskUrl(url, scheme) {
  if (/^file$/i.test(scheme)) return url;
  const ext = EXT_RE.exec(url.split(/[?#]/)[0]);
  return `${scheme}://***/***${ext ? ext[1] : ''}`;
}
function mask(s) {
  let out = String(s);
  for (const x of secrets) { out = out.split(x).join('***'); try { out = out.split(encodeURIComponent(x)).join('***'); } catch {} }
  return out.replace(URL_RE, maskUrl)
    .replace(/((?:password|username|api_?key|token)=)[^&\s"]+/gi, '$1***')
    .replace(/(\/(?:live|movie|series|timeshift)\/)[^/\s"]+\/[^/\s"]+\//gi, '$1***/***/');
}
/** clean what older versions wrote with weaker masking (call after setSecrets) */
function scrub() {
  for (const f of [file, file + '.1']) {
    try { const old = fs.readFileSync(f, 'utf8'), out = mask(old); if (out !== old) fs.writeFileSync(f, out, { mode: 0o600 }); } catch {}
  }
}
function write(level, scope, msg, data) {
  if (!file) init();
  let line = `${new Date().toISOString()} [${level}] ${scope}: ${msg}`;
  if (data !== undefined) { try { line += ' ' + (typeof data === 'string' ? data : JSON.stringify(data)); } catch {} }
  line = mask(line).replace(/\r?\n/g, ' ⏎ ').slice(0, 4000) + '\n';
  try {
    const st = fs.existsSync(file) ? fs.statSync(file) : null;
    if (st && st.size > MAX) { try { fs.renameSync(file, file + '.1'); } catch {} }
    fs.appendFileSync(file, line, { mode: 0o600 });
  } catch {}
}
module.exports = {
  init, setSecrets, scrub, dir: () => dir, file: () => file,
  info: (s, m, d) => write('INFO', s, m, d), warn: (s, m, d) => write('WARN', s, m, d), error: (s, m, d) => write('ERROR', s, m, d)
};
