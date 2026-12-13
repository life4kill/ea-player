'use strict';
/* Playlist add form + welcome screen */

App.playlistForm = function (onDone) {
  let tab = 'url';
  let filePath = '';
  const el = h(`<div>
    <div class="seg" style="width:100%;margin-bottom:16px;display:flex">
      <button data-t="url" style="flex:1">${'M3U Bağlantısı'}</button><button data-t="xtream" style="flex:1">Xtream Codes</button><button data-t="file" style="flex:1">M3U Dosyası</button>
    </div>
    <div class="err hidden"></div>
    <div data-p="url">
      <div class="field"><label>M3U / M3U_PLUS adresi</label><input class="input" name="url" placeholder="http://sunucu:8080/get.php?username=...&password=...&type=m3u_plus&output=mpegts" spellcheck="false">
      <div class="hint">get.php bağlantısı girerseniz Xtream bilgileri otomatik algılanır; film/dizi bilgileri, EPG ve hesap durumu tam olarak alınır.</div></div>
    </div>
    <div data-p="xtream" class="hidden">
      <div class="field"><label>Sunucu adresi</label><input class="input" name="server" placeholder="http://sunucu.com:8080" spellcheck="false"></div>
      <div class="field-row"><div class="field"><label>Kullanıcı adı</label><input class="input" name="username" spellcheck="false"></div>
      <div class="field"><label>Şifre</label><input class="input" name="password" type="password"></div></div>
    </div>
    <div data-p="file" class="hidden">
      <div class="drop-zone">${icon('upload')}<div>M3U dosyasını buraya sürükleyin veya <b>seçmek için tıklayın</b></div><div class="fn"></div></div>
    </div>
    <div class="field"><label>Liste adı <span style="color:var(--text-3);font-weight:500">(isteğe bağlı)</span></label><input class="input" name="name" placeholder="Örn. Ev IPTV"></div>
    <details style="margin-bottom:12px"><summary style="cursor:pointer;color:var(--text-2);font-size:12.5px;font-weight:600">Gelişmiş</summary>
      <div class="field" style="margin-top:10px"><label>Özel EPG (XMLTV) adresi</label><input class="input" name="epgUrl" placeholder="https://.../epg.xml.gz" spellcheck="false"><div class="hint">Boş bırakılırsa listedeki url-tvg veya Xtream EPG kullanılır.</div></div>
      <label style="display:flex;gap:10px;align-items:center;font-size:13px"><span class="switch"><input type="checkbox" name="autoRefresh" checked><span></span></span>Listeyi otomatik güncelle</label>
    </details>
    <button class="btn primary lg" style="width:100%" data-submit>${icon('plus')}Listeyi ekle</button>
  </div>`);

  const setTab = t => {
    tab = t;
    $$('.seg button', el).forEach(b => b.classList.toggle('active', b.dataset.t === t));
    $$('[data-p]', el).forEach(p => p.classList.toggle('hidden', p.dataset.p !== t));
  };
  $$('.seg button', el).forEach(b => b.onclick = () => setTab(b.dataset.t));
  setTab('url');

  const dz = $('.drop-zone', el);
  const setFile = p => { filePath = p; $('.fn', dz).textContent = p; };
  dz.onclick = async () => { const p = await api.dialog.openM3U(); if (p) setFile(p); };
  dz.ondragover = e => { e.preventDefault(); dz.classList.add('over'); };
  dz.ondragleave = () => dz.classList.remove('over');
  dz.ondrop = e => { e.preventDefault(); dz.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) setFile(api.filePath(f)); };

  const val = n => ($(`[name=${n}]`, el) || {}).value || '';
  const err = msg => { const e = $('.err', el); e.textContent = msg; e.classList.toggle('hidden', !msg); };
  const btn = $('[data-submit]', el);
  btn.onclick = async () => {
    err('');
    const input = { name: val('name'), epgUrl: val('epgUrl'), autoRefresh: $('[name=autoRefresh]', el).checked };
    if (tab === 'url') { if (!/^https?:\/\//i.test(val('url').trim())) return err('Geçerli bir http(s) adresi girin'); Object.assign(input, { type: 'm3u_url', url: val('url') }); }
    if (tab === 'xtream') { if (!val('server') || !val('username') || !val('password')) return err('Sunucu, kullanıcı adı ve şifre gerekli'); Object.assign(input, { type: 'xtream', server: val('server'), username: val('username'), password: val('password') }); }
    if (tab === 'file') { if (!filePath) return err('Bir dosya seçin'); Object.assign(input, { type: 'm3u_file', path: filePath }); }
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner" style="width:18px;height:18px;border-width:2px"></span>Bağlanılıyor…';
    try {
      const p = await api.playlists.add(input);
      App.playlists = await api.playlists.list();
      if (p.detected) toast('Xtream bilgileri algılandı — tam özellikli mod etkin', 'ok', 5000);
      onDone && onDone(p);
    } catch (e) {
      err(e.message);
    } finally {
      btn.disabled = false;
      btn.innerHTML = `${icon('plus')}Listeyi ekle`;
    }
  };
  // allow Enter to submit
  el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') btn.click(); });
  return el;
};

App.addPlaylistDialog = function () {
  const m = modal({ title: 'Yeni liste ekle', body: App.playlistForm(async p => { m.close(); await App.switchPlaylist(p.id); }), width: 560 });
};

App.views.onboarding = {
  mount(root) {
    root.innerHTML = `<div class="welcome fade-in"><div class="welcome-inner">
      <div>
        <div class="logo-mark" style="width:52px;height:52px;border-radius:15px">${icon('logo').replace('<svg', '<svg style="width:26px;height:26px"')}</div>
        <h1>Tüm yayınlarınız<br><em>tek bir yerde.</em></h1>
        <p class="lead">M3U listenizi veya Xtream Codes hesabınızı ekleyin. Canlı TV, filmler ve diziler otomatik olarak düzenlenir, listeniz kendini güncel tutar.</p>
        <div class="feat-list">
          <div class="feat">${icon('tv')}<span>Canlı TV, EPG yayın akışı ve geri izleme</span></div>
          <div class="feat">${icon('film')}<span>Film ve diziler için IMDb / TMDB bilgileri</span></div>
          <div class="feat">${icon('refresh')}<span>Listelerin otomatik güncellenmesi</span></div>
          <div class="feat">${icon('history')}<span>Kaldığın yerden devam, sonraki bölüm</span></div>
          <div class="feat">${icon('lock')}<span>PIN ile ebeveyn kontrolü</span></div>
          <div class="feat">${icon('zap')}<span>MPEG-TS, HLS, MP4/MKV + VLC yedeği</span></div>
        </div>
      </div>
      <div class="add-card"><h2>Başlayalım</h2><div id="ob-form"></div></div>
    </div></div>`;
    $('#ob-form', root).appendChild(App.playlistForm(p => App.switchPlaylist(p.id)));
  }
};
