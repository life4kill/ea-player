# EA Player

[English](README.md) · **Türkçe**

Windows ve macOS için modern IPTV oynatıcı (Electron) ve Samsung TV (Tizen) uygulaması. M3U / M3U_PLUS bağlantıları, M3U dosyaları ve Xtream Codes hesapları.

## Kurulum
Hazır dosyalar: [**Releases**](https://github.com/life4kill/ea-player/releases/latest)

| Cihaz | Dosya |
|---|---|
| Windows 10/11 (64 bit) | `EAPlayer-Setup-….exe` (kurulum) veya `EAPlayer-Portable-….exe` (kurulumsuz) |
| Mac, Apple Silicon (M1 ve sonrası) | `EAPlayer-…-mac-arm64.dmg` |
| Mac, Intel | `EAPlayer-…-mac-x64.dmg` |
| Samsung TV (Tizen) | `EAPlayer-TV-imzasiz.wgt` — aşağıdaki **Samsung TV** bölümüne bakın |

Uygulamalar ücretli geliştirici sertifikasıyla imzalı değildir, ilk açılışta uyarı çıkar:
- **Windows:** “Ek bilgi” › “Yine de çalıştır”.
- **Mac:** uygulamayı Uygulamalar klasörüne sürükleyip bir kez açmayı deneyin, sonra Sistem Ayarları › Gizlilik ve Güvenlik › “Yine de Aç”.

İndirdiğiniz dosyayı `SHA256.txt` içindeki değerle karşılaştırabilirsiniz.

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
npm test           # testler
npm run dist       # kurulum + portable exe üret (Windows)
npm run dist:mac   # dmg + zip üret (macOS)
tools/release.sh   # paylaşılacak tüm paketler (macOS'ta; kişisel dosyalar girmez)
```
Not: NSIS, 260 karakteri aşan klasör yollarında derleme yapamaz; derlemeyi kısa bir yolda çalıştırın.

## Samsung TV (Tizen)
`tv/` klasörü: kumandayla kullanılan ayrı bir web uygulaması (AVPlay ile donanımda oynatma, otomatik Türkçe altyazı, orijinal ses dili, kaldığın yerden devam).
```
tools/tv/build.sh              # dist/tv/EAPlayer-TV-imzasiz.wgt üret (imzasız)
tools/tv/build.sh 192.168.1.x  # TV'ye kur ve aç (TV'de Geliştirici Modu + Samsung sertifikası gerekir)
```

Samsung TV'ler yalnızca **kendi TV'niz için alınmış bir Samsung sertifikasıyla** imzalanmış paketleri kurar; bu yüzden indirilen `.wgt` doğrudan kurulamaz. Tizen Studio'da `EAPlayer` adlı bir Samsung sertifika profili oluşturup bu depodan ikinci komutu çalıştırmak en kolay yoldur.
**İmzaladığınız `.wgt` dosyasını paylaşmayın:** imzanın içinde Samsung hesabınızın e-postası ve TV'nizin kimlik numarası bulunur.

## Katkı ve lisans
Hata bildirimi ve katkı: [CONTRIBUTING.md](CONTRIBUTING.md) (Türkçe yazabilirsiniz). Güvenlik açıkları: [SECURITY.md](SECURITY.md). Sürüm notları: [CHANGELOG.md](CHANGELOG.md).

Kod [MIT lisansıyla](LICENSE) dağıtılır. Üçüncü taraf yazılımların lisansları: [THIRD-PARTY.md](THIRD-PARTY.md).
