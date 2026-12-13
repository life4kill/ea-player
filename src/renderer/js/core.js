'use strict';
/* App core: state, playlists, content, favorites, history, progress, parental lock */
const ADULT_RE = /(xxx|adult|\+18|18\+|porn|erotik|yeti[sş]kin|for adults|sexy|playboy)/i;

const App = {
  settings: {},
  playlists: [],
  pid: '',
  playlist: null,
  content: null,
  state: { favorites: {}, history: [], progress: {}, hiddenCats: {}, lockedCats: {}, watched: {} },
  unlocked: false,
  views: {},
  current: null,
  catIndex: {},

  async init() {
    [this.settings, this.playlists, this.state] = await Promise.all([api.settings.get(), api.playlists.list(), api.state.get()]);
    this.applyAccent(this.settings.accent);
  },

  applyAccent(c) {
    document.documentElement.style.setProperty('--accent', c || '#7c5cff');
  },

  async saveSettings(partial) {
    this.settings = await api.settings.set(partial);
    return this.settings;
  },

  _saveTimer: 0,
  saveState() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      const { favorites, history, progress, hiddenCats, lockedCats, watched } = this.state;
      api.state.set({ favorites, history, progress, hiddenCats, lockedCats, watched });
    }, 600);
  },

  // ---------------- content
  async loadContent(pid) {
    this.pid = pid;
    this.playlist = this.playlists.find(p => p.id === pid) || null;
    this.content = await api.content.get(pid);
    this.indexContent();
    this.saveSettings({ lastPlaylist: pid });
    return this.content;
  },
  indexContent() {
    const c = this.content;
    this.catIndex = {};
    if (!c) return;
    for (const t of ['live', 'movies', 'series']) {
      const m = {};
      (c[t].cats || []).forEach(cat => { m[cat.id] = cat; });
      this.catIndex[t] = m;
      c[t].byId = new Map(c[t].items.map(i => [i.id, i]));
    }
  },
  catName(type, id) { const c = this.catIndex[type] && this.catIndex[type][id]; return c ? c.name : ''; },

  isXtream() { return this.content && this.content.kind === 'xtream' && this.playlist && this.playlist.type === 'xtream'; },
  xtBase() {
    let s = (this.playlist.server || '').trim();
    if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
    try { const u = new URL(s); return `${u.protocol}//${u.host}`; } catch { return s.replace(/\/+$/, ''); }
  },
  liveUrl(ch, fmt) {
    if (ch.url) return ch.url;
    const p = this.playlist;
    const ext = fmt || (this.settings.liveFormat === 'm3u8' ? 'm3u8' : 'ts');
    return `${this.xtBase()}/live/${encodeURIComponent(p.username)}/${encodeURIComponent(p.password)}/${ch.sid}.${ext}`;
  },
  movieUrl(m) {
    if (m.url) return m.url;
    const p = this.playlist;
    return `${this.xtBase()}/movie/${encodeURIComponent(p.username)}/${encodeURIComponent(p.password)}/${m.sid}.${m.ext || 'mp4'}`;
  },
  episodeUrl(ep) {
    if (ep.url) return ep.url;
    const p = this.playlist;
    return `${this.xtBase()}/series/${encodeURIComponent(p.username)}/${encodeURIComponent(p.password)}/${ep.id}.${ep.ext || 'mp4'}`;
  },
  catchupUrl(ch, prog) {
    if (!this.isXtream()) return '';
    const p = this.playlist;
    const d = new Date(prog.start);
    const pad = n => String(n).padStart(2, '0');
    const start = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}:${pad(d.getHours())}-${pad(d.getMinutes())}`;
    const dur = Math.ceil((prog.stop - prog.start) / 60000);
    return `${this.xtBase()}/timeshift/${encodeURIComponent(p.username)}/${encodeURIComponent(p.password)}/${dur}/${start}/${ch.sid}.ts`;
  },

  // ---------------- keys
  key(type, id) { return `${this.pid}:${type}:${id}`; },
  catKey(type, catId) { return `${this.pid}:${type}:${catId}`; },

  // ---------------- favorites
  isFav(type, id) { return !!this.state.favorites[this.key(type, id)]; },
  toggleFav(type, item) {
    const k = this.key(type, item.id);
    if (this.state.favorites[k]) { delete this.state.favorites[k]; toast('Favorilerden çıkarıldı'); }
    else { this.state.favorites[k] = { pid: this.pid, type, id: item.id, name: item.name, logo: item.logo, at: Date.now() }; toast('Favorilere eklendi', 'ok'); }
    this.saveState();
    return !!this.state.favorites[k];
  },
  favorites(type) {
    const out = [];
    const src = this.content && this.content[type];
    if (!src) return out;
    Object.values(this.state.favorites).filter(f => f.pid === this.pid && f.type === type).sort((a, b) => b.at - a.at)
      .forEach(f => { const it = src.byId.get(f.id); if (it) out.push(it); });
    return out;
  },

  // ---------------- history (recent channels/movies/series)
  pushHistory(type, item) {
    const k = this.key(type, item.id);
    this.state.history = [{ key: k, pid: this.pid, type, id: item.id, name: item.name, logo: item.logo, at: Date.now() },
      ...this.state.history.filter(x => x.key !== k)].slice(0, 120);
    this.saveState();
  },
  recent(type, n = 30) {
    const src = this.content && this.content[type];
    if (!src) return [];
    return this.state.history.filter(x => x.pid === this.pid && x.type === type).map(x => src.byId.get(x.id)).filter(Boolean).slice(0, n);
  },

  // ---------------- watch progress
  getProgress(key) { return this.state.progress[key]; },
  setProgress(key, data) {
    if (!data) { delete this.state.progress[key]; }
    else this.state.progress[key] = { ...(this.state.progress[key] || {}), ...data, at: Date.now() };
    this.saveState();
  },
  continueWatching() {
    return Object.entries(this.state.progress)
      .filter(([k, p]) => p.pid === this.pid && p.dur > 0 && p.pos / p.dur < 0.95 && p.pos > 30)
      .sort((a, b) => b[1].at - a[1].at).slice(0, 20).map(([k, p]) => ({ key: k, ...p }));
  },
  markWatched(epKey, v = true) { if (v) this.state.watched[epKey] = Date.now(); else delete this.state.watched[epKey]; this.saveState(); },

  // ---------------- categories: hidden / locked
  isHidden(type, catId) { return !!this.state.hiddenCats[this.catKey(type, catId)]; },
  setHidden(type, catId, v) { const k = this.catKey(type, catId); if (v) this.state.hiddenCats[k] = true; else delete this.state.hiddenCats[k]; this.saveState(); },
  isLocked(type, catId) {
    const k = this.catKey(type, catId);
    if (k in this.state.lockedCats) return !!this.state.lockedCats[k];
    if (!this.settings.autoLockAdult) return false;
    const name = this.catName(type, catId) || catId;
    return ADULT_RE.test(String(name));
  },
  setLocked(type, catId, v) { this.state.lockedCats[this.catKey(type, catId)] = !!v; this.saveState(); },
  itemLocked(type, item) { return this.settings.pin && !this.unlocked && (this.isLocked(type, item.cat) || ADULT_RE.test(item.name) && this.settings.autoLockAdult); },

  async requirePin(reason = 'Bu içerik ebeveyn kilidi ile korunuyor.') {
    if (!this.settings.pin || this.unlocked) return true;
    return new Promise(res => {
      const body = h(`<div><p style="color:var(--text-2);text-align:center;margin:0">${esc(reason)}</p>
        <div class="pin-input">${'<input maxlength="1" inputmode="numeric" type="password">'.repeat(4)}</div>
        <div class="err hidden" style="text-align:center">PIN hatalı</div></div>`);
      const inputs = $$('input', body);
      let done = false;
      const m = modal({ title: 'PIN Gerekli', body, onClose: () => { if (!done) res(false); } });
      inputs.forEach((inp, i) => {
        inp.addEventListener('input', () => {
          inp.value = inp.value.replace(/\D/g, '');
          if (inp.value && i < 3) inputs[i + 1].focus();
          const v = inputs.map(x => x.value).join('');
          if (v.length === 4) {
            if (v === this.settings.pin) { done = true; this.unlocked = true; m.close(); toast('Kilit bu oturum için açıldı', 'ok'); res(true); }
            else { $('.err', body).classList.remove('hidden'); inputs.forEach(x => x.value = ''); inputs[0].focus(); }
          }
        });
        inp.addEventListener('keydown', e => { if (e.key === 'Backspace' && !inp.value && i > 0) inputs[i - 1].focus(); });
      });
    });
  },

  // visible categories for a type (respects hidden)
  visibleCats(type) {
    if (!this.content) return [];
    return this.content[type].cats.filter(c => !this.isHidden(type, c.id));
  },
  itemsOf(type, catId) {
    if (!this.content) return [];
    const all = this.content[type].items;
    if (catId === '__all') {
      const hidden = new Set(this.content[type].cats.filter(c => this.isHidden(type, c.id)).map(c => c.id));
      const locked = this.settings.pin && !this.unlocked ? new Set(this.content[type].cats.filter(c => this.isLocked(type, c.id)).map(c => c.id)) : null;
      return all.filter(i => !hidden.has(i.cat) && !(locked && locked.has(i.cat)));
    }
    if (catId === '__fav') return this.favorites(type);
    if (catId === '__recent') return this.recent(type, 100);
    return all.filter(i => i.cat === catId);
  },

  copy(text) { navigator.clipboard.writeText(text).then(() => toast('Panoya kopyalandı', 'ok')); },

  openExternal(url, title) {
    return api.player.external({ url, title }).then(() => toast('VLC ile açılıyor…', 'info')).catch(e => toast(e.message, 'err', 6000));
  }
};

window.App = App;
window.ADULT_RE = ADULT_RE;
