'use strict';
/* global mpegts, Hls */
const Player = {
  el: null, video: null, src: null, mode: 'hidden', slot: null,
  engine: null, engineType: '', retries: 0, triedAlt: false, triedNative: false,
  idleTimer: 0, watchTimer: 0, saveTimer: 0, epgTimer: 0, sleepTimer: 0, sleepAt: 0,
  lastTime: 0, lastAdvance: 0, mediaInfo: null, stats: null, zapBuf: '', zapTimer: 0, nextTimer: 0,
  aspect: 0, ASPECTS: [['contain', 'Sığdır'], ['cover', 'Doldur (kırp)'], ['fill', 'Uzat'], ['169', '16:9'], ['43', '4:3']],

  init() {
    this.el = h(`<div id="player" class="docked">
      <video playsinline></video>
      <div class="p-center"><div class="spinner hidden"></div><div class="p-msg hidden"></div></div>
      <div class="p-osd"></div>
      <div class="p-zap hidden"></div>
      <div class="p-sleep hidden"></div>
      <div class="p-info hidden"></div>
      <div class="p-layer">
        <div class="p-top">
          <button class="p-btn p-hide-docked" data-act="back" title="Geri (Esc)">${icon('chevLeft')}</button>
          <div class="p-logo"></div>
          <div class="p-title"><div class="t"></div><div class="s"></div></div>
          <button class="p-btn p-hide-docked" data-act="fav" title="Favori">${icon('heart')}</button>
          <button class="p-btn p-hide-docked" data-act="info" title="Yayın bilgisi (I)">${icon('info')}</button>
        </div>
        <div class="p-bottom">
          <div class="p-seek hidden"><div class="track"><div class="buf"></div><div class="fill"></div><div class="knob"></div></div><div class="tip"></div></div>
          <div class="p-controls">
            <button class="p-btn p-hide-docked" data-act="prev" title="Önceki (PageUp)">${icon('skipBack')}</button>
            <button class="p-btn big" data-act="play" title="Oynat/Duraklat (Boşluk)">${icon('pause')}</button>
            <button class="p-btn p-hide-docked" data-act="next" title="Sonraki (PageDown)">${icon('skipFwd')}</button>
            <button class="p-btn vod-only" data-act="back10" title="10 sn geri (←)">${icon('back10')}</button>
            <button class="p-btn vod-only" data-act="fwd10" title="10 sn ileri (→)">${icon('fwd10')}</button>
            <div class="p-vol"><button class="p-btn" data-act="mute" title="Sessiz (M)">${icon('volume')}</button><input type="range" min="0" max="1" step="0.02"></div>
            <span class="p-live hidden" data-act="golive"><i></i>CANLI</span>
            <span class="p-time"></span>
            <div class="p-epgbar hidden"><div class="lbl"><span></span><span></span></div><div class="bar"><i></i></div></div>
            <div class="grow"></div>
            <button class="p-btn p-hide-docked live-only" data-act="list" title="Kanal listesi (L)">${icon('list')}</button>
            <button class="p-btn p-hide-docked" data-act="tracks" title="Ses / Altyazı">${icon('subtitles')}</button>
            <button class="p-btn p-hide-docked" data-act="aspect" title="Görüntü oranı (A)">${icon('aspect')}</button>
            <button class="p-btn p-hide-docked vod-only" data-act="speed" title="Hız">${icon('zap')}</button>
            <button class="p-btn p-hide-docked" data-act="sleep" title="Uyku zamanlayıcı">${icon('moon')}</button>
            <button class="p-btn p-hide-docked" data-act="shot" title="Ekran görüntüsü">${icon('copy')}</button>
            <button class="p-btn" data-act="vlc" title="VLC ile aç (V)">${icon('external')}</button>
            <button class="p-btn" data-act="pip" title="Resim içinde resim (P)">${icon('pip')}</button>
            <button class="p-btn" data-act="expand" title="Tam ekran (F)">${icon('maximize')}</button>
          </div>
        </div>
      </div>
      <div class="p-side"><div class="ph"><div class="t">Kanallar</div><div class="search-box">${icon('search')}<input class="input" placeholder="Kanal ara…"></div></div><div class="vlist"></div></div>
    </div>`);
    this.video = $('video', this.el);
    this.overlay = document.getElementById('player-overlay');
    this.overlay.appendChild(this.el);
    const vol = parseFloat(localStorage.getItem('vol') || '1');
    this.video.volume = isNaN(vol) ? 1 : vol;
    this.video.muted = localStorage.getItem('muted') === '1';
    this.bind();
    this.updateVolumeUi();
    Subs.init(this);
  },

  // ------------------------------------------------------------- binding
  bind() {
    const v = this.video, el = this.el;
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-act]');
      if (b) { e.stopPropagation(); this.action(b.dataset.act, b); return; }
      if (e.target === v || e.target.classList.contains('p-layer') || e.target.classList.contains('p-center')) {
        if (this.mode === 'docked') return;
        this.togglePlay();
      }
    });
    el.addEventListener('dblclick', e => {
      if (e.target.closest('.p-bottom,.p-top,.p-side,.p-pop,.p-msg')) return;
      if (this.mode === 'docked') this.expand(); else this.toggleFullscreen();
    });
    el.addEventListener('mousemove', () => this.wake());
    el.addEventListener('mouseleave', () => { if (!v.paused) this.idle(); });
    el.addEventListener('wheel', e => {
      if (this.mode !== 'full' || e.target.closest('.p-side,.p-pop')) return;
      this.setVolume(v.volume + (e.deltaY < 0 ? 0.05 : -0.05));
    }, { passive: true });

    const range = $('.p-vol input', el);
    range.addEventListener('input', () => { v.muted = false; this.setVolume(parseFloat(range.value), false); });

    v.addEventListener('playing', () => { this.busy(false); this.hideMsg(); this.setPlayIcon(); this.retriesOkAt = Date.now(); });
    v.addEventListener('pause', () => { this.setPlayIcon(); if (!this.autoPaused) this.wake(); });
    v.addEventListener('play', () => this.setPlayIcon());
    v.addEventListener('waiting', () => this.busy(true));
    v.addEventListener('canplay', () => this.busy(false));
    v.addEventListener('timeupdate', () => this.onTime());
    v.addEventListener('progress', () => this.onTime());
    v.addEventListener('volumechange', () => this.updateVolumeUi());
    v.addEventListener('loadedmetadata', () => this.onMeta());
    v.addEventListener('ended', () => this.onEnded());
    v.addEventListener('error', () => {
      if (this.engineType === 'native') this.fail(v.error ? `Medya hatası (${v.error.code}) ${v.error.message || ''}` : 'Medya hatası');
    });

    // seek bar
    const seek = $('.p-seek', el), tip = $('.tip', seek);
    const pct = e => { const r = $('.track', seek).getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); };
    seek.addEventListener('mousemove', e => { const p = pct(e); tip.style.left = (p * 100) + '%'; tip.textContent = fmtTime(p * (v.duration || 0)); });
    let dragging = false;
    seek.addEventListener('mousedown', e => {
      dragging = true;
      const move = ev => { const p = pct(ev); $('.fill', seek).style.width = p * 100 + '%'; $('.knob', seek).style.left = p * 100 + '%'; };
      const up = ev => { dragging = false; document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); if (isFinite(v.duration)) v.currentTime = pct(ev) * v.duration; };
      document.addEventListener('mousemove', move); document.addEventListener('mouseup', up); move(e);
    });
    this.isDragging = () => dragging;

    // side channel list
    const side = $('.p-side', el);
    this.sideList = new VirtualList($('.vlist', side), {
      rowHeight: 62, render: i => {
        const ch = this.sideItems[i];
        const row = h(`<div><div class="ch-row ${this.src && this.src.item && this.src.item.id === ch.id ? 'active playing' : ''}">
          <div class="ch-num">${ch.num || i + 1}</div>${logoBox(ch)}<div class="ch-info"><div class="ch-name">${esc(ch.name)}</div></div></div></div>`);
        row.onclick = () => App.playChannel(ch, this.src.list, { mode: 'full' });
        return row;
      }
    });
    this.sideItems = [];
    $('input', side).addEventListener('input', debounce(e => {
      const q = norm(e.target.value);
      this.sideItems = (this.src && this.src.list || []).filter(c => !q || matchQ(norm(c.name), q));
      this.sideList.setCount(this.sideItems.length);
    }, 120));

    document.addEventListener('keydown', e => this.onKey(e));
    api.events.onBridge(b => {
      if (b.sid !== this.bridgeSid) return;
      this.bridgeInfo = { ...(this.bridgeInfo || {}), ...b };
      if (b.serverError) this.serverError = b.error || 'Sunucu hatası';
      if (b.mode === 'audio' || b.mode === 'full') this.osd(icon('audio') + 'Ses uyumlu hale getirildi (' + esc(b.reason) + ' → AAC)', 2200);
      if (b.ffmpegError) console.warn('[bridge]', b.ffmpegError);
    });
    api.events.onFullscreen(fs => { document.body.classList.toggle('fullscreen', fs); this.setExpandIcon(); });
    document.addEventListener('enterpictureinpicture', () => $('[data-act=pip]', el).classList.add('on'), true);
    document.addEventListener('leavepictureinpicture', () => $('[data-act=pip]', el).classList.remove('on'), true);
  },

  // ------------------------------------------------------------- public API
  /** Open a source. opts.mode: 'full' | 'docked', opts.slot: element for docked mode */
  async open(src, opts = {}) {
    if (opts.mode === 'docked' && opts.slot) this.dock(opts.slot);
    else if (opts.mode === 'full' || this.mode === 'hidden') this.expand();
    this.closePops();
    clearTimeout(this.nextTimer); $$('.p-next', this.el).forEach(n => n.remove());
    this.src = src;
    this.retries = 0; this.triedAlt = false; this.triedNative = false; this.mediaInfo = null; this.stats = null; this.serverError = '';
    this.resumeAsked = false;
    this.el.classList.toggle('is-live', src.kind === 'live');
    $$('.vod-only', this.el).forEach(b => b.classList.toggle('hidden', src.kind === 'live'));
    $$('.live-only', this.el).forEach(b => b.classList.toggle('hidden', src.kind !== 'live'));
    $('.p-seek', this.el).classList.toggle('hidden', src.kind === 'live');
    $('.p-live', this.el).classList.toggle('hidden', src.kind !== 'live');
    $('.p-epgbar', this.el).classList.add('hidden');
    $('[data-act=prev]', this.el).classList.toggle('hidden', !(src.list && src.list.length > 1) && !src.prev);
    $('[data-act=next]', this.el).classList.toggle('hidden', !(src.list && src.list.length > 1) && !src.next);
    $('.p-title .t', this.el).textContent = src.title || '';
    $('.p-title .s', this.el).textContent = src.subtitle || '';
    $('.p-logo', this.el).innerHTML = src.logo ? imgTag(src.logo) : '';
    $('.p-logo', this.el).classList.toggle('hidden', !src.logo);
    this.updateFav();
    if (src.kind === 'live') {
      this.sideItems = src.list || [];
      this.sideList.setCount(this.sideItems.length);
      const idx = this.sideItems.findIndex(c => c.id === src.item.id);
      if (idx >= 0) setTimeout(() => this.sideList.scrollToIndex(idx), 50);
    }
    this.load(src.url);
    Subs.start(src);
    this.refreshEpg();
    clearInterval(this.epgTimer);
    if (src.kind === 'live') this.epgTimer = setInterval(() => this.refreshEpg(), 60000);
    api.player.powerBlock(true);
    if (src.onStart) src.onStart();
  },

  stop() {
    this.saveProgress(true);
    Subs.stop();
    this.destroyEngine();
    this.video.removeAttribute('src'); this.video.load();
    clearInterval(this.epgTimer); clearInterval(this.watchTimer);
    this.src = null;
    this.busy(false); this.hideMsg();
    api.player.powerBlock(false);
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
  },

  close() {
    this.stop();
    this.hideOverlay();
    this.mode = 'hidden';
    if (App.current && App.current.onPlayerClosed) App.current.onPlayerClosed();
  },

  dock(slot) {
    this.slot = slot;
    slot.appendChild(this.el);
    this.el.classList.add('docked');
    this.mode = 'docked';
    this.hideOverlay();
    this.setExpandIcon();
    $('.p-side', this.el).classList.remove('open');
    this.el.classList.remove('side-open');
  },

  expand() {
    this.overlay.appendChild(this.el);
    this.overlay.classList.remove('hidden-player');
    document.body.classList.add('player-open');
    this.el.classList.remove('docked');
    this.mode = 'full';
    this.setExpandIcon();
    this.wake();
    api.win.overlay({ color: '#00000000', symbolColor: '#ffffff', height: 40 });
  },

  hideOverlay() {
    this.overlay.classList.add('hidden-player');
    document.body.classList.remove('player-open', 'show-chrome');
    api.win.overlay({ color: '#00000000', symbolColor: '#c9cde0', height: 40 });
  },

  /** back from full mode: re-dock into preview slot if live & slot still present, else close */
  collapse() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    api.win.setFullscreen(false);
    if (this.src && this.src.kind === 'live' && this.slot && document.body.contains(this.slot)) this.dock(this.slot);
    else this.close();
  },

  // ------------------------------------------------------------- engines
  destroyEngine() {
    const e = this.engine;
    this.engine = null;
    if (!e) return;
    try {
      clearInterval(this.jitterTimer); if (this.jitter) this.jitter.filling = false;
      if (this.engineType === 'mpegts') { e.pause(); e.unload(); e.detachMediaElement(); e.destroy(); }
      else if (this.engineType === 'hls') e.destroy();
    } catch {}
  },

  pickEngine(url) {
    const u = url.toLowerCase().split('?')[0];
    if (/\.m3u8$/.test(u) || /\/hls\//.test(u)) return window.Hls && Hls.isSupported() ? 'hls' : 'native';
    if (/\.(mp4|mkv|webm|mov|m4v|avi|mp3|aac|ogg)$/.test(u)) return 'native';
    if (/\.flv$/.test(u)) return 'mpegts-flv';
    return 'mpegts';   // .ts, mpegts output, extensionless live
  },

  startMpegts(url, type, live) {
    const v = this.video;
    const p = mpegts.createPlayer({ type: type === 'mpegts-flv' ? 'flv' : 'mpegts', isLive: live, url, hasAudio: true, hasVideo: true }, {
      enableWorker: true, enableStashBuffer: true, stashInitialSize: live ? 384 * 1024 : 1024 * 1024,
      lazyLoad: !live, lazyLoadMaxDuration: 180, autoCleanupSourceBuffer: true,
      autoCleanupMaxBackwardDuration: live ? 40 : 180, autoCleanupMinBackwardDuration: live ? 20 : 90,
      liveBufferLatencyChasing: false, fixAudioTimestampGap: true, reuseRedirectedURL: true, seekType: 'range'
    });
    p.on(mpegts.Events.ERROR, (t, d, info) => this.onEngineError(`${t}: ${d}${info && info.msg ? ' — ' + info.msg : ''}`, t === mpegts.ErrorTypes.NETWORK_ERROR));
    p.on(mpegts.Events.MEDIA_INFO, mi => { this.mediaInfo = mi; this.checkCodecs(mi); });
    p.on(mpegts.Events.STATISTICS_INFO, s => { this.stats = s; });
    p.on(mpegts.Events.LOADING_COMPLETE, () => { if (live) this.onEngineError('Yayın akışı sona erdi', true); });
    p.attachMediaElement(v);
    p.load();
    this.engine = p;
    if (live) this.startJitter();
    else { const pr = p.play(); if (pr && pr.catch) pr.catch(() => {}); }
  },

  /* Live jitter buffer: providers often deliver data in bursts (0.5-1s network pauses).
     Start only once a safety cushion is buffered; on a real underrun pause cleanly, refill and
     grow the cushion instead of letting the audio renderer starve (= stutter). Trim if latency grows. */
  startJitter() {
    clearInterval(this.jitterTimer);
    const base = Math.max(1, Math.min(10, Number(App.settings.bufferSeconds) || 3));
    this.jitter = { target: (this.jitter && this.jitter.carry) || base, base, filling: true, since: Date.now(), underruns: 0 };
    this.jitterTimer = setInterval(() => this.jitterTick(), 150);
  },
  bufferAhead() {
    const v = this.video;
    for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= v.currentTime + 0.3 && v.buffered.end(i) >= v.currentTime) return v.buffered.end(i) - v.currentTime;
    return v.buffered.length ? Math.max(0, v.buffered.end(v.buffered.length - 1) - v.currentTime) : 0;
  },
  jitterTick() {
    const j = this.jitter, v = this.video;
    if (!j || !this.src || !this.engine) return;
    const ahead = this.bufferAhead();
    if (j.filling) {
      // jump into the buffered range if the playhead sits before it (first segment)
      if (v.buffered.length && v.currentTime < v.buffered.start(0)) v.currentTime = v.buffered.start(0) + 0.05;
      if (Date.now() - j.since > 20000 && ahead < 0.5) {      // nothing arrives at all -> reconnect instead of spinning forever
        j.since = Date.now();
        this.onEngineError('Sunucudan veri gelmiyor (zaman aşımı)', true);
        return;
      }
      if (ahead >= j.target || (Date.now() - j.since > 12000 && ahead > 0.5)) {
        j.filling = false; this.autoPaused = false;
        v.play().catch(() => {});
        this.busy(false);
      } else this.busy(true);
      return;
    }
    if (v.paused) return;                       // user pause
    if (ahead < 0.3) {                          // real underrun -> clean rebuffer with a bigger cushion
      j.underruns++;
      api.log('info', 'player', 'live buffer underrun', { target: j.target + 1, title: this.src && this.src.title });
      j.target = Math.min(8, j.target + 1);
      j.carry = j.target;
      j.filling = true; j.since = Date.now();
      this.autoPaused = true;
      v.pause();
      this.busy(true);
      return;
    }
    if (ahead > j.target + 8 && v.buffered.length) {   // latency crept up: move closer to live
      v.currentTime = v.buffered.end(v.buffered.length - 1) - j.target;
    }
  },

  load(url, forced) {
    this.destroyEngine();
    this.hideMsg();
    this.busy(true);
    this.currentUrl = url;
    const live = this.src.kind === 'live';
    const type = forced || this.pickEngine(url);
    const v = this.video;
    v.removeAttribute('src');
    this.lastAdvance = Date.now(); this.lastTime = 0;

    const seq = this.loadSeq = (this.loadSeq || 0) + 1;
    this.bridgeInfo = null; this.bridgeSid = '';
    if ((type === 'mpegts' || type === 'mpegts-flv') && window.mpegts && mpegts.getFeatureList().mseLivePlayback) {
      this.engineType = 'mpegts';
      const useBridge = type === 'mpegts' && /^https?:/i.test(url) && (this.src.kind === 'live' || this.src.kind === 'catchup') && App.settings.audioBridge !== 'off';
      if (useBridge) {
        api.bridge.open(url).then(b => {
          if (seq !== this.loadSeq || !this.src) return;
          this.bridgeSid = b.sid;
          this.startMpegts(b.url, type, live);
        }).catch(() => { if (seq === this.loadSeq && this.src) this.startMpegts(url, type, live); });
      } else this.startMpegts(url, type, live);
    } else if (type === 'hls') {

      this.engineType = 'hls';
      const hls = new Hls({ enableWorker: true, lowLatencyMode: false, maxBufferLength: live ? 20 : 40, backBufferLength: live ? 30 : 90, manifestLoadingMaxRetry: 3, levelLoadingMaxRetry: 4, fragLoadingMaxRetry: 4 });
      let mediaRecovered = 0;
      hls.on(Hls.Events.ERROR, (ev, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecovered < 2) { mediaRecovered++; hls.recoverMediaError(); return; }
        this.onEngineError(`HLS: ${data.details}`, data.type === Hls.ErrorTypes.NETWORK_ERROR);
      });
      hls.on(Hls.Events.MANIFEST_PARSED, () => { v.play().catch(() => {}); });
      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => this.pickAudio());
      hls.loadSource(url);
      hls.attachMedia(v);
      this.engine = hls;
    } else {
      this.engineType = 'native';
      // CORS modunda yükle: ses otomatik altyazı senkronu için Web Audio ile dinlenebilsin
      // (ana süreç tüm yanıtlara Access-Control-Allow-Origin ekliyor). Aksi halde ses Web Audio'da sessiz kalırdı.
      if (/^https?:/i.test(url)) v.crossOrigin = 'anonymous'; else v.removeAttribute('crossorigin');
      v.src = url;
      v.play().catch(() => {});
    }
    clearInterval(this.watchTimer);
    this.watchTimer = setInterval(() => this.watchdog(), 2000);
  },

  checkCodecs(mi) {
    if (!mi) return;
    const ac = mi.audioCodec || '';
    if (ac && window.MediaSource && !MediaSource.isTypeSupported(`audio/mp4; codecs="${ac}"`)) {
      this.osd(icon('alert') + 'Ses formatı desteklenmiyor (' + esc(ac) + ')', 4000);
    }
  },

  onEngineError(msg, isNetwork) {
    console.warn('[player]', msg);
    api.log('warn', 'player', 'engine error', { msg, kind: this.src && this.src.kind, title: this.src && this.src.title, engine: this.engineType, retries: this.retries, bridge: this.bridgeInfo && this.bridgeInfo.mode });
    if (!this.src) return;
    const live = this.src.kind === 'live';
    // 1) reconnect for live / network
    if ((live || isNetwork) && this.retries < 3) {
      this.retries++;
      this.busy(true);
      this.osd(icon('refresh') + `Yeniden bağlanılıyor (${this.retries}/3)…`, 1800);
      // single-connection accounts: give the panel time to release the previous connection before retrying
      const lim = App.playlist && App.playlist.account && App.playlist.account.maxCons;
      const wait = (this.serverError || lim === 1 ? 3500 : 1200) * this.retries;
      setTimeout(() => { if (this.src) this.load(this.currentUrl, this.engineType === 'native' ? 'native' : undefined); }, wait);
      return;
    }
    this.fallback(msg);
  },

  fallback(msg) {
    const src = this.src;
    if (!src) return;
    // 2) xtream live: try the alternate output format
    if (src.kind === 'live' && !this.triedAlt && src.altUrl) {
      this.triedAlt = true; this.retries = 1;
      this.osd(icon('refresh') + 'Alternatif format deneniyor…', 1800);
      this.load(src.altUrl);
      return;
    }
    // 3) try native element for non-MSE sources
    if (!this.triedNative && this.engineType !== 'native') {
      this.triedNative = true;
      this.load(this.currentUrl, 'native');
      return;
    }
    this.fail(msg);
  },

  fail(msg) {
    api.log('error', 'player', 'playback failed', { msg, title: this.src && this.src.title, kind: this.src && this.src.kind, serverError: this.serverError || '' });
    this.destroyEngine();
    clearInterval(this.watchTimer);
    this.busy(false);
    const srvErr = this.serverError;
    // VLC cannot fix a refusal from the provider and would only open a second connection -> only fall back for codec/media problems
    const auto = App.settings.autoFallbackVLC && this.mode === 'full' && !srvErr;
    if (srvErr) {
      const acc = App.playlist && App.playlist.account;
      const m = $('.p-msg', this.el);
      m.innerHTML = `<h3>Sağlayıcı bu yayını şu an vermiyor</h3>
        <p>Sunucu yayın yerine hata sayfası döndürdü. Genellikle hesabın aynı anda bağlantı sınırı${acc && acc.maxCons ? ' (' + acc.maxCons + ')' : ''} dolduğunda olur: başka bir cihazda, uygulamada veya VLC’de açık yayın varsa kapatıp birkaç saniye sonra tekrar deneyin.<br><small style="opacity:.6">${esc(srvErr)}</small></p>
        <div class="acts"><button class="btn sm primary" data-act="retry">${icon('refresh')}Tekrar dene</button></div>`;
      m.classList.remove('hidden');
      return;
    }
    const m = $('.p-msg', this.el);
    m.innerHTML = `<h3>Bu yayın dahili oynatıcıda açılamadı</h3>
      <p>${auto ? 'Yayın otomatik olarak VLC ile açıldı.' : 'Sunucu yanıt vermiyor veya codec (ör. AC3/E-AC3 ses, MPEG-2 video) tarayıcı motoru tarafından desteklenmiyor.'}<br><small style="opacity:.6">${esc(msg || '')}</small></p>
      <div class="acts"><button class="btn sm" data-act="retry">${icon('refresh')}Tekrar dene</button><button class="btn sm primary" data-act="vlc">${icon('external')}VLC ile aç</button></div>`;
    m.classList.remove('hidden');
    if (auto) this.action('vlc');
  },

  watchdog() {
    const v = this.video;
    if (!this.src || v.paused) { this.lastAdvance = Date.now(); return; }
    if (v.currentTime !== this.lastTime) { this.lastTime = v.currentTime; this.lastAdvance = Date.now(); if (this.retries && Date.now() - (this.retriesOkAt || 0) > 30000) this.retries = 0; }
    else if (Date.now() - this.lastAdvance > (this.src.kind === 'live' ? 14000 : 30000)) {
      this.lastAdvance = Date.now();
      this.onEngineError('Yayın durdu (stall)', true);
    }
    // live: show behind-live indicator
    if (this.src.kind === 'live' && v.buffered.length) {
      const end = v.buffered.end(v.buffered.length - 1);
      const behind = end - v.currentTime > 12;
      $('.p-live', this.el).classList.toggle('behind', behind);
      $('.p-live', this.el).title = behind ? 'Canlıya dön' : '';
    }
    if (!$('.p-info', this.el).classList.contains('hidden')) this.renderInfo();
  },

  // ------------------------------------------------------------- events
  onMeta() {
    const src = this.src;
    this.pickAudio();
    Subs.audioCheck();
    if (!src || src.kind === 'live') return;
    let at = src.startAt || 0;
    if (at < 0) return;
    if (!at && App.settings.resumePlayback && src.key) {
      const p = App.getProgress(src.key);
      if (p && p.pos > 30 && p.dur && p.pos / p.dur < 0.95) at = p.pos;
    }
    if (at > 0 && isFinite(this.video.duration) && at < this.video.duration - 5) {
      this.video.currentTime = at;
      this.osd(`${icon('history')}Kaldığınız yerden: ${fmtTime(at)} <button class="btn sm" data-act="restart" style="margin-left:8px;pointer-events:auto">Baştan başla</button>`, 6000, true);
    }
  },

  onTime() {
    const v = this.video, src = this.src;
    if (!src) return;
    if (src.kind === 'live') {
      $('.p-time', this.el).textContent = '';
      return;
    }
    const d = v.duration || 0, t = v.currentTime || 0;
    $('.p-time', this.el).textContent = `${fmtTime(t)} / ${fmtTime(d)}`;
    if (!this.isDragging || !this.isDragging()) {
      const p = d ? (t / d) * 100 : 0;
      $('.p-seek .fill', this.el).style.width = p + '%';
      $('.p-seek .knob', this.el).style.left = p + '%';
    }
    if (v.buffered.length && d) $('.p-seek .buf', this.el).style.width = (v.buffered.end(v.buffered.length - 1) / d * 100) + '%';
    if (Date.now() - (this._lastSave || 0) > 5000) { this._lastSave = Date.now(); this.saveProgress(); }
    if (src.next && App.settings.autoNextEpisode && d > 60 && d - t < 20 && !this._nextShown) { this._nextShown = true; this.showNextCard(); }
  },

  saveProgress(final) {
    const src = this.src, v = this.video;
    if (!src || !src.key || src.kind === 'live' || src.kind === 'catchup') return;
    const d = v.duration, t = v.currentTime;
    if (!isFinite(d) || d < 60 || t < 5) return;
    App.setProgress(src.key, { pos: t, dur: d, ...src.resume });
    if (t / d > 0.92 && src.watchKey) App.markWatched(src.watchKey);
  },

  onEnded() {
    const src = this.src;
    if (!src) return;
    if (src.kind === 'live') { this.onEngineError('Yayın sona erdi', true); return; }
    this.saveProgress(true);
    if (src.watchKey) App.markWatched(src.watchKey);
    if (src.next && App.settings.autoNextEpisode) { if (!$('.p-next', this.el)) this.showNextCard(); }
  },

  showNextCard() {
    const nx = this.src.next;
    if (!nx) return;
    let n = 10;
    const card = h(`<div class="p-next"><div><div class="t">Sıradaki bölüm <span class="cd">${n}</span> sn içinde</div><div class="n">${esc(nx.title)}</div><div class="t">${esc(nx.subtitle || '')}</div></div>
      <button class="btn sm primary">${icon('play')}Oynat</button><button class="icon-btn">${icon('x')}</button></div>`);
    const go = () => { clearInterval(this.nextTimer); card.remove(); this._nextShown = false; this.open(nx, { mode: this.mode === 'docked' ? 'docked' : 'full', slot: this.slot }); };
    $('.btn', card).onclick = go;
    $('.icon-btn', card).onclick = () => { clearInterval(this.nextTimer); card.remove(); };
    this.el.appendChild(card);
    clearInterval(this.nextTimer);
    this.nextTimer = setInterval(() => {
      if (this.video.paused && !this.video.ended) return;
      n--; $('.cd', card).textContent = n;
      if (n <= 0) go();
    }, 1000);
  },

  async refreshEpg() {
    const src = this.src;
    if (!src || src.kind !== 'live' || !App.getNowNext) return;
    const nn = await App.getNowNext(src.item).catch(() => null);
    if (this.src !== src) return;
    const bar = $('.p-epgbar', this.el);
    if (nn && nn.now) {
      const p = Math.min(100, Math.max(0, (Date.now() - nn.now.start) / (nn.now.stop - nn.now.start) * 100));
      bar.classList.remove('hidden');
      $('.lbl span:first-child', bar).textContent = `${fmtClock(nn.now.start)}  ${nn.now.title}`;
      $('.lbl span:last-child', bar).textContent = nn.next ? `Sonra: ${fmtClock(nn.next.start)} ${nn.next.title}` : '';
      $('.bar i', bar).style.width = p + '%';
      $('.p-title .s', this.el).textContent = nn.now.title + (nn.next ? '  •  Sonra: ' + nn.next.title : '');
    } else bar.classList.add('hidden');
  },

  // ------------------------------------------------------------- actions
  action(act, btn) {
    const v = this.video, src = this.src;
    switch (act) {
      case 'play': this.togglePlay(); break;
      case 'back': this.collapse(); break;
      case 'expand': if (this.mode === 'docked') this.expand(); else this.toggleFullscreen(); break;
      case 'mute': v.muted = !v.muted; break;
      case 'back10': this.seekBy(-10); break;
      case 'fwd10': this.seekBy(10); break;
      case 'restart': v.currentTime = 0; this.osd(icon('history') + 'Baştan', 1000); break;
      case 'golive': if (v.buffered.length) v.currentTime = v.buffered.end(v.buffered.length - 1) - (this.jitter ? this.jitter.target : 2); break;
      case 'prev': this.zap(-1); break;
      case 'next': this.zap(1); break;
      case 'retry': this.retries = 0; this.triedAlt = false; this.triedNative = false; this.serverError = ''; if (src) this.load(src.url); break;
      case 'vlc': if (src) App.openExternal(this.currentUrl || src.url, src.title); break;
      case 'pip': this.togglePip(); break;
      case 'list': this.el.classList.toggle('side-open', $('.p-side', this.el).classList.toggle('open')); break;
      case 'info': { const i = $('.p-info', this.el); i.classList.toggle('hidden'); this.renderInfo(); break; }
      case 'fav': if (src && src.item) { App.toggleFav(src.favType || 'live', src.item); this.updateFav(); } break;
      case 'aspect': this.cycleAspect(); break;
      case 'speed': this.popSpeed(btn); break;
      case 'tracks': this.popTracks(btn); break;
      case 'sleep': this.popSleep(btn); break;
      case 'shot': this.screenshot(); break;
    }
  },

  togglePlay() {
    const v = this.video;
    if (!this.src) return;
    if (v.paused) { v.play().catch(() => {}); this.osd(icon('play'), 600); }
    else { v.pause(); this.osd(icon('pause'), 600); }
  },
  seekBy(s) {
    const v = this.video;
    if (!this.src || this.src.kind === 'live' || !isFinite(v.duration)) return;
    v.currentTime = Math.max(0, Math.min(v.duration - 1, v.currentTime + s));
    this.osd(icon(s < 0 ? 'back10' : 'fwd10') + (s > 0 ? '+' : '') + s + ' sn', 700);
  },
  setVolume(x, showOsd = true) {
    const v = this.video;
    v.volume = Math.max(0, Math.min(1, x));
    if (v.volume > 0) v.muted = false;
    if (showOsd) this.osd(icon('volume') + Math.round(v.volume * 100) + '%', 700);
  },
  updateVolumeUi() {
    const v = this.video;
    $('.p-vol input', this.el).value = v.muted ? 0 : v.volume;
    $('[data-act=mute]', this.el).innerHTML = icon(v.muted || v.volume === 0 ? 'mute' : v.volume < 0.5 ? 'volumeLow' : 'volume');
    localStorage.setItem('vol', v.volume); localStorage.setItem('muted', v.muted ? '1' : '0');
  },
  setPlayIcon() { $('[data-act=play]', this.el).innerHTML = icon(this.video.paused ? 'play' : 'pause'); },
  setExpandIcon() {
    const b = $('[data-act=expand]', this.el);
    b.innerHTML = icon(this.mode === 'docked' ? 'expand' : document.body.classList.contains('fullscreen') ? 'minimize' : 'maximize');
  },
  updateFav() {
    const b = $('[data-act=fav]', this.el);
    const on = this.src && this.src.item && App.isFav(this.src.favType || 'live', this.src.item.id);
    b.innerHTML = icon(on ? 'heartFill' : 'heart'); b.classList.toggle('on', !!on);
  },
  toggleFullscreen() { api.win.toggleFullscreen(); },
  togglePip() {
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
    else this.video.requestPictureInPicture().catch(e => toast('PiP açılamadı: ' + e.message, 'err'));
  },
  cycleAspect() {
    this.aspect = (this.aspect + 1) % this.ASPECTS.length;
    this.el.classList.remove('ar-cover', 'ar-fill', 'ar-169', 'ar-43');
    const a = this.ASPECTS[this.aspect];
    if (a[0] !== 'contain') this.el.classList.add('ar-' + a[0]);
    this.osd(icon('aspect') + a[1], 900);
  },
  zap(d) {
    const src = this.src;
    if (!src) return;
    if (src.kind !== 'live') { const nx = d > 0 ? src.next : src.prev; if (nx) this.open(nx, { mode: this.mode, slot: this.slot }); return; }
    const list = src.list || [];
    if (list.length < 2) return;
    // rapid zapping (held key / repeated presses): show the target immediately, connect only to the last one
    let i = list.findIndex(c => c.id === (this.zapTarget || src.item).id);
    i = (i + d + list.length) % list.length;
    const target = list[i];
    this.zapTarget = target;
    $('.p-title .t', this.el).textContent = target.name;
    $('.p-title .s', this.el).textContent = (target.num ? target.num + ' • ' : '') + App.catName('live', target.cat);
    this.wake();
    clearTimeout(this.zapDebounce);
    this.zapDebounce = setTimeout(() => { this.zapTarget = null; App.playChannel(target, list, { mode: this.mode }); }, 450);
  },
  zapDigit(dg) {
    this.zapBuf = (this.zapBuf + dg).slice(-4);
    const z = $('.p-zap', this.el);
    z.textContent = this.zapBuf; z.classList.remove('hidden');
    clearTimeout(this.zapTimer);
    this.zapTimer = setTimeout(() => {
      z.classList.add('hidden');
      const n = parseInt(this.zapBuf, 10); this.zapBuf = '';
      const all = App.content ? App.content.live.items : [];
      const ch = (this.src.list || []).find(c => c.num === n) || all.find(c => c.num === n);
      if (ch) App.playChannel(ch, this.src.list && this.src.list.includes(ch) ? this.src.list : all, { mode: this.mode });
      else toast(`${n} numaralı kanal bulunamadı`);
    }, 1300);
  },

  // ------------------------------------------------------------- popovers
  closePops() { $$('.p-pop', this.el).forEach(p => p.remove()); },
  pop(btn, items) {
    const was = $('.p-pop', this.el);
    this.closePops();
    if (was && was.dataset.for === btn.dataset.act) return;
    const el = h(`<div class="p-pop" data-for="${btn.dataset.act}"></div>`);
    items.forEach(it => {
      if (it.title) return el.appendChild(h(`<div class="menu-title">${esc(it.title)}</div>`));
      const r = h(`<div class="menu-item ${it.on ? 'on' : ''}">${icon(it.on ? 'check' : '')}<span>${esc(it.label)}</span></div>`);
      r.onclick = e => { e.stopPropagation(); this.closePops(); it.onClick(); };
      el.appendChild(r);
    });
    this.el.appendChild(el);
    const br = btn.getBoundingClientRect(), pr = this.el.getBoundingClientRect();
    el.style.right = Math.max(10, pr.right - br.right - 60) + 'px';
    const close = ev => { if (!el.contains(ev.target)) { el.remove(); document.removeEventListener('mousedown', close, true); } };
    setTimeout(() => document.addEventListener('mousedown', close, true), 0);
  },
  popSpeed(btn) {
    const v = this.video;
    this.pop(btn, [{ title: 'Oynatma hızı' }, ...[0.5, 0.75, 1, 1.25, 1.5, 2].map(s => ({ label: s === 1 ? 'Normal' : s + 'x', on: v.playbackRate === s, onClick: () => { v.playbackRate = s; this.osd(s + 'x', 700); } }))]);
  },
  // ------------------------------------------------------------- ses dili / altyazı
  isTurkish(lang, label) { return /^(tr|tur)\b/i.test(String(lang || '')) || /türk|turk|dublaj/i.test(String(label || '')); },
  langMatch(pref, lang, label) {
    const l = String(lang || '').toLowerCase(), n = String(label || '').toLowerCase();
    if (pref === 'tr') return this.isTurkish(lang, label);
    if (pref === 'en') return /^(en|eng)\b/.test(l) || /engl|ingiliz|original|orijinal/.test(n);
    return false;
  },
  /** ses parçalarını {lang,label,on} listesi olarak ver (hls veya yerel video) */
  audioList() {
    const v = this.video;
    if (this.engineType === 'hls' && this.engine && this.engine.audioTracks && this.engine.audioTracks.length) return this.engine.audioTracks.map((t, i) => ({ lang: t.lang, label: t.name, on: this.engine.audioTrack === i }));
    const out = [];
    if (v.audioTracks) for (let j = 0; j < v.audioTracks.length; j++) out.push({ lang: v.audioTracks[j].language, label: v.audioTracks[j].label, on: v.audioTracks[j].enabled });
    return out;
  },
  /** tercih edilen ses dilini (Ayarlar › Altyazı ve Ses) kendiliğinden seç.
      'orig' = orijinal dil: birden fazla ses varsa Türkçe dublaj olmayanı seç (adında "original/orijinal" geçen öncelikli). */
  pickAudio() {
    const pref = App.settings.audioLang;
    if (!pref || !this.src) return;
    const list = this.audioList();
    if (list.length < 2) return;
    let i = -1;
    if (pref === 'orig') {
      i = list.findIndex(t => /orig|orjinal|orijinal/i.test(t.label || ''));
      if (i < 0) i = list.findIndex(t => !this.isTurkish(t.lang, t.label) && (t.lang || t.label));
    } else i = list.findIndex(t => this.langMatch(pref, t.lang, t.label));
    if (i < 0 || list[i].on) return;
    if (this.engineType === 'hls' && this.engine && this.engine.audioTracks && this.engine.audioTracks.length) this.engine.audioTrack = i;
    else { const at = this.video.audioTracks; for (let j = 0; j < at.length; j++) at[j].enabled = j === i; }
    api.log('info', 'player', 'audio track chosen', { pref, lang: list[i].lang, label: list[i].label });
  },
  /** şu an çalan ses Türkçe mi (dublaj)? bilinmiyorsa başlığa bak */
  audioIsTurkish() {
    const list = this.audioList(), cur = list.find(t => t.on);
    if (cur && (cur.lang || cur.label)) return this.isTurkish(cur.lang, cur.label);
    if (list.length > 1) return false;
    const name = (this.src && this.src.item && this.src.item.name) || (this.src && this.src.title) || '';
    return /dublaj|trdub|tr\s*dub/i.test(name) && !/altyaz/i.test(name);
  },
  disableNativeSubs() {
    if (this.engineType === 'hls' && this.engine) { try { this.engine.subtitleTrack = -1; } catch {} }
    [...this.video.textTracks].forEach(t => { t.mode = 'disabled'; });
  },
  toggleSubs() {
    if (Subs.active) { Subs.turnOff(); this.osd(icon('subtitles') + 'Altyazı kapalı', 900); }
    else if (Subs.turnOn()) this.osd(icon('subtitles') + 'Altyazı açık', 900);
    else if (this.src && this.src.kind !== 'live') {
      this.osd(icon('subtitles') + 'Altyazı aranıyor…', 1500);
      Subs.savePref({ off: false });
      Subs.auto(this.src, Subs.pref(this.src)).catch(e => toast(e.message, 'err', 5000));
    }
  },
  async loadSubFile() {
    try {
      const r = await api.subs.openFile();
      if (r && Subs.loadText(r.text, r.name, { type: 'file', name: r.name })) this.osd(icon('subtitles') + 'Altyazı yüklendi', 1200);
    } catch (e) { toast(e.message, 'err'); }
  },
  popTracks(btn) {
    const items = [];
    const v = this.video;
    const vod = this.src && (this.src.kind === 'movie' || this.src.kind === 'episode');
    const again = () => setTimeout(() => { if (!$('.p-pop', this.el)) this.popTracks(btn); }, 0);
    let hasNativeSubs = false;
    if (this.engineType === 'hls' && this.engine) {
      const hls = this.engine;
      if (hls.levels && hls.levels.length > 1) {
        items.push({ title: 'Kalite' });
        items.push({ label: 'Otomatik', on: hls.autoLevelEnabled, onClick: () => { hls.currentLevel = -1; } });
        hls.levels.forEach((l, i) => items.push({ label: l.height ? `${l.height}p` + (l.bitrate ? ` (${Math.round(l.bitrate / 1000)} kbps)` : '') : `Seviye ${i + 1}`, on: !hls.autoLevelEnabled && hls.currentLevel === i, onClick: () => { hls.currentLevel = i; } }));
      }
      if (hls.audioTracks && hls.audioTracks.length > 1) {
        items.push({ title: 'Ses dili' });
        hls.audioTracks.forEach((t, i) => items.push({ label: t.name || t.lang || `Ses ${i + 1}`, on: hls.audioTrack === i, onClick: () => { hls.audioTrack = i; Subs.audioCheck(true); } }));
      }
    }
    if (v.audioTracks && v.audioTracks.length > 1) {
      items.push({ title: 'Ses dili' });
      for (let i = 0; i < v.audioTracks.length; i++) {
        const t = v.audioTracks[i];
        items.push({ label: t.label || t.language || `Ses ${i + 1}`, on: t.enabled, onClick: () => { for (let j = 0; j < v.audioTracks.length; j++) v.audioTracks[j].enabled = j === i; Subs.audioCheck(true); } });
      }
    }

    items.push({ title: 'Altyazı' });
    items.push({ label: 'Kapalı', on: !Subs.active && !this.nativeSubOn(), onClick: () => { Subs.turnOff(); this.disableNativeSubs(); } });
    if (Subs.cues.length) items.push({ label: (Subs.source && Subs.source.type === 'file' ? 'Dosya: ' : 'Türkçe • ') + Subs.label, on: Subs.active, onClick: () => { Subs.turnOn(); this.disableNativeSubs(); } });
    if (this.engineType === 'hls' && this.engine && this.engine.subtitleTracks && this.engine.subtitleTracks.length) {
      hasNativeSubs = true;
      const hls = this.engine;
      hls.subtitleTracks.forEach((t, i) => items.push({ label: 'Yayın: ' + (t.name || t.lang || `Altyazı ${i + 1}`), on: hls.subtitleTrack === i && !Subs.active, onClick: () => { Subs.turnOff(); hls.subtitleTrack = i; hls.subtitleDisplay = true; } }));
    } else if (v.textTracks && v.textTracks.length) {
      hasNativeSubs = true;
      [...v.textTracks].forEach((t, i) => items.push({ label: 'Yayın: ' + (t.label || t.language || `Altyazı ${i + 1}`), on: t.mode === 'showing', onClick: () => { Subs.turnOff(); [...v.textTracks].forEach((x, j) => x.mode = j === i ? 'showing' : 'disabled'); } }));
    }
    if (vod) {
      if (!App.settings.osApiKey) {
        items.push({ label: 'Otomatik Türkçe altyazı için anahtar ekle…', onClick: () => { this.collapse(); App.go('settings', { sec: 'subs' }); } });
      } else if (Subs.searching) {
        items.push({ title: 'Türkçe altyazılar aranıyor…' });
      } else if (Subs.resultsFor !== Subs.srcKey(this.src)) {
        const src = this.src;
        items.push({ title: 'Türkçe altyazılar aranıyor…' });
        Subs.search(src).then(() => { if (this.src === src && $('.p-pop[data-for=tracks]', this.el)) { this.closePops(); this.popTracks(btn); } })
          .catch(e => { toast(e.message, 'err', 5000); });
      } else if (Subs.results.length) {
        items.push({ title: `Bulunan Türkçe altyazılar (${Subs.results.length})` });
        Subs.results.slice(0, 10).forEach(r => {
          const cur = Subs.source && String(Subs.source.fileId) === String(r.fileId);
          const tags = [r.hi ? 'işitme engelli' : '', r.ai || r.machine ? 'makine çevirisi' : '', r.downloads ? `${fmtNum(r.downloads)} indirme` : ''].filter(Boolean).join(' • ');
          items.push({ label: (r.release || r.fileName || 'Altyazı').slice(0, 60) + (tags ? `  (${tags})` : ''), on: cur && Subs.active, onClick: () => { Subs.useResult(r, { quiet: false }); } });
        });
      } else items.push({ title: 'Çevrim içi Türkçe altyazı bulunamadı' });
    }
    items.push({ label: 'Dosyadan altyazı yükle… (veya dosyayı sürükleyip bırakın)', onClick: () => this.loadSubFile() });

    if (Subs.cues.length && Subs.active) {
      const tot = Subs.offset + Subs.manual;
      items.push({ title: `Senkron: ${tot >= 0 ? '+' : ''}${tot.toFixed(1)} sn${Subs.offset ? ' (otomatik ' + (Subs.offset >= 0 ? '+' : '') + Subs.offset.toFixed(1) + ')' : ''}` });
      items.push({ label: 'Altyazı erken geliyor  →  geciktir 0,5 sn  (H)', onClick: () => { Subs.nudge(0.5); again(); } });
      items.push({ label: 'Altyazı geç geliyor  →  öne al 0,5 sn  (G)', onClick: () => { Subs.nudge(-0.5); again(); } });
      if (Subs.manual) items.push({ label: 'Elle ayarı sıfırla', onClick: () => { Subs.manual = 0; Subs.savePref({ manual: 0 }); Subs.lastIdx = -2; again(); } });
      items.push({ label: 'Sese göre otomatik senkron', on: !!App.settings.subSync, onClick: async () => { await App.saveSettings({ subSync: !App.settings.subSync }); if (App.settings.subSync) AudioSync.begin(Subs); again(); } });
    }
    if (!vod && !hasNativeSubs && !(v.audioTracks && v.audioTracks.length > 1)) items.push({ label: 'Çoklu ses için VLC ile aç', onClick: () => this.action('vlc') });
    this.pop(btn, items);
  },
  nativeSubOn() {
    if (this.engineType === 'hls' && this.engine) return this.engine.subtitleTrack >= 0;
    return [...this.video.textTracks].some(t => t.mode === 'showing');
  },
  popSleep(btn) {
    const set = min => {
      clearTimeout(this.sleepTimer); clearInterval(this.sleepTick);
      const tag = $('.p-sleep', this.el);
      if (!min) { this.sleepAt = 0; tag.classList.add('hidden'); toast('Uyku zamanlayıcı kapatıldı'); return; }
      this.sleepAt = Date.now() + min * 60000;
      this.sleepTimer = setTimeout(() => { this.close(); toast('Uyku zamanlayıcı: oynatma durduruldu', 'info', 6000); tag.classList.add('hidden'); }, min * 60000);
      const upd = () => { tag.innerHTML = icon('moon') + 'Uyku: ' + fmtTime((this.sleepAt - Date.now()) / 1000); };
      upd(); tag.classList.remove('hidden'); this.sleepTick = setInterval(upd, 1000);
      toast(`Oynatma ${min} dk sonra durdurulacak`, 'ok');
    };
    this.pop(btn, [{ title: 'Uyku zamanlayıcı' }, { label: 'Kapalı', on: !this.sleepAt, onClick: () => set(0) },
      ...[15, 30, 45, 60, 90, 120].map(m => ({ label: m + ' dakika', on: false, onClick: () => set(m) }))]);
  },

  renderInfo() {
    const v = this.video, mi = this.mediaInfo || {}, st = this.stats || {};
    const q = v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality() : {};
    let buf = 0;
    if (v.buffered.length) buf = v.buffered.end(v.buffered.length - 1) - v.currentTime;
    let level = '';
    if (this.engineType === 'hls' && this.engine && this.engine.levels && this.engine.levels[this.engine.currentLevel]) {
      const l = this.engine.levels[this.engine.currentLevel]; level = `${l.videoCodec || ''} ${l.audioCodec || ''} ${Math.round((l.bitrate || 0) / 1000)} kbps`;
    }
    $('.p-info', this.el).innerHTML = [
      `Motor: ${this.engineType}${this.bridgeInfo ? ' + köprü (' + ({ passthrough: 'doğrudan', audio: 'ses → AAC', full: 'ses+görüntü dönüştürme' }[this.bridgeInfo.mode] || this.bridgeInfo.mode) + ')' : ''}`,
      this.bridgeInfo && this.bridgeInfo.audio ? `Kaynak: ${this.bridgeInfo.video || '?'} / ${this.bridgeInfo.audio}` : '',
      `Çözünürlük: ${v.videoWidth}×${v.videoHeight}${mi.fps ? ' @ ' + Math.round(mi.fps) + 'fps' : ''}`,
      mi.videoCodec ? `Video: ${mi.videoCodec}` : '', mi.audioCodec ? `Ses: ${mi.audioCodec}${mi.audioSampleRate ? ' ' + mi.audioSampleRate + 'Hz' : ''}` : '',
      level ? `Akış: ${level}` : '',
      st.speed ? `Hız: ${(st.speed * 8 / 1000).toFixed(2)} Mbps` : '',
      `Tampon: ${buf.toFixed(1)} sn`,
      `Kare: ${q.totalVideoFrames || 0} (düşen ${q.droppedVideoFrames || 0})`,
      this.retries ? `Yeniden bağlanma: ${this.retries}` : '',
      this.jitter ? `Canlı tampon hedefi: ${this.jitter.target} sn (takılma: ${this.jitter.underruns})` : '',
      this.bridgeInfo && this.bridgeInfo.sourceGaps ? `Kaynak kesintisi (sağlayıcı): ${this.bridgeInfo.sourceGaps}` : ''
    ].filter(Boolean).map(esc).join('<br>');
  },

  async screenshot() {
    try {
      const v = this.video;
      const c = document.createElement('canvas');
      c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0);
      const blob = await new Promise(r => c.toBlob(r, 'image/png'));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      toast('Ekran görüntüsü panoya kopyalandı', 'ok');
    } catch (e) { toast('Ekran görüntüsü alınamadı (yayın kaynağı izin vermiyor)', 'err'); }
  },

  // ------------------------------------------------------------- ui helpers
  busy(on) { $('.p-center .spinner', this.el).classList.toggle('hidden', !on); },
  hideMsg() { $('.p-msg', this.el).classList.add('hidden'); },
  osd(html, ms = 900, interactive) {
    const o = $('.p-osd', this.el);
    o.innerHTML = html; o.classList.add('show');
    o.style.pointerEvents = interactive ? 'auto' : 'none';
    clearTimeout(this._osdT);
    this._osdT = setTimeout(() => { o.classList.remove('show'); o.style.pointerEvents = 'none'; }, ms);
  },
  wake() {
    this.el.classList.remove('idle');
    if (this.mode === 'full') document.body.classList.add('show-chrome');
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.idle(), 3000);
  },
  idle() {
    if (this.video.paused || $('.p-pop', this.el) || $('.p-side.open', this.el)) return;
    this.el.classList.add('idle');
    document.body.classList.remove('show-chrome');
  },

  onKey(e) {
    if (this.mode === 'hidden' || !this.src) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable) && !t.closest('.p-vol')) return;
    const full = this.mode === 'full';
    if (document.querySelector('.modal-wrap') || (!full && document.querySelector('.sheet-wrap'))) return;
    const k = e.key;
    let handled = true;
    if (k === ' ' || k === 'k' || k === 'K') this.togglePlay();
    else if (k === 'f' || k === 'F' || (k === 'Enter' && full)) { if (!full) this.expand(); else this.toggleFullscreen(); }
    else if (k === 'Escape' && full) { if ($('.p-side.open', this.el)) { $('.p-side', this.el).classList.remove('open'); this.el.classList.remove('side-open'); } else if (document.body.classList.contains('fullscreen')) api.win.setFullscreen(false); else this.collapse(); }
    else if (k === 'm' || k === 'M') this.video.muted = !this.video.muted;
    else if (k === 'ArrowRight' && full) this.src.kind === 'live' ? this.zap(1) : this.seekBy(e.shiftKey ? 60 : 10);
    else if (k === 'ArrowLeft' && full) this.src.kind === 'live' ? this.zap(-1) : this.seekBy(e.shiftKey ? -60 : -10);
    else if (k === 'ArrowUp' && full) this.setVolume(this.video.volume + 0.05);
    else if (k === 'ArrowDown' && full) this.setVolume(this.video.volume - 0.05);
    else if (k === 'PageUp' || k === 'MediaTrackPrevious') this.zap(-1);
    else if (k === 'PageDown' || k === 'MediaTrackNext') this.zap(1);
    else if ((k === 'l' || k === 'L') && full && this.src.kind === 'live') this.action('list');
    else if ((k === 'i' || k === 'I') && full) this.action('info');
    else if ((k === 'a' || k === 'A') && full) this.cycleAspect();
    else if (k === 'p' || k === 'P') this.togglePip();
    else if (k === 'v' || k === 'V') this.action('vlc');
    else if ((k === 'c' || k === 'C') && this.src.kind !== 'live') this.toggleSubs();
    else if ((k === 'g' || k === 'G') && Subs.cues.length) Subs.nudge(e.shiftKey ? -0.5 : -0.1);
    else if ((k === 'h' || k === 'H') && Subs.cues.length) Subs.nudge(e.shiftKey ? 0.5 : 0.1);
    else if (/^[0-9]$/.test(k) && full && this.src.kind === 'live') this.zapDigit(k);
    else handled = false;
    if (handled) { e.preventDefault(); e.stopPropagation(); this.wake(); }
  }
};

window.Player = Player;
