'use strict';
window.addEventListener('error', e => { try { api.log('error', 'renderer', e.message || 'error', (e.filename || '').split('/').pop() + ':' + e.lineno + ' ' + (e.error && e.error.stack ? e.error.stack.slice(0, 600) : '')); } catch {} });
window.addEventListener('unhandledrejection', e => { try { api.log('warn', 'renderer', 'unhandled rejection', String(e.reason && (e.reason.stack || e.reason.message) || e.reason).slice(0, 600)); } catch {} });
/* App shell: router, sidebar, titlebar, global events, boot */
const NAV = [
  ['home', 'home', 'Ana Sayfa'], ['live', 'tv', 'Canlı TV'], ['movies', 'film', 'Filmler'], ['series', 'series', 'Diziler'],
  ['favorites', 'heart', 'Favoriler'], ['history', 'history', 'Geçmiş']
];

App.renderChrome = function () {
  const sb = document.getElementById('sidebar');
  const hasContent = !!App.content;
  sb.innerHTML = NAV.map(n => `<button class="nav-btn" data-v="${n[0]}" ${hasContent ? '' : 'disabled style="opacity:.3;pointer-events:none"'}>${icon(n[1])}<span>${n[2]}</span></button>`).join('') +
    `<div class="nav-spacer"></div><button class="nav-btn" data-v="settings">${icon('settings')}<span>Ayarlar</span></button>`;
  $$('.nav-btn', sb).forEach(b => b.onclick = () => App.go(b.dataset.v));
  App.markNav();

  const sw = document.getElementById('pl-switch');
  const p = App.playlist;
  if (!App.playlists.length) { sw.classList.add('hidden'); }
  else {
    sw.classList.remove('hidden');
    sw.innerHTML = `<span class="dot">${esc(initials(p ? p.name : '?'))}</span><span>${esc(p ? p.name : 'Liste seç')}</span>${icon('chevDown')}`;
  }
  sw.onclick = e => {
    const r = sw.getBoundingClientRect();
    menu(r.left, r.bottom + 6, [
      { title: 'Listeler' },
      ...App.playlists.map(pl => ({ label: pl.name, icon: pl.id === App.pid ? 'check' : pl.type === 'xtream' ? 'server' : 'link', on: pl.id === App.pid, onClick: () => App.switchPlaylist(pl.id) })),
      '-',
      { label: 'Şimdi güncelle', icon: 'refresh', onClick: () => App.pid && App.refreshNow(App.pid) },
      { label: 'Yeni liste ekle', icon: 'plus', onClick: () => App.addPlaylistDialog() },
      { label: 'Listeleri yönet', icon: 'settings', onClick: () => App.go('settings', { sec: 'playlists' }) }
    ]);
  };
};

App.markNav = function () {
  $$('#sidebar .nav-btn').forEach(b => b.classList.toggle('active', App.currentName === b.dataset.v));
};

App.go = function (name, params = {}) {
  if (!App.content && !['settings', 'onboarding'].includes(name)) name = 'onboarding';
  const view = App.views[name];
  if (!view) return;
  $$('.sheet-wrap').forEach(s => s.remove());
  if (Player.mode === 'full' && name !== App.currentName) Player.close();
  if (App.current && App.current.unmount) App.current.unmount();
  const root = document.getElementById('view');
  root.innerHTML = '';
  App.current = view;
  App.currentName = name;
  view.mount(root, params);
  App.markNav();
  if (name !== 'search') document.getElementById('global-search').value = '';
};

App.switchPlaylist = async function (pid) {
  if (Player.mode !== 'hidden') Player.close();
  App.playlists = await api.playlists.list();
  const view = document.getElementById('view');
  view.innerHTML = `<div class="empty"><div class="spinner"></div><h3 id="load-msg">Liste yükleniyor…</h3><p>İlk yükleme büyük listelerde biraz sürebilir.</p></div>`;
  try {
    App.views.live.cat = '__all'; App.views.movies.cat = '__all'; App.views.series.cat = '__all';
    await App.loadContent(pid);
    App.renderChrome();
    App.go(App.settings.startView || 'home');
  } catch (e) {
    App.playlist = App.playlists.find(p => p.id === pid) || null;
    App.content = null;
    App.renderChrome();
    view.innerHTML = `<div class="empty">${icon('alert')}<h3>Liste yüklenemedi</h3><p>${esc(e.message)}</p>
      <div style="display:flex;gap:10px;margin-top:8px"><button class="btn primary" id="retry">${icon('refresh')}Tekrar dene</button><button class="btn" id="toset">${icon('settings')}Listeleri yönet</button></div></div>`;
    $('#retry').onclick = () => App.switchPlaylist(pid);
    $('#toset').onclick = () => App.go('settings', { sec: 'playlists' });
  }
};

App.refreshNow = async function (pid) {
  try { await api.playlists.refresh(pid); }
  catch (e) { toast('Güncelleme başarısız: ' + e.message, 'err', 6000); }
};

// ------------------------------------------------------------------ sync status pill
const syncState = {};
function renderSync() {
  const pill = document.getElementById('sync-pill');
  const busy = Object.values(syncState).find(s => s.busy);
  if (busy) {
    pill.classList.remove('hidden'); pill.classList.add('busy');
    pill.innerHTML = `${icon('refresh')}<span>${esc(busy.msg)}</span>`;
  } else {
    pill.classList.remove('busy');
    const p = App.playlist;
    if (p && p.updatedAt) { pill.classList.remove('hidden'); pill.innerHTML = `${icon('check')}<span>Güncel • ${timeAgo(p.updatedAt)}</span>`; pill.title = 'Tıklayarak şimdi güncelleyin'; }
    else pill.classList.add('hidden');
  }
}
document.getElementById('sync-pill').onclick = () => { if (App.pid && !Object.values(syncState).some(s => s.busy)) App.refreshNow(App.pid); };
setInterval(renderSync, 60000);

api.events.onRefresh(async s => {
  syncState[s.pid] = s;
  if (s.pid === App.pid) { const lm = document.getElementById('load-msg'); if (lm && s.busy) lm.textContent = s.msg; }
  if (!s.busy) {
    App.playlists = await api.playlists.list();
    if (s.pid === App.pid) App.playlist = App.playlists.find(p => p.id === s.pid);
    if (s.ok && !s.silent) toast(`Liste güncellendi: ${fmtNum(s.counts.live)} kanal, ${fmtNum(s.counts.movies)} film, ${fmtNum(s.counts.series)} dizi`, 'ok', 4500);
    if (!s.ok && !s.silent) toast(s.msg, 'err', 6000);
  }
  renderSync();
});

api.events.onContentUpdated(async ({ pid }) => {
  if (pid !== App.pid || !App.content) return;
  // reload content silently, keep current view when possible
  try {
    App.content = await api.content.get(pid);
    App.indexContent();
    if (Player.mode === 'full') return;          // don't interrupt playback; next navigation uses fresh data
    const name = App.currentName;
    if (['home', 'movies', 'series', 'favorites', 'history'].includes(name) || (name === 'live' && Player.mode === 'hidden')) App.go(name);
  } catch {}
});

api.events.onEpg(s => {
  if (s.pid !== App.pid) return;
  if (s.busy) { syncState['epg' + s.pid] = { busy: true, msg: 'EPG rehberi indiriliyor…' }; }
  else {
    delete syncState['epg' + s.pid];
    if (s.ok && App.currentName === 'live' && App.views.live.mounted) { App.views.live.epgMap.clear(); App.views.live.list.refresh(); }
  }
  renderSync();
});

// ------------------------------------------------------------------ global search
const gs = document.getElementById('global-search');
gs.addEventListener('input', debounce(() => {
  if (!App.content) return;
  const q = gs.value;
  if (App.currentName !== 'search') { if (q.trim().length < 2) return; App.go('search', { q }); gs.value = q; gs.focus(); }
  else App.views.search.setQuery(q);
}, 220));
gs.addEventListener('keydown', e => { if (e.key === 'Escape') { gs.value = ''; gs.blur(); if (App.currentName === 'search') App.go('home'); } });

document.addEventListener('keydown', e => {
  if (((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K' || e.key === 'f' || e.key === 'F'))) {
    e.preventDefault();
    if (Player.mode === 'full') Player.collapse();
    gs.focus(); gs.select();
  }
  if (e.key === 'F5' || (e.metaKey && (e.key === 'r' || e.key === 'R'))) { e.preventDefault(); if (App.pid) App.refreshNow(App.pid); }
  if (e.key === 'F11') { e.preventDefault(); api.win.toggleFullscreen(); }
});

// drag & drop m3u anywhere
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', async e => {
  e.preventDefault();
  if (e.target.closest && e.target.closest('.drop-zone')) return;
  const f = e.dataTransfer.files && e.dataTransfer.files[0];
  if (!f || !/\.(m3u8?|txt)$/i.test(f.name)) return;
  try {
    const p = await api.playlists.add({ type: 'm3u_file', path: api.filePath(f) });
    toast(`“${p.name}” eklendi`, 'ok');
    await App.switchPlaylist(p.id);
  } catch (err) { toast(err.message, 'err'); }
});

// ------------------------------------------------------------------ boot
(async function boot() {
  document.getElementById('logo-mark').innerHTML = icon('logo');
  document.getElementById('tb-search-ic').outerHTML = icon('search');
  Player.init();
  try { await App.init(); }
  catch (e) { document.getElementById('view').innerHTML = `<div class="empty">${icon('alert')}<h3>Başlatılamadı</h3><p>${esc(e.message)}</p></div>`; return; }
  App.renderChrome();
  if (!App.playlists.length) { App.go('onboarding'); return; }
  const pid = App.playlists.find(p => p.id === App.settings.lastPlaylist) ? App.settings.lastPlaylist : App.playlists[0].id;
  await App.switchPlaylist(pid);
  renderSync();
})();

// macOS: show the Cmd key in the search hint
if (window.api && api.platform === 'darwin') { const k = document.querySelector('.tb-search kbd'); if (k) k.textContent = '⌘ K'; }
