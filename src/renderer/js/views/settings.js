'use strict';
/* Settings */
const ACCENTS = ['#7c5cff', '#3b82f6', '#06b6d4', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#a855f7'];

App.views.settings = {
  sec: 'playlists',
  mount(root, params = {}) {
    this.root = root;
    if (params.sec) this.sec = params.sec;
    const nav = [['playlists', 'server', 'Listeler'], ['general', 'settings', 'Genel'], ['player', 'play', 'Oynatıcı'], ['subs', 'subtitles', 'Altyazı ve Ses'], ['meta', 'film', 'Film Bilgileri'],
      ['parental', 'shield', 'Ebeveyn Kontrolü'], ['look', 'palette', 'Görünüm'], ['keys', 'keyboard', 'Kısayollar'], ['about', 'info', 'Hakkında']];
    root.innerHTML = `<div class="view-scroll fade-in"><div class="page"><div class="page-head"><h1>Ayarlar</h1></div>
      <div class="settings"><nav class="set-nav">${nav.map(n => `<button data-s="${n[0]}">${icon(n[1])}${n[2]}</button>`).join('')}</nav><div id="set-body"></div></div></div></div>`;
    $$('.set-nav button', root).forEach(b => b.onclick = () => { this.sec = b.dataset.s; this.render(); });
    this.render();
  },
  onFocus() { this.render(); },

  render() {
    $$('.set-nav button', this.root).forEach(b => b.classList.toggle('active', b.dataset.s === this.sec));
    const body = $('#set-body', this.root);
    body.innerHTML = '';
    body.appendChild(this['sec_' + this.sec]());
  },

  row(label, desc, ctl) {
    const r = h(`<div class="set-row"><div class="lbl"><b>${esc(label)}</b>${desc ? `<span>${desc}</span>` : ''}</div><div class="ctl"></div></div>`);
    if (typeof ctl === 'string') $('.ctl', r).innerHTML = ctl; else $('.ctl', r).appendChild(ctl);
    return r;
  },
  toggle(key, after) {
    const el = h(`<label class="switch"><input type="checkbox" ${App.settings[key] ? 'checked' : ''}><span></span></label>`);
    $('input', el).onchange = async e => { await App.saveSettings({ [key]: e.target.checked }); after && after(e.target.checked); toast('Kaydedildi', 'ok', 1500); };
    return el;
  },
  select(key, options, after) {
    const el = h(`<select class="select">${options.map(o => `<option value="${esc(o[0])}" ${String(App.settings[key]) === String(o[0]) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`);
    el.onchange = async () => { const v = isNaN(+el.value) || el.value === '' ? el.value : +el.value; await App.saveSettings({ [key]: v }); after && after(v); toast('Kaydedildi', 'ok', 1500); };
    return el;
  },
  text(key, placeholder, type = 'text') {
    const el = h(`<input class="input" type="${type}" placeholder="${esc(placeholder || '')}" spellcheck="false">`);
    el.value = App.settings[key] || '';
    el.onchange = async () => { await App.saveSettings({ [key]: el.value.trim() }); toast('Kaydedildi', 'ok', 1500); };
    return el;
  },
  card(title, desc) { return h(`<div class="card"><h3>${esc(title)}</h3>${desc ? `<div class="desc">${desc}</div>` : '<div style="height:8px"></div>'}</div>`); },

  // ------------------------------------------------------------------ sections
  sec_playlists() {
    const wrap = h('<div></div>');
    const c = this.card('Oynatma listeleri', 'Birden fazla M3U / Xtream hesabı ekleyebilir ve üst çubuktan aralarında geçiş yapabilirsiniz. Listeler ayarlanan aralıkla arka planda otomatik güncellenir.');
    App.playlists.forEach(p => {
      const typeName = p.type === 'xtream' ? 'Xtream Codes' + (p.detected ? ' (M3U\'dan algılandı)' : '') : p.type === 'm3u_file' ? 'M3U dosyası' : 'M3U bağlantısı';
      const acc = p.account;
      const days = acc && acc.expDate ? Math.ceil((acc.expDate - Date.now()) / 86400e3) : null;
      const card = h(`<div class="pl-card ${p.id === App.pid ? 'active' : ''}"><div class="ic">${icon(p.type === 'xtream' ? 'server' : p.type === 'm3u_file' ? 'folder' : 'link')}</div>
        <div class="bd"><div class="t">${esc(p.name)}${p.id === App.pid ? '<span class="chip accent">Aktif</span>' : ''}${p.status === 'error' ? '<span class="chip bad">Hata</span>' : ''}</div>
        <div class="s"><span>${esc(typeName)}</span>${p.counts ? `<span>${fmtNum(p.counts.live)} kanal • ${fmtNum(p.counts.movies)} film • ${fmtNum(p.counts.series)} dizi</span>` : ''}
        <span>${p.updatedAt ? 'Güncellendi: ' + timeAgo(p.updatedAt) : 'Henüz yüklenmedi'}</span>${days != null ? `<span style="color:${days < 7 ? 'var(--bad)' : 'var(--good)'}">Bitiş: ${fmtDate(acc.expDate)} (${days} gün)</span>` : ''}
        ${acc && acc.maxCons ? `<span>Bağlantı: ${acc.activeCons}/${acc.maxCons}</span>` : ''}</div>
        ${p.status === 'error' && p.error ? `<div class="s" style="color:var(--bad)">${esc(p.error)}</div>` : ''}</div>
        <label style="display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-2);cursor:pointer;white-space:nowrap" title="Bu listeyi otomatik güncelle">Oto. güncelle<span class="switch"><input type="checkbox" ${p.autoRefresh !== false ? 'checked' : ''}><span></span></span></label>
        ${p.id !== App.pid ? `<button class="btn sm" data-a="use">Kullan</button>` : ''}
        <button class="icon-btn" data-a="refresh" title="Şimdi güncelle">${icon('refresh')}</button>
        <button class="icon-btn" data-a="edit" title="Düzenle">${icon('edit')}</button>
        <button class="icon-btn" data-a="del" title="Sil" style="color:var(--bad)">${icon('trash')}</button></div>`);
      $('input', card).onchange = async e => { await api.playlists.update({ id: p.id, autoRefresh: e.target.checked }); App.playlists = await api.playlists.list(); };
      card.onclick = async e => {
        const a = e.target.closest('[data-a]');
        if (!a) return;
        if (a.dataset.a === 'use') App.switchPlaylist(p.id);
        if (a.dataset.a === 'refresh') App.refreshNow(p.id);
        if (a.dataset.a === 'edit') this.editPlaylist(p);
        if (a.dataset.a === 'del') {
          if (!(await confirmBox('Listeyi sil', `“${p.name}” listesi ve önbelleği silinecek.`, 'Sil', true))) return;
          await api.playlists.remove(p.id);
          App.playlists = await api.playlists.list();
          if (p.id === App.pid) { App.pid = ''; App.content = null; if (App.playlists[0]) await App.switchPlaylist(App.playlists[0].id); else { App.renderChrome(); App.go('onboarding'); return; } }
          App.renderChrome(); this.render();
        }
      };
      c.appendChild(card);
    });
    const add = h(`<button class="btn primary" style="margin-top:6px">${icon('plus')}Yeni liste ekle</button>`);
    add.onclick = () => App.addPlaylistDialog();
    c.appendChild(add);
    wrap.appendChild(c);

    const r = this.card('Otomatik güncelleme');
    r.appendChild(this.row('Güncelleme aralığı', 'Kanal, film ve dizi listeleri bu aralıkla arka planda yenilenir. EPG 12 saatte bir yenilenir.',
      this.select('refreshHours', [[1, 'Her saat'], [3, '3 saatte bir'], [6, '6 saatte bir'], [12, '12 saatte bir'], [24, 'Günde bir'], [72, '3 günde bir'], [168, 'Haftada bir']])));
    r.appendChild(this.row('EPG (program rehberi)', 'XMLTV rehberini indir ve kanallarda “şu an / sıradaki” programı göster.', this.toggle('epgEnabled')));
    const epgBtn = h(`<button class="btn sm">${icon('refresh')}EPG'yi şimdi yenile</button>`);
    epgBtn.onclick = () => { if (!App.pid) return; api.epg.refresh(App.pid); toast('EPG indiriliyor…'); };
    r.appendChild(this.row('Rehberi yenile', '', epgBtn));
    wrap.appendChild(r);
    return wrap;
  },

  editPlaylist(p) {
    const body = h(`<div>
      <div class="field"><label>Liste adı</label><input class="input" name="name"></div>
      ${p.type === 'xtream' ? `<div class="field"><label>Sunucu</label><input class="input" name="server" spellcheck="false"></div>
        <div class="field-row"><div class="field"><label>Kullanıcı adı</label><input class="input" name="username" spellcheck="false"></div><div class="field"><label>Şifre</label><input class="input" type="password" name="password"></div></div>` : ''}
      ${p.type === 'm3u_url' ? `<div class="field"><label>M3U adresi</label><input class="input" name="url" spellcheck="false"></div>` : ''}
      <div class="field"><label>Özel EPG adresi</label><input class="input" name="epgUrl" spellcheck="false" placeholder="Boş = otomatik"></div></div>`);
    ['name', 'server', 'username', 'password', 'url', 'epgUrl'].forEach(k => { const i = $(`[name=${k}]`, body); if (i) i.value = p[k] || ''; });
    modal({
      title: 'Listeyi düzenle', body, actions: [{ label: 'Vazgeç' }, {
        label: 'Kaydet ve yenile', cls: 'primary', onClick: async () => {
          const upd = { id: p.id };
          ['name', 'server', 'username', 'password', 'url', 'epgUrl'].forEach(k => { const i = $(`[name=${k}]`, body); if (i) upd[k] = i.value.trim(); });
          await api.playlists.update(upd);
          App.playlists = await api.playlists.list();
          App.renderChrome(); this.render();
          App.refreshNow(p.id);
        }
      }]
    });
  },

  sec_general() {
    const c = this.card('Genel');
    c.appendChild(this.row('Açılış ekranı', 'Uygulama açıldığında gösterilecek bölüm.', this.select('startView', [['home', 'Ana sayfa'], ['live', 'Canlı TV'], ['movies', 'Filmler'], ['series', 'Diziler'], ['favorites', 'Favoriler']])));
    c.appendChild(this.row('Kaldığı yerden devam', 'Film ve dizilerde son izlenen konumu hatırla.', this.toggle('resumePlayback')));
    c.appendChild(this.row('Sonraki bölümü otomatik oynat', 'Bölüm bitince 10 saniyelik geri sayımla sıradakine geç.', this.toggle('autoNextEpisode')));
    return c;
  },

  sec_player() {
    const wrap = h('<div></div>');
    const c = this.card('Oynatıcı', 'Dahili oynatıcı MPEG-TS (mpegts.js), HLS (hls.js) ve MP4/MKV/WebM formatlarını destekler. Desteklenmeyen codec’lerde (AC3/E-AC3 ses, MPEG-2 video vb.) VLC devreye girer.');
    c.appendChild(this.row('Canlı yayın formatı', 'Xtream canlı kanalları için. “.ts” düşük gecikmelidir (output=mpegts); sorun yaşarsanız HLS deneyin. Hata olursa diğer format otomatik denenir.', this.select('liveFormat', [['ts', 'MPEG-TS (.ts)'], ['m3u8', 'HLS (.m3u8)']])));
    const br = this.select('audioBridge', [['auto', 'Otomatik (önerilen)'], ['always', 'Her zaman dönüştür'], ['off', 'Kapalı']]);
    const brRow = this.row('Ses uyumluluk köprüsü (FFmpeg)', 'Canlı yayınlarda MP2, AC-3, E-AC-3 gibi uygulamanın doğrudan çalamadığı ses formatlarını otomatik olarak AAC’ye çevirir ve zaman damgası boşluklarını onarır; görüntü kopyalanır, kalite kaybı olmaz. Seste titreme/kesilme yaşanan kanallar için.', br);
    api.bridge.status().then(s => { if (!s.ffmpeg) $('.lbl span', brRow).insertAdjacentHTML('beforeend', '<br><span style="color:var(--warn)">FFmpeg bulunamadı — köprü devre dışı.</span>'); });
    c.appendChild(brRow);
    c.appendChild(this.row('Canlı yayın tamponu', 'Yayın başlamadan önce biriktirilecek güvenlik payı. Sağlayıcı veriyi kesik kesik gönderiyorsa (ses/görüntü takılması) artırın; daha düşük değer kanala daha hızlı geçiş ve daha az gecikme sağlar. Takılma olursa uygulama payı kendiliğinden büyütür.', this.select('bufferSeconds', [[1, '1 saniye (en hızlı)'], [2, '2 saniye'], [3, '3 saniye (önerilen)'], [5, '5 saniye'], [8, '8 saniye (en kararlı)']])));
    c.appendChild(this.row('Açılamayan yayınlarda VLC', 'Tam ekranda oynatılamayan bir yayın otomatik olarak VLC ile açılsın.', this.toggle('autoFallbackVLC')));
    const vlcWrap = h('<div style="display:flex;gap:8px"></div>');
    const vlcIn = this.text('vlcPath', 'Otomatik algılanır');
    vlcIn.style.width = '260px';
    const pick = h(`<button class="btn sm">${icon('folder')}Seç</button>`);
    pick.onclick = async () => { const f = await api.dialog.openExe(); if (f) { vlcIn.value = f; await App.saveSettings({ vlcPath: f }); toast('Kaydedildi', 'ok'); } };
    vlcWrap.append(vlcIn, pick);
    const vrow = this.row('VLC yolu', 'Harici oynatıcı (VLC önerilir, mpv/PotPlayer da seçilebilir).', vlcWrap);
    api.player.vlcPath().then(p => { $('.lbl span', vrow).innerHTML = p ? `Bulunan: <code>${esc(p)}</code>` : '<span style="color:var(--warn)">VLC bulunamadı — videolan.org adresinden kurabilirsiniz.</span>'; });
    c.appendChild(vrow);
    const ua = this.text('userAgent', 'VLC/3.0.21 LibVLC/3.0.21');
    c.appendChild(this.row('User-Agent', 'Bazı sağlayıcılar belirli bir istemci kimliği bekler. Varsayılan VLC kimliği çoğu sunucuyla uyumludur.', ua));
    wrap.appendChild(c);
    return wrap;
  },

  sec_subs() {
    const wrap = h('<div></div>');
    const c = this.card('Altyazı ve ses dili', 'Film ve dizi açtığınızda Türkçe altyazı <b>OpenSubtitles.com</b> üzerinden otomatik bulunur ve filmin sesine göre <b>kendiliğinden senkronlanır</b>: uygulama ilk 1–2 dakikada konuşmaları dinler ve altyazıyı kaydırır. Oynatıcıda <b>C</b> altyazıyı açar/kapatır, <b>G</b> / <b>H</b> altyazıyı 0,1 sn öne/geri alır (Shift ile 0,5 sn).');
    c.appendChild(this.row('Altyazıyı otomatik bul ve aç', 'Film ve dizi bölümü başlarken en iyi Türkçe altyazı seçilir. Menüden (Ses / Altyazı düğmesi) başka bir altyazı seçebilirsiniz.', this.toggle('subAuto')));
    c.appendChild(this.row('Sese göre otomatik senkron', 'Altyazı ile konuşmalar arasındaki kaymayı (ve 23,976 / 25 fps hız farkını) kendiliğinden düzeltir.', this.toggle('subSync')));
    c.appendChild(this.row('Türkçe dublajda altyazıyı gizle', 'Ses Türkçe çalıyorsa (ör. yalnızca dublajı olan içerik) altyazı kendiliğinden açılmaz. Orijinal sese geçince Türkçe altyazı otomatik açılır.', this.toggle('subSkipDubbed')));
    c.appendChild(this.row('Altyazı dili', 'Çevrim içi aramada kullanılacak dil.', this.select('subLang', [['tr', 'Türkçe'], ['en', 'İngilizce'], ['tr,en', 'Türkçe + İngilizce'], ['de', 'Almanca'], ['ar', 'Arapça']])));
    // canlı önizleme: oynatıcıdaki ile aynı sınıflar ve ölçüler
    const pv = h(`<div class="sub-preview"><div class="sky"></div><div class="p-subs"><div class="p-subs-in"><div class="sub-cue dlg">-Bu gece nereye gidiyoruz?<br>-Bilmiyorum, ama geç kalmayalım.</div></div></div></div>`);
    const upd = () => {
      const map = { s: 0.8, m: 1, l: 1.2, xl: 1.45 };
      $('.p-subs', pv).dataset.style = App.settings.subStyle || 'netflix';
      $('.p-subs', pv).style.fontSize = Math.max(12, (pv.clientHeight || 300) * 0.046 * (map[App.settings.subSize] || 1)) + 'px';
      Subs.applySize();
    };
    requestAnimationFrame(upd);
    c.appendChild(pv);
    c.appendChild(this.row('Yazı boyutu', 'Boyut görüntünün yüksekliğine göre ayarlanır; pencere küçülünce altyazı da orantılı küçülür.', this.select('subSize', [['s', 'Küçük'], ['m', 'Orta (Netflix)'], ['l', 'Büyük'], ['xl', 'Çok büyük']], upd)));
    c.appendChild(this.row('Altyazı görünümü', '', this.select('subStyle', [['netflix', 'Netflix (beyaz, yumuşak gölge)'], ['outline', 'Kenarlıklı beyaz (açık sahnelerde en okunaklı)'], ['box', 'Siyah kutu içinde'], ['yellow', 'Sarı']], upd)));
    c.appendChild(this.row('İşitme engelli notlarını gizle', '[MÜZİK], (GÜLER), “AHMET:” gibi açıklamaları göstermez — Netflix’in normal altyazısı gibi.', this.toggle('subHideHI', () => Subs.reprepare())));
    c.appendChild(this.row('Ses dili', 'Filmde birden fazla ses varsa hangisi seçilsin. “Orijinal dil” Türkçe dublajı atlar, filmin kendi dilini çalar; Türkçe altyazı varsa eklenir.', this.select('audioLang', [['orig', 'Orijinal dil (önerilen)'], ['tr', 'Türkçe dublaj'], ['en', 'İngilizce'], ['', 'Yayının varsayılanı']])));
    wrap.appendChild(c);

    const o = this.card('OpenSubtitles hesabı', 'Altyazıların bulunabilmesi için ücretsiz bir API anahtarı gerekir. <a href="#" data-l="https://www.opensubtitles.com/tr/users/sign_up">1) Ücretsiz üye olun</a> &nbsp; <a href="#" data-l="https://www.opensubtitles.com/tr/consumers">2) “API Consumers” sayfasından yeni anahtar oluşturun</a> ve aşağıya yapıştırın. Kullanıcı adı ve şifrenizi de girerseniz günlük indirme hakkınız artar (anahtar tek başına günde ~5 altyazı indirir). İndirilen altyazılar saklanır, aynı film için tekrar hak harcanmaz.');
    const key = this.text('osApiKey', 'API anahtarı', 'password');
    o.appendChild(this.row('API anahtarı', '', key));
    const user = this.text('osUser', 'Kullanıcı adı (isteğe bağlı)');
    o.appendChild(this.row('Kullanıcı adı', '', user));
    const pass = this.text('osPass', 'Şifre (isteğe bağlı)', 'password');
    o.appendChild(this.row('Şifre', 'Şifre bu bilgisayarda şifrelenerek saklanır.', pass));
    const test = h(`<button class="btn sm">${icon('check')}Bağlantıyı test et</button>`);
    test.onclick = async () => {
      test.disabled = true;
      try {
        await App.saveSettings({ osApiKey: key.value.trim(), osUser: user.value.trim(), osPass: pass.value });
        const r = await api.subs.test();
        const msg = [r.key === true ? 'API anahtarı: ✓ çalışıyor' : 'API anahtarı: ' + r.key, r.user === undefined ? '' : r.user === true ? `Hesap: ✓ (bugün kalan indirme: ${r.remaining ?? '?'})` : 'Hesap: ' + r.user].filter(Boolean).join('  •  ');
        toast(msg, r.key === true && r.user !== false && (r.user === undefined || r.user === true) ? 'ok' : 'err', 7000);
      } catch (e) { toast(e.message, 'err'); } finally { test.disabled = false; }
    };
    o.appendChild(this.row('Bağlantı testi', '', test));
    $$('a[data-l]', o).forEach(a => a.onclick = e => { e.preventDefault(); api.shell.open(a.dataset.l); });
    wrap.appendChild(o);
    return wrap;
  },

  sec_meta() {
    const c = this.card('Film ve dizi bilgileri', 'Xtream sağlayıcınızın sunduğu özet/oyuncu bilgileri her zaman kullanılır. Ek olarak ücretsiz API anahtarlarıyla <b>TMDB</b> (Türkçe özet, yüksek çözünürlüklü afiş, oyuncu fotoğrafları, fragman) ve <b>OMDb</b> (IMDb puanı, Rotten Tomatoes, Metascore, ödüller) bilgileri çekilir.');
    const tm = this.text('tmdbKey', 'TMDB API anahtarı (v3) veya okuma erişim jetonu', 'password');
    c.appendChild(this.row('TMDB API anahtarı', 'Ücretsiz: themoviedb.org › Ayarlar › API. <a href="#" data-l="https://www.themoviedb.org/settings/api">Anahtar al</a>', tm));
    const om = this.text('omdbKey', 'OMDb API anahtarı', 'password');
    c.appendChild(this.row('OMDb API anahtarı (IMDb puanı)', 'Ücretsiz: günde 1000 sorgu. <a href="#" data-l="https://www.omdbapi.com/apikey.aspx">Anahtar al</a>', om));
    c.appendChild(this.row('Bilgi dili', 'TMDB özet ve tür bilgileri bu dilde getirilir.', this.select('language', [['tr-TR', 'Türkçe'], ['en-US', 'English'], ['de-DE', 'Deutsch'], ['fr-FR', 'Français'], ['ar-SA', 'العربية']])));
    const test = h(`<button class="btn sm">${icon('check')}Anahtarları test et</button>`);
    test.onclick = async () => {
      test.disabled = true;
      try {
        const r = await api.meta.test({ tmdbKey: tm.value.trim(), omdbKey: om.value.trim() });
        const msg = [r.tmdb !== undefined ? 'TMDB: ' + (r.tmdb === true ? '✓ çalışıyor' : r.tmdb) : '', r.omdb !== undefined ? 'OMDb: ' + (r.omdb === true ? '✓ çalışıyor' : r.omdb) : ''].filter(Boolean).join('  •  ');
        toast(msg || 'Anahtar girilmedi', r.tmdb === true || r.omdb === true ? 'ok' : 'err', 6000);
      } finally { test.disabled = false; }
    };
    c.appendChild(this.row('Bağlantı testi', '', test));
    const clr = h(`<button class="btn sm">${icon('trash')}Önbelleği temizle</button>`);
    clr.onclick = async () => { await api.app.clearCache(); toast('Görsel ve bilgi önbelleği temizlendi', 'ok'); };
    c.appendChild(this.row('Önbellek', 'Bilgiler 14 gün önbellekte tutulur.', clr));
    $$('a[data-l]', c).forEach(a => a.onclick = e => { e.preventDefault(); api.shell.open(a.dataset.l); });
    return c;
  },

  sec_parental() {
    const wrap = h('<div></div>');
    const c = this.card('Ebeveyn kontrolü', 'PIN belirlediğinizde kilitli kategoriler ve yetişkin içerikler PIN olmadan açılamaz ve aramada görünmez. Kilit, uygulama kapanana kadar açık kalır.');
    const pinBtn = h(`<button class="btn sm ${App.settings.pin ? '' : 'primary'}">${icon('lock')}${App.settings.pin ? 'PIN’i değiştir' : 'PIN belirle'}</button>`);
    pinBtn.onclick = async () => {
      if (App.settings.pin && !(await App.requirePin('Mevcut PIN’inizi girin.'))) return;
      const body = h(`<div><div class="field"><label>Yeni 4 haneli PIN</label><input class="input" type="password" maxlength="4" inputmode="numeric" name="p1"></div><div class="field"><label>PIN tekrar</label><input class="input" type="password" maxlength="4" name="p2"></div><div class="err hidden"></div></div>`);
      modal({ title: 'PIN belirle', body, actions: [
        App.settings.pin ? { label: 'PIN’i kaldır', cls: 'danger', onClick: async () => { await App.saveSettings({ pin: '' }); App.unlocked = false; this.render(); toast('PIN kaldırıldı'); } } : { label: 'Vazgeç' },
        { label: 'Kaydet', cls: 'primary', onClick: async b => {
          const p1 = $('[name=p1]', b).value, p2 = $('[name=p2]', b).value;
          const e = $('.err', b);
          if (!/^\d{4}$/.test(p1)) { e.textContent = 'PIN 4 rakamdan oluşmalı'; e.classList.remove('hidden'); return false; }
          if (p1 !== p2) { e.textContent = 'PIN’ler eşleşmiyor'; e.classList.remove('hidden'); return false; }
          await App.saveSettings({ pin: p1 }); App.unlocked = false; this.render(); toast('PIN kaydedildi', 'ok');
        } }] });
    };
    c.appendChild(this.row('PIN kodu', App.settings.pin ? 'PIN etkin.' : 'PIN belirlenmedi — kilitler devre dışı.', pinBtn));
    c.appendChild(this.row('Yetişkin içerikleri otomatik kilitle', '“XXX”, “+18”, “Adult” gibi kategori adları otomatik kilitlenir.', this.toggle('autoLockAdult')));
    if (App.unlocked) {
      const lockNow = h(`<button class="btn sm">${icon('lock')}Şimdi kilitle</button>`);
      lockNow.onclick = () => { App.unlocked = false; toast('Kilit yeniden etkin', 'ok'); this.render(); };
      c.appendChild(this.row('Oturum kilidi açık', 'PIN bu oturum için girildi.', lockNow));
    }
    wrap.appendChild(c);

    if (App.content) {
      const k = this.card('Kategori yönetimi', 'Kategorileri gizleyin veya kilitleyin. Kategori listelerinde sağ tıklayarak da yapabilirsiniz.');
      const tabs = h(`<div class="seg" style="margin-bottom:10px"><button data-t="live">Canlı</button><button data-t="movies">Film</button><button data-t="series">Dizi</button></div>`);
      const q = h(`<div class="search-box" style="margin-bottom:8px">${icon('search')}<input class="input" placeholder="Kategori ara…"></div>`);
      const list = h('<div style="max-height:420px;overflow-y:auto"></div>');
      let t = this.catTab || 'live';
      const draw = () => {
        $$('button', tabs).forEach(b => b.classList.toggle('active', b.dataset.t === t));
        const qq = norm($('input', q).value);
        list.innerHTML = '';
        App.content[t].cats.filter(cat => !qq || matchQ(norm(cat.name), qq)).forEach(cat => {
          const hid = App.isHidden(t, cat.id), lck = App.isLocked(t, cat.id);
          const r = h(`<div class="lockcat"><span class="n">${esc(cat.name)}</span><span class="tp">${fmtNum(cat.count)}</span>
            <button class="icon-btn ${hid ? 'on' : ''}" data-a="h" title="${hid ? 'Göster' : 'Gizle'}">${icon(hid ? 'eyeOff' : 'eye')}</button>
            <button class="icon-btn ${lck ? 'on' : ''}" data-a="l" title="${lck ? 'Kilidi kaldır' : 'Kilitle'}">${icon(lck ? 'lock' : 'unlock')}</button></div>`);
          r.onclick = async e => {
            const a = e.target.closest('[data-a]'); if (!a) return;
            if (a.dataset.a === 'h') App.setHidden(t, cat.id, !hid);
            else { if (lck && App.settings.pin && !(await App.requirePin())) return; App.setLocked(t, cat.id, !lck); }
            draw();
          };
          list.appendChild(r);
        });
      };
      $$('button', tabs).forEach(b => b.onclick = () => { t = this.catTab = b.dataset.t; draw(); });
      $('input', q).addEventListener('input', debounce(draw, 120));
      k.append(tabs, q, list);
      draw();
      wrap.appendChild(k);
    }
    return wrap;
  },

  sec_look() {
    const c = this.card('Görünüm');
    const picks = h(`<div class="accent-picks">${ACCENTS.map(a => `<button style="background:${a}" data-c="${a}" class="${App.settings.accent === a ? 'on' : ''}"></button>`).join('')}</div>`);
    $$('button', picks).forEach(b => b.onclick = async () => { App.applyAccent(b.dataset.c); await App.saveSettings({ accent: b.dataset.c }); $$('button', picks).forEach(x => x.classList.toggle('on', x === b)); });
    c.appendChild(this.row('Vurgu rengi', 'Arayüzün ana rengi.', picks));
    return c;
  },

  sec_keys() {
    const c = this.card('Klavye kısayolları');
    const keys = [['Oynat / Duraklat', 'Boşluk'], ['Tam ekran', 'F'], ['Geri / Küçült', 'Esc'], ['Sessiz', 'M'], ['Ses aç / kıs', '↑ / ↓'], ['10 sn ileri / geri', '→ / ←'],
      ['1 dk ileri / geri', 'Shift + → / ←'], ['Sonraki / önceki kanal', 'PageDown / PageUp'], ['Kanal numarasıyla geçiş', '0-9'], ['Kanal listesi', 'L'],
      ['Görüntü oranı', 'A'], ['Yayın bilgisi', 'I'], ['Resim içinde resim', 'P'], ['VLC ile aç', 'V'], ['Altyazı aç / kapat', 'C'], ['Altyazıyı öne / geri al', 'G / H'], ['Arama', api.platform === 'darwin' ? '⌘ + K' : 'Ctrl + K'], ['Listeyi yenile', api.platform === 'darwin' ? '⌘ + R' : 'F5']];
    c.appendChild(h(`<div class="kbd-grid">${keys.map(k => `<div><span>${k[0]}</span><kbd>${k[1]}</kbd></div>`).join('')}</div>`));
    return c;
  },

  sec_about() {
    const c = this.card('EA Player');
    const lg = h(`<div class="set-row"><div class="lbl"><b>Hata günlüğü</b><span>Yayın hataları, yeniden bağlanmalar ve sunucu sorunları buraya kaydedilir (şifreler gizlenir). Bir sorun yaşarsanız bu dosyayı paylaşabilirsiniz.</span></div><div class="ctl"><button class="btn sm">${icon('folder')}Günlük klasörünü aç</button></div></div>`);
    $('button', lg).onclick = () => api.openLogs();
    c.appendChild(lg);
    api.app.info().then(i => {
      c.appendChild(h(`<div style="color:var(--text-2);line-height:1.8;font-size:13px">Sürüm ${esc(i.version)} • Electron ${esc(i.electron)} • Chromium ${esc(i.chrome)}<br>
        Veri klasörü: <code style="user-select:text">${esc(i.userData)}</code><br><br>
        EA Player bir oynatıcıdır; herhangi bir yayın içeriği sağlamaz. Yalnızca yasal olarak erişim hakkınız olan listeleri kullanın.<br>
        Şifreler ${api.platform === 'darwin' ? 'macOS Anahtar Zinciri' : 'Windows DPAPI'} ile şifrelenerek saklanır.</div>`));
    });
    return c;
  }
};
