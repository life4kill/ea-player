# EA Player — devir notu (Claude Code için)

Bu dosya, projenin Windows'ta geliştirildiği ilk Claude Code oturumunun özetidir. Yeni oturum buradan devam eder.
Kullanıcı Türkçe konuşur ve teknik bilgisi azdır: her adımı çok basit anlat, kararları kendin ver, sadece gerekli tıklamaları iste.
Kişisel cihaz/hesap notları `CLAUDE.local.md` ve `ozel/` içindedir (git'e girmez).

## Ürün
Windows ve macOS için Electron tabanlı IPTV oynatıcı (eski adı "Nova IPTV", şimdi **EA Player**).
- M3U / M3U_PLUS bağlantısı, M3U dosyası, Xtream Codes girişi. `get.php?username=..&password=..&type=m3u_plus&output=mpegts` bağlantısından Xtream bilgileri otomatik algılanır.
- Canlı TV (kategori / kanal / önizleme + EPG + geri izleme), Filmler, Diziler (sezon/bölüm), detay sayfası (Xtream bilgisi + isteğe bağlı TMDB/OMDb anahtarı), favoriler, geçmiş, kaldığı yerden devam, arama (Ctrl+K), PIN'li ebeveyn kilidi, otomatik liste/EPG güncelleme.
- Arayüz Türkçe. Şifreler Windows DPAPI (Electron safeStorage) ile şifreli saklanır.

## Sıradaki hedef (kullanıcının isteği)
1. **macOS sürümü — YAPILDI (2026-12-06, Intel Mac x64 üzerinde test edildi).**
   - `IS_MAC` (main.js): `hiddenInset` başlık + `trafficLightPosition`; `titleBarOverlay`/`setTitleBarOverlay` sadece Windows'ta. `setAppUserModelId` sadece win32.
   - `findVLC()`: `/Applications/VLC.app/...`, `~/Applications/VLC.app/...`; kullanıcı `VLC.app` seçerse `Contents/MacOS/VLC` eklenir. VLC seçme penceresi Mac'te `.app` kabul eder.
   - Mac menüsü: appMenu + editMenu + windowMenu (varsayılan "Reload" yok). Cmd+R = listeyi yenile, Cmd+K = arama.
   - preload `<html>`'e `os-<platform>` sınıfı ekler ve `api.platform` verir; CSS `.os-darwin #titlebar` solda 84px boşluk bırakır.
   - Paketleme: `npm run dist:mac` → `dist/EAPlayer-<sürüm>-mac-x64.dmg/.zip` (imzasız, `identity: null`). İlk açılışta: sağ tık → Aç (veya Sistem Ayarları › Gizlilik ve Güvenlik › "Yine de Aç").
   - Yapılmadı: arm64 (Apple Silicon) derlemesi. `ffmpeg-static` sadece kurulan makinenin mimarisini indirir; arm64 için `npm_config_arch=arm64 node node_modules/ffmpeg-static/install.js` ile arm64 ikilisi alınıp ayrı derlenmeli. İkon 512px PNG (1024px daha iyi olur).
1b. **Altyazı + ses dili — YAPILDI (2026-12-06).**
   - `src/main/subtitles.js`: OpenSubtitles.com REST v1 (arama: film `tmdb_id`, bölüm `parent_tmdb_id`+`season_number`+`episode_number`, yoksa `query`+`year`; parametreler alfabetik + küçük harf). İstekler 1,1 sn arayla sıraya konur. İndirilen altyazı `userData/subs/<file_id>.srt` (kota korunur). Kodlama: UTF-8 değilse windows-1254. İsteğe bağlı giriş (`osUser`/`osPass`, şifre safeStorage ile). Anahtar tek başına ~5 indirme/gün.
   - `src/renderer/js/subs.js`: `SubParse` (SRT/VTT/ASS/MicroDVD), `SubText` (Netflix tarzı: 42 karakter/satır, dengeli 2 satır, diyalog tireleri, “tırnak”, …, ’), `Subs` (kendi katmanında çizim, görüntü dikdörtgenine göre konum/boyut, elle kaydırma G/H, tercih `localStorage sub:<key>`), `AudioSync` (otomatik senkron).
   - **Otomatik senkron:** video sesi Web Audio ile dinlenir (`createMediaElementSource`, 300–3400 Hz, 100 ms enerji); altyazı açık/kapalı dizisiyle korelasyon, ±90 sn ve 5 fps oranı (kaba 0,5 sn → ince 0,1 sn). z ≥ 7 hemen, 5–7 arası iki ölçüm aynıysa uygulanır. Sentetik testte 4,3 sn kayma ve 23,976→25 fps doğru bulundu, yanlış altyazı uygulanmadı (z ≈ 4). Gerçek filmlerde (müzik/efekt) henüz denenmedi.
   - **Önemli:** Web Audio bağlanınca native `<video>` CORS'suz yüklenirse ses SESSİZ olur. Bu yüzden native http yüklemelerinde `video.crossOrigin='anonymous'` (main.js tüm yanıtlara ACAO ekliyor). Bunu kaldırma.
   - Ses: varsayılan `audioLang: 'orig'` (kullanıcı isteği: dublaj değil orijinal dil + Türkçe altyazı). Birden fazla ses varsa Türkçe olmayan/"original" etiketli seçilir. Ses Türkçe çalıyorsa (`audioIsTurkish`) otomatik altyazı gizlenir, orijinale geçince açılır (`Subs.audioCheck`).
   - Gömülü MKV altyazıları Chromium'da görünmez (ek bağlantı açmamak için FFmpeg ile çıkarılmıyor).
   - Test: `tools/mock/server.js` sahte OpenSubtitles (`NOVA_OS_BASE=http://127.0.0.1:8099/os/api/v1`, `MOCK_SUB_FILE=`, `MOCK_MOVIE_FILE=` yerel mp4). Konuşmalı test videosu macOS `say -v Yelda` ile üretilebilir.
2. **Samsung Tizen TV sürümü — KOD YAZILDI (2026-12-06), `tv/` klasörü.** Tizen 9.0 yüklü bir Samsung QLED TV'de denendi (cihaz ayrıntıları `CLAUDE.local.md`).
   - Yapı: `tv/config.xml` (paket `EAPlayerTV`, uygulama `EAPlayerTV.EAPlayer`), `tv/index.html`, `tv/css/app.css` (1920×1080), `tv/js/`:
     `util.js` (yardımcılar, `http()`, `DB` = localStorage), `nav.js` (kumanda odak motoru: `.f` öğeler, `[data-list]`/`[data-grid=N]` sıra ile, kenarda konuma göre; katman yığını; `choose()` seçim penceresi),
     `api.js` (Xtream: kategori kategori indirir — 17 bin film tek seferde değil; M3U ayrıştırıcı), `subs.js` (masaüstündeki SubParse/SubText aynen + OpenSubtitles istemcisi + `SubView`),
     `player.js` (AVPlay; tarayıcıda `<video>` yedeği; ses dili seçimi, gömülü/online Türkçe altyazı, kaydırma, kaldığın yerden devam, sonraki bölüm, kanal +/- ve numarayla geçiş, arka plana geçince bağlantıyı bırakır),
     `screens.js` (ana sayfa, Canlı/Film/Dizi, detay, arama, ayarlar, hesap ekleme), `app.js` (kabuk, tuş kaydı, ekran geçmişi, preset).
   - AVPlay sesi uygulamaya vermez → TV'de sese göre otomatik altyazı senkronu YOK; ◀ ▶ ile 0,25 sn kaydırma var (içerik başına saklanır).
   - Tuşlar: ok/OK/Geri(10009), Oynat/Duraklat/İleri/Geri sar, CH ± (canlı: kanal; dizi: sonraki bölüm), kırmızı/yeşil = ses ve altyazı menüsü, sarı = sıralama (film/dizi) / favori (kanal) / kategori gizle (kategori üstünde), rakamlar = kanal numarası.
   - Hesap aktarımı: `tv/local/preset.json` (git'e girmez) → paketlemede `js/preset.js` olur. Şifreler AKTARILMAZ (Mac'teki şifreler keychain ile şifreli; okumayın) — TV'de form dolu açılır, kullanıcı yalnızca şifreyi yazar.
   - Tarayıcıda deneme: `MOCK_MOVIE_FILE=… MOCK_SUB_FILE=… node tools/mock/server.js` → http://127.0.0.1:8099/tv/index.html (sunucu: http://127.0.0.1:8099, test/test). OpenSubtitles taklidi için localStorage `ea:devOsBase` = `"http://127.0.0.1:8099/os/api/v1"`.
   - Paketleme/kurulum: `tools/tv/build.sh [TV_IP]` (Tizen Studio CLI `~/tizen-studio`, Samsung sertifika profili adı `EAPlayer`). Samsung TV, Samsung sertifikası (yazar + dağıtıcı, DUID'li) ister; Certificate Manager ile Samsung hesabıyla bir kez oluşturulur.
   - **AVPlay görüntüsü sayfanın ARKASINDA çizilir:** oynatırken `html`, `body`, `#app`, `#main` arka planı şeffaf olmalı (`.playing` sınıfı). Opak bir katman kalırsa ses gelir, görüntü gelmez (ilk kurulumda yaşandı).
   - **Sayfaya `<object type="application/avplayer">` KOYMA:** Tizen 9'da canlı yayında ekranın ortasına yarı saydam küçük bir iz çiziyordu (kullanıcıyla adım adım bulundu: nesne kaldırılınca gitti). AVPlay, `setDisplayRect` ile nesnesiz çalışıyor.
   - TV'de ekran içi tanı için: canlı yayında mavi tuş "sadece görüntü" (tüm sayfa katmanları gizlenir) — iz bu modda da duruyorsa kaynak video katmanıdır.
   - Certificate Manager Samsung sihirbazında donarsa: sdb bağlantısı takılmıştır → `sdb disconnect; sdb kill-server; sdb connect IP:26101`, aracı yeniden aç. Sertifika dosyaları `~/SamsungCertificate/` altındadır; depoya KOYMA.
   - TV'ye `sdb connect IP:26101`; bağlanmazsa TV'yi fişten çekip aç (soğuk başlatma) — bir kez gerekti.

## Mimari
- `src/main/` (Electron ana süreç): `main.js` (pencere, IPC, otomatik güncelleme zamanlayıcısı, VLC), `store.js` (JSON depolama, DPAPI), `net.js` (Electron net.fetch, UA), `m3u.js`, `xtream.js`, `epg.js` (XMLTV), `metadata.js` (TMDB/OMDb), `bridge.js` (FFmpeg akış köprüsü), `log.js` (kalıcı günlük, şifre maskeli), `preload.js`.
- `src/renderer/`: tek sayfa, klasik script'ler (ES module değil). `js/core.js` (App durumu), `player.js` (oynatıcı), `virtual.js` (sanal liste/ızgara — 100k+ öğe), `views/*.js`.
- Oynatıcı motorları: mpegts.js (MPEG-TS canlı), hls.js (m3u8), yerel `<video>` (mp4/mkv). Hata zinciri: yeniden bağlan (3×) → alternatif format (ts↔m3u8) → yerel → hata mesajı (codec sorunuysa VLC).

## Önemli kararlar ve öğrenilenler (tekrar keşfetme)
- **Ses titremesi (kök neden ölçüldü):** Bazı sağlayıcılardaki "RAW" kanallar **MP2 ses** (MPEG-1 Layer II, 192k, 48kHz) gönderiyor; Chromium MSE bunu MP3 gibi çözüp boşluk/takılma yapıyordu. Çözüm `bridge.js`: 127.0.0.1 yerel HTTP köprüsü, ilk paketlerden PMT'yi okur; AAC/MP3 → dokunmadan geçir, MP2/AC3/E-AC3/LATM → FFmpeg ile görüntü kopya + ses AAC (`aresample=async`), MPEG-2 video → libx264. Ölçüm: 60 sn'de 1251 ms sessizlik + 2 takılma → ~0.
- **Canlı titreşim tamponu** (player.js `startJitter/jitterTick`): sağlayıcı veriyi ~1 sn duraklamalarla gönderiyor; başlamadan önce `bufferSeconds` (vars. 3) doldurulur, takılmada pay +1 sn (max 8), gecikme birikirse canlıya yaklaşılır. 20 sn hiç veri gelmezse yeniden bağlanır.
- **Tek bağlantılı hesaplar (max_connections = 1):** Aynı anda 2. bağlantı açılırsa XUI.one paneli bozuk bir 302 yönlendirmesi gönderir (Location içinde "XUI.one - Debug Mode" HTML). Bu yüzden:
  - köprü aynı anda tek upstream tutar, yenisini açmadan eskisini kapatır + 700 ms bekler (`RELEASE_MS`);
  - aynı kanal açıkken tekrar açılmaz (tık + çift tık sorunu), hızlı kanal geçişi 450 ms debounce;
  - sunucu hata sayfası gelirse (ilk baytlar `<html`/`{`) oynatıcıya verilmez, VLC açılmaz (ikinci bağlantı olurdu), anlaşılır mesaj gösterilir.
  - **Test yaparken kullanıcının hesabından yayın açma!** Önce `player_api.php` ile `active_cons` kontrol et; kullanıcı izliyorsa bağlantı açma.
- **NVIDIA RTX Video Super Resolution** Electron'da çalışır ama sayfada herhangi bir `backdrop-filter` varken video donanım katmanından çıkar ve VSR kapanır. Oynatıcı açıkken `body.player-open * { backdrop-filter: none }` var — bozma. DLSS/kare üretme videoda desteklenmiyor.
- Sağlayıcı kanal adlarında süslü Unicode harfler kullanıyor (ᴿᴬᵂ, ᴇxᴛʀᴀ) ve çift boşluk: arama `norm()` NFKC + small-caps tablosu + kelime bazlı `matchQ` kullanır.
- Afiş görselleri farklı boyutlarda gelir: görseller `position:absolute` ve ızgarada `minmax(0,1fr)` (aksi halde kartlar taşar).
- Sağlayıcı geçersiz yıl/puan gönderebilir: `xtream.js` `vYear/vRating` ile doğrulanır.
- Günlük: `%APPDATA%/EA Player/logs/ea-player.log` (Mac'te `~/Library/Application Support/EA Player/logs`). Kullanıcı "sorun oldu" derse önce buraya bak.

## Geliştirme / test
- `npm install` → `npm start`. Test profili: `NOVA_USERDATA=<klasör>` ortam değişkeni ayrı kullanıcı verisi kullanır; `NOVA_DEBUG=1` renderer loglarını konsola basar; `--remote-debugging-port=9333` ile `tools/cdp.js` üzerinden arayüz sürülebilir/ekran görüntüsü alınabilir.
- `tools/mock/server.js`: sahte Xtream sunucusu (127.0.0.1:8099, kullanıcı/şifre `test`/`test`): 3000 kanal, 20k film, 4.6k dizi, garip görsel boyutları, 1003 = ölü kanal, 1004 = XUI tarzı bozuk yönlendirme, 1005 = hiç veri göndermeyen kanal. Canlı yayın için internetten Mux test akışını kullanır.
- `tools/tour.js` + `tools/steps*.json`: tüm ekranları gezip ekran görüntüsü alır. `tools/audiotest2.js`: ses boşluğu/takılma ölçümü (örnek bazında).
- Mac derleme: `npm run dist:mac` (dmg + zip).
- `package.json › overrides`: electron-builder 26'nın eski `glob`/`minimatch` bağımlılıklarındaki güvenlik uyarılarını kapatır (`@electron/asar` 4, Node 22.12+ ister). electron-builder yükseltilince gerekli olup olmadığına bak; değiştirirsen `tools/release.sh` ile dene.
- Windows derleme: `npx electron-builder --win nsis portable`. **NSIS 260 karakter yol sınırı** — derlemeyi kısa bir yolda yap.

## Güvenlik
- **Depo HERKESE AÇIK.** Kullanıcı adı, şifre, sunucu adresi, e-posta, TV'nin IP adresi/DUID'i, sertifika veya sohbet dökümü ekleme. Özel notlar: `CLAUDE.local.md`, `ozel/`, `tv/local/` (üçü de .gitignore'da).
- Commit'lerde GitHub noreply adresi kullan (gerçek e-posta değil). Push'tan önce `git diff --cached` ile kişisel bilgi kontrolü yap.
- Kullanıcı verisi: `playlists.json` ve `settings.json` içindeki gizli alanlar safeStorage ile; içerik önbelleği (`cache/content-*.bin`, yayın adresleri şifre içerir) AES-256-GCM ile şifreli. Eski düz metin kayıtlar açılışta `store.migrate()` ile dönüştürülür.
- Listelerden gelen her adres GÜVENİLMEZ: `net.assertHttp` (file:// engeli), VLC'ye yalnızca yayın şemaları (komut satırı seçeneği sızdırma engeli), arayüzde her metin `esc()` ile basılır.
- Pencere: `sandbox`, `contextIsolation`, sıkı CSP, yalnızca uygulamanın kendi sayfasından gelen IPC, kamera/mikrofon/konum izinleri kapalı.
- TV: hesap bilgisi uygulamanın kendi yerel depolamasında (localStorage) durur, şifreli değildir. `tools/tv/build.sh` TV_IP verilmeden çalışırsa İMZASIZ paket üretir; yalnızca bu paylaşılabilir. İMZALI .wgt'yi ASLA paylaşma: Samsung imzası e-posta adresini ve TV'nin DUID'ini içerir.
- **Yayın paketleri yalnızca `tools/release.sh` ile üretilir:** git'teki dosyaların temiz kopyasından derler (özel dosyalar klasörde bile olmaz) ve asar içinde izin listesi dışında dosya varsa durur. `package.json › build › win/mac` altına `files` EKLEME: electron-builder o zaman varsayılan `**/*` kalıbını ekleyip `tv/local`, `ozel/` gibi özel dosyaları pakete koyuyor (bir kez oldu, yayınlanmadan yakalandı).
