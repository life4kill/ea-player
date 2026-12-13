'use strict';
/* Ekranlar: Ana sayfa, Canlı TV, Filmler, Diziler, Detay, Arama, Ayarlar, Hesap ekleme. */

const Fav = {
  all() { return DB.get('fav', {}); },
  key(it) { return App.acc.id + ':' + it.kind + ':' + it.id; },
  has(it) { return !!DB.peek('fav', {})[this.key(it)]; },
  toggle(it) {
    const a = this.all(), k = this.key(it);
    if (a[k]) delete a[k];
    else a[k] = { acc: App.acc.id, kind: it.kind, id: it.id, name: it.name, logo: it.logo || '', year: it.year || '', cat: it.cat, num: it.num, ext: it.ext, tmdb: it.tmdb || '', rating: it.rating || 0, at: Date.now() };
    DB.set('fav', a);
    return !!a[k];
  },
  list(kind) { const a = this.all(); return Object.keys(a).map(k => a[k]).filter(x => x.acc === App.acc.id && (!kind || x.kind === kind)).sort((x, y) => y.at - x.at); }
};

/* poster kartı */
function posterCard(it, extra) {
  const e = h('<div class="card f">' + '<div class="poster">' + img(it.logo, it.name, 'pimg') +
    (it.rating ? '<span class="rate">' + icon('star') + it.rating.toFixed(1) + '</span>' : '') +
    (extra && extra.pct ? '<div class="pbar"><i style="width:' + extra.pct + '%"></i></div>' : '') + '</div>' +
    '<div class="cname">' + esc(it.name) + '</div>' + (extra && extra.sub ? '<div class="csub">' + esc(extra.sub) + '</div>' : (it.year ? '<div class="csub">' + it.year + '</div>' : '')) + '</div>');
  return e;
}
function channelRow(it, i) {
  const pl = Player.mini && Player.ctx && Player.ctx.item.id === it.id;
  const e = h('<div class="ch f' + (pl ? ' playing' : '') + '"><span class="num">' + esc(it.num || i + 1) + '</span><span class="clogo">' + img(it.logo, it.name, 'logo') + '</span><span class="cn">' + esc(it.name) + '</span>' + (Fav.has(it) ? icon('heartFill', 'fav') : '') + '<span class="eq"><i></i><i></i><i></i></span></div>');
  e._item = it;
  return e;
}

/* tembel ızgara/liste: binlerce öğeyi parça parça çizer */
function lazyFill(box, items, make, chunk) {
  chunk = chunk || 60;
  let n = 0;
  box.innerHTML = '';
  box._items = items;
  box._more = () => {
    if (n >= items.length) return;
    const frag = document.createDocumentFragment();
    const end = Math.min(items.length, n + chunk);
    for (let i = n; i < end; i++) { const el = make(items[i], i); el._idx = i; frag.appendChild(el); }
    n = end;
    box.appendChild(frag);
  };
  box._more();
}

function loadingBox(text) { return '<div class="state"><div class="spinner"></div><div>' + esc(text || 'Yükleniyor…') + '</div></div>'; }
function emptyBox(text, ic) { return '<div class="state">' + icon(ic || 'info') + '<div>' + esc(text) + '</div></div>'; }

const Screens = {};

/* ================= Ana sayfa (vitrin) =================
   Üstte büyük "vitrin": odaklanan film/dizi/kanalın arka plan görseli, adı, puanı, özeti.
   Altında yatay sıralar. Vitrin arka planı sabit durur, sıralar onun üzerinde kayar. */
const HeroInfo = {
  memo: {},
  async get(it) {
    const k = it.kind + ':' + it.id;
    if (!this.memo[k]) this.memo[k] = (it.kind === 'movies' ? App.src.vodInfo(it) : App.src.seriesInfo(it)).catch(() => ({}));
    return this.memo[k];
  }
};
Screens.home = {
  build() {
    const el = h('<section class="screen home">' +
      '<div class="hbg"><div class="hbg-img"></div><div class="hbg-shade"></div></div>' +
      '<div class="hero">' +
      '  <div class="htop"><div class="brand">' + sigSvg() + '<span>PLAYER</span></div><div class="hacc">' + icon('user') + '<span>' + esc(App.acc.name || '') + '</span></div></div>' +
      '  <div class="hfeat"><div class="hkick"></div><h1 class="htitle"></h1><div class="hmeta"></div><div class="hplot"></div></div>' +
      '</div><div class="hscroll vs" data-pad="40"><div class="hrows"></div></div></section>');
    this.el = el;
    const rows = $('.hrows', el);
    const tiles = h('<div class="tiles" data-list="h"></div>');
    [['live', 'tv', 'Canlı TV', 'Kanallar ve yayın akışı'], ['movies', 'film', 'Filmler', 'Sinema arşivi'], ['series', 'series', 'Diziler', 'Sezonlar ve bölümler'], ['search', 'search', 'Ara', 'Film, dizi, kanal']].forEach(t => {
      const b = h('<div class="tile f t-' + t[0] + '"><div class="tic">' + icon(t[1]) + '</div><div class="ttx"><b>' + t[2] + '</b><small>' + t[3] + '</small></div></div>');
      b._onOk = () => App.go(t[0]);
      b._onFocus = () => { this.hero(null); this.snap(null); };
      tiles.appendChild(b);
    });
    rows.appendChild(tiles);
    this.feat = null;
    const cont = Progress.continueList();
    this.row(rows, 'İzlemeye devam et', cont, p => {
      const c = posterCard({ name: p.name, logo: p.logo }, { pct: p.dur ? Math.round(p.pos / p.dur * 100) : 0, sub: p.ep ? 'S' + p.ep.season + ' B' + p.ep.episode + ' · ' + fmtTime(p.dur - p.pos) + ' kaldı' : fmtTime(p.dur - p.pos) + ' kaldı' });
      c._onOk = () => App.resume(p);
      c._hero = { kind: p.kind, id: p.id, name: p.name, logo: p.logo, year: p.year, kick: 'İzlemeye devam et', pct: p.dur ? p.pos / p.dur : 0, left: fmtTime(p.dur - p.pos) + ' kaldı' };
      return c;
    });
    const chCard = (list) => (it, i) => {
      const c = h('<div class="chcard f"><div class="cl">' + img(it.logo, it.name, 'logo') + '</div><div class="cname">' + esc(it.name) + '</div></div>');
      c._onOk = () => Player.open({ item: it, channels: list, index: i });
      c._hero = Object.assign({ kick: 'Canlı yayın' }, it);
      return c;
    };
    this.row(rows, 'Son izlenen kanallar', History.live(), chCard(History.live()));
    const poster = kick => it => { const c = posterCard(it); c._onOk = () => App.go('detail', { item: it }); c._hero = Object.assign({ kick }, it); return c; };
    this.row(rows, 'Favori filmler', Fav.list('movies'), poster('Favori film'));
    this.row(rows, 'Favori diziler', Fav.list('series'), poster('Favori dizi'));
    this.row(rows, 'Favori kanallar', Fav.list('live'), chCard(Fav.list('live')));
    if (cont.length) this.feat = cont[0];
    this.hero(null);
    this.fresh(rows, poster);
    return el;
  },
  row(box, title, items, make) {
    if (!items.length) return null;
    const r = h('<div class="row"><h3>' + esc(title) + '</h3><div class="rlist hs" data-list="h" data-mem data-pad="120"></div></div>');
    items.forEach((it, i) => { const c = make(it, i); if (c._hero) c._onFocus = () => this.hero(c._hero); $('.rlist', r).appendChild(c); });
    $('.rlist', r)._onFocus = () => this.snap(r);
    box.appendChild(r);
    return r;
  },
  /* odaklanan sıra, kaydırma alanının en üstüne otursun (önceki sıra yarım görünmesin) */
  snap(r) { const sc = $('.hscroll', this.el); if (sc) sc.scrollTop = r ? r.offsetTop - 4 : 0; },
  /* son açılan film/dizi kategorisinden en yeni eklenenler (tek kategori: TV'yi yormaz) */
  async fresh(rows, poster) {
    for (const kind of ['movies', 'series']) {
      try {
        const cats = await App.src.cats(kind);
        if (!cats.length) continue;
        const last = DB.get('lastCat:' + kind, '');
        const cat = cats.find(c => c.id === last) || cats[0];
        let items = await App.src.items(kind, cat.id);
        items = items.slice().sort((a, b) => (b.added || 0) - (a.added || 0)).slice(0, 24);
        if (!this.el.isConnected && App.screenEl() !== this.el) return;
        this.row(rows, (kind === 'movies' ? 'Yeni filmler' : 'Yeni diziler') + ' · ' + cat.name, items, poster(kind === 'movies' ? 'Yeni eklenen film' : 'Yeni eklenen dizi'));
        if (!this.feat && items[0]) { this.feat = Object.assign({ kick: 'Öne çıkan' }, items[0]); this.hero(null); }
      } catch (e) {}
    }
  },
  /* vitrini doldur: h = odaklanan öğe (null → öne çıkan) */
  hero(hh) {
    const it = hh || (this.feat ? Object.assign({ kick: this.feat.kick || 'İzlemeye devam et' }, this.feat) : null);
    clearTimeout(this.heroT);
    const el = this.el; if (!el) return;
    const set = (sel, html) => { $(sel, el).innerHTML = html; };
    if (!it) {
      set('.hkick', 'Hoş geldiniz'); set('.htitle', 'Bu akşam ne izlesek?');
      set('.hmeta', ''); set('.hplot', 'Canlı yayınlar, filmler ve diziler tek yerde. Kumandanın ok tuşlarıyla gezinin, <b>OK</b> ile açın.');
      this.bg(''); return;
    }
    if (this.heroKey === it.kind + ':' + it.id) return;
    this.heroKey = it.kind + ':' + it.id;
    set('.hkick', it.kind === 'live' ? '<span class="live-dot">CANLI</span>' : esc(it.kick || ''));
    set('.htitle', esc(it.name));
    const meta = [];
    if (it.year) meta.push('<span>' + esc(it.year) + '</span>');
    if (it.rating) meta.push('<span class="rt">' + icon('star') + Number(it.rating).toFixed(1) + '</span>');
    if (it.left) meta.push('<span>' + esc(it.left) + '</span>');
    set('.hmeta', meta.join(''));
    set('.hplot', it.pct ? '<div class="hbar"><i style="width:' + Math.round(it.pct * 100) + '%"></i></div>' : '');
    this.bg(it.kind === 'live' ? '' : it.logo, it.kind === 'live' ? it.logo : '');
    const key = this.heroKey;
    this.heroT = setTimeout(async () => {
      try {
        if (it.kind === 'live') {
          const list = await App.src.shortEpg(it, 2);
          const now = list.find(e => e.start <= Date.now() && e.stop > Date.now()) || list[0];
          if (this.heroKey !== key || !now) return;
          const pct = Math.max(0, Math.min(100, Math.round((Date.now() - now.start) / (now.stop - now.start) * 100)));
          set('.hplot', '<div class="hnow"><span>' + fmtClock(now.start) + ' – ' + fmtClock(now.stop) + '</span> ' + esc(now.title) + '</div><div class="hbar"><i style="width:' + pct + '%"></i></div>' + (now.desc ? '<p>' + esc(now.desc) + '</p>' : ''));
          return;
        }
        const info = await HeroInfo.get(it);
        if (this.heroKey !== key) return;
        const m = [];
        const y = it.year || (info.releaseDate || '').slice(0, 4); if (y) m.push('<span>' + esc(y) + '</span>');
        const r = info.rating || it.rating; if (r) m.push('<span class="rt">' + icon('star') + Number(r).toFixed(1) + '</span>');
        if (info.genre) m.push('<span>' + esc(String(info.genre).split(/[,/]/).slice(0, 2).join(' · ')) + '</span>');
        if (it.left) m.push('<span>' + esc(it.left) + '</span>');
        set('.hmeta', m.join(''));
        set('.hplot', (it.pct ? '<div class="hbar"><i style="width:' + Math.round(it.pct * 100) + '%"></i></div>' : '') + (info.plot ? '<p>' + esc(info.plot) + '</p>' : ''));
        if (info.backdrop) this.bg(info.backdrop);
      } catch (e) {}
    }, 350);
  },
  bg(url, logo) {
    const box = $('.hbg', this.el), im0 = $('.hbg-img', this.el);
    box.classList.toggle('logo', !!logo);
    const src = url || logo || '';
    if (box._src === src) return;
    box._src = src;
    if (!src) { im0.classList.remove('on'); return; }
    const im = new Image();
    im.onload = () => { if (box._src !== src) return; im0.style.backgroundImage = 'url("' + src.replace(/"/g, '%22') + '")'; im0.classList.add('on'); };
    im.onerror = () => { if (box._src === src) im0.classList.remove('on'); };
    im0.classList.remove('on');
    im.src = src;
  }
};

/* ================= Kategori + içerik (Canlı / Film / Dizi) ================= */
function browseScreen(kind) {
  return {
    build(params) {
      const title = { live: 'Canlı TV', movies: 'Filmler', series: 'Diziler' }[kind];
      const el = h('<section class="screen browse ' + kind + '">' +
        '<div class="cats"><h2>' + title + '</h2><div class="clist vs" data-list data-mem data-pad="200"></div></div>' +
        '<div class="content"><div class="chead"><h2 class="ctitle"></h2><span class="ccount"></span><span class="chint">' + (kind === 'live' ? '' : 'Sarı tuş: sırala') + '</span></div>' +
        '<div class="cbody vs" data-pad="' + (kind === 'live' ? 200 : 120) + '"></div></div>' +
        (kind === 'live' ? '<div class="epgpane"></div>' : '') + '</section>');
      this.el = el; this.kind = kind;
      this.load(params || {});
      return el;
    },
    async load(params) {
      const clist = $('.clist', this.el);
      clist.innerHTML = loadingBox('Kategoriler alınıyor…');
      let cats;
      try { cats = await App.src.cats(kind); }
      catch (e) { clist.innerHTML = emptyBox('Liste alınamadı: ' + e.message, 'alert'); return; }
      clist.innerHTML = '';
      // kategoriler sola dar bir sütun olarak çekilir, içerik öne çıkar; sola dönünce sütun yine açılır
      clist._onFocus = () => this.el.classList.remove('fc');
      const special = [];
      if (kind === 'live') special.push({ id: '__recent', name: 'Son izlenenler', icon: 'history' });
      special.push({ id: '__fav', name: 'Favoriler', icon: 'heart' });
      special.push({ id: '__all', name: 'Tümü', icon: 'grid' });
      const all = special.concat(cats);
      const hidden = DB.get('hiddenCats', {});
      all.filter(c => !hidden[App.acc.id + ':' + kind + ':' + c.id]).forEach(c => {
        const b = h('<div class="cat f">' + (c.icon ? icon(c.icon) : '') + '<span>' + esc(c.icon ? c.name : catName(c.name)) + '</span></div>');
        b._cat = c;
        b._onFocus = () => { clearTimeout(this.catT); this.catT = setTimeout(() => this.showCat(c), this.cur ? 450 : 0); };
        b._onOk = () => { clearTimeout(this.catT); this.showCat(c, true); };
        b._onKey = k => { if (k === KEY.YELLOW && !c.icon) { this.hideCat(c, b); return true; } return false; };
        clist.appendChild(b);
      });
      const last = DB.get('lastCat:' + kind, null);
      const start = Array.from(clist.children).find(b => b._cat && b._cat.id === (params.cat || last)) ||
        Array.from(clist.children).find(b => b._cat && !b._cat.icon) || clist.firstElementChild;
      clist._last = start;
      start.classList.add('selected');
      if (App.screenEl() === this.el) Nav.focus(start); else Nav.reveal(start);
      this.showCat(start._cat);
    },
    async hideCat(c, b) {
      if (!(await confirmBox('“' + c.name + '” kategorisi gizlensin mi?', 'Gizlenen kategoriler Ayarlar › Gizli kategoriler bölümünden geri açılır.', 'Gizle'))) return;
      const hid = DB.get('hiddenCats', {}); hid[App.acc.id + ':' + kind + ':' + c.id] = c.name; DB.set('hiddenCats', hid);
      const n = b.nextElementSibling || b.previousElementSibling; b.remove(); if (n) Nav.focus(n);
    },
    async showCat(c, jump) {
      if (this.cur === c && this.items) { if (jump) this.focusContent(); return; }
      this.cur = c;
      DB.set('lastCat:' + kind, c.id);
      $$('.cat.selected', this.el).forEach(x => x.classList.remove('selected'));
      const btn = Array.from($('.clist', this.el).children).find(b => b._cat === c);
      if (btn) btn.classList.add('selected');
      $('.ctitle', this.el).textContent = c.icon ? c.name : catName(c.name);
      $('.ccount', this.el).textContent = '';
      const body = $('.cbody', this.el);
      body.innerHTML = loadingBox(c.id === '__all' ? 'Tüm liste indiriliyor, bu biraz sürebilir…' : 'Yükleniyor…');
      this.items = null;
      let items;
      try {
        if (c.id === '__fav') items = Fav.list(kind);
        else if (c.id === '__recent') items = History.live();
        else items = await App.src.items(kind, c.id === '__all' ? null : c.id);
      } catch (e) { if (this.cur === c) body.innerHTML = emptyBox('Yüklenemedi: ' + e.message, 'alert'); return; }
      if (this.cur !== c) return;
      items = this.sorted(items);
      this.items = items;
      $('.ccount', this.el).textContent = fmtNum(items.length) + (kind === 'live' ? ' kanal' : kind === 'movies' ? ' film' : ' dizi');
      if (!items.length) { body.innerHTML = emptyBox(c.id === '__fav' ? 'Henüz favori yok. Bir içerikte ♥ düğmesine basın.' : 'Bu kategori boş'); return; }
      const box = h(kind === 'live' ? '<div class="chlist" data-list></div>' : '<div class="grid" data-grid="5"></div>');
      body.innerHTML = ''; body.scrollTop = 0; body.appendChild(box);
      box._onFocus = () => this.el.classList.add('fc');
      if (kind === 'live') {
        lazyFill(box, items, (it, i) => {
          const r = channelRow(it, i);
          // küçük pencere açıkken: başka kanal → küçük pencerede aç, aynı kanal → tam ekran
          r._onOk = () => Player.mini ? Player.miniPlay(it, items, i) : Player.open({ item: it, channels: items, index: i });
          r._onFocus = () => this.epgFor(it);
          r._onKey = k => { if (k === KEY.YELLOW || k === KEY.BLUE) { const on = Fav.toggle(it); toast(on ? 'Favorilere eklendi' : 'Favorilerden çıkarıldı', 'ok', 1500); r.replaceWith(Object.assign(channelRow(it, i), { _onOk: r._onOk, _onFocus: r._onFocus, _onKey: r._onKey })); return true; } return false; };
          return r;
        }, 80);
      } else {
        lazyFill(box, items, it => { const card = posterCard(it); card._onOk = () => App.go('detail', { item: it }); return card; }, 48);
      }
      if (jump) this.focusContent();
    },
    sorted(items) {
      const s = DB.get('sort:' + kind, '');
      if (!s || kind === 'live') return items;
      const a = items.slice();
      if (s === 'name') a.sort((x, y) => x.name.localeCompare(y.name, 'tr'));
      else if (s === 'year') a.sort((x, y) => (y.year || 0) - (x.year || 0));
      else if (s === 'rating') a.sort((x, y) => (y.rating || 0) - (x.rating || 0));
      else if (s === 'added') a.sort((x, y) => (y.added || 0) - (x.added || 0));
      return a;
    },
    focusContent() { const f = $('.cbody .f', this.el); if (f) Nav.focus(f); },
    focusPlaying(it) {
      const r = $$('.cbody .ch', this.el).find(x => x._item && x._item.id === it.id);
      if (r) Nav.focus(r);
    },
    async onKey(k) {
      if (k === KEY.YELLOW && kind !== 'live' && !(Nav.cur && Nav.cur.classList.contains('cat'))) {
        const cur = DB.get('sort:' + kind, '');
        const v = await choose('Sıralama', [['', 'Sunucu sırası'], ['added', 'Son eklenen'], ['year', 'Yıl (yeni → eski)'], ['rating', 'Puan'], ['name', 'İsim (A → Z)']].map(x => ({ label: x[1], value: x[0], selected: cur === x[0] })));
        if (v !== undefined) { DB.set('sort:' + kind, v); const c = this.cur; this.cur = null; this.showCat(c, true); }
        return true;
      }
      return false;
    },
    epgFor(it) {
      const pane = $('.epgpane', this.el); if (!pane) return;
      clearTimeout(this.epgT);
      pane.innerHTML = '<div class="ep-logo">' + img(it.logo, it.name, 'logo') + '</div><div class="ep-name">' + esc(it.name) + '</div><div class="ep-list"></div>' +
        '<div class="ep-keys"><span class="k ok">OK</span> İzle <span class="k yellow"></span> Favori</div>';
      this.epgT = setTimeout(async () => {
        try {
          const list = await App.src.shortEpg(it, 4);
          if (!pane.isConnected || $('.ep-name', pane).textContent !== it.name) return;
          $('.ep-list', pane).innerHTML = list.length ? list.slice(0, 4).map((e, i) => {
            const now = e.start <= Date.now() && e.stop > Date.now();
            const pct = now ? Math.round((Date.now() - e.start) / (e.stop - e.start) * 100) : 0;
            return '<div class="ep' + (now ? ' now' : '') + '"><div class="t">' + fmtClock(e.start) + ' – ' + fmtClock(e.stop) + (now ? ' · ŞİMDİ' : '') + '</div><div class="n">' + esc(e.title) + '</div>' +
              (now ? '<div class="bar"><i style="width:' + pct + '%"></i></div>' + (e.desc ? '<div class="d">' + esc(e.desc.slice(0, 180)) + '</div>' : '') : '') + '</div>';
          }).join('') : '<div class="muted">Yayın akışı bilgisi yok</div>';
        } catch (e) {}
      }, 450);
    }
  };
}
Screens.live = browseScreen('live');
Screens.movies = browseScreen('movies');
Screens.series = browseScreen('series');

/* ================= Detay (film / dizi) ================= */
Screens.detail = {
  build(params) {
    const it = params.item;
    this.it = it;
    const el = h('<section class="screen detail d-' + it.kind + '"><div class="backdrop"></div><div class="shade"></div>' +
      '<div class="dbody"><div class="dinfo"><div class="dposter">' + img(it.logo, it.name, 'pimg') + '</div><div class="dtext">' +
      '<h1>' + esc(it.name) + '</h1><div class="meta"></div><div class="plot muted">Bilgiler yükleniyor…</div><div class="people"></div>' +
      '<div class="actions" data-list="h"></div></div></div>' +
      (it.kind === 'movies' ? '<div class="similar"><h3>Benzer filmler</h3><div class="srow hs" data-list="h" data-mem></div></div>' : '') + '</div>' +
      (it.kind === 'series' ? '<div class="seasons hs" data-list="h" data-mem></div><div class="episodes hs" data-list="h" data-mem data-pad="300"></div>' : '') + '</section>');
    this.el = el;
    this.renderMeta({});
    this.renderActions(null);
    this.load(it);
    if (it.kind === 'movies') this.similar(it);
    return el;
  },
  // aynı kategoriden filmler: aşağı inince sayfa yukarı kayar
  async similar(it) {
    const el = this.el, row = $('.srow', el);
    $('.actions', el)._onFocus = () => el.classList.remove('sim');
    row._onFocus = () => el.classList.add('sim');
    let list = [];
    try { list = it.cat ? await App.src.items('movies', it.cat) : []; } catch (e) {}
    list = list.filter(x => x.id !== it.id);
    const yr = +it.year || 0;
    if (yr) list = list.map((x, i) => [x, Math.abs((+x.year || yr - 8) - yr) + i / 1e4]).sort((a, b) => a[1] - b[1]).map(a => a[0]);
    list = list.slice(0, 24);
    if (!list.length) { $('.similar', el).remove(); return; }
    list.forEach(x => { const c = posterCard(x); c._onOk = () => App.go('detail', { item: x }); row.appendChild(c); });
  },
  renderMeta(info) {
    const it = this.it;
    const bits = [];
    const year = it.year || (info.releaseDate || '').slice(0, 4);
    if (year) bits.push(esc(year));
    const rating = info.rating || it.rating;
    if (rating) bits.push(icon('star') + Number(rating).toFixed(1));
    if (info.duration) bits.push(esc(String(info.duration).replace(/^00:/, '').replace(/:\d\d$/, '').replace(':', ' sa ') + (String(info.duration).length > 5 ? ' dk' : '')));
    if (info.genre) bits.push(esc(info.genre));
    $('.meta', this.el).innerHTML = bits.map(b => '<span>' + b + '</span>').join('');
    if (info.plot !== undefined) { const p = $('.plot', this.el); p.textContent = info.plot || ''; p.classList.remove('muted'); }
    const ppl = [];
    if (info.director) ppl.push('<b>Yönetmen:</b> ' + esc(info.director));
    if (info.cast) ppl.push('<b>Oyuncular:</b> ' + esc(String(info.cast).split(',').slice(0, 5).join(',')));
    $('.people', this.el).innerHTML = ppl.join('<br>');
    if (info.backdrop || info.poster) {
      const bd = $('.backdrop', this.el);
      const im = new Image(); im.onload = () => { bd.style.backgroundImage = 'url("' + (info.backdrop || info.poster).replace(/"/g, '%22') + '")'; bd.classList.add('on'); };
      im.src = info.backdrop || info.poster;
    }
  },
  renderActions(info) {
    const it = this.it, box = $('.actions', this.el);
    box.innerHTML = '';
    const add = (ic, label, fn, cls) => { const b = h('<div class="btn f ' + (cls || '') + '"' + (cls === 'primary' ? ' data-autofocus' : '') + '>' + icon(ic) + '<span>' + esc(label) + '</span></div>'); b._onOk = fn; box.appendChild(b); return b; };
    if (it.kind === 'movies') {
      const p = Progress.get(App.acc.id + ':movies:' + it.id);
      if (p && !p.done && p.pos > 30) {
        add('play', 'Devam et · ' + fmtTime(p.pos), () => this.playMovie(p.pos), 'primary');
        add('rewind', 'Baştan başla', () => this.playMovie(0));
      } else add('play', 'Oynat', () => this.playMovie(0), 'primary');
    } else if (info && info.episodes && info.episodes.length) {
      const next = this.nextToWatch(info.episodes);
      add('play', (next.pos ? 'Devam et · ' : 'Oynat · ') + 'S' + next.ep.season + ' B' + next.ep.episode, () => this.playEp(next.ep, next.pos), 'primary');
    }
    const fb = add(Fav.has(it) ? 'heartFill' : 'heart', Fav.has(it) ? 'Favorilerde' : 'Favorilere ekle', () => {
      const on = Fav.toggle(it);
      fb.innerHTML = icon(on ? 'heartFill' : 'heart') + '<span>' + (on ? 'Favorilerde' : 'Favorilere ekle') + '</span>';
    });
    if (App.screenEl() === this.el && (!Nav.cur || !Nav.cur.isConnected || box.contains(Nav.cur) || !this.el.contains(Nav.cur))) Nav.focus(box.firstElementChild);
  },
  async load(it) {
    let info = {};
    try { info = it.kind === 'movies' ? await App.src.vodInfo(it) : await App.src.seriesInfo(it); }
    catch (e) { $('.plot', this.el).textContent = 'Ayrıntılar alınamadı (' + e.message + ')'; }
    if (!this.el.isConnected && App.screenEl() !== this.el) { /* ekran kapandı */ }
    this.info = info;
    if (info.ext && it.kind === 'movies') it.ext = info.ext;
    this.renderMeta(info);
    this.renderActions(info);
    if (it.kind === 'series') this.renderSeasons(info.episodes || []);
  },
  nextToWatch(eps) {
    let best = null;
    eps.forEach(ep => { const p = Progress.get(App.acc.id + ':series:' + this.it.id + ':' + ep.id); if (p && (!best || p.at > best.p.at)) best = { ep, p }; });
    if (!best) return { ep: eps[0], pos: 0 };
    if (!best.p.done && best.p.pos > 30) return { ep: best.ep, pos: best.p.pos };
    const i = eps.indexOf(best.ep);
    return { ep: eps[i + 1] || best.ep, pos: 0 };
  },
  renderSeasons(eps) {
    const seasons = Array.from(new Set(eps.map(e => e.season))).sort((a, b) => a - b);
    const sb = $('.seasons', this.el);
    sb.innerHTML = '';
    if (!eps.length) { sb.innerHTML = '<div class="muted">Bölüm bulunamadı</div>'; return; }
    const cur = this.nextToWatch(eps).ep.season;
    seasons.forEach(s => {
      const b = h('<div class="stab f">' + s + '. Sezon</div>');
      b._onFocus = () => this.showSeason(eps, s, b);
      b._onOk = () => { const e = $('.episodes .f', this.el); if (e) Nav.focus(e); };
      sb.appendChild(b);
      if (s === cur) { sb._last = b; this.showSeason(eps, s, b); }
    });
  },
  showSeason(eps, s, btn) {
    if (this.season === s) return;
    this.season = s;
    $$('.stab', this.el).forEach(x => x.classList.toggle('selected', x === btn));
    const box = $('.episodes', this.el);
    box.innerHTML = ''; box.scrollLeft = 0; box._last = null;
    const list = eps.filter(e => e.season === s);
    const want = this.nextToWatch(eps).ep;
    list.forEach(ep => {
      const p = Progress.get(App.acc.id + ':series:' + this.it.id + ':' + ep.id);
      const pct = p ? (p.done ? 100 : Math.round(p.pos / (p.dur || 1) * 100)) : 0;
      const c = h('<div class="epcard f"><div class="eimg">' + img(ep.image || this.it.logo, ep.name, 'eimg2') + (pct ? '<div class="pbar"><i style="width:' + pct + '%"></i></div>' : '') +
        '<span class="eno">' + ep.episode + '</span></div><div class="ename">' + esc(ep.name.replace(/^.*?S\d+\s*E\d+\s*[-:]?\s*/i, '') || 'Bölüm ' + ep.episode) + '</div>' +
        '<div class="esub">' + (ep.duration ? esc(ep.duration.replace(/^00:/, '')) : '') + (p && p.done ? ' · izlendi' : '') + '</div></div>');
      c._onOk = () => this.playEp(ep, p && !p.done && p.pos > 30 ? p.pos : 0);
      box.appendChild(c);
      if (ep === want) box._last = c;
    });
  },
  async playMovie(at) { Player.open({ item: this.it, info: this.info, startAt: at }); },
  playEp(ep, at) { Player.open({ item: this.it, info: this.info, ep, episodes: (this.info && this.info.episodes) || [], startAt: at || 0 }); },
  onShow() { if (this.info) { this.renderActions(this.info); if (this.it.kind === 'series') { const s = this.season; this.season = null; const btn = $$('.stab', this.el).find(b => b.textContent === s + '. Sezon'); this.showSeason(this.info.episodes || [], s, btn); } } }
};

/* ================= Arama ================= */
Screens.search = {
  build() {
    const el = h('<section class="screen search"><div class="sbar"><div class="sfield">' + icon('search') + '<input class="f sin" type="text" placeholder="Film, dizi veya kanal adı yazın" autocomplete="off"></div></div>' +
      '<div class="sres vs" data-pad="120"><div class="state muted">' + icon('search') + '<div>OK tuşuna basıp aramak istediğiniz adı yazın.</div></div></div></section>');
    this.el = el;
    const inp = $('.sin', el);
    inp.setAttribute('data-autofocus', '');
    const run = debounce(() => this.run(inp.value), 500);
    inp.addEventListener('input', run);
    inp._onDone = v => this.run(v);
    return el;
  },
  async run(q) {
    q = norm(q);
    const res = $('.sres', this.el);
    if (q.length < 2) return;
    this.q = q;
    res.innerHTML = loadingBox('Aranıyor… (ilk aramada tüm liste indirilir)');
    const out = {};
    for (const kind of ['movies', 'series', 'live']) {
      try {
        const all = await App.src.items(kind, null);
        if (this.q !== q) return;
        if (!all._n) all.forEach(x => { x._n = norm(x.name); }), all._n = 1;
        out[kind] = all.filter(x => matchQ(x._n, q)).slice(0, 60);
      } catch (e) { out[kind] = []; }
    }
    if (this.q !== q) return;
    res.innerHTML = '';
    const sec = (title, items, make, grid) => {
      if (!items.length) return;
      const s = h('<div class="ssec"><h3>' + esc(title) + ' <span>' + items.length + '</span></h3><div class="' + (grid ? 'grid' : 'chlist two') + '" ' + (grid ? 'data-grid="6"' : 'data-grid="2"') + '></div></div>');
      items.forEach((it, i) => $('[data-grid]', s).appendChild(make(it, i)));
      res.appendChild(s);
    };
    sec('Filmler', out.movies, it => { const c = posterCard(it); c._onOk = () => App.go('detail', { item: it }); return c; }, true);
    sec('Diziler', out.series, it => { const c = posterCard(it); c._onOk = () => App.go('detail', { item: it }); return c; }, true);
    sec('Kanallar', out.live, (it, i) => { const r = channelRow(it, i); r._onOk = () => Player.open({ item: it, channels: out.live, index: i }); return r; }, false);
    if (!res.children.length) res.innerHTML = emptyBox('“' + q + '” için sonuç bulunamadı');
  }
};

/* ================= Ayarlar ================= */
Screens.settings = {
  build() {
    const el = h('<section class="screen settings"><h2>Ayarlar</h2><div class="slist vs" data-list data-pad="160"></div></section>');
    this.el = el;
    this.fill();
    return el;
  },
  fill() {
    const box = $('.slist', this.el), s = App.settings;
    const keep = Nav.cur && box.contains(Nav.cur) ? Array.from(box.children).indexOf(Nav.cur) : -1;
    box.innerHTML = '';
    const head = t => box.appendChild(h('<div class="shead">' + esc(t) + '</div>'));
    const row = (label, value, fn, ic) => { const r = h('<div class="srow f">' + (ic ? icon(ic) : '') + '<span class="l">' + esc(label) + '</span><span class="v">' + esc(value) + '</span>' + icon('chevRight', 'go') + '</div>'); r._onOk = fn; box.appendChild(r); return r; };
    const pick = (label, key, opts, after) => {
      const cur = opts.find(o => o[0] === s[key]) || opts[0];
      row(label, cur[1], async () => {
        const v = await choose(label, opts.map(o => ({ label: o[1], value: o[0], selected: o[0] === s[key], hint: o[2] || '' })));
        if (v !== undefined) { App.setSetting(key, v); if (after) after(v); this.fill(); }
      });
    };
    const onoff = (label, key, after) => pick(label, key, [[true, 'Açık'], [false, 'Kapalı']], after);
    const text = (label, key, secret, ph) => {
      const r = h('<div class="srow f input">' + '<span class="l">' + esc(label) + '</span><input type="' + (secret ? 'password' : 'text') + '" placeholder="' + esc(ph || '') + '" autocomplete="off"></div>');
      const inp = $('input', r); inp.value = s[key] || '';
      r._onOk = () => inp.focus();
      inp._onDone = v => { App.setSetting(key, v.trim()); if (key.indexOf('os') === 0) { OS.token = null; OS.searchCache = {}; } toast('Kaydedildi', 'ok', 1200); };
      inp.addEventListener('blur', () => { if ((s[key] || '') !== inp.value.trim()) inp._onDone(inp.value); });
      box.appendChild(r);
    };

    head('Hesap');
    const acc = App.acc;
    row(acc.name || 'Hesap', acc.type === 'm3u' ? 'M3U listesi' : 'Xtream · ' + (acc.username || ''), () => this.accountMenu(), 'user');
    if (App.accounts.length > 1) row('Hesap değiştir', App.accounts.length + ' hesap', () => this.switchAcc(), 'refresh');
    row('Yeni hesap ekle', '', () => App.go('onboard', { add: true }), 'plus');

    head('Altyazı ve ses');
    pick('Ses dili', 'audioLang', [['orig', 'Orijinal dil', 'önerilen'], ['tr', 'Türkçe dublaj'], ['en', 'İngilizce'], ['', 'Yayının varsayılanı']]);
    onoff('Türkçe altyazıyı otomatik bul ve aç', 'subAuto');
    onoff('Türkçe dublajda altyazıyı açma', 'subSkipDubbed');
    pick('Altyazı boyutu', 'subSize', [['s', 'Küçük'], ['m', 'Orta'], ['l', 'Büyük'], ['xl', 'Çok büyük']], () => SubView.applyStyle());
    pick('Altyazı görünümü', 'subStyle', [['netflix', 'Netflix (gölgeli beyaz)'], ['outline', 'Kenarlıklı'], ['box', 'Siyah kutu'], ['yellow', 'Sarı']], () => SubView.applyStyle());
    onoff('[MÜZİK] gibi notları gizle', 'subHideHI', () => SubView.reprepare());
    text('OpenSubtitles API anahtarı', 'osApiKey', false, 'opensubtitles.com › API consumers');
    text('OpenSubtitles kullanıcı adı', 'osUser', false, 'isteğe bağlı');
    text('OpenSubtitles şifresi', 'osPass', true, 'isteğe bağlı');

    head('Oynatma');
    pick('Görüntü oranı', 'aspect', [['', 'Orijinal (siyah bant)', 'önerilen'], ['full', 'Ekranı doldur (gerer)'], ['auto', 'Otomatik']]);
    pick('Canlı yayın biçimi', 'liveFormat', [['m3u8', 'HLS (m3u8)', 'önerilen'], ['ts', 'MPEG-TS']]);
    onoff('Sonraki bölüme otomatik geç', 'autoNext');

    head('Diğer');
    const hid = DB.get('hiddenCats', {});
    const hidKeys = Object.keys(hid).filter(k => k.indexOf(App.acc.id + ':') === 0);
    if (hidKeys.length) row('Gizli kategoriler', hidKeys.length + ' kategori', async () => {
      const v = await choose('Geri açılacak kategoriyi seçin', hidKeys.map(k => ({ label: hid[k], value: k, hint: { live: 'Canlı', movies: 'Film', series: 'Dizi' }[k.split(':')[1]] })));
      if (v) { delete hid[v]; DB.set('hiddenCats', hid); this.fill(); }
    }, 'eyeOff');
    row('Listeyi yenile', 'kategori ve içerikleri yeniden indir', () => { App.useAccount(App.acc, true); toast('Liste yenileniyor', 'ok'); }, 'refresh');
    row('İzleme geçmişini temizle', '', async () => { if (await confirmBox('İzleme geçmişi silinsin mi?', 'Kaldığınız yerler ve son izlenen kanallar silinir.', 'Sil')) { DB.del('prog'); DB.del('recentLive'); toast('Temizlendi', 'ok'); } }, 'trash');
    row('Sürüm', 'EA Player TV ' + App.version, () => {}, 'info');
    const rows = Array.from(box.children);
    if (keep >= 0 && rows[keep] && rows[keep].classList.contains('f')) Nav.focus(rows[keep]);
  },
  async accountMenu() {
    const v = await choose(App.acc.name || 'Hesap', [{ label: 'Hesap durumunu göster', value: 'info', icon: 'info' }, { label: 'Hesabı düzenle', value: 'edit', icon: 'edit' }, { label: 'Hesabı sil', value: 'del', icon: 'trash' }]);
    if (v === 'info') {
      try {
        const a = await App.src.auth();
        const exp = a.expDate ? new Date(a.expDate).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }) : 'sınırsız';
        await choose('Hesap durumu', [{ label: 'Durum: ' + (a.status === 'Active' ? 'Aktif' : a.status || '?'), value: 1 }, { label: 'Bitiş tarihi: ' + exp, value: 1 },
          { label: 'Bağlantı: ' + (a.activeCons != null ? a.activeCons : '?') + ' / ' + (a.maxCons || '?') + ' kullanımda', value: 1 }]);
      } catch (e) { toast(e.message, 'err'); }
    } else if (v === 'edit') App.go('onboard', { edit: App.acc });
    else if (v === 'del') {
      if (!(await confirmBox('“' + (App.acc.name || 'Hesap') + '” silinsin mi?', 'Bu TV’den kaldırılır.', 'Sil'))) return;
      App.accounts = App.accounts.filter(a => a.id !== App.acc.id); DB.set('accounts', App.accounts); DB.del('pendingAcc');
      if (App.accounts.length) App.useAccount(App.accounts[0]); else { App.acc = null; App.go('onboard', { root: true }); }
    }
  },
  async switchAcc() {
    const v = await choose('Hesap seçin', App.accounts.map(a => ({ label: a.name || a.username || 'Hesap', value: a.id, selected: a.id === App.acc.id })));
    if (v && v !== App.acc.id) App.useAccount(App.accounts.find(a => a.id === v));
  },
  onShow() { this.fill(); }
};

/* ================= Hesap ekleme ================= */
Screens.onboard = {
  build(params) {
    params = params || {};
    const e = params.edit || {};
    this.params = params;
    this.type = e.type || 'xtream';
    const el = h('<section class="screen onboard"><div class="obox">' +
      '<div class="brand big">' + sigSvg() + '<span>PLAYER</span></div>' +
      '<h2>' + (params.askPass ? 'Hoş geldiniz!' : params.edit ? 'Hesabı düzenle' : 'IPTV hesabınızı ekleyin') + '</h2>' +
      '<p class="muted">' + (params.askPass ? 'Hesabınız Mac’ten aktarıldı. Güvenlik için şifre aktarılmadı: <b>Şifre</b> kutusuna gelip <b>OK</b>’a basın, IPTV şifrenizi yazın, sonra <b>Bağlan</b>’a basın.'
        : 'Bilgileri IPTV sağlayıcınız verir. Kutuya gelip <b>OK</b>’a basınca ekran klavyesi açılır.') + '</p>' +
      '<div class="types" data-list="h"><div class="tbtn f" data-t="xtream">Xtream Codes</div><div class="tbtn f" data-t="m3u">M3U bağlantısı</div></div>' +
      '<div class="fields" data-list></div><div class="err"></div>' +
      '<div class="obtns" data-list="h"><div class="btn f primary go">' + icon('check') + '<span>Bağlan</span></div>' + (params.root ? '' : '<div class="btn f cancel">' + icon('x') + '<span>Vazgeç</span></div>') + '</div>' +
      '</div></section>');
    this.el = el;
    this.vals = { name: e.name || '', server: e.server || '', username: e.username || '', password: e.password || '', url: e.url || '' };
    $$('.tbtn', el).forEach(b => { b._onOk = () => { this.type = b.dataset.t; this.renderFields(); }; });
    $('.go', el)._onOk = () => this.submit();
    if ($('.cancel', el)) $('.cancel', el)._onOk = () => App.back();
    this.renderFields();
    return el;
  },
  renderFields() {
    $$('.tbtn', this.el).forEach(b => b.classList.toggle('selected', b.dataset.t === this.type));
    const f = $('.fields', this.el); f.innerHTML = '';
    const defs = this.type === 'm3u'
      ? [['name', 'Hesap adı (isteğe bağlı)', 'text'], ['url', 'M3U bağlantısı (http://…)', 'url']]
      : [['name', 'Hesap adı (isteğe bağlı)', 'text'], ['server', 'Sunucu adresi (http://alanadi:port)', 'url'], ['username', 'Kullanıcı adı', 'text'], ['password', 'Şifre', 'password']];
    defs.forEach(d => {
      const inp = h('<input class="f" type="' + d[2] + '" placeholder="' + esc(d[1]) + '" autocomplete="off" autocapitalize="off" spellcheck="false">');
      inp.value = this.vals[d[0]] || '';
      inp.addEventListener('input', () => { this.vals[d[0]] = inp.value.trim(); });
      inp._onDone = v => { this.vals[d[0]] = v.trim(); const n = inp.nextElementSibling || $('.go', this.el); Nav.focus(n); };
      if (this.params.askPass && d[0] === 'password') inp.setAttribute('data-autofocus', '');
      f.appendChild(inp);
    });
  },
  async submit() {
    const v = this.vals, err = $('.err', this.el);
    err.textContent = '';
    let acc;
    if (this.type === 'm3u') {
      if (!/^https?:\/\//i.test(v.url)) { err.textContent = 'Geçerli bir M3U bağlantısı girin (http:// ile başlamalı).'; return; }
      const x = detectXtream(v.url);
      acc = x ? Object.assign({ type: 'xtream' }, x) : { type: 'm3u', url: v.url };
    } else {
      if (!v.server || !v.username || !v.password) { err.textContent = 'Sunucu adresi, kullanıcı adı ve şifre gerekli.'; return; }
      acc = { type: 'xtream', server: normServer(v.server), username: v.username, password: v.password };
    }
    acc.name = v.name || (acc.type === 'xtream' ? acc.username : 'M3U listesi');
    acc.id = (this.params.edit && this.params.edit.id) || ('a' + Date.now().toString(36));
    const go = $('.go', this.el);
    go.classList.add('busy'); go.innerHTML = '<div class="spinner sm"></div><span>Bağlanıyor…</span>';
    try { await makeSource(acc).auth(); }
    catch (e) { err.textContent = e.message; go.classList.remove('busy'); go.innerHTML = icon('check') + '<span>Bağlan</span>'; return; }
    App.accounts = App.accounts.filter(a => a.id !== acc.id).concat([acc]);
    DB.set('accounts', App.accounts);
    DB.del('pendingAcc');
    toast('Hesap eklendi', 'ok');
    App.useAccount(acc);
  }
};
