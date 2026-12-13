'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { app, safeStorage } = require('electron');

const root = () => app.getPath('userData');
const cacheDir = () => path.join(root(), 'cache');

function ensureDir(d) { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true, mode: 0o700 }); }

function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { return fallback; }
}

function writeJSON(file, data) {
  ensureDir(path.dirname(file));
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, typeof data === 'string' ? data : JSON.stringify(data), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

// ---- secrets (passwords / m3u urls) encrypted with Windows DPAPI via safeStorage
function enc(str) {
  if (!str) return '';
  try { if (safeStorage.isEncryptionAvailable()) return 'enc:' + safeStorage.encryptString(str).toString('base64'); } catch {}
  return 'b64:' + Buffer.from(str, 'utf8').toString('base64');
}
function dec(str) {
  if (!str) return '';
  try {
    if (str.startsWith('enc:')) return safeStorage.decryptString(Buffer.from(str.slice(4), 'base64'));
    if (str.startsWith('b64:')) return Buffer.from(str.slice(4), 'base64').toString('utf8');
  } catch { return ''; }
  return str;
}

// m3uUrl / epgUrl also carry the username and password in their query string
const SECRET_FIELDS = ['password', 'username', 'url', 'm3uUrl', 'epgUrl'];
const SECRET_SETTINGS = ['osUser', 'osPass', 'osApiKey', 'tmdbKey', 'omdbKey', 'pin'];
// 1.1.0 and older also kept a second, unencrypted copy of the user name inside the provider's account info; nothing uses it
const dropAccountUser = p => { if (!p.account || !('username' in p.account)) return p; const { username, ...account } = p.account; return { ...p, account }; };
const mapFields = (obj, fields, fn) => { const o = { ...obj }; fields.forEach(f => { if (o[f]) o[f] = fn(String(o[f])); }); return o; };
const isEnc = s => /^(enc|b64):/.test(s);
// when the keychain refuses to decrypt (access denied, other user) the value reads as '' - never overwrite the stored one with that
const keepUnreadable = (next, raw, fields) => { if (raw) fields.forEach(f => { if (!next[f] && raw[f] && isEnc(String(raw[f])) && !dec(raw[f])) next[f] = raw[f]; }); return next; };

// ---- content cache: every stream / EPG address contains the account's credentials, so the whole file is encrypted
// (AES-256-GCM; the random key itself is protected by safeStorage)
let cacheKey = null;
function getCacheKey() {
  if (cacheKey) return cacheKey;
  const file = path.join(root(), 'cache.key');
  try { const k = Buffer.from(dec(fs.readFileSync(file, 'utf8')), 'base64'); if (k.length === 32) return (cacheKey = k); } catch {}
  cacheKey = crypto.randomBytes(32);
  writeJSON(file, enc(cacheKey.toString('base64')));
  return cacheKey;
}
function writeSealed(file, data) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', getCacheKey(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(data), 'utf8'), c.final()]);
  ensureDir(path.dirname(file));
  fs.writeFileSync(file + '.tmp', Buffer.concat([iv, c.getAuthTag(), body]), { mode: 0o600 });
  fs.renameSync(file + '.tmp', file);
}
function readSealed(file) {
  try {
    const b = fs.readFileSync(file);
    const d = crypto.createDecipheriv('aes-256-gcm', getCacheKey(), b.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
  } catch { return null; }                       // missing / unreadable -> the list is simply downloaded again
}

// ids become part of a file name
const safeId = id => { if (!/^[a-f0-9]{1,64}$/.test(String(id))) throw new Error('Geçersiz liste'); return id; };

const DEFAULT_SETTINGS = {
  language: 'tr-TR',
  refreshHours: 12,
  liveFormat: 'ts',              // ts | m3u8
  userAgent: 'VLC/3.0.21 LibVLC/3.0.21',
  tmdbKey: '',
  omdbKey: '',
  vlcPath: '',
  autoFallbackVLC: true,
  pin: '',
  autoLockAdult: true,
  accent: '#7c5cff',
  startView: 'home',
  epgEnabled: true,
  bufferSeconds: 3,
  resumePlayback: true,
  autoNextEpisode: true,
  audioBridge: 'auto',          // auto | always | off  (FFmpeg audio compatibility bridge)
  subAuto: true,                // film/dizide altyazıyı otomatik bul ve aç
  subLang: 'tr',                // aranacak altyazı dili
  subSync: true,                // altyazıyı filmin sesine göre otomatik senkronla
  subSize: 'm',                 // s | m | l | xl
  subStyle: 'netflix',          // netflix | outline | box | yellow
  subHideHI: true,              // [MÜZİK], (GÜLER), AHMET: gibi işitme engelli notlarını gizle
  subSkipDubbed: true,          // ses Türkçe (dublaj) çalıyorsa altyazıyı otomatik açma
  audioLang: 'orig',            // orig = filmin orijinal dili (dublaj değil) | tr | en | '' = yayının varsayılanı
  osApiKey: '',                 // OpenSubtitles.com API anahtarı
  osUser: '', osPass: '',       // isteğe bağlı OpenSubtitles hesabı (daha fazla günlük indirme)
  lastPlaylist: ''
};

const DEFAULT_STATE = {
  favorites: {},      // key -> {pid,type,id,name,logo,addedAt, ...}
  history: [],        // [{key,pid,type,id,name,logo,at}]
  progress: {},       // key -> {pos,dur,at,name,logo,pid,type,id,seriesId,season,episode}
  hiddenCats: {},     // `${pid}:${type}:${catId}` -> true
  lockedCats: {},     // `${pid}:${type}:${catId}` -> true|false (explicit)
  watched: {}         // episode key -> true
};

const store = {
  /** encrypt what older versions stored as plain text (works on the raw files, nothing already encrypted is touched) */
  migrate() {
    const seal = s => (isEnc(s) ? s : enc(s));
    for (const [name, fields] of [['playlists.json', SECRET_FIELDS], ['settings.json', SECRET_SETTINGS]]) {
      const file = path.join(root(), name), raw = readJSON(file, null);
      if (!raw) continue;
      const out = Array.isArray(raw) ? raw.map(p => mapFields(dropAccountUser(p), fields, seal)) : mapFields(raw, fields, seal);
      if (JSON.stringify(out) !== JSON.stringify(raw)) writeJSON(file, out);
      try { fs.chmodSync(file, 0o600); } catch {}
    }
    let files = []; try { files = fs.readdirSync(cacheDir()); } catch {}
    for (const f of files) {
      if (!/^content-[a-f0-9]+\.json$/.test(f)) continue;
      const old = path.join(cacheDir(), f), data = readJSON(old, null);
      if (data) writeSealed(old.replace(/\.json$/, '.bin'), data);
      try { fs.unlinkSync(old); } catch {}
    }
  },

  settings() { return mapFields({ ...DEFAULT_SETTINGS, ...readJSON(path.join(root(), 'settings.json'), {}) }, SECRET_SETTINGS, dec); },
  saveSettings(s) {
    const merged = { ...this.settings(), ...s };
    const file = path.join(root(), 'settings.json');
    writeJSON(file, keepUnreadable(mapFields(merged, SECRET_SETTINGS, enc), readJSON(file, null), SECRET_SETTINGS));
    return merged;
  },

  playlists() {
    const list = readJSON(path.join(root(), 'playlists.json'), []);
    return list.map(p => mapFields(p, SECRET_FIELDS, dec));
  },
  savePlaylists(list) {
    const file = path.join(root(), 'playlists.json'), raw = readJSON(file, []);
    writeJSON(file, list.map(p => keepUnreadable(mapFields(p, SECRET_FIELDS, enc), raw.find(x => x.id === p.id), SECRET_FIELDS)));
  },

  state() { const s = readJSON(path.join(root(), 'state.json'), {}); return { ...DEFAULT_STATE, ...s }; },
  saveState(s) { writeJSON(path.join(root(), 'state.json'), s); },

  content(pid) { return readSealed(path.join(cacheDir(), `content-${safeId(pid)}.bin`)); },
  saveContent(pid, data) { writeSealed(path.join(cacheDir(), `content-${safeId(pid)}.bin`), data); },
  removeContent(pid) {
    for (const f of [`content-${safeId(pid)}.bin`, `epg-${safeId(pid)}.json`]) { try { fs.unlinkSync(path.join(cacheDir(), f)); } catch {} }
  },

  epg(pid) { return readJSON(path.join(cacheDir(), `epg-${safeId(pid)}.json`), null); },
  saveEpg(pid, data) { writeJSON(path.join(cacheDir(), `epg-${safeId(pid)}.json`), data); },

  meta() { return readJSON(path.join(cacheDir(), 'meta.json'), {}); },
  saveMeta(m) { writeJSON(path.join(cacheDir(), 'meta.json'), m); }
};

module.exports = store;
