'use strict';
/* Movies & Series grid view (shared) */
function posterCard(type, it, opts = {}) {
  const fav = App.isFav(type, it.id);
  let prog = '';
  if (type === 'movies') {
    const p = App.getProgress(App.key('movies', it.id));
    if (p && p.dur) prog = `<div class="pbar"><i style="width:${Math.min(100, p.pos / p.dur * 100)}%"></i></div>`;
  }
  const rating = it.rating ? `<div class="rate">${icon('star')}${(+it.rating).toFixed(1)}</div>` : '';
  const sub = [it.year, opts.showCat ? App.catName(type, it.cat) : ''].filter(Boolean).join(' • ');
  const el = h(`<div class="poster">
    <div class="art">${it.logo ? imgTag(it.logo) : ''}<div class="ph">${esc(dispName(it.name).replace(/\s*[\(\[](19|20)\d\d[\)\]]\s*$/, ''))}</div>${rating}${fav ? `<div class="fav-mark">${icon('heartFill')}</div>` : ''}<div class="shade"><div class="play-fab">${icon(type === 'series' ? 'list' : 'play')}</div></div>${prog}</div>
    <div class="cap"><div class="t" title="${esc(it.name)}">${esc(it.year ? dispName(it.name).replace(/\s*[\(\[](19|20)\d\d[\)\]]\s*$/, '') : dispName(it.name))}</div><div class="s">${esc(sub) || '&nbsp;'}</div></div></div>`);
  el.onclick = () => App.openDetail(type, it);
  el.oncontextmenu = e => {
    const f = App.isFav(type, it.id);
    menu(e.clientX, e.clientY, [
      { title: it.name },
      { label: 'Detaylar', icon: 'info', onClick: () => App.openDetail(type, it) },
      type === 'movies' ? { label: 'Hemen oynat', icon: 'play', onClick: () => App.playMovie(it) } : null,
      { label: f ? 'Favorilerden çıkar' : 'Favorilere ekle', icon: 'heart', onClick: () => { App.toggleFav(type, it); opts.after && opts.after(); } },
      type === 'movies' ? { label: 'VLC ile aç', icon: 'external', onClick: () => App.openExternal(App.movieUrl(it), it.name) } : null,
      type === 'movies' ? { label: 'Yayın adresini kopyala', icon: 'copy', onClick: () => App.copy(App.movieUrl(it)) } : null
    ]);
  };
  return el;
}
window.posterCard = posterCard;

function makeVodView(type) {
  const TITLE = type === 'movies' ? 'Filmler' : 'Diziler';
  return {
    mounted: false, cat: '__all', q: '', catQ: '', sort: 'default', items: [],

    mount(root, params = {}) {
      this.mounted = true;
      if (params.cat) this.cat = params.cat;
      root.innerHTML = `<div class="split fade-in">
        <aside class="cat-pane">
          <div class="pane-head"><h2>${TITLE}</h2><div class="search-box">${icon('search')}<input class="input" id="vd-catq" placeholder="Kategori ara…"></div></div>
          <div class="cat-list" id="vd-cats"></div>
        </aside>
        <section class="vod-pane">
          <div class="vod-toolbar"><h3 id="vd-title"></h3><span class="count" id="vd-count"></span><span class="grow"></span>
            <div class="search-box">${icon('search')}<input class="input" id="vd-q" placeholder="${type === 'movies' ? 'Film' : 'Dizi'} ara…"></div>
            <select class="select" id="vd-sort">
              <option value="default">Varsayılan sıra</option><option value="added">Son eklenenler</option><option value="rating">Puana göre</option>
              <option value="year">Yıla göre (yeni)</option><option value="az">A → Z</option><option value="za">Z → A</option>
            </select></div>
          <div class="vlist" id="vd-grid"></div>
        </section></div>`;
      this.grid = new VirtualGrid($('#vd-grid', root), { renderCard: it => posterCard(type, it, { showCat: this.cat.startsWith('__'), after: () => this.grid.refresh() }) });
      $('#vd-q', root).value = this.q;
      $('#vd-sort', root).value = this.sort;
      $('#vd-q', root).addEventListener('input', debounce(e => { this.q = e.target.value; this.apply(); }, 160));
      $('#vd-sort', root).onchange = e => { this.sort = e.target.value; this.apply(); };
      $('#vd-catq', root).addEventListener('input', debounce(e => { this.catQ = e.target.value; this.renderCats(); }, 120));
      this.renderCats();
      this.select(this.cat);
    },
    unmount() { this.mounted = false; this.grid && this.grid.destroy(); },
    onFocus() { this.grid && this.grid.refresh(); },

    renderCats() {
      const box = $('#vd-cats');
      if (!box) return;
      const c = App.content[type];
      const q = norm(this.catQ);
      const special = [
        { id: '__all', name: type === 'movies' ? 'Tüm Filmler' : 'Tüm Diziler', count: c.items.length, ic: 'grid' },
        { id: '__fav', name: 'Favoriler', count: App.favorites(type).length, ic: 'heart' },
        { id: '__recent', name: 'Son Açılanlar', count: App.recent(type, 100).length, ic: 'history' }
      ];
      let html = special.map(s => `<div class="cat-item ${this.cat === s.id ? 'active' : ''}" data-id="${s.id}">${icon(s.ic)}<span class="name">${s.name}</span><span class="count">${fmtNum(s.count)}</span></div>`).join('');
      html += `<div class="cat-label">Kategoriler</div>`;
      App.visibleCats(type).filter(x => !q || matchQ(norm(x.name), q)).forEach(cat => {
        const locked = App.settings.pin && App.isLocked(type, cat.id);
        html += `<div class="cat-item ${this.cat === cat.id ? 'active' : ''}" data-id="${esc(cat.id)}">${icon(locked ? 'lock' : type === 'movies' ? 'film' : 'series')}<span class="name">${esc(cat.name)}</span><span class="count">${fmtNum(cat.count)}</span></div>`;
      });
      box.innerHTML = html;
      $$('.cat-item', box).forEach(el => {
        el.onclick = () => this.select(el.dataset.id);
        el.oncontextmenu = e => { if (!el.dataset.id.startsWith('__')) App.catMenu(type, el.dataset.id, e.clientX, e.clientY, () => { this.renderCats(); this.apply(); }); };
      });
    },

    async select(id) {
      if (!id.startsWith('__') && App.settings.pin && App.isLocked(type, id) && !(await App.requirePin())) return;
      this.cat = id;
      $$('#vd-cats .cat-item').forEach(el => el.classList.toggle('active', el.dataset.id === id));
      $('#vd-title').textContent = id === '__all' ? (type === 'movies' ? 'Tüm Filmler' : 'Tüm Diziler') : id === '__fav' ? 'Favoriler' : id === '__recent' ? 'Son Açılanlar' : App.catName(type, id);
      this.apply();
    },

    apply() {
      let items = App.itemsOf(type, this.cat);
      const q = norm(this.q);
      if (q) items = items.filter(i => matchQ(norm(i.name), q));
      const s = this.sort;
      if (s !== 'default') {
        items = [...items];
        if (s === 'added') items.sort((a, b) => (b.added || 0) - (a.added || 0));
        if (s === 'rating') items.sort((a, b) => (b.rating || 0) - (a.rating || 0));
        if (s === 'year') items.sort((a, b) => (b.year || 0) - (a.year || 0));
        if (s === 'az') items.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
        if (s === 'za') items.sort((a, b) => b.name.localeCompare(a.name, 'tr'));
      }
      this.items = items;
      $('#vd-count').textContent = fmtNum(items.length) + (type === 'movies' ? ' film' : ' dizi');
      this.grid.setItems(items);
      $$('#vd-grid > .empty').forEach(e => e.remove());
      if (!items.length) $('#vd-grid').insertAdjacentHTML('beforeend', `<div class="empty" style="position:absolute;inset:0">${icon(type === 'movies' ? 'film' : 'series')}<h3>İçerik bulunamadı</h3><p>${this.cat === '__fav' ? 'Beğendiğiniz içerikleri kalp ikonuyla favorilere ekleyin.' : 'Bu filtreye uyan içerik yok.'}</p></div>`);
    }
  };
}

App.views.movies = makeVodView('movies');
App.views.series = makeVodView('series');
