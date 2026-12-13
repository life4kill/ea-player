'use strict';
/* Oynatıcı: Samsung AVPlay (TV'nin donanım oynatıcısı — 4K/HEVC/AC3/HLS/MKV doğrudan).
   Tarayıcıda deneme için <video> yedeği var.
   Tek bağlantılı hesaplar: yeni yayın açmadan önce eskisi her zaman tamamen kapatılır. */

const IS_TV = typeof webapis !== 'undefined' && !!webapis.avplay;

/* ---------- AVPlay ---------- */
const AVBackend = {
  name: 'avplay',
  r: [0, 0, 1920, 1080],
  open(url, cb, opt) {
    const av = webapis.avplay;
    opt = opt || {};
    this.close();
    av.open(url);
    // NOT: sayfada <object type="application/avplayer"> KULLANILMAZ — Tizen 9'da canlı yayında ekranın ortasına
    // yarı saydam bir iz çiziyordu. AVPlay görüntüyü setDisplayRect ile kendi katmanına çizer, nesne gerekmez.
    this.rect.apply(this, this.r);
    try { av.setSilentSubtitle(true); } catch (e) {}
    this.aspect(App.settings.aspect);
    try { av.setStreamingProperty('USER_AGENT', App.settings.userAgent || 'VLC/3.0.21 LibVLC/3.0.21'); } catch (e) {}
    // 4K içerikte TV'nin UHD çözücüsünü aç; HLS'de en yüksek kaliteden başla
    // 4K panelli TV'de UHD çözücü her yayında açık: yayının çözünürlüğü önceden bilinmez, kapalıyken 4K yayın düşük kalitede çözülür
    if (opt.uhd || this.uhdPanel()) { try { av.setStreamingProperty('SET_MODE_4K', 'TRUE'); } catch (e) {} }
    if (/\.m3u8(\?|$)/i.test(url)) { try { av.setStreamingProperty('ADAPTIVE_INFO', 'STARTBITRATE=HIGHEST|SKIPBITRATE=LOWEST'); } catch (e) { try { av.setStreamingProperty('ADAPTIVE_INFO', 'STARTBITRATE=HIGHEST'); } catch (e2) {} } }
    // tampon: canlıda hızlı başlangıç + takılmada biraz daha fazla tampon
    try {
      av.setBufferingParam('PLAYER_BUFFER_FOR_PLAY', 'PLAYER_BUFFER_SIZE_IN_SECOND', opt.live ? 2 : 4);
      av.setBufferingParam('PLAYER_BUFFER_FOR_RESUME', 'PLAYER_BUFFER_SIZE_IN_SECOND', opt.live ? 6 : 8);
    } catch (e) {}
    this.listen(cb);
  },
  listen(cb) {
    const av = webapis.avplay;
    av.setListener({
      onbufferingstart: () => cb.onBuffering && cb.onBuffering(true),
      onbufferingprogress: p => cb.onBufferPct && cb.onBufferPct(p),
      onbufferingcomplete: () => cb.onBuffering && cb.onBuffering(false),
      oncurrentplaytime: () => {},
      onstreamcompleted: () => cb.onEnd && cb.onEnd(),
      onerror: t => cb.onError && cb.onError(String(t)),
      onevent: () => {},
      onsubtitlechange: (dur, text) => cb.onSub && cb.onSub(text, dur),
      ondrmevent: () => {}
    });
    av.prepareAsync(() => cb.onReady && cb.onReady(), e => cb.onError && cb.onError(e && (e.name || e.message) || 'PREPARE'));
  },
  uhdPanel() {
    if (this._uhd === undefined) { try { this._uhd = !!webapis.productinfo.isUdPanelSupported(); } catch (e) { this._uhd = false; } }
    return this._uhd;
  },
  play() { try { webapis.avplay.play(); } catch (e) { console.warn(e); } },
  rect(x, y, w, h) { this.r = [x, y, w, h]; try { webapis.avplay.setDisplayRect(x, y, w, h); } catch (e) {} },
  aspect(m) {
    const mode = m === 'full' ? 'PLAYER_DISPLAY_MODE_FULL_SCREEN' : m === 'auto' ? 'PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO' : 'PLAYER_DISPLAY_MODE_LETTER_BOX';
    try { webapis.avplay.setDisplayMethod(mode); } catch (e) {}
  },
  pause() { try { webapis.avplay.pause(); } catch (e) {} },
  state() { try { return webapis.avplay.getState(); } catch (e) { return 'NONE'; } },
  paused() { return this.state() === 'PAUSED'; },
  time() { try { return webapis.avplay.getCurrentTime() / 1000; } catch (e) { return 0; } },
  duration() { try { return webapis.avplay.getDuration() / 1000; } catch (e) { return 0; } },
  seek(sec, ok, err) { try { webapis.avplay.seekTo(Math.max(0, Math.floor(sec * 1000)), ok || (() => {}), err || (() => {})); } catch (e) { err && err(e); } },
  tracks() {
    try {
      return webapis.avplay.getTotalTrackInfo().map(t => {
        let info = {}; try { info = JSON.parse(t.extra_info); } catch (e) {}
        return { index: t.index, type: t.type, lang: String(info.language || info.track_lang || '').toLowerCase(), info };
      });
    } catch (e) { return []; }
  },
  current(type) {
    try { const c = webapis.avplay.getCurrentStreamInfo().find(s => s.type === type); return c ? c.index : -1; } catch (e) { return -1; }
  },
  select(type, index) { try { webapis.avplay.setSelectTrack(type, index); return true; } catch (e) { console.warn('track', e); return false; } },
  /* çalan yayının teknik bilgisi: {VIDEO:{width,height,fourcc,framerate,bit_rate}, AUDIO:{fourcc,channels,...}, bandwidth} */
  streamInfo() {
    const out = {};
    try {
      webapis.avplay.getCurrentStreamInfo().forEach(st => {
        let x = {}; try { x = JSON.parse(st.extra_info); } catch (e) {}
        const l = {}; Object.keys(x).forEach(k => { l[k.toLowerCase()] = x[k]; });
        out[st.type] = l;
      });
    } catch (e) {}
    try { const bw = +webapis.avplay.getStreamingProperty('CURRENT_BANDWIDTH'); if (bw > 0) out.bandwidth = bw; } catch (e) {}
    return out;
  },
  silentSubs(on) { try { webapis.avplay.setSilentSubtitle(!!on); } catch (e) {} },
  close() { try { webapis.avplay.stop(); } catch (e) {} try { webapis.avplay.close(); } catch (e) {} }
};

/* ---------- tarayıcı yedeği (yalnızca bilgisayarda deneme) ---------- */
const HTMLBackend = {
  name: 'html5',
  open(url, cb) {
    this.close();
    const v = this.v = document.createElement('video');
    v.className = 'html-video'; v.autoplay = false; v.src = url;
    this.rect.apply(this, this.r || [0, 0, 1920, 1080]); this.aspect(App.settings.aspect);
    $('#video-plane').appendChild(v);
    v.addEventListener('loadedmetadata', () => cb.onReady && cb.onReady(), { once: true });
    v.addEventListener('waiting', () => cb.onBuffering && cb.onBuffering(true));
    v.addEventListener('playing', () => cb.onBuffering && cb.onBuffering(false));
    v.addEventListener('ended', () => cb.onEnd && cb.onEnd());
    v.addEventListener('error', () => cb.onError && cb.onError('HTML5_' + (v.error && v.error.code)));
  },
  play() { this.v && this.v.play().catch(() => {}); },
  rect(x, y, w, h) { this.r = [x, y, w, h]; if (this.v) Object.assign(this.v.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }); },
  aspect(m) { if (this.v) this.v.style.objectFit = m === 'full' ? 'fill' : 'contain'; },
  pause() { this.v && this.v.pause(); },
  state() { return !this.v ? 'NONE' : this.v.paused ? 'PAUSED' : 'PLAYING'; },
  paused() { return !this.v || this.v.paused; },
  time() { return this.v ? this.v.currentTime : 0; },
  duration() { return this.v && isFinite(this.v.duration) ? this.v.duration : 0; },
  seek(sec, ok) { if (this.v) this.v.currentTime = sec; ok && ok(); },
  tracks() {
    const v = this.v, out = [];
    if (v && v.audioTracks) for (let i = 0; i < v.audioTracks.length; i++) out.push({ index: i, type: 'AUDIO', lang: (v.audioTracks[i].language || '').toLowerCase(), info: { label: v.audioTracks[i].label } });
    return out;
  },
  current(type) { const v = this.v; if (type === 'AUDIO' && v && v.audioTracks) for (let i = 0; i < v.audioTracks.length; i++) if (v.audioTracks[i].enabled) return i; return -1; },
  select(type, index) { const v = this.v; if (type === 'AUDIO' && v && v.audioTracks) { for (let i = 0; i < v.audioTracks.length; i++) v.audioTracks[i].enabled = i === index; return true; } return false; },
  silentSubs() {},
  streamInfo() { const v = this.v; return v && v.videoWidth ? { VIDEO: { width: v.videoWidth, height: v.videoHeight } } : {}; },
  close() { if (this.v) { this.v.pause(); this.v.removeAttribute('src'); this.v.load(); this.v.remove(); this.v = null; } }
};

const AV = IS_TV ? AVBackend : HTMLBackend;

const LANGS = { tur: 'Türkçe', tr: 'Türkçe', eng: 'İngilizce', en: 'İngilizce', ger: 'Almanca', deu: 'Almanca', de: 'Almanca', fre: 'Fransızca', fra: 'Fransızca', fr: 'Fransızca',
  spa: 'İspanyolca', es: 'İspanyolca', ita: 'İtalyanca', it: 'İtalyanca', rus: 'Rusça', ru: 'Rusça', ara: 'Arapça', ar: 'Arapça', jpn: 'Japonca', ja: 'Japonca',
  kor: 'Korece', ko: 'Korece', por: 'Portekizce', pt: 'Portekizce', hin: 'Hintçe', chi: 'Çince', zho: 'Çince', und: 'Bilinmiyor' };
const isTr = l => /^(tur|tr|tür|turkish)/i.test(l || '');
function langName(l) { return LANGS[(l || '').toLowerCase()] || (l ? l.toUpperCase() : 'Bilinmiyor'); }

const Player = {
  ctx: null, url: '', open_: false, osdT: 0, tick: 0, seekTarget: null, seekT: 0, seekStep: 10, lastSeekKey: 0, lastSeekApply: 0, holdStart: 0,
  retries: 0, ppTick: 0, zapT: 0, zapNum: '', lastSave: 0, ready: false, playToken: 0,

  init() {
    this.el = $('#player');
    this.el.innerHTML =
      '<div class="p-top"><div class="p-title"></div><div class="p-sub"></div><div class="p-tech"></div><div class="p-clock"></div></div>' +
      '<div class="p-spin"><div class="spinner"></div><div class="p-pct"></div></div>' +
      '<div class="p-msg"></div>' +
      '<div class="p-live"></div>' +
      '<div class="p-zap"></div>' +
      '<div class="p-hud"><span class="hd-ic"></span><span class="hd-t"></span><div class="hd-bar"><i></i></div></div>' +
      '<div class="p-bottom">' +
      '  <div class="p-bar"><div class="p-buf"></div><div class="p-pos"></div><div class="p-knob"></div><div class="p-seek"></div></div>' +
      '  <div class="p-times"><span class="p-cur">0:00</span><span class="p-right"><span class="p-dur"></span><span class="p-end"></span></span></div>' +
      '  <div class="p-btns" data-list="h"></div>' +
      '</div>';
    SubView.init(this.el);
    this.btns = $('.p-btns', this.el);
    document.addEventListener('visibilitychange', () => this.onVisibility());
  },

  /* ctx: {item, ep?, episodes?, channels?, index?, startAt?} */
  async open(ctx) {
    if (this.mini) { this.mini = false; document.body.classList.remove('mini'); AV.rect(0, 0, 1920, 1080); this.open_ = false; }
    if (!this.open_) {
      this.open_ = true;
      document.body.classList.add('playing'); document.documentElement.classList.add('playing');
      this.layer = Nav.push({ el: this.el, onKey: k => this.onKey(k), onBack: () => this.back() });
    }
    this.ctx = ctx;
    this.start(ctx.startAt || 0);
  },

  isLive() { return this.ctx && this.ctx.item.kind === 'live'; },
  key() {
    const c = this.ctx; if (!c) return '';
    return App.acc.id + ':' + c.item.kind + ':' + c.item.id + (c.ep ? ':' + c.ep.id : '');
  },

  async start(startAt) {
    const c = this.ctx;
    const token = ++this.playToken;
    this.ready = false; this.retries = this.retries || 0;
    clearInterval(this.tick);
    SubView.clear();
    this.setTitle();
    this.buildButtons();
    this.spin(true); this.msg('');
    $('.p-tech', this.el).innerHTML = '';
    if (this.isLive()) this.showLiveInfo();
    this.showOsd(5000);
    AV.close();
    await sleep(this.retries ? 1500 : 150);              // tek bağlantılı hesaplarda sunucu eski bağlantıyı bıraksın
    if (token !== this.playToken) return;
    this.url = App.src.streamUrl(c.item, c.ep);
    // canlıda seçili biçim (m3u8/ts) açılmazsa öbürü denenir
    if (c.altFmt && this.isLive()) this.url = /\.m3u8(\?|$)/.test(this.url) ? this.url.replace(/\.m3u8(\?|$)/, '.ts$1') : this.url.replace(/\.ts(\?|$)/, '.m3u8$1');
    try {
      AV.open(this.url, {
        onReady: () => this.onReady(token, startAt),
        onError: e => this.onError(token, e),
        onEnd: () => this.onEnd(token),
        onBuffering: b => { if (token === this.playToken) this.spin(b); },
        onBufferPct: pc => { if (token === this.playToken) $('.p-pct', this.el).textContent = pc > 0 && pc < 100 ? '%' + pc : ''; },
        onSub: (text, dur) => SubView.showEmbedded(text, dur)
      }, { live: this.isLive(), uhd: /\b(4K|UHD|2160p?)\b/i.test(c.item.name + ' ' + (c.item.catName || '')) });
    } catch (e) { this.onError(token, e.message || String(e)); }
    if (this.isLive()) {
      History.addLive(c.item);
      // "önceki kanal" tuşu için son iki kanalı hatırla
      if (!this.lastLive || this.lastLive.item.id !== c.item.id) { this.prevLive = this.lastLive; this.lastLive = { item: c.item, index: c.index, channels: c.channels }; }
    }
    this.stallAt = 0; this.stallT = -1;
  },
  /* önceki kanala dön (kumandadaki PRE-CH tuşu) */
  prevChannel() {
    const p = this.prevLive; if (!p || !this.isLive()) return;
    Object.assign(this.ctx, { item: p.item, index: p.index, channels: p.channels || this.ctx.channels, altFmt: false });
    this.setTitle(); this.showLiveInfo(); this.showOsd(5000);
    clearTimeout(this.zapT); AV.close(); this.playToken++; this.spin(true);
    this.zapT = setTimeout(() => this.start(0), 300);
  },

  onReady(token, startAt) {
    if (token !== this.playToken) return;
    this.ready = true; this.retries = 0;
    // TV'nin yayın içi altyazı/CC katmanını KENDİSİ çizmesin (canlıda ekranda boş yarı saydam kutu bırakıyordu);
    // altyazı gerekiyorsa uygulama kendisi çizer (useEmbedded bunu açar)
    SubView.embedded = false; AV.silentSubs(true);
    const go = () => {
      AV.play();
      if (!SubView.embedded) AV.silentSubs(true);
      this.spin(false);
      this.pickAudio();
      this.autoSubs();
      this.tick = setInterval(() => this.onTick(), 100);
      setTimeout(() => this.updateTech(), 1500); setTimeout(() => this.updateTech(), 6000);
    };
    if (startAt > 5 && !this.isLive()) AV.seek(startAt, go, go); else go();
  },

  onError(token, e) {
    if (token !== this.playToken) return;
    console.warn('player error', e);
    if (this.isLive() && this.retries >= 1 && !this.ctx.altFmt && App.src.base) { this.ctx.altFmt = true; this.retries = 0; this.msg('Başka yayın biçimi deneniyor…'); this.start(0); return; }
    if (this.retries < 2) { this.retries++; this.msg('Bağlantı yeniden deneniyor…'); this.start(this.isLive() ? 0 : this.lastPos || 0); return; }
    this.retries = 0;
    this.spin(false);
    const m = /CONNECTION|NETWORK|TIMEOUT|403|509/i.test(e) ? 'Yayına bağlanılamadı. Hesap başka bir cihazda açık olabilir ya da yayın geçici olarak kapalı.'
      : /NOT_SUPPORTED|UNSUPPORTED|INVALID/i.test(e) ? 'Bu yayın biçimi TV tarafından desteklenmiyor.' : 'Yayın açılamadı (' + e + ').';
    if (this.mini) { toast(m, 'err', 6000); return; }
    this.msg(m + (this.isLive() && App.settings.liveFormat !== 'ts' ? '<br><small>İpucu: Ayarlar › Canlı yayın biçimi “TS” seçilerek denenebilir.</small>' : ''));
    this.showOsd(0);
  },

  onEnd(token) {
    if (token !== this.playToken) return;
    if (this.ctx.ep) {
      Progress.done(this.key());
      const next = this.nextEp();
      if (next && App.settings.autoNext !== false) { toast('Sonraki bölüm: ' + epLabel(next), 'info', 2500); this.playEp(next); return; }
    } else if (!this.isLive()) Progress.done(this.key());
    if (this.isLive()) { this.onError(token, 'STREAM_END'); return; }
    this.close();
  },

  onTick() {
    const t = AV.time();
    // donma bekçisi: oynuyor görünüp görüntü ilerlemiyorsa (IPTV'de sık olur) yayını sessizce yeniden bağla
    if (this.ready && !this.el.classList.contains('loading') && this.seekTarget == null && !AV.paused()) {
      if (t !== this.stallT) { this.stallT = t; this.stallAt = Date.now(); }
      else if (Date.now() - this.stallAt > (this.isLive() ? 9000 : 15000)) {
        this.stallAt = Date.now(); console.warn('stall → reconnect');
        if (this.mini) { this.start(0); return; }
        this.osd('Yayın takıldı, yeniden bağlanılıyor…');
        this.start(this.isLive() ? 0 : t); return;
      }
    } else this.stallAt = Date.now();
    if (!this.isLive()) this.lastPos = t;
    // görüntü ilerliyorsa gösterge kesin kapansın (bazı yayınlarda "tampon bitti" haberi gelmiyor)
    if (t !== this.lastTickT) { this.lastTickT = t; if (this.ready && this.el.classList.contains('rebuf')) this.el.classList.remove('rebuf'); }
    SubView.render(t);
    if (this.el.classList.contains('osd')) { this.updateBar(); if (++this.ppTick % 5 === 0) this.syncPP(); }
    if (!this.isLive() && Date.now() - this.lastSave > 10000 && t > 5) {
      this.lastSave = Date.now();
      Progress.save(this.key(), t, AV.duration(), this.ctx);
    }
  },

  /* ---------- ses dili ---------- */
  audioTracks() { return AV.tracks().filter(t => t.type === 'AUDIO'); },
  pickAudio() {
    const pref = App.settings.audioLang || 'orig';
    const list = this.audioTracks();
    if (list.length < 2 || !pref) return;
    const cur = AV.current('AUDIO');
    let want = null;
    if (pref === 'orig') {
      const c = list.find(t => t.index === cur);
      if (c && !isTr(c.lang)) return;                       // zaten orijinal dil
      want = list.find(t => t.lang && !isTr(t.lang) && t.lang !== 'und') || list.find(t => !isTr(t.lang));
    } else if (pref === 'tr') want = list.find(t => isTr(t.lang));
    else want = list.find(t => t.lang.indexOf(pref) === 0 || (pref === 'en' && t.lang === 'eng'));
    if (want && want.index !== cur) AV.select('AUDIO', want.index);
  },
  audioIsTurkish() {
    const list = this.audioTracks(); if (!list.length) return /dublaj|tr dub|trdub/i.test(this.ctx.item.name);
    const c = list.find(t => t.index === AV.current('AUDIO')) || list[0];
    return isTr(c.lang);
  },

  /* ---------- altyazı ---------- */
  subPref() { return DB.get('subpref:' + this.key(), {}); },
  saveSubPref(p) { DB.set('subpref:' + this.key(), Object.assign(this.subPref(), p)); },
  subReq() {
    const c = this.ctx, it = c.item;
    if (c.ep) return { kind: 'episode', title: it.name, tmdbId: (c.info && c.info.tmdbId) || it.tmdb, season: c.ep.season, episode: c.ep.episode };
    return { kind: 'movie', title: it.name, year: it.year, tmdbId: (c.info && c.info.tmdbId) || it.tmdb };
  },
  async autoSubs() {
    if (this.isLive()) return;
    const token = this.playToken;
    const pref = this.subPref();
    SubView.manual = pref.manual || 0;
    if (pref.off) return;
    // 1) yayının içinde Türkçe altyazı varsa onu kullan
    const text = AV.tracks().filter(t => t.type === 'TEXT');
    const trText = text.find(t => isTr(t.lang));
    if (trText && !pref.fileId) { this.useEmbedded(trText); return; }
    if (text.length) AV.silentSubs(true);
    // 2) OpenSubtitles
    if (!App.settings.subAuto || !App.settings.osApiKey) return;
    if (App.settings.subSkipDubbed !== false && this.audioIsTurkish() && !pref.fileId) return;   // Türkçe dublaj: altyazı gereksiz
    try {
      const list = await OS.search(this.subReq());
      if (token !== this.playToken) return;
      this.subResults = list;
      if (!list.length) { this.osd('Türkçe altyazı bulunamadı'); return; }
      const pick = (pref.fileId && list.find(x => String(x.fileId) === String(pref.fileId))) || list[0];
      await this.useOnline(pick, token, true);
    } catch (e) { if (token === this.playToken && e.code !== 'NOKEY') this.osd(e.message); }
  },
  useEmbedded(track) {
    AV.silentSubs(false);
    AV.select('TEXT', track.index);
    SubView.cues = []; SubView.embedded = true; SubView.active = true; SubView.label = langName(track.lang) + ' (yayın içi)';
    this.saveSubPref({ off: false, fileId: '' });
  },
  async useOnline(r, token, quiet) {
    token = token || this.playToken;
    this.spinSub = true;
    try {
      const d = await OS.download(r.fileId);
      if (token !== this.playToken) return;
      AV.silentSubs(true);
      if (!SubView.load(d.text, r.release || 'Türkçe')) { this.osd('Altyazı dosyası okunamadı'); return; }
      SubView.manual = this.subPref().manual || 0;
      this.saveSubPref({ off: false, fileId: String(r.fileId) });
      this.osd(quiet ? 'Türkçe altyazı açıldı' : 'Altyazı yüklendi');
      if (d.remaining !== undefined && d.remaining <= 2) toast('OpenSubtitles: bugün ' + d.remaining + ' indirme hakkı kaldı', 'info', 5000);
    } catch (e) { if (token === this.playToken) this.osd(e.message); }
    finally { this.spinSub = false; }
  },
  subsOff() { SubView.active = false; SubView.render(0); SubView.paint('', ''); AV.silentSubs(true); this.saveSubPref({ off: true }); },

  /* ---------- menüler ---------- */
  async menuAudioSubs() {
    const audio = this.audioTracks(), cur = AV.current('AUDIO');
    const opts = [];
    opts.push({ label: 'Ses dili', hint: audio.length ? langName((audio.find(t => t.index === cur) || audio[0]).lang) : 'Varsayılan', value: 'audio', icon: 'audio', disabled: audio.length < 2 });
    opts.push({ label: 'Altyazı', hint: SubView.active ? (SubView.label.length > 34 ? SubView.label.slice(0, 32) + '…' : SubView.label) : 'Kapalı', value: 'subs', icon: 'subtitles' });
    opts.push({ label: 'Altyazı zamanlaması', hint: (SubView.manual > 0 ? '+' : '') + SubView.manual.toFixed(1) + ' sn', value: 'timing', icon: 'clock', disabled: !SubView.active || SubView.embedded });
    opts.push({ label: 'Görüntü oranı', hint: { full: 'Ekranı doldur', auto: 'Otomatik' }[App.settings.aspect] || 'Orijinal', value: 'aspect', icon: 'tv' });
    opts.push({ label: 'Altyazı boyutu', hint: { s: 'Küçük', m: 'Orta', l: 'Büyük', xl: 'Çok büyük' }[App.settings.subSize] || 'Orta', value: 'size', icon: 'list' });
    const v = await choose('Ses ve altyazı', opts);
    if (v === 'audio') {
      const a = await choose('Ses dili', audio.map((t, i) => ({ label: langName(t.lang) + (audio.filter(x => x.lang === t.lang).length > 1 ? ' ' + (i + 1) : ''), value: t.index, selected: t.index === cur, hint: t.info && t.info.channels ? t.info.channels + ' kanal' : '' })));
      if (a !== undefined) { AV.select('AUDIO', a); this.osd('Ses: ' + langName((audio.find(t => t.index === a) || {}).lang)); }
    } else if (v === 'subs') await this.menuSubs();
    else if (v === 'timing') this.timing();
    else if (v === 'aspect') {
      const m = await choose('Görüntü oranı', [['', 'Orijinal (siyah bant)'], ['full', 'Ekranı doldur'], ['auto', 'Otomatik']].map(x => ({ label: x[1], value: x[0], selected: (App.settings.aspect || '') === x[0] })));
      if (m !== undefined) { App.setSetting('aspect', m); AV.aspect(m); }
    }
    else if (v === 'size') {
      const s = await choose('Altyazı boyutu', [['s', 'Küçük'], ['m', 'Orta'], ['l', 'Büyük'], ['xl', 'Çok büyük']].map(x => ({ label: x[1], value: x[0], selected: (App.settings.subSize || 'm') === x[0] })));
      if (s) { App.setSetting('subSize', s); SubView.applyStyle(); }
    }
  },
  async menuSubs() {
    const opts = [{ label: 'Kapalı', value: 'off', selected: !SubView.active }];
    const text = AV.tracks().filter(t => t.type === 'TEXT');
    text.forEach(t => opts.push({ label: langName(t.lang) + ' (yayın içi)', value: 'emb:' + t.index, selected: SubView.embedded && SubView.active && AV.current('TEXT') === t.index }));
    let list = this.subResults || [];
    if (!list.length && App.settings.osApiKey) {
      this.osd('Altyazı aranıyor…');
      try { list = this.subResults = await OS.search(this.subReq()); } catch (e) { toast(e.message, 'err'); }
    }
    const curId = this.subPref().fileId;
    list.slice(0, 12).forEach(r => opts.push({ label: r.release || 'Türkçe altyazı', value: 'os:' + r.fileId, hint: (r.ai ? 'makine çevirisi · ' : '') + fmtNum(r.downloads) + ' indirme', selected: SubView.active && !SubView.embedded && String(curId) === String(r.fileId) }));
    if (!App.settings.osApiKey) opts.push({ label: 'Online altyazı için Ayarlar’a OpenSubtitles anahtarı girin', disabled: true, value: 'x' });
    else if (!list.length) opts.push({ label: 'Türkçe altyazı bulunamadı', disabled: true, value: 'x' });
    const v = await choose('Altyazı', opts, { wide: true });
    if (!v) return;
    if (v === 'off') this.subsOff();
    else if (v.indexOf('emb:') === 0) this.useEmbedded(text.find(t => String(t.index) === v.slice(4)));
    else if (v.indexOf('os:') === 0) {
      const r = list.find(x => String(x.fileId) === v.slice(3));
      if (r) { SubView.manual = 0; this.saveSubPref({ manual: 0 }); await this.useOnline(r); }
    }
  },
  /* altyazı zamanı: ◀ ▶ ile 0,25 sn kaydır (artı = altyazı daha geç gelir) */
  timing() {
    const el = h('<div class="timing"><div class="t-title">Altyazı zamanlaması</div><div class="t-row">' + icon('chevLeft') + '<span class="t-val"></span>' + icon('chevRight') + '</div>' +
      '<div class="t-hint">◀ altyazıyı öne al · ▶ altyazıyı geciktir · OK kaydet</div></div>');
    this.el.appendChild(el);
    const upd = () => { $('.t-val', el).textContent = (SubView.manual > 0 ? '+' : '') + SubView.manual.toFixed(2) + ' sn'; SubView.lastSig = -2; };
    upd();
    const layer = Nav.push({
      el, onKey: k => {
        if (k === KEY.LEFT) { SubView.manual = Math.round((SubView.manual - 0.25) * 100) / 100; upd(); return true; }
        if (k === KEY.RIGHT) { SubView.manual = Math.round((SubView.manual + 0.25) * 100) / 100; upd(); return true; }
        if (k === KEY.ENTER) { done(); return true; }
        return false;
      }, onBack: () => done()
    });
    const done = () => { this.saveSubPref({ manual: SubView.manual }); Nav.pop(layer); el.remove(); };
  },

  /* ---------- düğmeler ---------- */
  buildButtons() {
    const b = this.btns; b.innerHTML = '';
    const add = (ic, label, fn, id) => { const e = h('<div class="pbtn f"' + (id ? ' data-id="' + id + '"' : '') + '>' + icon(ic) + '<span>' + esc(label) + '</span></div>'); e._onOk = fn; b.appendChild(e); return e; };
    if (!this.isLive()) {
      add('pause', 'Duraklat', () => this.toggle(), 'pp');
      add('back10', '10 sn', () => this.seekBy(-10));
      add('fwd10', '10 sn', () => this.seekBy(10));
    }
    add('subtitles', 'Ses ve altyazı', () => this.menuAudioSubs());
    if (this.ctx.ep && this.nextEp()) add('skipFwd', 'Sonraki bölüm', () => this.playEp(this.nextEp()));
    if (this.ctx.episodes) add('list', 'Bölümler', () => this.menuEpisodes());
    if (this.isLive()) add('list', 'Kanallar', () => this.menuChannels());
  },
  syncPP() {
    const e = $('[data-id="pp"]', this.btns); if (!e) return;
    const p = AV.paused();
    e.innerHTML = icon(p ? 'play' : 'pause') + '<span>' + (p ? 'Oynat' : 'Duraklat') + '</span>';
  },

  setTitle() {
    const c = this.ctx;
    $('.p-title', this.el).textContent = c.ep ? c.item.name : (this.isLive() ? (c.item.num ? c.item.num + '  ' : '') + c.item.name : c.item.name);
    $('.p-sub', this.el).textContent = c.ep ? epLabel(c.ep) : (c.item.year || '');
    this.el.classList.toggle('live', this.isLive());
  },

  /* ---------- ekran göstergeleri ---------- */
  /* yükleniyor göstergesi: yalnızca yayın AÇILIRKEN (kanal/film başlarken) ortada görünür.
     Yayın başladıktan sonraki kısa tamponlamalarda ortada hiçbir şey çıkmaz (canlıda sürekli yanıp sönen halka olmasın). */
  spin(on) {
    if (on && this.ready) { this.el.classList.add('rebuf'); return; }
    this.el.classList.remove('rebuf');
    this.el.classList.toggle('loading', !!on); document.body.classList.toggle('mini-loading', !!on); if (!on) $('.p-pct', this.el).textContent = '';
  },
  msg(html) { const m = $('.p-msg', this.el); m.innerHTML = html ? icon('alert') + '<div>' + html + '</div>' : ''; m.classList.toggle('show', !!html); },
  osd(text) {
    let o = $('.p-osd', this.el);
    if (!o) { o = h('<div class="p-osd"></div>'); this.el.appendChild(o); }
    o.textContent = text; o.classList.add('show');
    clearTimeout(this.osdMsgT); this.osdMsgT = setTimeout(() => o.classList.remove('show'), 2200);
  },
  showOsd(ms) {
    this.el.classList.add('osd');
    SubView.setRaised(true);
    $('.p-clock', this.el).textContent = fmtClock(Date.now());
    this.updateBar(); this.syncPP(); this.updateTech();
    if (this.mini) return;
    if (!this.btns.contains(Nav.cur)) Nav.focus(this.btns.firstElementChild);
    clearTimeout(this.osdT);
    if (ms !== 0) this.osdT = setTimeout(() => this.hideOsd(), ms || 4500);
  },
  hideOsd() {
    if (this.seekTarget != null || AV.paused() || $('.p-msg.show', this.el)) { this.osdT = setTimeout(() => this.hideOsd(), 2500); return; }
    this.el.classList.remove('osd'); SubView.setRaised(false);
  },
  osdOn() { return this.el.classList.contains('osd'); },
  updateTech() {
    if (!this.ready) return;
    const i = AV.streamInfo(), v = i.VIDEO || {}, a = i.AUDIO || {};
    const b = [];
    const w = +v.width || 0, hh = +v.height || 0;
    if (w || hh) b.push(w >= 3800 || hh >= 2100 ? '4K UHD' : w >= 1900 || hh >= 1070 ? '1080p' : hh >= 700 || w >= 1270 ? '720p' : hh ? hh + 'p' : w + 'px');
    const vc = String(v.fourcc || v.codec || '').toUpperCase();
    const vcN = /HEV|HVC|H265|265/.test(vc) ? 'HEVC' : /AVC|H264|264/.test(vc) ? 'H.264' : /MPG2|MPEG2|MP2V/.test(vc) ? 'MPEG-2' : /VP9/.test(vc) ? 'VP9' : /AV1|AV01/.test(vc) ? 'AV1' : vc;
    if (vcN) b.push(vcN);
    if (/HDR|HLG|PQ|2084/i.test(JSON.stringify(v))) b.push('HDR');
    let fps = parseFloat(v.framerate || v.fps || 0); if (fps > 1000) fps /= 1000;
    if (fps > 1) b.push((Math.round(fps * 100) / 100) + ' fps');
    const br = +(i.bandwidth || v.bit_rate || v.bitrate || 0);
    if (br > 10000) b.push((br / 1e6).toFixed(br < 1e7 ? 1 : 0).replace('.', ',') + ' Mbps');
    const ac = String(a.fourcc || a.codec || '').toUpperCase();
    const acN = /EAC3|EC-3|EC3/.test(ac) ? 'Dolby Digital+' : /AC3|AC-3/.test(ac) ? 'Dolby Digital' : /AAC|MP4A/.test(ac) ? 'AAC' : /MP2|MPA/.test(ac) ? 'MP2' : /MP3/.test(ac) ? 'MP3' : /DTS/.test(ac) ? 'DTS' : ac;
    const ch = +a.channels || 0;
    const chN = ch === 1 ? 'Mono' : ch === 2 ? 'Stereo' : ch === 6 ? '5.1' : ch === 8 ? '7.1' : ch ? ch + ' kanal' : '';
    if (acN || chN) b.push([acN, chN].filter(Boolean).join(' '));
    const aud = this.audioTracks(); const cur = aud.find(t => t.index === AV.current('AUDIO'));
    if (cur && cur.lang && cur.lang !== 'und') b.push(langName(cur.lang));
    if (SubView.active) b.push('Altyazı');
    // sade gösterim: yalnız çözünürlük (+HDR) · bit hızı
    const one = [b[0] && !/^(HEVC|H\.264|MPEG-2|VP9|AV1)$/.test(b[0]) ? b[0] : '', b.includes('HDR') ? 'HDR' : '', b.find(x => / Mbps$/.test(x)) || ''].filter(Boolean);
    $('.p-tech', this.el).innerHTML = one.length ? '<span class="hl">' + esc(one.join('  ·  ')) + '</span>' : '';
  },
  updateBar() {
    if (this.isLive()) return;
    const d = AV.duration(), t = this.seekTarget != null ? this.seekTarget : AV.time();
    const pct = d ? Math.min(100, t / d * 100) : 0;
    $('.p-pos', this.el).style.width = pct + '%';
    $('.p-knob', this.el).style.left = pct + '%';
    $('.p-cur', this.el).textContent = fmtTime(t);
    $('.p-dur', this.el).textContent = d ? fmtTime(d) : '';
    $('.p-end', this.el).textContent = d ? 'Bitiş ' + fmtClock(Date.now() + (d - t) * 1000) : '';
    this.el.classList.toggle('seeking', this.seekTarget != null);
  },

  /* ---------- oynatma denetimi ---------- */
  toggle() {
    if (!this.ready || this.isLive()) return;
    if (AV.paused()) AV.play(); else { AV.pause(); Progress.save(this.key(), AV.time(), AV.duration(), this.ctx); }
    setTimeout(() => { this.syncPP(); this.showOsd(); }, 60);
  },
  seekBy(sec) {
    if (!this.ready || this.isLive()) return;
    const now = Date.now();
    // basılı tutunca: önce 10'ar sn, ~1,5 sn sonra 30'ar, ~4 sn sonra 60'ar sn (adımlar 0,25 sn arayla)
    const held = now - this.lastSeekKey < 350;
    this.lastSeekKey = now;
    if (!held) this.holdStart = now;
    else if (now - this.lastSeekApply < 230) return;
    this.lastSeekApply = now;
    const hold = now - this.holdStart;
    const step = Math.sign(sec) * Math.max(Math.abs(sec), hold > 4000 ? 60 : hold > 1500 ? 30 : 10);
    const d = AV.duration();
    const base = this.seekTarget != null ? this.seekTarget : AV.time();
    this.seekTarget = Math.max(0, Math.min(d ? d - 3 : 1e9, base + step));
    if (this.osdOn()) this.showOsd(); else this.hud(step);
    clearTimeout(this.seekT);
    this.seekT = setTimeout(() => {
      const target = this.seekTarget;
      this.spin(true);
      AV.seek(target, () => { this.seekTarget = null; this.spin(false); this.updateBar(); }, () => { this.seekTarget = null; this.spin(false); });
    }, 700);
  },

  // menü açmadan küçük sarma göstergesi
  hud(step) {
    const e = $('.p-hud', this.el), d = AV.duration(), t = this.seekTarget;
    $('.hd-ic', e).innerHTML = icon(step < 0 ? 'back10' : 'fwd10');
    $('.hd-t', e).innerHTML = '<b>' + fmtTime(t) + '</b>' + (d ? ' <em>/ ' + fmtTime(d) + '</em>' : '');
    $('.hd-bar i', e).style.width = (d ? Math.min(100, t / d * 100) : 0) + '%';
    e.classList.add('show');
    clearTimeout(this.hudT); this.hudT = setTimeout(() => e.classList.remove('show'), 1800);
  },

  /* ---------- bölümler / kanallar ---------- */
  nextEp() {
    const c = this.ctx; if (!c.ep || !c.episodes) return null;
    const i = c.episodes.findIndex(e => e.id === c.ep.id);
    return i >= 0 ? c.episodes[i + 1] || null : null;
  },
  playEp(ep) {
    if (!ep) return;
    Progress.save(this.key(), AV.time(), AV.duration(), this.ctx);
    this.ctx = Object.assign({}, this.ctx, { ep });
    this.subResults = null;
    const p = Progress.get(this.key());
    this.start(p && p.pos > 30 && p.pos < p.dur * 0.93 ? p.pos : 0);
  },
  async menuEpisodes() {
    const c = this.ctx;
    const v = await choose('Bölümler', c.episodes.map(e => ({ label: epLabel(e), value: e.id, selected: e.id === c.ep.id, hint: Progress.isDone(App.acc.id + ':series:' + c.item.id + ':' + e.id) ? 'izlendi' : '' })), { wide: true });
    if (v) this.playEp(c.episodes.find(e => e.id === v));
  },
  async menuChannels() {
    const c = this.ctx; if (!c.channels) return;
    const v = await choose('Kanallar', c.channels.slice(0, 400).map((ch, i) => ({ label: (ch.num ? ch.num + '  ' : '') + ch.name, value: i, selected: i === c.index })), { wide: true });
    if (v !== undefined) this.zapTo(v);
  },
  zapBy(d) {
    const c = this.ctx; if (!c.channels || !c.channels.length) return;
    c.index = ((c.index == null ? 0 : c.index) + d + c.channels.length) % c.channels.length;
    c.item = c.channels[c.index]; c.altFmt = false;
    this.setTitle(); this.showLiveInfo(); this.showOsd(5000);
    clearTimeout(this.zapT);
    AV.close(); this.playToken++; this.spin(true);           // hızlı kanal geçişinde yalnızca son kanal açılır
    this.zapT = setTimeout(() => this.start(0), 420);
  },
  zapTo(i) { const c = this.ctx; c.index = i - 1; this.zapBy(1); },
  zapDigit(d) {
    this.zapNum = (this.zapNum + d).slice(-4);
    const z = $('.p-zap', this.el); z.textContent = this.zapNum; z.classList.add('show');
    clearTimeout(this.zapNumT);
    this.zapNumT = setTimeout(() => {
      z.classList.remove('show');
      const n = parseInt(this.zapNum, 10); this.zapNum = '';
      const list = this.ctx.channels || [];
      let i = list.findIndex(ch => ch.num === n);
      if (i === -1 && n >= 1 && n <= list.length) i = n - 1;
      if (i >= 0) this.zapTo(i); else toast(n + ' numaralı kanal yok', 'info', 1500);
    }, 1400);
  },
  async showLiveInfo() {
    const c = this.ctx, it = c.item;
    const box = $('.p-live', this.el);
    box.innerHTML = '<div class="li-logo">' + img(it.logo, it.name, 'logo') + '</div><div class="li-txt"><div class="li-name"><b>' + esc(it.num || '') + '</b> ' + esc(it.name) + '</div><div class="li-epg">Yayın akışı yükleniyor…</div></div>';
    try {
      const epg = await App.src.shortEpg(it, 3);
      if (c.item !== it) return;
      const now = epg.find(e => e.start <= Date.now() && e.stop > Date.now()), next = epg.find(e => e.start >= Date.now());
      const pct = now ? Math.round((Date.now() - now.start) / (now.stop - now.start) * 100) : 0;
      $('.li-epg', box).innerHTML = now ? '<div class="now"><span>' + fmtClock(now.start) + '</span> ' + esc(now.title) + '</div><div class="bar"><i style="width:' + pct + '%"></i></div>' +
        (next ? '<div class="next"><span>' + fmtClock(next.start) + '</span> ' + esc(next.title) + '</div>' : '') : 'Yayın akışı bilgisi yok';
    } catch (e) { if (c.item === it) $('.li-epg', box).textContent = ''; }
  },

  /* ---------- tuşlar ---------- */
  onKey(k) {
    const live = this.isLive();
    if (k >= 48 && k <= 57 && live) { this.zapDigit(String(k - 48)); return true; }
    if (k === KEY.PLAYPAUSE) { this.toggle(); return true; }
    if (k === KEY.PLAY) { if (AV.paused()) this.toggle(); return true; }
    if (k === KEY.PAUSE) { if (!AV.paused()) this.toggle(); return true; }
    if (k === KEY.STOP) { this.close(); return true; }
    if (k === KEY.FF) { this.seekBy(30); return true; }
    if (k === KEY.RW) { this.seekBy(-30); return true; }
    if (k === KEY.CH_UP || k === KEY.PAGE_UP) { if (live) this.zapBy(-1); else if (this.nextEp()) this.playEp(this.nextEp()); return true; }
    if (k === KEY.CH_DOWN || k === KEY.PAGE_DOWN) { if (live) this.zapBy(1); return true; }
    if (k === KEY.RED || k === KEY.GREEN) { this.menuAudioSubs(); return true; }
    if (k === KEY.CH_LIST && live) { this.menuChannels(); return true; }
    if (k === KEY.PRECH && live) { this.prevChannel(); return true; }
    // MAVİ tuş: "sadece görüntü" — uygulamanın tüm katmanlarını gizler/geri getirir (ekranda yalnız video kalır)
    if (k === KEY.BLUE) { const on = document.body.classList.toggle('clean'); if (on) { this.el.classList.remove('osd'); SubView.setRaised(false); } return true; }
    if (document.body.classList.contains('clean') && k !== KEY.BACK) { document.body.classList.remove('clean'); }
    if (k === KEY.INFO) { if (live) this.showLiveInfo(); this.showOsd(); return true; }
    if (!this.osdOn()) {
      // gösterge kapalıyken: ◀ ▶ sarma, ▲ ▼ kanal (canlı), OK gösterge
      if (k === KEY.LEFT && !live) { this.seekBy(-10); return true; }
      if (k === KEY.RIGHT && !live) { this.seekBy(10); return true; }
      if (k === KEY.UP && live) { this.zapBy(-1); return true; }
      if (k === KEY.DOWN && live) { this.zapBy(1); return true; }
      if (k === KEY.ENTER) { if (live) this.showLiveInfo(); $('.p-hud', this.el).classList.remove('show'); this.showOsd(); return true; }
      if (k === KEY.UP || k === KEY.DOWN) return true;          // filmde yukarı/aşağı menüyü açmaz
      return false;
    }
    this.showOsd();                                            // her tuşta göstergeyi açık tut
    if (k === KEY.UP && live) { this.zapBy(-1); return true; }
    return false;
  },
  back() {
    if (this.osdOn() && !this.isLive() && this.ready) { this.el.classList.remove('osd'); SubView.setRaised(false); return; }
    // canlı yayında Geri: yayın küçük pencerede sürer, kanal/kategori listesinde gezilebilir
    if (this.isLive() && !$('.p-msg.show', this.el) && App.current() && App.current().name === 'live') { this.minimize(); return; }
    this.close();
  },

  /* ---------- küçük pencere (canlı TV ekranında, sağ üstte) ---------- */
  MINI: [1326, 48, 570, 321],
  minimize() {
    if (!this.open_ || this.mini) return;
    this.mini = true;
    clearTimeout(this.osdT);
    this.el.classList.remove('osd');
    Nav.pop(this.layer);
    document.body.classList.remove('playing'); document.documentElement.classList.remove('playing');
    document.body.classList.add('mini');
    AV.rect.apply(AV, this.MINI);
    this.markMini();
    if (App.current() && App.current().screen.focusPlaying) App.current().screen.focusPlaying(this.ctx.item);
  },
  expand() {
    if (!this.mini) return;
    this.mini = false;
    document.body.classList.remove('mini');
    document.body.classList.add('playing'); document.documentElement.classList.add('playing');
    AV.rect(0, 0, 1920, 1080);
    this.layer = Nav.push({ el: this.el, onKey: k => this.onKey(k), onBack: () => this.back() });
    this.setTitle(); this.showLiveInfo(); this.showOsd(5000);
  },
  /* küçük pencerede başka kanala geç (listede OK) */
  miniPlay(item, channels, index) {
    if (this.ctx && this.ctx.item.id === item.id) { this.expand(); return; }
    this.ctx = { item, channels, index };
    clearTimeout(this.zapT);
    AV.close(); this.playToken++;
    this.markMini();
    this.zapT = setTimeout(() => this.start(0), 350);
  },
  markMini() {
    const it = this.ctx && this.ctx.item;
    const hole = $('#mini-hole');
    hole.innerHTML = '<div class="mh-tag"><b>CANLI</b> ' + esc(it ? it.name : '') + '</div><div class="mh-hint"><span class="k ok">OK</span> tam ekran</div><div class="mh-load"><div class="spinner sm"></div></div>';
    $$('.ch.playing').forEach(x => x.classList.remove('playing'));
    $$('.ch').forEach(x => { if (x._item && it && x._item.id === it.id) x.classList.add('playing'); });
  },
  stopMini() { if (this.mini) this.close(); },
  close() {
    if (!this.open_) return;
    document.body.classList.remove('clean');
    if (this.ready && !this.isLive()) Progress.save(this.key(), AV.time(), AV.duration(), this.ctx);
    this.playToken++;
    clearInterval(this.tick); clearTimeout(this.zapT); clearTimeout(this.seekT); this.seekTarget = null;
    AV.close();
    SubView.clear();
    this.open_ = false; this.ready = false;
    if (this.mini) { this.mini = false; document.body.classList.remove('mini'); AV.r = [0, 0, 1920, 1080]; $$('.ch.playing').forEach(x => x.classList.remove('playing')); }
    this.el.classList.remove('osd', 'loading', 'live');
    $('.p-live', this.el).innerHTML = '';
    this.msg('');
    document.body.classList.remove('playing'); document.documentElement.classList.remove('playing');
    Nav.pop(this.layer);
    if (App.onPlayerClosed) App.onPlayerClosed();
  },

  /* uygulama arka plana geçince yayını bırak (tek bağlantılı hesap boşa meşgul olmasın), dönünce devam et */
  onVisibility() {
    if (!this.open_) return;
    if (document.hidden) {
      if (this.ready && !this.isLive()) { this.resumeAt = AV.time(); Progress.save(this.key(), this.resumeAt, AV.duration(), this.ctx); }
      this.playToken++; clearInterval(this.tick); AV.close(); this.ready = false;
    } else this.start(this.isLive() ? 0 : this.resumeAt || 0);
  }
};

function epLabel(e) {
  const t = e.name && !/^bölüm\s*\d+$/i.test(e.name) && !/S\d+\s*E\d+/i.test(e.name) ? ' · ' + e.name : '';
  return e.season + '. Sezon ' + e.episode + '. Bölüm' + t;
}

/* ---------- izleme geçmişi ---------- */
const Progress = {
  all() { return DB.get('prog', {}); },
  get(k) { return DB.peek('prog', {})[k]; },
  save(k, pos, dur, ctx) {
    if (!k || !(pos > 5)) return;
    const a = this.all();
    const it = ctx.item;
    a[k] = { pos, dur, at: Date.now(), acc: App.acc.id, kind: it.kind, id: it.id, name: it.name, logo: it.logo || '', year: it.year || '',
      ep: ctx.ep ? { id: ctx.ep.id, season: ctx.ep.season, episode: ctx.ep.episode, name: ctx.ep.name, ext: ctx.ep.ext } : null,
      done: dur > 0 && pos > dur * 0.93 };
    const keys = Object.keys(a).sort((x, y) => a[y].at - a[x].at);
    keys.slice(300).forEach(x => delete a[x]);
    DB.set('prog', a);
  },
  done(k) { const a = this.all(); if (a[k]) { a[k].done = true; a[k].pos = a[k].dur; DB.set('prog', a); } },
  isDone(k) { const p = this.get(k); return !!(p && p.done); },
  /* "İzlemeye devam et" listesi: dizide yalnızca son bölüm */
  continueList() {
    const a = this.all(), seen = {}, out = [];
    Object.keys(a).map(k => Object.assign({ key: k }, a[k])).filter(p => p.acc === App.acc.id).sort((x, y) => y.at - x.at).forEach(p => {
      const sk = p.kind + ':' + p.id;
      if (seen[sk]) return; seen[sk] = 1;
      if (p.kind !== 'live' && !p.done && p.pos > 30) out.push(p);
    });
    return out.slice(0, 20);
  }
};

const History = {
  addLive(it) {
    const list = DB.get('recentLive', []).filter(x => !(x.acc === App.acc.id && x.id === it.id));
    list.unshift({ acc: App.acc.id, id: it.id, name: it.name, logo: it.logo, num: it.num, cat: it.cat, kind: 'live', epgId: it.epgId });
    DB.set('recentLive', list.slice(0, 20));
  },
  live() { return DB.get('recentLive', []).filter(x => x.acc === App.acc.id); }
};
