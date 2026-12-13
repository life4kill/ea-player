'use strict';
/* Live TV view */
const nnCache = new Map();   // channel id -> {at, data}

App.getNowNext = async function (ch) {
  const c = nnCache.get(ch.id);
  if (c && Date.now() - c.at < 90000 && (!c.data || !c.data.now || c.data.now.stop > Date.now())) return c.data;
  let data = null;
  try { const r = await api.epg.nowMany(App.pid, [{ id: ch.id, epgId: ch.epgId, name: ch.epgName || ch.name }]); data = r[ch.id] || null; } catch {}
  if (!data && App.isXtream()) {
    try {
      const list = await api.xtream.shortEpg(App.pid, ch.sid);
      const t = Date.now();
      const i = list.findIndex(p => p.stop > t);
      if (i >= 0) data = { now: list[i].start <= t ? list[i] : null, next: list[i].start <= t ? list[i + 1] || null : list[i] };
    } catch {}
  }
  nnCache.set(ch.id, { at: Date.now(), data });
  return data;
};

App.playChannel = async function (ch, list, opts = {}) {
  if (App.itemLocked('live', ch) && !(await App.requirePin())) return;
  const lv0 = App.views.live;
  // Same channel already loaded and healthy (e.g. click then double-click): only change the view, never open a second connection.
  if (Player.src && Player.src.kind === 'live' && Player.src.item && Player.src.item.id === ch.id && !Player.serverError && $('.p-msg', Player.el).classList.contains('hidden')) {
    if (list) Player.src.list = list;
    if (opts.mode === 'full' && Player.mode !== 'full') { if (lv0.mounted) Player.slot = lv0.slot; Player.expand(); }
    else if (opts.mode === 'docked' && Player.mode === 'hidden' && lv0.mounted) Player.dock(lv0.slot);
    return;
  }
  const alt = App.isXtream() ? App.liveUrl(ch, App.settings.liveFormat === 'm3u8' ? 'ts' : 'm3u8') : '';
  const src = {
    kind: 'live', url: App.liveUrl(ch), altUrl: alt, title: ch.name, subtitle: App.catName('live', ch.cat),
    logo: ch.logo, item: ch, list: list || [ch], favType: 'live'
  };
  App.pushHistory('live', ch);
  const lv = App.views.live;
  let mode = opts.mode;
  if (!mode) mode = lv.mounted ? 'docked' : 'full';
  if (mode === 'docked' && lv.mounted) Player.open(src, { mode: 'docked', slot: lv.slot });
  else {
    if (lv.mounted) Player.slot = lv.slot;
    Player.open(src, { mode: 'full' });
  }
  if (lv.mounted) lv.onChannelPlaying(ch);
};

App.views.live = {
  mounted: false, cat: '__all', items: [], sel: -1, q: '', catQ: '', sort: 'num', epgMap: new Map(),

  mount(root, params = {}) {
    this.mounted = true;
    if (params.cat) this.cat = params.cat;
    root.innerHTML = `<div class="split fade-in">
      <aside class="cat-pane">
        <div class="pane-head"><h2>Canlı TV</h2><div class="search-box">${icon('search')}<input class="input" id="lv-catq" placeholder="Kategori ara…"></div></div>
        <div class="cat-list" id="lv-cats"></div>
      </aside>
      <section class="ch-pane">
        <div class="ch-head">
          <div class="ch-head-row"><h3 id="lv-title"></h3><span class="count" id="lv-count"></span>
            <button class="icon-btn" id="lv-sort" title="Sıralama">${icon('list')}</button></div>
          <div class="search-box">${icon('search')}<input class="input" id="lv-q" placeholder="Bu listede kanal ara…"></div>
        </div>
        <div class="vlist" id="lv-list" tabindex="0"></div>
      </section>
      <section class="preview-pane">
        <div class="preview-slot" id="lv-slot"><div class="preview-empty"><div>${icon('tv')}<div>Önizlemek için bir kanal seçin</div><div style="font-size:12px;margin-top:6px">Çift tık veya <kbd>Enter</kbd> ile tam ekran</div></div></div></div>
        <div class="now-card hidden" id="lv-now"></div>
        <div class="sched" id="lv-sched"><div class="sched-head">${icon('calendar')}Yayın Akışı</div><div class="empty" style="padding:30px"><p>Kanal seçildiğinde program rehberi burada görünür.</p></div></div>
      </section></div>`;
    this.slot = $('#lv-slot', root);
    this.list = new VirtualList($('#lv-list', root), { rowHeight: 66, render: i => this.renderRow(i) });
    this.list.onRange = debounce((s, e) => this.loadEpgRange(s, e), 250);
    $('#lv-q', root).value = this.q;
    $('#lv-q', root).addEventListener('input', debounce(e => { this.q = e.target.value; this.applyFilter(); }, 140));
    $('#lv-catq', root).addEventListener('input', debounce(e => { this.catQ = e.target.value; this.renderCats(); }, 120));
    $('#lv-sort', root).onclick = e => {
      const r = e.currentTarget.getBoundingClientRect();
      menu(r.left, r.bottom + 4, [{ title: 'Sırala' },
        { label: 'Kanal numarası', on: this.sort === 'num', onClick: () => { this.sort = 'num'; this.applyFilter(); } },
        { label: 'A → Z', on: this.sort === 'az', onClick: () => { this.sort = 'az'; this.applyFilter(); } },
        { label: 'Z → A', on: this.sort === 'za', onClick: () => { this.sort = 'za'; this.applyFilter(); } }]);
    };
    this.keyHandler = e => this.onKey(e);
    document.addEventListener('keydown', this.keyHandler);
    this.renderCats();
    this.selectCat(this.cat, true);
    if (params.play) setTimeout(() => App.playChannel(params.play, this.items.includes(params.play) ? this.items : [params.play]), 50);
    else if (Player.src && Player.src.kind === 'live' && Player.mode === 'full') { /* keep full player */ }
  },

  unmount() {
    this.mounted = false;
    document.removeEventListener('keydown', this.keyHandler);
    if (Player.mode === 'docked') Player.close();
    if (Player.slot === this.slot) Player.slot = null;
    this.list && this.list.destroy();
  },

  onPlayerClosed() {
    if (!this.mounted) return;
    this.list.refresh();
  },

  renderCats() {
    const box = $('#lv-cats');
    if (!box) return;
    const c = App.content.live;
    const q = norm(this.catQ);
    const favCount = App.favorites('live').length, recCount = App.recent('live', 100).length;
    const special = [
      { id: '__all', name: 'Tüm Kanallar', count: c.items.length, ic: 'grid' },
      { id: '__fav', name: 'Favoriler', count: favCount, ic: 'heart' },
      { id: '__recent', name: 'Son İzlenenler', count: recCount, ic: 'history' }
    ];
    let html = special.map(s => `<div class="cat-item ${this.cat === s.id ? 'active' : ''}" data-id="${s.id}">${icon(s.ic)}<span class="name">${s.name}</span><span class="count">${fmtNum(s.count)}</span></div>`).join('');
    html += `<div class="cat-label">Kategoriler</div>`;
    App.visibleCats('live').filter(x => !q || matchQ(norm(x.name), q)).forEach(cat => {
      const locked = App.settings.pin && App.isLocked('live', cat.id);
      html += `<div class="cat-item ${this.cat === cat.id ? 'active' : ''}" data-id="${esc(cat.id)}">${icon(locked ? 'lock' : 'tv')}<span class="name">${esc(cat.name)}</span><span class="count">${fmtNum(cat.count)}</span></div>`;
    });
    box.innerHTML = html;
    $$('.cat-item', box).forEach(el => {
      el.onclick = () => this.selectCat(el.dataset.id);
      el.oncontextmenu = e => {
        const id = el.dataset.id;
        if (id.startsWith('__')) return;
        App.catMenu('live', id, e.clientX, e.clientY, () => { this.renderCats(); this.applyFilter(); });
      };
    });
  },

  async selectCat(id, initial) {
    if (!id.startsWith('__') && App.settings.pin && App.isLocked('live', id) && !(await App.requirePin())) return;
    this.cat = id;
    $$('#lv-cats .cat-item').forEach(el => el.classList.toggle('active', el.dataset.id === id));
    const name = id === '__all' ? 'Tüm Kanallar' : id === '__fav' ? 'Favoriler' : id === '__recent' ? 'Son İzlenenler' : App.catName('live', id);
    $('#lv-title').textContent = name;
    this.applyFilter(initial);
  },

  applyFilter(initial) {
    let items = App.itemsOf('live', this.cat);
    const q = norm(this.q);
    if (q) items = items.filter(i => matchQ(norm(i.name), q));
    if (this.cat !== '__recent' && this.cat !== '__fav') {
      if (this.sort === 'az') items = [...items].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
      else if (this.sort === 'za') items = [...items].sort((a, b) => b.name.localeCompare(a.name, 'tr'));
    }
    this.items = items;
    $('#lv-count').textContent = fmtNum(items.length) + ' kanal';
    this.sel = -1;
    if (Player.src && Player.src.kind === 'live') this.sel = items.findIndex(i => i.id === Player.src.item.id);
    this.list.setCount(items.length);
    if (this.sel >= 0) this.list.scrollToIndex(this.sel);
    if (!items.length) $('#lv-list').insertAdjacentHTML('beforeend', `<div class="empty" style="position:absolute;inset:0">${icon('tv')}<h3>Kanal yok</h3><p>${this.cat === '__fav' ? 'Kanalların yanındaki kalp ikonuna tıklayarak favori ekleyin.' : 'Bu filtreye uyan kanal bulunamadı.'}</p></div>`);
    else $$('#lv-list > .empty').forEach(e => e.remove());
  },

  renderRow(i) {
    const ch = this.items[i];
    const playing = Player.src && Player.src.kind === 'live' && Player.src.item.id === ch.id;
    const nn = this.epgMap.get(ch.id);
    let epgHtml = '';
    if (nn && nn.now) {
      const p = Math.min(100, Math.max(0, (Date.now() - nn.now.start) / (nn.now.stop - nn.now.start) * 100));
      epgHtml = `<div class="ch-epg">${esc(nn.now.title)}</div><div class="ch-prog"><i style="width:${p}%"></i></div>`;
    } else if (this.cat === '__all' || this.cat.startsWith('__')) epgHtml = `<div class="ch-epg">${esc(App.catName('live', ch.cat))}</div>`;
    const fav = App.isFav('live', ch.id);
    const row = h(`<div><div class="ch-row ${i === this.sel ? 'active' : ''} ${playing ? 'playing' : ''}">
      <div class="ch-num">${ch.num || ''}</div>${logoBox(ch)}
      <div class="ch-info"><div class="ch-name">${esc(ch.name)}</div>${epgHtml}</div>
      <button class="icon-btn fav ${fav ? 'on' : ''}" title="Favori">${icon(fav ? 'heartFill' : 'heart')}</button></div></div>`);
    const r = row.firstElementChild;
    r.onclick = e => {
      if (e.target.closest('.fav')) { App.toggleFav('live', ch); this.list.rerender(i); if (this.cat === '__fav') this.applyFilter(); this.renderCats(); return; }
      this.setSel(i); App.playChannel(ch, this.items, { mode: 'docked' });
    };
    r.ondblclick = e => { if (e.target.closest('.fav')) return; App.playChannel(ch, this.items, { mode: 'full' }); };
    r.oncontextmenu = e => App.channelMenu(ch, e.clientX, e.clientY, this.items, () => { this.list.rerender(i); this.renderCats(); });
    return row;
  },

  setSel(i) {
    const old = this.sel;
    this.sel = i;
    if (old >= 0) this.list.rerender(old);
    if (i >= 0) { this.list.rerender(i); this.list.scrollToIndex(i, false); }
  },

  async loadEpgRange(s, e) {
    if (!this.mounted) return;
    const chans = this.items.slice(s, e).filter(c => !this.epgMap.has(c.id) || (this.epgMap.get(c.id) && this.epgMap.get(c.id).now && this.epgMap.get(c.id).now.stop < Date.now()));
    if (!chans.length) return;
    try {
      const res = await api.epg.nowMany(App.pid, chans.map(c => ({ id: c.id, epgId: c.epgId, name: c.epgName || c.name })));
      let changed = false;
      chans.forEach(c => { if (res[c.id]) { this.epgMap.set(c.id, res[c.id]); changed = true; } else this.epgMap.set(c.id, null); });
      if (changed && this.mounted) this.list.visibleRange().forEach(i => this.list.rerender(i));
    } catch {}
  },

  onChannelPlaying(ch) {
    const i = this.items.findIndex(x => x.id === ch.id);
    const old = this.sel;
    this.sel = i;
    this.list.visibleRange().forEach(k => this.list.rerender(k));
    if (i >= 0 && i !== old) this.list.scrollToIndex(i, false);
    this.renderNow(ch);
    this.renderSchedule(ch);
  },

  async renderNow(ch) {
    const box = $('#lv-now');
    if (!box) return;
    box.classList.remove('hidden');
    const fav = App.isFav('live', ch.id);
    box.innerHTML = `${logoBox(ch)}<div class="now-meta"><div class="t">${esc(ch.name)}</div><div class="s">${esc(App.catName('live', ch.cat))}</div></div>
      <div class="now-actions"><button class="icon-btn fav ${fav ? 'on' : ''}" data-a="fav" title="Favori">${icon(fav ? 'heartFill' : 'heart')}</button>
      <button class="icon-btn" data-a="vlc" title="VLC ile aç">${icon('external')}</button>
      <button class="btn sm primary" data-a="full">${icon('maximize')}Tam ekran</button></div>`;
    box.onclick = e => {
      const a = e.target.closest('[data-a]');
      if (!a) return;
      if (a.dataset.a === 'fav') { App.toggleFav('live', ch); this.renderNow(ch); this.list.visibleRange().forEach(k => this.list.rerender(k)); Player.updateFav(); }
      if (a.dataset.a === 'vlc') App.openExternal(App.liveUrl(ch), ch.name);
      if (a.dataset.a === 'full') Player.expand();
    };
    const nn = await App.getNowNext(ch);
    if (nn && nn.now && Player.src && Player.src.item.id === ch.id) {
      $('.now-meta .s', box).textContent = `${fmtClock(nn.now.start)} – ${fmtClock(nn.now.stop)}  ${nn.now.title}`;
    }
  },

  async renderSchedule(ch) {
    const box = $('#lv-sched');
    if (!box) return;
    box.innerHTML = `<div class="sched-head">${icon('calendar')}Yayın Akışı<span class="grow"></span>${ch.archive ? '<span class="chip accent">' + icon('history') + 'Geri izleme ' + (ch.archiveDays || '') + ' gün</span>' : ''}</div><div style="padding:30px;display:grid;place-items:center"><div class="spinner"></div></div>`;
    let list = [];
    try { list = await api.epg.schedule(App.pid, ch.epgId, ch.epgName || ch.name); } catch {}
    if (!list.length && App.isXtream()) { try { list = await api.xtream.shortEpg(App.pid, ch.sid); } catch {} }
    if (!Player.src || Player.src.item.id !== ch.id) return;
    const body = box.lastElementChild;
    if (!list.length) { body.outerHTML = `<div class="empty" style="padding:30px;height:auto">${icon('calendar')}<p>Bu kanal için program bilgisi bulunamadı.</p></div>`; return; }
    const t = Date.now();
    let lastDay = '';
    let html = '';
    list.forEach((p, idx) => {
      const day = fmtDay(p.start);
      if (day !== lastDay) { html += `<div class="cat-label" style="padding:10px 16px 4px">${esc(day)}</div>`; lastDay = day; }
      const state = p.stop < t ? 'past' : p.start <= t ? 'now' : '';
      const canCatch = state === 'past' && ch.archive && App.isXtream();
      html += `<div class="prog ${state}" data-i="${idx}"><div class="tm">${fmtClock(p.start)} – ${fmtClock(p.stop)}</div>
        <div><div class="ti">${esc(p.title)}</div>${p.desc ? `<div class="de">${esc(p.desc)}</div>` : ''}</div>
        <div>${canCatch ? `<button class="icon-btn" data-catch="${idx}" title="Geriden izle">${icon('play')}</button>` : state === 'now' ? '<span class="badge-live">CANLI</span>' : ''}</div></div>`;
    });
    body.outerHTML = `<div>${html}</div>`;
    const now = $('.prog.now', box);
    if (now) box.scrollTop = now.offsetTop - $('.sched-head', box).offsetHeight;
    $$('[data-catch]', box).forEach(b => b.onclick = () => {
      const p = list[+b.dataset.catch];
      Player.open({ kind: 'catchup', url: App.catchupUrl(ch, p), title: `${ch.name} • ${p.title}`, subtitle: `${fmtDay(p.start)} ${fmtClock(p.start)} (geri izleme)`, logo: ch.logo, item: ch, favType: 'live' }, { mode: 'full' });
    });
    $$('.prog .de', box).forEach(d => d.parentElement.parentElement.addEventListener('click', () => { d.style.webkitLineClamp = d.style.webkitLineClamp ? '' : 'unset'; }));
  },

  onKey(e) {
    if (!this.mounted || Player.mode === 'full') return;
    const t = e.target;
    if (document.querySelector('.modal-wrap,.sheet-wrap')) return;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA');
    if (typing && !['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return;
    if (typing && t.id !== 'lv-q') return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = Math.max(0, Math.min(this.items.length - 1, this.sel + (e.key === 'ArrowDown' ? 1 : -1)));
      this.setSel(n);
    } else if (e.key === 'Enter' && this.sel >= 0) {
      e.preventDefault();
      const ch = this.items[this.sel];
      if (Player.src && Player.src.item && Player.src.item.id === ch.id && Player.mode === 'docked') Player.expand();
      else App.playChannel(ch, this.items, { mode: 'docked' });
    }
  }
};

// ---- shared context menus
App.catMenu = function (type, catId, x, y, after) {
  const locked = App.isLocked(type, catId);
  menu(x, y, [
    { title: App.catName(type, catId) },
    { label: 'Kategoriyi gizle', icon: 'eyeOff', onClick: () => { App.setHidden(type, catId, true); toast('Kategori gizlendi. Ayarlar > Ebeveyn kontrolü bölümünden geri açabilirsiniz.'); after && after(); } },
    { label: locked ? 'Kilidi kaldır' : 'Ebeveyn kilidi ekle', icon: locked ? 'unlock' : 'lock', onClick: async () => {
      if (!App.settings.pin) { toast('Önce Ayarlar > Ebeveyn kontrolü bölümünden bir PIN belirleyin', 'err'); return; }
      if (locked && !(await App.requirePin())) return;
      App.setLocked(type, catId, !locked); after && after();
    } }
  ]);
};

App.channelMenu = function (ch, x, y, list, after) {
  const fav = App.isFav('live', ch.id);
  menu(x, y, [
    { title: ch.name },
    { label: 'Tam ekran oynat', icon: 'maximize', onClick: () => App.playChannel(ch, list, { mode: 'full' }) },
    { label: fav ? 'Favorilerden çıkar' : 'Favorilere ekle', icon: 'heart', onClick: () => { App.toggleFav('live', ch); after && after(); } },
    { label: 'VLC ile aç', icon: 'external', onClick: () => App.openExternal(App.liveUrl(ch), ch.name) },
    '-',
    { label: 'Yayın adresini kopyala', icon: 'copy', onClick: () => App.copy(App.liveUrl(ch)) }
  ]);
};
