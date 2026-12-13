# EA Player

Windows ve macOS için modern IPTV oynatıcı (Electron) ve Samsung TV (Tizen) uygulaması. M3U / M3U_PLUS bağlantıları, M3U dosyaları ve Xtream Codes hesapları.

## Kurulum
Hazır kurulum dosyası yoktur; aşağıdaki **Geliştirme** komutlarıyla üretilir:
- `dist/EA Player Setup 1.0.0.exe` — kurulum sihirbazı (masaüstü kısayolu oluşturur)
- `dist/EAPlayer-Portable-1.0.0.exe` — kurulum gerektirmeyen taşınabilir sürüm
- `dist/EAPlayer-1.0.0-mac-x64.dmg` — macOS (Intel). İmzasız olduğu için ilk açılışta uygulamaya sağ tıklayıp **Aç** deyin.

## Öne çıkanlar
- `get.php?username=…&password=…&type=m3u_plus&output=mpegts` bağlantılarından Xtream bilgileri otomatik algılanır
- Canlı TV / Film / Dizi ayrımı, kategoriler, sanal listeler (100 bin+ içerikte akıcı)
- Otomatik liste ve EPG güncelleme (Ayarlar › Listeler)
- EPG: kanal listesinde “şu an” + ilerleme, yayın akışı, geri izleme (catch-up)
- Film/dizi bilgileri: Xtream bilgisi + TMDB (Türkçe özet, oyuncular, fragman) + OMDb (IMDb, RT, Metascore)
  — Ayarlar › Film Bilgileri bölümüne ücretsiz API anahtarlarınızı girin
- Oynatıcı: MPEG-TS (mpegts.js), HLS (hls.js), MP4/MKV; otomatik yeniden bağlanma, ts↔m3u8 geçişi, VLC yedeği
- Kaldığın yerden devam, sonraki bölüm, favoriler, geçmiş, global arama (Ctrl+K)
- Otomatik Türkçe altyazı (OpenSubtitles) + sese göre otomatik senkron, Netflix tarzı altyazı görünümü, tercih edilen ses dili
- Ses/altyazı/kalite seçimi, görüntü oranı, PiP, uyku zamanlayıcı, ekran görüntüsü, kanal numarasıyla geçiş
- PIN’li ebeveyn kontrolü, kategori gizleme/kilitleme, hesap bilgileri ve yayın adresleri bilgisayarda şifreli saklanır (Windows DPAPI / macOS Anahtar Zinciri)

## Önemli
EA Player yalnızca bir oynatıcıdır: kanal, film, liste veya hesap **içermez ve sağlamaz**. Kullanım hakkına sahip olduğunuz kendi listenizi eklersiniz. Uygulama hiçbir yere kullanım verisi göndermez; yalnızca eklediğiniz sunucuya ve (anahtar girerseniz) TMDB, OMDb, OpenSubtitles servislerine bağlanır.
TV sürümünde hesap bilgisi TV'nin uygulama deposunda şifrelenmeden durur.

## Geliştirme
```
npm install
npm start          # uygulamayı çalıştır
npm run dist       # kurulum + portable exe üret (Windows)
npm run dist:mac   # dmg + zip üret (macOS)
```
Not: NSIS, 260 karakteri aşan klasör yollarında derleme yapamaz; derlemeyi kısa bir yolda çalıştırın.

## Samsung TV (Tizen)
`tv/` klasörü: kumandayla kullanılan ayrı bir web uygulaması (AVPlay ile donanımda oynatma, otomatik Türkçe altyazı, orijinal ses dili, kaldığın yerden devam).
```
tools/tv/build.sh              # dist/tv/EAPlayer.wgt üret
tools/tv/build.sh 192.168.1.x  # TV'ye kur ve aç (TV'de Geliştirici Modu + Samsung sertifikası gerekir)
```
