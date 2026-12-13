'use strict';
/* Favorites, History and Global Search */

function chRowCard(ch, list) {
  const el = h(`<div class="ch-tile">${logoBox(ch)}<div class="t">${esc(ch.name)}</div><div class="s">${esc(App.catName('live', ch.cat))}</div></div>`);
  el.onclick = () => App.playChannel(ch, list, { mode: 'full' });
  el.oncontextmenu = e => App.channelMenu(ch, e.clientX, e.clientY, list);
  return el;
}

function gridSection(title, items, render, cls = '') {
  if (!items.length) return null;
  const sec = h(`<section style="margin-bottom:30px"><div class="shelf-head" style="padding:0"><h2>${esc(title)}</h2><span class="sub" style="color:var(--text-3);font-size:12.5px">${fmtNum(items.length)}</span></div>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(${cls === 'ch' ? 170 : 150}px,1fr));gap:16px"></div></section>`);
  const g = sec.lastElementChild;
  items.forEach(i => g.appendChild(render(i)));
  return sec;
}

App.views.favorites = {
  tab: 'live',
  mount(root) {
    this.root = root;
    root.innerHTML = `<div class="view-scroll fade-in"><div class="page">
      <div class="page-head"><h1>Favoriler</h1><span class="grow"></span>
        <div class="seg" id="fav-tabs"><button data-t="live">Kanallar</button><button data-t="movies">Filmler</button><button data-t="series">Diziler</button></div></div>
      <div id="fav-body"></div></div></div>`;
    $$('#fav-tabs button', root).forEach(b => b.onclick = () => { this.tab = b.dataset.t; this.render(); });
    this.render();
  },
  onFocus() { this.render(); },
  render() {
    $$('#fav-tabs button', this.root).forEach(b => b.classList.toggle('active', b.dataset.t === this.tab));
    const body = $('#fav-body', this.root);
    body.innerHTML = '';
    const items = App.favorites(this.tab);
    if (!items.length) { body.innerHTML = `<div class="empty" style="height:50vh">${icon('heart')}<h3>Henüz favori yok</h3><p>Kanal, film veya dizilerdeki kalp ikonuyla favorilerinize ekleyin. Sağ tık menüsünden de ekleyebilirsiniz.</p></div>`; return; }
    const sec = this.tab === 'live' ? gridSection('Favori Kanallar', items, ch => chRowCard(ch, items), 'ch')
      : gridSection(this.tab === 'movies' ? 'Favori Filmler' : 'Favori Diziler', items, i => posterCard(this.tab, i, { showCat: true, after: () => this.render() }));
    body.appendChild(sec);
  }
};

App.views.history = {
  mount(root) {
    this.root = root;
    root.innerHTML = `<div class="view-scroll fade-in"><div class="page">
      <div class="page-head"><h1>Geçmiş</h1><span class="sub">İzlemeye devam edin veya son açtıklarınıza dönün</span><span class="grow"></span>
      <button class="btn sm danger" id="hist-clear">${icon('trash')}Geçmişi temizle</button></div><div id="hist-body"></div></div></div>`;
    $('#hist-clear', root).onclick = async () => {
      if (!(await confirmBox('Geçmişi temizle', 'Son izlenenler ve izleme ilerlemeleri bu liste için silinecek.', 'Temizle', true))) return;
      App.state.history = App.state.history.filter(x => x.pid !== App.pid);
      Object.keys(App.state.progress).forEach(k => { if (k.startsWith(App.pid + ':')) delete App.state.progress[k]; });
      App.saveState(); this.render();
    };
    this.render();
  },
  onFocus() { this.render(); },
  render() {
    const body = $('#hist-body', this.root);
    body.innerHTML = '';
    const cont = App.continueWatching();
    if (cont.length) {
      const sec = h(`<section style="margin-bottom:30px"><div class="shelf-head" style="padding:0"><h2>İzlemeye Devam Et</h2></div><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:16px"></div></section>`);
      cont.forEach(p => {
        const sub = p.type === 'episode' ? `S${p.season} B${p.episode} • ${esc(p.epName || '')}` : `${fmtTime(p.dur - p.pos)} kaldı`;
        const el = h(`<div class="wide-card"><div class="art"><div class="bgblur" style="background-image:url('${esc(p.image || p.logo || '')}')"></div><div class="fg">${p.logo ? imgTag(p.logo) : ''}</div>
          <div class="info"><div class="t">${esc(p.name)}</div><div class="s">${sub}</div><div class="s">${timeAgo(p.at)}</div></div><div class="pbar"><i style="width:${p.pos / p.dur * 100}%"></i></div></div></div>`);
        el.onclick = () => App.resumeEntry(p);
        el.oncontextmenu = e => menu(e.clientX, e.clientY, [{ label: 'Listeden kaldır', icon: 'x', onClick: () => { App.setProgress(p.key, null); this.render(); } }]);
        sec.lastElementChild.appendChild(el);
      });
      body.appendChild(sec);
    }
    const lv = App.recent('live', 40);
    const s1 = gridSection('Son İzlenen Kanallar', lv, ch => chRowCard(ch, lv), 'ch'); if (s1) body.appendChild(s1);
    const s2 = gridSection('Son Açılan Filmler', App.recent('movies', 40), i => posterCard('movies', i)); if (s2) body.appendChild(s2);
    const s3 = gridSection('Son Açılan Diziler', App.recent('series', 40), i => posterCard('series', i)); if (s3) body.appendChild(s3);
    if (!body.children.length) body.innerHTML = `<div class="empty" style="height:50vh">${icon('history')}<h3>Geçmiş boş</h3><p>İzlediğiniz kanal, film ve diziler burada listelenir.</p></div>`;
  }
};

App.views.search = {
  q: '',
  mount(root, params = {}) {
    this.root = root;
    if (params.q != null) this.q = params.q;
    root.innerHTML = `<div class="view-scroll fade-in"><div class="page"><div class="page-head"><h1>Arama</h1><span class="sub" id="sr-sub"></span></div><div id="sr-body"></div></div></div>`;
    this.run();
  },
  setQuery(q) { this.q = q; this.run(); },
  run() {
    const body = $('#sr-body', this.root);
    if (!body) return;
    const q = norm(this.q.trim());
    body.innerHTML = '';
    if (q.length < 2) { body.innerHTML = `<div class="empty" style="height:50vh">${icon('search')}<h3>Aramaya başlayın</h3><p>En az 2 karakter yazın. Kanallar, filmler ve diziler aynı anda aranır.</p></div>`; $('#sr-sub', this.root).textContent = ''; return; }
    const c = App.content;
    const find = (type, max) => {
      const out = [];
      for (const i of c[type].items) {
        if (i._n === undefined) i._n = norm(i.name);
        if (matchQ(i._n, q) && !App.isHidden(type, i.cat) && !App.itemLocked(type, i)) { out.push(i); if (out.length >= max) break; }
      }
      // prefer prefix matches
      return out.sort((a, b) => (b._n.startsWith(q) ? 1 : 0) - (a._n.startsWith(q) ? 1 : 0));
    };
    const lv = find('live', 60), mv = find('movies', 90), sr = find('series', 90);
    $('#sr-sub', this.root).textContent = `“${this.q}” için ${fmtNum(lv.length + mv.length + sr.length)} sonuç`;
    const a = gridSection('Kanallar', lv, ch => chRowCard(ch, lv), 'ch'); if (a) body.appendChild(a);
    const b = gridSection('Filmler', mv, i => posterCard('movies', i, { showCat: true })); if (b) body.appendChild(b);
    const d = gridSection('Diziler', sr, i => posterCard('series', i, { showCat: true })); if (d) body.appendChild(d);
    if (!body.children.length) body.innerHTML = `<div class="empty" style="height:50vh">${icon('search')}<h3>Sonuç bulunamadı</h3><p>Farklı bir yazım deneyin. Türkçe karakterler (ş, ğ, ı…) önemsizdir.</p></div>`;
  }
};
