'use strict';
/* Movie / Series detail sheet with metadata (Xtream info + TMDB + OMDb/IMDb) */

App.playMovie = async function (m, opts = {}) {
  if (App.itemLocked('movies', m) && !(await App.requirePin())) return;
  App.pushHistory('movies', m);
  Player.open({
    kind: 'movie', url: App.movieUrl(m), title: m.name, subtitle: [m.year, App.catName('movies', m.cat)].filter(Boolean).join(' • '),
    logo: '', item: m, favType: 'movies', key: App.key('movies', m.id), startAt: opts.startAt || 0,
    resume: { pid: App.pid, type: 'movie', id: m.id, name: m.name, logo: m.logo }
  }, { mode: 'full' });
};

function epSource(series, ep, episodes) {
  const i = episodes.indexOf(ep);
  const label = `S${String(ep.season).padStart(2, '0')}B${String(ep.episode).padStart(2, '0')}`;
  const src = {
    kind: 'episode', url: App.episodeUrl(ep), title: series.name, subtitle: `${label} • ${ep.name}`,
    item: series, favType: 'series', key: App.key('episode', ep.id), watchKey: App.key('episode', ep.id),
    resume: { pid: App.pid, type: 'episode', id: ep.id, seriesId: series.id, name: series.name, logo: series.logo, epName: ep.name, season: ep.season, episode: ep.episode, image: ep.image || '' }
  };
  Object.defineProperty(src, 'next', { get: () => (i >= 0 && episodes[i + 1] ? epSource(series, episodes[i + 1], episodes) : null) });
  Object.defineProperty(src, 'prev', { get: () => (i > 0 ? epSource(series, episodes[i - 1], episodes) : null) });
  return src;
}

App.playEpisode = async function (series, ep, episodes, opts = {}) {
  if (App.itemLocked('series', series) && !(await App.requirePin())) return;
  App.pushHistory('series', series);
  const src = epSource(series, ep, episodes);
  src.startAt = opts.startAt || 0;
  Player.open(src, { mode: 'full' });
};

App.seriesEpisodes = async function (series) {
  if (series.episodes) return { episodes: series.episodes, info: null };
  const info = await api.xtream.seriesInfo(App.pid, series.sid);
  return { episodes: info.episodes, info };
};

App.resumeEntry = async function (p) {
  if (p.type === 'movie') {
    const m = App.content.movies.byId.get(p.id);
    if (m) return App.playMovie(m);
  } else if (p.type === 'episode') {
    const s = App.content.series.byId.get(p.seriesId);
    if (!s) return toast('Dizi listede bulunamadı', 'err');
    try {
      const { episodes } = await App.seriesEpisodes(s);
      const ep = episodes.find(e => e.id === p.id);
      if (ep) return App.playEpisode(s, ep, episodes);
    } catch (e) { return toast(e.message, 'err'); }
  }
  toast('İçerik artık listede bulunmuyor', 'err');
};

App.openDetail = async function (type, item) {
  if (App.itemLocked(type, item) && !(await App.requirePin())) return;
  $$('.sheet-wrap').forEach(s => s.remove());
  const isSeries = type === 'series';
  const wrap = h(`<div class="sheet-wrap"><div class="sheet"><button class="icon-btn sheet-close">${icon('x')}</button><div class="sheet-scroll"></div></div></div>`);
  const scroll = $('.sheet-scroll', wrap);
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey, true); if (App.current && App.current.onFocus) App.current.onFocus(); };
  const onKey = e => { if (e.key === 'Escape' && !document.querySelector('.modal-wrap') && Player.mode !== 'full') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  $('.sheet-close', wrap).onclick = close;
  wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
  document.body.appendChild(wrap);

  const st = { xt: null, meta: null, episodes: isSeries ? item.episodes || null : null, season: null, loading: true };
  const render = () => renderDetail(scroll, type, item, st, rerender);
  const rerender = () => { const y = scroll.scrollTop; render(); scroll.scrollTop = y; };
  render();

  // fetch provider info
  const tasks = [];
  if (App.isXtream()) {
    tasks.push((isSeries ? api.xtream.seriesInfo(App.pid, item.sid) : api.xtream.vodInfo(App.pid, item.sid))
      .then(x => { st.xt = x; if (isSeries) st.episodes = x.episodes; }).catch(e => { st.xtErr = e.message; }));
  }
  await Promise.all(tasks);
  if (!document.body.contains(wrap)) return;
  st.loading = !!(App.settings.tmdbKey || App.settings.omdbKey);
  rerender();
  if (st.loading) {
    try {
      const year = item.year || (st.xt && parseInt(String(st.xt.releaseDate).slice(0, 4), 10)) || null;
      st.meta = await api.meta.lookup({ type: isSeries ? 'series' : 'movie', title: item.name, year, tmdbId: (st.xt && st.xt.tmdbId) || item.tmdb || '' });
    } catch (e) { st.meta = { errors: [e.message] }; }
    st.loading = false;
    if (document.body.contains(wrap)) rerender();
  }
};

function renderDetail(root, type, item, st, rerender) {
  const isSeries = type === 'series';
  const xt = st.xt || {}, tm = (st.meta && st.meta.tmdb) || {}, om = (st.meta && st.meta.omdb) || {};
  const title = tm.title || (st.meta && st.meta.cleanTitle) || dispName(item.name).replace(/\s*\((19|20)\d\d\)\s*$/, '');
  const orig = tm.originalTitle && tm.originalTitle !== title ? tm.originalTitle : (title !== item.name ? item.name : '');
  const poster = item.logo || tm.poster || xt.poster || om.poster || '';
  const backdrop = tm.backdrop || xt.backdrop || '';
  const xtYear = /^(19|20)\d\d/.test(String(xt.releaseDate || '')) ? String(xt.releaseDate).slice(0, 4) : '';
  const year = tm.year || item.year || xtYear;
  const runtime = tm.runtime ? runtimeText(tm.runtime) : (xt.duration || om.runtime || '');
  const genres = tm.genres && tm.genres.length ? tm.genres : (xt.genre || om.genre || '').split(/[,/]/).map(s => s.trim()).filter(Boolean);
  const plot = tm.overview || xt.plot || item.plot || om.plot || '';
  const director = tm.director || xt.director || om.director || '';
  const imdbId = tm.imdbId || om.imdbId || '';
  const trailer = tm.trailer || xt.trailer || '';
  const fav = App.isFav(type, item.id);
  const provRating = xt.rating || item.rating;

  const ratings = [];
  if (om.imdbRating) ratings.push(`<div class="rating-box"><span class="logo imdb">IMDb</span><span class="v">${om.imdbRating.toFixed(1)}<small>/10</small></span>${om.imdbVotes ? `<small style="color:var(--text-3)">${esc(om.imdbVotes)}</small>` : ''}</div>`);
  if (tm.vote) ratings.push(`<div class="rating-box"><span class="logo tmdb">TMDB</span><span class="v">${tm.vote.toFixed(1)}<small>/10</small></span></div>`);
  if (om.rotten) ratings.push(`<div class="rating-box"><span class="logo rt">RT</span><span class="v">${esc(om.rotten)}</span></div>`);
  if (om.metascore) ratings.push(`<div class="rating-box"><span class="logo mc">MC</span><span class="v">${esc(om.metascore)}</span></div>`);
  if (!ratings.length && provRating) ratings.push(`<div class="rating-box"><span class="logo pv">PUAN</span><span class="v">${(+provRating).toFixed(1)}<small>/10</small></span></div>`);

  // resume / play button
  let playLabel = 'Oynat', playSub = '';
  let resumeEp = null;
  if (!isSeries) {
    const p = App.getProgress(App.key('movies', item.id));
    if (p && p.pos > 30 && p.pos / p.dur < 0.95) { playLabel = 'Devam et'; playSub = fmtTime(p.pos); }
  } else if (st.episodes && st.episodes.length) {
    const eps = st.episodes;
    let best = null;
    eps.forEach(e => { const p = App.getProgress(App.key('episode', e.id)); if (p && (!best || p.at > best.p.at)) best = { e, p }; });
    if (best) {
      const done = best.p.pos / best.p.dur > 0.92;
      resumeEp = done ? eps[eps.indexOf(best.e) + 1] || best.e : best.e;
      playLabel = done ? 'Sonraki bölüm' : 'Devam et';
    } else resumeEp = eps[0];
    playSub = resumeEp ? `S${resumeEp.season} B${resumeEp.episode}` : '';
  }

  const castList = tm.cast && tm.cast.length ? tm.cast : (xt.cast || om.actors || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 12).map(n => ({ name: n }));
  const facts = [
    ['Tür', genres.join(', ')], [isSeries ? 'Yapımcı' : 'Yönetmen', director], ['Yayın tarihi', tm.releaseDate ? fmtDate(tm.releaseDate) : (xtYear ? xt.releaseDate : '')],
    ['Süre', runtime], ['Ülke', (tm.countries || []).join(', ') || xt.country], ['Sezon / Bölüm', isSeries && (tm.seasons || st.episodes) ? `${tm.seasons || new Set((st.episodes || []).map(e => e.season)).size} sezon • ${tm.episodes || (st.episodes || []).length} bölüm` : ''],
    ['Durum', tm.status ? ({ 'Returning Series': 'Devam ediyor', Ended: 'Sona erdi', Released: 'Yayınlandı', Canceled: 'İptal edildi' }[tm.status] || tm.status) : ''],
    ['Yaş sınırı', om.rated], ['Ödüller', om.awards], ['Kategori', App.catName(type, item.cat)],
    ['Format', !isSeries ? [xt.ext || item.ext, xt.video && xt.video.codec_name ? `${xt.video.codec_name.toUpperCase()} ${xt.video.width || ''}${xt.video.height ? '×' + xt.video.height : ''}` : '', xt.audio && xt.audio.codec_name ? `${xt.audio.codec_name.toUpperCase()} ${xt.audio.channels ? xt.audio.channels + 'ch' : ''}` : ''].filter(Boolean).join(' • ') : '']
  ].filter(f => f[1]);

  const noKeys = !App.settings.tmdbKey && !App.settings.omdbKey;
  root.innerHTML = `
    <div class="detail-hero">
      <div class="bd ${backdrop ? '' : 'blur'}" style="background-image:url('${esc(backdrop || poster)}')"></div>
      <div class="detail-top">
        <div class="pst">${poster ? imgTag(poster) : ''}</div>
        <div class="txt">
          <h1>${esc(title)}</h1>
          ${orig ? `<div class="orig">${esc(orig)}</div>` : ''}
          ${tm.tagline ? `<div class="tagline">“${esc(tm.tagline)}”</div>` : ''}
          <div class="meta-row">${year ? `<span class="chip">${esc(year)}</span>` : ''}${runtime ? `<span class="chip">${icon('clock')}${esc(runtime)}</span>` : ''}
            ${om.rated ? `<span class="chip">${esc(om.rated)}</span>` : ''}${genres.slice(0, 4).map(g => `<span class="chip accent">${esc(g)}</span>`).join('')}
            ${st.loading ? '<span class="chip"><span class="spinner" style="width:12px;height:12px;border-width:2px"></span>Bilgiler alınıyor</span>' : ''}</div>
          <div class="ratings">${ratings.join('')}</div>
          <div class="acts">
            <button class="btn lg primary" data-a="play" ${isSeries && !resumeEp ? 'disabled' : ''}>${icon('play')}${playLabel}${playSub ? ` <span style="opacity:.75;font-weight:500">${esc(playSub)}</span>` : ''}</button>
            ${!isSeries && playLabel === 'Devam et' ? `<button class="btn lg" data-a="restart">${icon('history')}Baştan</button>` : ''}
            ${trailer ? `<button class="btn lg" data-a="trailer">${icon('youtube')}Fragman</button>` : ''}
            <button class="btn lg" data-a="imdb">${icon('external')}IMDb</button>
            <button class="btn lg icon-only ${fav ? 'on' : ''}" data-a="fav" title="Favori">${icon(fav ? 'heartFill' : 'heart')}</button>
            ${!isSeries ? `<button class="btn lg" data-a="vlc" title="VLC ile aç">${icon('external')}VLC</button>` : ''}
          </div>
        </div>
      </div>
    </div>
    <div class="detail-body">
      <div>
        <h3>Özet</h3>
        <div class="plot">${plot ? esc(plot) : '<span style="color:var(--text-3)">Özet bilgisi bulunamadı.</span>'}</div>
        ${castList.length ? `<h3>Oyuncular</h3><div class="cast">${castList.map(c => `<div class="cast-item"><div class="ph">${c.photo ? imgTag(c.photo) : esc(initials(c.name))}</div><div class="n">${esc(c.name)}</div>${c.character ? `<div class="c">${esc(c.character)}</div>` : ''}</div>`).join('')}</div>` : ''}
        ${isSeries ? '<div id="dt-eps"></div>' : ''}
        ${noKeys ? `<div class="meta-note">${icon('info')}IMDb puanı, oyuncu fotoğrafları ve fragmanlar için Ayarlar › Film Bilgileri bölümünden ücretsiz TMDB / OMDb anahtarı ekleyin.</div>` : ''}
        ${st.meta && st.meta.errors && st.meta.errors.length ? `<div class="meta-note">${icon('alert')}${esc(st.meta.errors.join(' • '))}</div>` : ''}
      </div>
      <div class="facts">${facts.map(f => `<div><b>${esc(f[0])}</b>${esc(f[1])}</div>`).join('') || '<div style="color:var(--text-3)">Ek bilgi yok</div>'}</div>
    </div>`;

  const favBtn = $('[data-a=fav]', root);
  favBtn.style.cssText = 'width:44px;padding:0';
  if (fav) favBtn.style.color = '#ff4d7d';
  root.querySelector('.acts').onclick = e => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    if (a === 'play') { if (isSeries) { if (resumeEp) App.playEpisode(item, resumeEp, st.episodes); } else App.playMovie(item); }
    if (a === 'restart') App.playMovie(item, { startAt: -1 });
    if (a === 'trailer') api.shell.open(`https://www.youtube.com/watch?v=${encodeURIComponent(trailer)}`);
    if (a === 'imdb') api.shell.open(imdbId ? `https://www.imdb.com/title/${imdbId}/` : `https://www.imdb.com/find/?q=${encodeURIComponent((st.meta && st.meta.cleanTitle) || item.name)}`);
    if (a === 'fav') { App.toggleFav(type, item); rerender(); }
    if (a === 'vlc') App.openExternal(App.movieUrl(item), item.name);
  };

  if (isSeries) renderEpisodes($('#dt-eps', root), item, st, rerender);
}

function renderEpisodes(box, series, st, rerender) {
  if (!st.episodes) {
    box.innerHTML = `<h3>Bölümler</h3>${st.xtErr ? `<div class="meta-note">${icon('alert')}${esc(st.xtErr)}</div>` : '<div style="padding:20px"><div class="spinner"></div></div>'}`;
    return;
  }
  const eps = st.episodes;
  if (!eps.length) { box.innerHTML = '<h3>Bölümler</h3><div class="meta-note">Bu dizi için bölüm bulunamadı.</div>'; return; }
  const seasons = [...new Set(eps.map(e => e.season))].sort((a, b) => a - b);
  if (st.season == null || !seasons.includes(st.season)) {
    let last = null;
    eps.forEach(e => { const p = App.getProgress(App.key('episode', e.id)); if (p && (!last || p.at > last.at)) last = { ...p, season: e.season }; });
    st.season = last ? last.season : seasons[0];
  }
  const list = eps.filter(e => e.season === st.season);
  const seasonMeta = st.xt && st.xt.seasons ? st.xt.seasons : [];
  box.innerHTML = `<h3>Bölümler</h3><div class="seasons">${seasons.map(s => `<button data-s="${s}" class="${s === st.season ? 'active' : ''}">${esc((seasonMeta.find(m => m.season === s) || {}).name || s + '. Sezon')}</button>`).join('')}</div>
    <div class="episodes">${list.map(e => {
      const k = App.key('episode', e.id);
      const p = App.getProgress(k);
      const watched = App.state.watched[k];
      const pct = p && p.dur ? Math.min(100, p.pos / p.dur * 100) : 0;
      const img = e.image || e.logo || '';
      return `<div class="ep ${watched ? 'done' : ''}" data-id="${esc(e.id)}"><div class="th">${img ? imgTag(img) : ''}<span>${e.episode}</span>${pct ? `<div class="pbar"><i style="width:${pct}%"></i></div>` : ''}<div class="pl">${icon('play')}</div></div>
        <div class="bd"><div class="t"><span class="n">${e.episode}.</span>${esc(e.name)}</div>${e.plot ? `<div class="d">${esc(e.plot)}</div>` : ''}
        <div class="m">${e.duration ? `<span>${icon('clock').replace('<svg', '<svg style="width:12px;height:12px;vertical-align:-2px"')} ${esc(e.duration)}</span>` : ''}${e.airDate ? `<span>${esc(e.airDate)}</span>` : ''}${p && !watched ? `<span>${fmtTime(p.pos)} izlendi</span>` : ''}</div></div>
        <button class="icon-btn ${watched ? 'watched' : 'unwatched'}" data-w="${esc(e.id)}" title="${watched ? 'İzlenmedi olarak işaretle' : 'İzlendi olarak işaretle'}">${icon(watched ? 'checkCircle' : 'check')}</button></div>`;
    }).join('')}</div>`;
  $$('.seasons button', box).forEach(b => b.onclick = () => { st.season = +b.dataset.s; renderEpisodes(box, series, st, rerender); });
  $$('.ep', box).forEach(el => el.onclick = e => {
    const ep = eps.find(x => x.id === el.dataset.id);
    if (e.target.closest('[data-w]')) {
      const k = App.key('episode', ep.id);
      App.markWatched(k, !App.state.watched[k]);
      renderEpisodes(box, series, st, rerender);
      return;
    }
    App.playEpisode(series, ep, eps);
  });
}
