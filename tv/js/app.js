'use strict';
/* EA Player TV — uygulama kabuğu: hesaplar, ayarlar, ekran geçmişi, kumanda tuşları. */

const DEFAULTS = {
  liveFormat: 'm3u8', audioLang: 'orig', subAuto: true, subSkipDubbed: true, subSize: 'm', subStyle: 'netflix', subHideHI: true,
  subLang: 'tr', osApiKey: '', osUser: '', osPass: '', autoNext: true, userAgent: 'VLC/3.0.21 LibVLC/3.0.21'
};

const App = {
  version: '1.1.1',
  settings: {}, accounts: [], acc: null, src: null,
  stack: [],          // [{name, params, el, screen, focus}]

  init() {
    try { this.version = tizen.application.getCurrentApplication().appInfo.version; } catch (e) {}
    this.registerKeys();
    this.settings = Object.assign({}, DEFAULTS, DB.get('settings', {}));
    delete this.settings.avMode;   // eski deneme ayarı
    this.accounts = DB.get('accounts', []);
    this.applyPreset();
    this.main = $('#main');
    this.splash();
    this.buildSide();
    Player.init();
    document.addEventListener('keydown', e => Nav.handle(e));
    // TV imleci açık kalırsa kumandanın OK tuşu "fare tıklaması" olarak gelir: onu da OK tuşu say
    document.addEventListener('click', e => { if (!e.isTrusted) return; e.preventDefault(); Nav.handle({ keyCode: KEY.ENTER, preventDefault() {} }); }, true);
    const last = DB.get('lastAcc', '');
    const acc = this.accounts.find(a => a.id === last) || this.accounts[0];
    const pending = DB.get('pendingAcc', null);
    if (acc) this.useAccount(acc);
    else this.go('onboard', pending ? { root: true, edit: pending, askPass: true } : { root: true });
    setInterval(() => { const c = $('#clock'); if (c) c.textContent = fmtClock(Date.now()); }, 15000);
    $('#clock').textContent = fmtClock(Date.now());
  },

  /* Mac'teki EA Player'dan kurulum sırasında aktarılan hesap/ayarlar (depoya girmez, yalnızca TV paketine eklenir) */
  applyPreset() {
    const p = window.EA_PRESET;
    if (!p || DB.get('presetApplied', '') === p.stamp) return;
    // şifresi olmayan hesap (şifre pakete konmaz): hesap formu dolu açılır, yalnızca şifre istenir
    (p.accounts || []).forEach(a => {
      if (this.accounts.find(x => x.id === a.id)) return;
      if (a.type === 'xtream' && !a.password) DB.set('pendingAcc', a); else this.accounts.push(a);
    });
    DB.set('accounts', this.accounts);
    if (p.settings) { Object.keys(p.settings).forEach(k => { if (p.settings[k] !== '' && p.settings[k] != null) this.settings[k] = p.settings[k]; }); DB.set('settings', this.settings); }
    DB.set('presetApplied', p.stamp);
  },

  setSetting(k, v) { this.settings[k] = v; DB.set('settings', this.settings); },

  registerKeys() {
    try {
      const want = ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaFastForward', 'MediaRewind', 'MediaTrackPrevious', 'MediaTrackNext',
        'ChannelUp', 'ChannelDown', 'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue', 'Info', 'ChannelList', 'PreviousChannel',
        '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
      const sup = tizen.tvinputdevice.getSupportedKeys().map(k => k.name);
      want.filter(k => sup.indexOf(k) !== -1).forEach(k => { try { tizen.tvinputdevice.registerKey(k); } catch (e) {} });
    } catch (e) { /* tarayıcıda */ }
  },

  useAccount(acc, refresh) {
    this.acc = acc;
    this.src = makeSource(acc);
    DB.set('lastAcc', acc.id);
    $('#acc-name').textContent = acc.name || '';
    document.body.classList.add('has-acc');
    this.stack.forEach(s => s.el.remove());
    this.stack = [];
    this.go('home');
    if (!refresh && acc.type === 'xtream') this.checkAccount();
  },
  async checkAccount() {
    try {
      const a = await this.src.auth();
      if (a.expDate && a.expDate < Date.now()) toast('IPTV aboneliğinizin süresi dolmuş görünüyor', 'err', 6000);
      else if (a.expDate && a.expDate - Date.now() < 7 * 86400e3) toast('IPTV aboneliğiniz ' + Math.ceil((a.expDate - Date.now()) / 86400e3) + ' gün içinde bitiyor', 'info', 6000);
    } catch (e) { toast('Hesaba bağlanılamadı: ' + e.message, 'err', 6000); }
  },

  /* ---------- ekranlar ---------- */
  ROOTS: ['home', 'live', 'movies', 'series', 'search', 'settings'],
  screenEl() { const t = this.stack[this.stack.length - 1]; return t && t.el; },
  current() { return this.stack[this.stack.length - 1]; },

  go(name, params) {
    if (name !== 'live' && Player.mini) Player.stopMini();      // küçük pencere yalnızca Canlı TV ekranında
    const def = Screens[name];
    if (!def) return;
    const top = this.current();
    if (top) { top.focus = Nav.cur; top.el.classList.add('hidden'); }
    if (this.ROOTS.indexOf(name) !== -1 || (params && params.root)) {   // ana bölüme geçiş: geçmişi sıfırla
      this.stack.forEach(s => s.el.remove());
      this.stack = [];
    }
    const screen = Object.create(def);
    const el = screen.build(params || {});
    this.main.appendChild(el);
    this.stack.push({ name, params, el, screen });
    this.markSide(name);
    document.body.classList.toggle('no-side', name === 'onboard' || name === 'detail');
    this.layer.onKey = k => screen.onKey ? screen.onKey(k) : false;
    requestAnimationFrame(() => { if (this.screenEl() === el && !Player.open_ && !(Nav.cur && el.contains(Nav.cur))) Nav.focusFirst(el); });
  },

  back() {
    if (Player.mini) {                    // Geri: önce kategori listesine dön, orada bir daha Geri → küçük pencereyi kapat
      const cur0 = this.current();
      const onCat = Nav.cur && Nav.cur.classList.contains('cat');
      if (cur0 && cur0.name === 'live' && !onCat) { const c = cur0.el.querySelector('.clist .cat.selected'); if (c) { Nav.focus(c); return; } }
      Player.stopMini(); return;
    }
    if (this.stack.length > 1) {
      const top = this.stack.pop();
      top.el.remove();
      const cur = this.current();
      cur.el.classList.remove('hidden');
      this.markSide(cur.name);
      document.body.classList.toggle('no-side', cur.name === 'onboard' || cur.name === 'detail');
      this.layer.onKey = k => cur.screen.onKey ? cur.screen.onKey(k) : false;
      if (cur.screen.onShow) cur.screen.onShow();
      if (cur.focus && cur.focus.isConnected) Nav.focus(cur.focus); else Nav.focusFirst(cur.el);
      return;
    }
    const cur = this.current();
    if (cur && cur.name !== 'home' && this.acc) { this.go('home'); return; }
    // ana sayfada Geri: çıkış onayı
    confirmBox('EA Player’dan çıkılsın mı?', '', 'Çık', 'Kal').then(ok => {
      if (!ok) return;
      try { tizen.application.getCurrentApplication().exit(); } catch (e) { window.close(); }
    });
  },

  onPlayerClosed() {
    const cur = this.current();
    if (cur && cur.screen.onShow) cur.screen.onShow();
    if (cur && cur.name === 'home') this.go('home');          // "izlemeye devam et" güncellensin
  },

  /* "İzlemeye devam et" kartı */
  async resume(p) {
    const item = { kind: p.kind, id: p.id, name: p.name, logo: p.logo, year: p.year };
    if (p.kind === 'movies') {
      // tüm film listesini (binlerce film) indirmek yerine yalnızca bu filmin bilgisini al: çok daha hızlı
      try { const info = await this.src.vodInfo(item); if (info.ext) item.ext = info.ext; } catch (e) {}
      Player.open({ item, startAt: p.pos });
    } else this.go('detail', { item });
  },

  /* ---------- yan menü ---------- */
  /* açılış: EA imzası kalemle yazılır, sonra kaybolur */
  splash() {
    const sp = $('#splash'); if (!sp) return;
    sp.innerHTML = sigSvg('', true) + '<div class="sp-line"></div><div class="sp-name">PLAYER</div>';
    const end = () => { if (!sp.isConnected || sp.classList.contains('out')) return; sp.classList.add('out'); setTimeout(() => sp.remove(), 600); };
    setTimeout(end, 2100);
    document.addEventListener('keydown', end, { once: true, capture: true });   // bir tuşa basınca beklemeden geç
  },
  buildSide() {
    const side = $('#side');
    side.innerHTML = '<div class="slogo">' + sigSvg() + '</div><div class="sitems" data-list data-mem></div><div class="sfoot"><span id="clock"></span><span id="acc-name"></span></div>';
    const box = $('.sitems', side);
    [['search', 'search', 'Ara'], ['home', 'home', 'Ana sayfa'], ['live', 'tv', 'Canlı TV'], ['movies', 'film', 'Filmler'], ['series', 'series', 'Diziler'], ['settings', 'settings', 'Ayarlar']].forEach(x => {
      const b = h('<div class="sitem f" data-s="' + x[0] + '">' + icon(x[1]) + '<span>' + x[2] + '</span></div>');
      b._onOk = () => { if (!this.acc) return; this.go(x[0]); };
      b._onFocus = () => document.body.classList.add('side-open');
      box.appendChild(b);
    });
    // menüden çıkınca daralt
    document.addEventListener('keydown', () => setTimeout(() => { if (!(Nav.cur && side.contains(Nav.cur))) document.body.classList.remove('side-open'); }, 0), true);
    this.layer = Nav.push({ el: document.body, onKey: () => false });
  },
  markSide(name) {
    $$('#side .sitem').forEach(b => b.classList.toggle('selected', b.dataset.s === name));
    const sel = $('#side .sitem.selected'); if (sel) $('#side .sitems')._last = sel;
  }
};

window.addEventListener('load', () => App.init());
