'use strict';
const { app, BrowserWindow, Menu, ipcMain, dialog, shell, session, nativeTheme, powerSaveBlocker } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const crypto = require('crypto');

const store = require('./store');
const net = require('./net');
const { parseM3U, detectXtream } = require('./m3u');
const { Xtream } = require('./xtream');
const epg = require('./epg');
const metadata = require('./metadata');
const bridge = require('./bridge');
const subtitles = require('./subtitles');
const log = require('./log');

process.on('uncaughtException', e => { try { log.error('main', 'uncaughtException', e && e.stack || String(e)); } catch {} });
process.on('unhandledRejection', e => { try { log.warn('main', 'unhandledRejection', e && e.stack || String(e)); } catch {} });

const IS_MAC = process.platform === 'darwin';
if (process.platform === 'win32') app.setAppUserModelId('com.ea.player');
if (process.env.NOVA_USERDATA) app.setPath('userData', process.env.NOVA_USERDATA);
// Allow hardware HEVC decoding & autoplay without gesture
app.commandLine.appendSwitch('enable-features', 'PlatformHEVCDecoderSupport');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('enable-blink-features', 'AudioVideoTracks');

if (!app.requestSingleInstanceLock()) { app.quit(); }

const INDEX = path.join(__dirname, '..', 'renderer', 'index.html');
const INDEX_URL = pathToFileURL(INDEX).href;
const isAppUrl = u => String(u || '').split(/[?#]/)[0] === INDEX_URL;

let win = null;
const epgMem = {};          // pid -> epg index
const refreshing = new Set();
let blockerId = null;

function send(ch, data) { if (win && !win.isDestroyed()) win.webContents.send(ch, data); }

function createWindow() {
  const st = store.state();
  const b = st.winBounds || { width: 1440, height: 900 };
  nativeTheme.themeSource = 'dark';
  win = new BrowserWindow({
    ...b,
    minWidth: 1100, minHeight: 680,
    backgroundColor: '#07080d',
    show: false,
    title: 'EA Player',
    icon: path.join(__dirname, '..', 'renderer', 'assets', 'icon.png'),
    ...(IS_MAC
      ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 12 } }
      : { titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#c9cde0', height: 40 } }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  });
  if (st.winMax) win.maximize();
  win.loadFile(INDEX);
  win.once('ready-to-show', () => win.show());
  // keep a record of renderer problems and recover automatically if the page crashes / hangs
  win.webContents.on('console-message', e => { if (e.level === 'error') log.error('renderer-console', e.message, (e.sourceId || '').split('/').pop() + ':' + (e.lineNumber || '')); });
  win.webContents.on('render-process-gone', (e, d) => { log.error('main', 'renderer gone', d); if (d.reason !== 'clean-exit') setTimeout(() => { if (win && !win.isDestroyed()) win.reload(); }, 800); });
  win.webContents.on('unresponsive', () => log.warn('main', 'window unresponsive'));
  win.webContents.on('responsive', () => log.info('main', 'window responsive again'));
  win.webContents.on('did-fail-load', (e, code, desc) => log.error('main', 'did-fail-load', { code, desc }));
  if (process.env.NOVA_DEBUG) {
    win.webContents.on('console-message', (e) => { console.log('[renderer]', e.level, e.message, (e.sourceId || '') + ':' + (e.lineNumber || '')); });
    win.webContents.on('preload-error', (e, p, err) => console.log('[preload-error]', err));
  }
  const saveBounds = () => {
    if (!win || win.isDestroyed() || win.isFullScreen()) return;
    const s = store.state();
    s.winMax = win.isMaximized();
    if (!s.winMax) s.winBounds = win.getBounds();
    store.saveState(s);
  };
  win.on('close', saveBounds);
  win.on('enter-full-screen', () => send('win:fullscreen', true));
  win.on('leave-full-screen', () => send('win:fullscreen', false));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!isAppUrl(url)) e.preventDefault(); });
  win.webContents.on('will-attach-webview', e => e.preventDefault());
}

function setupNetwork() {
  const s = store.settings();
  net.setUserAgent(s.userAgent);
  const filter = { urls: ['http://*/*', 'https://*/*'] };
  session.defaultSession.webRequest.onBeforeSendHeaders(filter, (details, cb) => {
    const h = details.requestHeaders;
    const isApi = /themoviedb|omdbapi|tmdb\.org|opensubtitles/.test(details.url) || details.url.startsWith(process.env.NOVA_OS_BASE || '\u0000');
    if (!isApi) h['User-Agent'] = net.getUserAgent();
    delete h['Origin']; delete h['origin'];
    if (!h['Referer'] || String(h['Referer']).startsWith('file:')) delete h['Referer'];
    cb({ requestHeaders: h });
  });
  session.defaultSession.webRequest.onHeadersReceived(filter, (details, cb) => {
    const h = details.responseHeaders || {};
    for (const k of Object.keys(h)) if (/^access-control-allow-(origin|credentials)$/i.test(k)) delete h[k];
    h['Access-Control-Allow-Origin'] = ['*'];
    h['Access-Control-Allow-Headers'] = ['*'];
    h['Access-Control-Expose-Headers'] = ['*'];
    cb({ responseHeaders: h, statusLine: details.method === 'OPTIONS' ? 'HTTP/1.1 200 OK' : details.statusLine });
  });
  const allowed = ['fullscreen', 'clipboard-sanitized-write'];          // no camera, microphone, location, notifications…
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(allowed.includes(perm)));
  session.defaultSession.setPermissionCheckHandler((wc, perm) => allowed.includes(perm));
}

// ------------------------------------------------------------------ playlists
function listPlaylists() { return store.playlists(); }
function savePlaylist(p) {
  const list = store.playlists();
  const i = list.findIndex(x => x.id === p.id);
  if (i >= 0) list[i] = { ...list[i], ...p }; else list.push(p);
  store.savePlaylists(list);
  updateLogSecrets();
  return list.find(x => x.id === p.id);
}
// everything that must never appear in the log file
function updateLogSecrets() {
  const s = store.settings();
  // a plain M3U address has no separate user name / password fields: take them (and the server name) out of the address itself
  const parts = u => { try { const x = new URL(/^https?:\/\//i.test(u) ? u : 'http://' + u); return [x.hostname, x.username, x.password, x.searchParams.get('username'), x.searchParams.get('password')]; } catch { return []; } };
  log.setSecrets(store.playlists().flatMap(p => {
    const urls = [p.server, p.url, p.m3uUrl, p.epgUrl].filter(Boolean);
    return [p.password, p.username, ...urls, ...urls.flatMap(parts)];
  }).concat(s.osUser, s.osPass, s.osApiKey, s.tmdbKey, s.omdbKey));
}
function getPlaylist(pid) { return store.playlists().find(p => p.id === pid); }

async function buildContent(p, onProgress) {
  if (p.type === 'xtream') {
    const x = new Xtream(p);
    let account = null;
    try { account = await x.auth(); }
    catch (e) {
      if (p.m3uUrl) { onProgress('Xtream API yanıt vermedi, M3U bağlantısı deneniyor…'); return { ...(await m3uFromUrl(p.m3uUrl, onProgress)), kind: 'm3u' }; }
      throw e;
    }
    const data = await x.loadAll(onProgress);
    return { ...data, kind: 'xtream', account };
  }
  if (p.type === 'm3u_file') {
    onProgress('Dosya okunuyor…');
    const text = net.decodeBuffer(fs.readFileSync(p.path));
    return { ...parseM3U(text), kind: 'm3u' };
  }
  return { ...(await m3uFromUrl(p.url, onProgress)), kind: 'm3u' };
}
async function m3uFromUrl(url, onProgress) {
  onProgress('Liste indiriliyor…');
  const text = await net.fetchText(url, { timeout: 300000, retries: 2 });
  if (!/#EXTM3U|#EXTINF/i.test(text.slice(0, 20000))) throw new Error('Geçerli bir M3U listesi değil');
  onProgress('Liste işleniyor…');
  return parseM3U(text);
}

async function refreshPlaylist(pid, { silent = false } = {}) {
  if (refreshing.has(pid)) return { busy: true };
  const p = getPlaylist(pid);
  if (!p) throw new Error('Liste bulunamadı');
  refreshing.add(pid);
  const progress = msg => send('refresh:status', { pid, msg, busy: true, silent });
  try {
    progress('Bağlanılıyor…');
    const content = await buildContent(p, progress);
    content.updatedAt = Date.now();
    store.saveContent(pid, content);
    const counts = { live: content.live.items.length, movies: content.movies.items.length, series: content.series.items.length };
    savePlaylist({ id: pid, updatedAt: content.updatedAt, status: 'ok', error: '', counts, account: content.account || p.account || null });
    log.info('refresh', 'playlist updated', counts);
    send('refresh:status', { pid, msg: 'Güncellendi', busy: false, ok: true, silent, counts });
    send('content:updated', { pid });
    refreshEpg(pid, content).catch(() => {});
    return { ok: true, counts };
  } catch (e) {
    log.error('refresh', 'playlist refresh failed', e.message);
    savePlaylist({ id: pid, status: 'error', error: e.message });
    send('refresh:status', { pid, msg: e.message, busy: false, ok: false, silent });
    throw e;
  } finally { refreshing.delete(pid); }
}

async function refreshEpg(pid, content) {
  const s = store.settings();
  if (!s.epgEnabled) return;
  const p = getPlaylist(pid);
  const url = (p && p.epgUrl) || (content && content.epgUrl);
  if (!url) return;
  send('epg:status', { pid, busy: true });
  try {
    const data = await epg.loadXMLTV(url);
    epgMem[pid] = data;
    store.saveEpg(pid, data);
    send('epg:status', { pid, busy: false, ok: true, count: data.count });
  } catch (e) {
    log.warn('epg', 'EPG load failed', e.message);
    send('epg:status', { pid, busy: false, ok: false, error: e.message });
  }
}

function getEpg(pid) {
  if (!epgMem[pid]) epgMem[pid] = store.epg(pid);
  return epgMem[pid];
}

function autoRefreshTick() {
  const s = store.settings();
  const hours = Math.max(1, Number(s.refreshHours) || 12);
  for (const p of store.playlists()) {
    if (p.autoRefresh === false) continue;
    const age = Date.now() - (p.updatedAt || 0);
    if (age > hours * 3600e3) refreshPlaylist(p.id, { silent: true }).catch(() => {});
    else {
      const e = getEpg(p.id);
      if (s.epgEnabled && (!e || Date.now() - e.updatedAt > 12 * 3600e3)) refreshEpg(p.id, store.content(p.id)).catch(() => {});
    }
  }
}

// ------------------------------------------------------------------ external player
function findVLC() {
  const s = store.settings();
  // on macOS the user may pick "VLC.app" itself: the real program lives inside the bundle
  const fix = p => (p && /\.app\/?$/i.test(p)) ? path.join(p, 'Contents', 'MacOS', 'VLC') : p;
  // only VLC itself may be started from the settings, never an arbitrary program
  const own = fix(s.vlcPath);
  const cands = [own && /^vlc(\.exe)?$/i.test(path.basename(own)) ? own : ''];
  if (IS_MAC) cands.push('/Applications/VLC.app/Contents/MacOS/VLC', path.join(app.getPath('home'), 'Applications', 'VLC.app', 'Contents', 'MacOS', 'VLC'));
  else if (process.platform === 'win32') cands.push(
    path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'VideoLAN', 'VLC', 'vlc.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'VideoLAN', 'VLC', 'vlc.exe'),
    path.join(process.env['LOCALAPPDATA'] || '', 'Programs', 'VideoLAN', 'VLC', 'vlc.exe'));
  else cands.push('/usr/bin/vlc', '/usr/local/bin/vlc', '/snap/bin/vlc');
  return cands.filter(Boolean).find(c => { try { return fs.existsSync(c); } catch { return false; } }) || '';
}

// ------------------------------------------------------------------ IPC
function handle(ch, fn) {
  ipcMain.handle(ch, async (e, ...args) => {
    if (!e.senderFrame || !isAppUrl(e.senderFrame.url)) return { ok: false, error: 'Yetkisiz istek' };
    try { return { ok: true, data: await fn(...args) }; }
    catch (err) { log.warn('ipc', ch, err && err.message ? err.message : String(err)); return { ok: false, error: err && err.message ? err.message : String(err) }; }
  });
}

function registerIpc() {
  handle('settings:get', () => store.settings());
  handle('settings:set', s => {
    const out = store.saveSettings(s);
    net.setUserAgent(out.userAgent);
    updateLogSecrets();
    if ('osUser' in s || 'osPass' in s || 'osApiKey' in s) subtitles.resetAuth();
    return out;
  });

  handle('playlists:list', () => listPlaylists());
  handle('playlists:add', async input => {
    const id = crypto.randomBytes(6).toString('hex');
    let p = { id, name: (input.name || '').trim(), autoRefresh: input.autoRefresh !== false, epgUrl: (input.epgUrl || '').trim(), createdAt: Date.now() };
    if (input.type === 'xtream') {
      p = { ...p, type: 'xtream', server: input.server.trim(), username: input.username.trim(), password: input.password };
      p.account = await new Xtream(p).auth();
      if (!p.name) p.name = new URL(p.server.startsWith('http') ? p.server : 'http://' + p.server).hostname;
    } else if (input.type === 'm3u_file') {
      if (!fs.existsSync(input.path)) throw new Error('Dosya bulunamadı');
      p = { ...p, type: 'm3u_file', path: input.path };
      if (!p.name) p.name = path.basename(input.path).replace(/\.(m3u8?|txt)$/i, '');
    } else {
      const url = input.url.trim();
      const xt = input.detectXtream !== false ? detectXtream(url) : null;
      if (xt) {
        try {
          const account = await new Xtream(xt).auth();
          p = { ...p, type: 'xtream', server: xt.server, username: xt.username, password: xt.password, m3uUrl: url, account, detected: true };
        } catch { p = { ...p, type: 'm3u_url', url }; }
      } else p = { ...p, type: 'm3u_url', url };
      if (!p.name) { try { p.name = new URL(url).hostname; } catch { p.name = 'M3U Listesi'; } }
    }
    savePlaylist(p);
    return p;
  });
  handle('playlists:update', p => savePlaylist(p));
  handle('playlists:remove', pid => {
    store.savePlaylists(store.playlists().filter(p => p.id !== pid));
    store.removeContent(pid);
    delete epgMem[pid];
    return true;
  });
  handle('playlists:refresh', pid => refreshPlaylist(pid));
  handle('playlists:account', async pid => {
    const p = getPlaylist(pid);
    if (!p || p.type !== 'xtream') return null;
    const account = await new Xtream(p).auth();
    savePlaylist({ id: pid, account });
    return account;
  });

  handle('content:get', async pid => {
    const c = store.content(pid);
    if (c) return c;
    await refreshPlaylist(pid);
    return store.content(pid);
  });

  handle('xtream:vodInfo', (pid, id) => new Xtream(getPlaylist(pid)).vodInfo(id));
  handle('xtream:seriesInfo', (pid, id) => new Xtream(getPlaylist(pid)).seriesInfo(id));
  handle('xtream:shortEpg', (pid, id) => new Xtream(getPlaylist(pid)).shortEpg(id));

  handle('epg:nowMany', (pid, chans) => {
    const e = getEpg(pid);
    if (!e) return {};
    const out = {};
    for (const c of chans) out[c.id] = epg.nowNext(e, c.epgId, c.name);
    return out;
  });
  handle('epg:schedule', (pid, epgId, name) => epg.schedule(getEpg(pid), epgId, name));
  handle('epg:refresh', pid => refreshEpg(pid, store.content(pid)));
  handle('epg:info', pid => { const e = getEpg(pid); return e ? { updatedAt: e.updatedAt, count: e.count } : null; });

  handle('meta:lookup', req => metadata.lookup(req, store.settings()));
  handle('meta:test', s => metadata.testKeys({ ...store.settings(), ...s }));

  handle('state:get', () => { const s = store.state(); delete s.winBounds; return s; });
  handle('state:set', partial => { const s = { ...store.state(), ...partial }; store.saveState(s); return true; });

  handle('player:external', ({ url, title }) => {
    // the address comes from a (possibly malicious) playlist: "--option" or file paths must never reach VLC's command line
    if (!/^(https?|rtmps?|rtsp|rtp|udp|mms):\/\//i.test(String(url || ''))) throw new Error('Bu yayın adresi desteklenmiyor');
    const vlc = findVLC();
    if (!vlc) throw new Error('VLC bulunamadı. Ayarlar > Oynatıcı bölümünden VLC yolunu belirtin.');
    const args = [url, `--meta-title=${title || 'EA Player'}`, `--http-user-agent=${net.getUserAgent()}`, '--no-video-title-show'];
    log.info('player', 'external VLC launched', { scheme: url.split(':')[0] });     // never the address: it contains the account
    const child = spawn(vlc, args, { detached: true, stdio: 'ignore' });
    child.unref();
    return true;
  });
  handle('player:vlcPath', () => findVLC());
  handle('bridge:open', url => { net.assertHttp(url); return bridge.open(url, net.getUserAgent()); });
  handle('subs:search', req => subtitles.search({ ...req, langs: req.langs || store.settings().subLang || 'tr' }));
  handle('subs:download', fileId => subtitles.download(fileId));
  handle('subs:test', () => subtitles.test());
  handle('subs:openFile', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Altyazı dosyası seç', properties: ['openFile'], filters: [{ name: 'Altyazı', extensions: ['srt', 'vtt', 'ass', 'ssa', 'sub', 'txt'] }] });
    return r.canceled ? null : subtitles.readLocal(r.filePaths[0]);
  });
  handle('subs:readFile', file => subtitles.readLocal(file));
  handle('bridge:status', () => ({ ffmpeg: !!bridge.ffmpegPath() }));
  handle('power:block', on => {
    if (on && blockerId === null) blockerId = powerSaveBlocker.start('prevent-display-sleep');
    if (!on && blockerId !== null) { powerSaveBlocker.stop(blockerId); blockerId = null; }
    return true;
  });

  handle('dialog:openM3U', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'M3U dosyası seç', properties: ['openFile'], filters: [{ name: 'Oynatma listesi', extensions: ['m3u', 'm3u8', 'txt'] }, { name: 'Tümü', extensions: ['*'] }] });
    return r.canceled ? null : r.filePaths[0];
  });
  handle('dialog:openExe', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Oynatıcı seç', properties: ['openFile'], filters: [{ name: 'Uygulama', extensions: IS_MAC ? ['app'] : ['exe'] }] });
    return r.canceled ? null : r.filePaths[0];
  });
  handle('shell:open', url => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); return true; });
  handle('app:info', () => ({ version: app.getVersion(), userData: app.getPath('userData'), electron: process.versions.electron, chrome: process.versions.chrome }));
  handle('app:openLogs', async () => { await shell.openPath(log.dir()); return log.dir(); });
  ipcMain.on('log', (e, lvl, scope, msg, data) => { (log[lvl] || log.info)(scope || 'renderer', String(msg || ''), data); });
  handle('app:clearCache', async () => { await session.defaultSession.clearCache(); store.saveMeta({}); return true; });

  ipcMain.on('win:toggleFullscreen', () => { if (win) win.setFullScreen(!win.isFullScreen()); });
  ipcMain.on('win:setFullscreen', (e, v) => { if (win) win.setFullScreen(!!v); });
  ipcMain.on('win:overlay', (e, opt) => { if (IS_MAC) return; try { win.setTitleBarOverlay(opt); } catch {} });
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  log.init();
  try { store.migrate(); } catch (e) { log.warn('main', 'migration failed', e.message); }
  try { updateLogSecrets(); } catch {}
  log.scrub();
  log.info('main', 'start', { version: app.getVersion(), electron: process.versions.electron });
  setupNetwork();
  registerIpc();
  bridge.start(() => store.settings());
  bridge.onInfo(info => { send('bridge:info', info); if (info.error || info.serverError || info.ffmpegError) log.warn('bridge', 'stream problem', info); else if (info.mode) log.info('bridge', 'stream opened', { mode: info.mode, video: info.video, audio: info.audio }); else if (info.sourceGaps) log.info('bridge', 'source gap', info.lastSourceGap); });
  // macOS: standard app/edit/window menus (Cmd+Q, Cmd+C/V, Cmd+M) without the default "Reload" (Cmd+R refreshes the list instead)
  if (IS_MAC) Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]));
  createWindow();
  setTimeout(autoRefreshTick, 8000);
  setInterval(autoRefreshTick, 15 * 60e3);
});
app.on('window-all-closed', () => app.quit());
