'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const call = async (ch, ...args) => {
  const r = await ipcRenderer.invoke(ch, ...args);
  if (!r.ok) throw new Error(r.error);
  return r.data;
};
const on = ch => cb => { const f = (e, d) => cb(d); ipcRenderer.on(ch, f); return () => ipcRenderer.removeListener(ch, f); };

// mark the page with the operating system so CSS / shortcuts can adapt (e.g. macOS traffic lights, Cmd key)
window.addEventListener('DOMContentLoaded', () => { document.documentElement.classList.add('os-' + process.platform); });

contextBridge.exposeInMainWorld('api', {
  platform: process.platform,
  settings: { get: () => call('settings:get'), set: s => call('settings:set', s) },
  playlists: {
    list: () => call('playlists:list'), add: p => call('playlists:add', p), update: p => call('playlists:update', p),
    remove: id => call('playlists:remove', id), refresh: id => call('playlists:refresh', id), account: id => call('playlists:account', id)
  },
  content: { get: pid => call('content:get', pid) },
  xtream: {
    vodInfo: (pid, id) => call('xtream:vodInfo', pid, id), seriesInfo: (pid, id) => call('xtream:seriesInfo', pid, id),
    shortEpg: (pid, id) => call('xtream:shortEpg', pid, id)
  },
  epg: {
    nowMany: (pid, chans) => call('epg:nowMany', pid, chans), schedule: (pid, epgId, name) => call('epg:schedule', pid, epgId, name),
    refresh: pid => call('epg:refresh', pid), info: pid => call('epg:info', pid)
  },
  meta: { lookup: req => call('meta:lookup', req), test: s => call('meta:test', s) },
  state: { get: () => call('state:get'), set: s => call('state:set', s) },
  player: { external: o => call('player:external', o), vlcPath: () => call('player:vlcPath'), powerBlock: on => call('power:block', on) },
  subs: {
    search: req => call('subs:search', req), download: id => call('subs:download', id), test: () => call('subs:test'),
    openFile: () => call('subs:openFile'), readFile: f => call('subs:readFile', f)
  },
  bridge: { open: url => call('bridge:open', url), status: () => call('bridge:status') },
  dialog: { openM3U: () => call('dialog:openM3U'), openExe: () => call('dialog:openExe') },
  shell: { open: url => call('shell:open', url) },
  app: { info: () => call('app:info'), clearCache: () => call('app:clearCache') },
  win: {
    toggleFullscreen: () => ipcRenderer.send('win:toggleFullscreen'),
    setFullscreen: v => ipcRenderer.send('win:setFullscreen', v),
    overlay: o => ipcRenderer.send('win:overlay', o)
  },
  filePath: file => webUtils.getPathForFile(file),
  log: (lvl, scope, msg, data) => { try { ipcRenderer.send('log', lvl, scope, msg, data); } catch {} },
  openLogs: () => call('app:openLogs'),
  events: {
    onRefresh: on('refresh:status'), onContentUpdated: on('content:updated'), onEpg: on('epg:status'), onFullscreen: on('win:fullscreen'), onBridge: on('bridge:info')
  }
});
