'use strict';
/* Home / dashboard */
const heroCache = new Map();

App.views.home = {
  mount(root) {
    this.root = root;
    const c = App.content;
    root.innerHTML = `<div class="view-scroll fade-in" id="home-scroll"><div id="home-hero"></div><div class="stats" id="home-stats"></div><div id="home-shelves"></div><div style="height:40px"></div></div>`;
    this.renderStats();
    this.renderShelves();
    this.setupHero();
  },
  unmount() { clearInterval(this.heroTimer); },
  onFocus() { this.renderShelves(); },

  renderStats() {
    const c = App.content, p = App.playlist || {};
    const acc = p.account;
    let accHtml;
    if (acc && acc.expDate) {
      const days = Math.ceil((acc.expDate - Date.now()) / 86400e3);
      accHtml = `<div class="stat" data-go="settings"><div class="ic" style="${days < 7 ? 'background:rgba(248,113,113,.14);color:var(--bad)' : ''}">${icon('user')}</div><div><div class="v">${days > 0 ? days + ' gün' : 'Süresi doldu'}</div><div class="l">Abonelik • ${fmtDate(acc.expDate)}${acc.maxCons ? ` • ${acc.activeCons}/${acc.maxCons} bağlantı` : ''}</div></div></div>`;
    } else {
      accHtml = `<div class="stat" data-go="settings"><div class="ic">${icon('refresh')}</div><div><div class="v">${p.updatedAt ? timeAgo(p.updatedAt) : '—'}</div><div class="l">Son güncelleme • her ${App.settings.refreshHours} saatte otomatik</div></div></div>`;
    }
    $('#home-stats').innerHTML = `
      <div class="stat" data-go="live"><div class="ic">${icon('tv')}</div><div><div class="v">${fmtNum(c.live.items.length)}</div><div class="l">Canlı kanal • ${fmtNum(c.live.cats.length)} kategori</div></div></div>
      <div class="stat" data-go="movies"><div class="ic">${icon('film')}</div><div><div class="v">${fmtNum(c.movies.items.length)}</div><div class="l">Film • ${fmtNum(c.movies.cats.length)} kategori</div></div></div>
      <div class="stat" data-go="series"><div class="ic">${icon('series')}</div><div><div class="v">${fmtNum(c.series.items.length)}</div><div class="l">Dizi • ${fmtNum(c.series.cats.length)} kategori</div></div></div>${accHtml}`;
    $$('#home-stats [data-go]').forEach(el => el.onclick = () => App.go(el.dataset.go));
  },

  heroItems() {
    const c = App.content;
    const notLocked = i => !App.itemLocked('movies', i) && !App.isHidden('movies', i.cat);
    let items = c.movies.items.filter(i => i.logo && notLocked(i));
    if (items.some(i => i.added)) items = [...items].sort((a, b) => (b.added || 0) - (a.added || 0));
    else items = items.slice(-60).reverse();
    const pick = items.slice(0, 40).filter(i => i.rating >= 5 || !i.rating).slice(0, 6);
    if (pick.length) return pick.map(i => ({ type: 'movies', item: i }));
    const s = c.series.items.filter(i => i.logo).slice(0, 6);
    return s.map(i => ({ type: 'series', item: i }));
  },

  setupHero() {
    const box = $('#home-hero');
    this.hero = this.heroItems();
    if (!this.hero.length) { box.innerHTML = ''; return; }
    this.heroIdx = 0;
    this.renderHero();
    clearInterval(this.heroTimer);
    this.heroTimer = setInterval(() => { if (document.hidden || Player.mode === 'full') return; this.heroIdx = (this.heroIdx + 1) % this.hero.length; this.renderHero(); }, 9000);
  },

  async renderHero() {
    const box = $('#home-hero');
    if (!box) return;
    const { type, item } = this.hero[this.heroIdx];
    const info = heroCache.get(item.id) || {};
    const bg = info.backdrop || item.backdrop || item.logo;
    box.innerHTML = `<div class="hero">
      <div class="hero-bg ${info.backdrop || item.backdrop ? '' : 'blur'}" style="background-image:url('${esc(bg)}')"></div>
      <div class="hero-poster">${imgTag(item.logo)}</div>
      <div class="hero-content">
        <div class="kicker">${icon('sparkles').replace('<svg', '<svg style="width:13px;height:13px"')}${type === 'movies' ? 'Yeni eklenen film' : 'Öne çıkan dizi'}</div>
        <h1 title="${esc(item.name)}">${esc(info.title || dispName(item.name).replace(/\s*[\(\[](19|20)\d\d[\)\]]\s*$/, ''))}</h1>
        <div class="meta">${item.year ? `<span class="chip">${item.year}</span>` : ''}${item.rating ? `<span class="chip imdb">${icon('star')}${(+item.rating).toFixed(1)}</span>` : ''}<span class="chip accent">${esc(App.catName(type, item.cat))}</span>${info.genre ? `<span class="chip">${esc(info.genre)}</span>` : ''}</div>
        <p>${esc(info.plot || item.plot || '')}</p>
        <div class="acts"><button class="btn lg primary" data-a="play">${icon('play')}${type === 'movies' ? 'Hemen İzle' : 'Bölümler'}</button><button class="btn lg" data-a="info">${icon('info')}Detaylar</button></div>
      </div>
      <div class="hero-dots">${this.hero.map((_, i) => `<i class="${i === this.heroIdx ? 'on' : ''}" data-i="${i}"></i>`).join('')}</div></div>`;
    $('[data-a=play]', box).onclick = () => type === 'movies' ? App.playMovie(item) : App.openDetail(type, item);
    $('[data-a=info]', box).onclick = () => App.openDetail(type, item);
    $$('.hero-dots i', box).forEach(d => d.onclick = () => { this.heroIdx = +d.dataset.i; this.renderHero(); });
    if (!heroCache.has(item.id) && App.isXtream()) {
      heroCache.set(item.id, {});
      try {
        const x = type === 'movies' ? await api.xtream.vodInfo(App.pid, item.sid) : await api.xtream.seriesInfo(App.pid, item.sid);
        let backdrop = x.backdrop, plot = x.plot, title = '';
        if (App.settings.tmdbKey) {
          const m = await api.meta.lookup({ type: type === 'movies' ? 'movie' : 'series', title: item.name, year: item.year, tmdbId: x.tmdbId }).catch(() => null);
          if (m && m.tmdb) { backdrop = m.tmdb.backdrop || backdrop; plot = m.tmdb.overview || plot; title = m.tmdb.title; }
        }
        heroCache.set(item.id, { backdrop, plot, genre: (x.genre || '').split(',')[0], title });
        if (this.hero[this.heroIdx].item === item) this.renderHero();
      } catch {}
    }
  },

  renderShelves() {
    const box = $('#home-shelves');
    if (!box) return;
    box.innerHTML = '';
    const c = App.content;
    const shelf = (title, items, render, go) => {
      if (!items.length) return;
      const el = h(`<section class="shelf"><div class="shelf-head"><h2>${esc(title)}</h2>${go ? `<span class="more">Tümü${icon('chevRight')}</span>` : ''}</div><div class="shelf-wrap"><button class="shelf-nav l off">${icon('chevLeft')}</button><div class="shelf-track"></div><button class="shelf-nav r">${icon('chevRight')}</button></div></section>`);
      const tr = $('.shelf-track', el);
      items.forEach(i => tr.appendChild(render(i)));
      if (go) $('.more', el).onclick = go;
      const [bl, br] = $$('.shelf-nav', el);
      const upd = () => { bl.classList.toggle('off', tr.scrollLeft < 10); br.classList.toggle('off', tr.scrollLeft + tr.clientWidth >= tr.scrollWidth - 10); };
      bl.onclick = () => { tr.scrollLeft -= tr.clientWidth * 0.85; };
      br.onclick = () => { tr.scrollLeft += tr.clientWidth * 0.85; };
      tr.addEventListener('scroll', upd, { passive: true });
      tr.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && tr.scrollWidth > tr.clientWidth) { const before = tr.scrollLeft; tr.style.scrollBehavior = 'auto'; tr.scrollLeft += e.deltaY; tr.style.scrollBehavior = ''; if (tr.scrollLeft !== before) e.preventDefault(); } }, { passive: false });
      requestAnimationFrame(upd);
      box.appendChild(el);
    };

    // continue watching
    const cont = App.continueWatching();
    shelf('İzlemeye Devam Et', cont, p => {
      const sub = p.type === 'episode' ? `S${p.season} B${p.episode} • ${fmtTime(p.dur - p.pos)} kaldı` : `${fmtTime(p.dur - p.pos)} kaldı`;
      const el = h(`<div class="wide wide-card"><div class="art"><div class="bgblur" style="background-image:url('${esc(p.image || p.logo || '')}')"></div>
        <div class="fg">${p.logo ? imgTag(p.logo) : ''}</div><div class="info"><div class="t">${esc(p.name)}</div><div class="s">${esc(sub)}</div></div>
        <div class="pbar"><i style="width:${Math.min(100, p.pos / p.dur * 100)}%"></i></div></div></div>`);
      el.onclick = () => App.resumeEntry(p);
      el.oncontextmenu = e => menu(e.clientX, e.clientY, [{ label: 'Listeden kaldır', icon: 'x', onClick: () => { App.setProgress(p.key, null); this.renderShelves(); } }]);
      return el;
    });

    const chTile = ch => {
      const el = h(`<div class="ch-tile">${logoBox(ch)}<div class="t">${esc(ch.name)}</div><div class="s">${esc(App.catName('live', ch.cat))}</div></div>`);
      el.onclick = () => App.playChannel(ch, App.favorites('live').includes(ch) ? App.favorites('live') : App.itemsOf('live', ch.cat), { mode: 'full' });
      el.oncontextmenu = e => App.channelMenu(ch, e.clientX, e.clientY, null, () => this.renderShelves());
      return el;
    };
    shelf('Favori Kanallar', App.favorites('live').slice(0, 30), chTile, () => App.go('live', { cat: '__fav' }));
    shelf('Son İzlenen Kanallar', App.recent('live', 20), chTile, () => App.go('live', { cat: '__recent' }));

    const latest = (type) => {
      let items = c[type].items.filter(i => !App.itemLocked(type, i) && !App.isHidden(type, i.cat));
      if (items.some(i => i.added)) items = [...items].sort((a, b) => (b.added || 0) - (a.added || 0)).slice(0, 24);
      else items = items.slice(-24).reverse();
      return items;
    };
    shelf('Favori Filmler', App.favorites('movies').slice(0, 30), i => posterCard('movies', i), () => App.go('movies', { cat: '__fav' }));
    shelf('Favori Diziler', App.favorites('series').slice(0, 30), i => posterCard('series', i), () => App.go('series', { cat: '__fav' }));
    shelf('Son Eklenen Filmler', latest('movies'), i => posterCard('movies', i), () => { App.views.movies.sort = 'added'; App.go('movies', { cat: '__all' }); });
    shelf('Son Eklenen Diziler', latest('series'), i => posterCard('series', i), () => { App.views.series.sort = 'added'; App.go('series', { cat: '__all' }); });
    const top = c.movies.items.filter(i => i.rating >= 7.5 && !App.itemLocked('movies', i)).sort((a, b) => b.rating - a.rating).slice(0, 24);
    shelf('En Yüksek Puanlı Filmler', top, i => posterCard('movies', i), () => { App.views.movies.sort = 'rating'; App.go('movies', { cat: '__all' }); });

    if (!box.children.length && !c.live.items.length && !c.movies.items.length) {
      box.innerHTML = `<div class="empty">${icon('alert')}<h3>Liste boş görünüyor</h3><p>Sunucudan içerik alınamadı. Ayarlardan listeyi yenilemeyi deneyin.</p></div>`;
    }
  }
};
