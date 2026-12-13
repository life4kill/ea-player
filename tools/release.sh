#!/bin/bash
# Paylaşılacak tüm paketleri üret (macOS üzerinde): Windows x64, macOS Intel, macOS Apple Silicon, Samsung TV (imzasız).
# Çıktı: dist/yayin/
# GİZLİLİK: derleme, git'e commit edilmiş dosyaların temiz bir kopyasında yapılır; .gitignore'daki özel dosyalar
# (tv/local, ozel, CLAUDE.local.md) orada hiç bulunmaz. Ayrıca paketin içi izin listesiyle denetlenir.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
git -C "$ROOT" archive HEAD | tar -x -C "$TMP"
cd "$TMP"
npm ci --no-audit --no-fund
FF=node_modules/ffmpeg-static
OUT="$ROOT/dist/yayin"; rm -rf "$OUT"; mkdir -p "$OUT"
get_ffmpeg() { rm -f "$FF"/ffmpeg*; (cd "$FF" && npm_config_platform=$1 npm_config_arch=$2 node install.js); ls "$FF"/ffmpeg* >/dev/null; }
check() {   # app.asar içinde beklenmeyen dosya varsa dur
  local extra; extra="$(npx asar list "$1" | grep -vE '^/(src|node_modules)(/|$)|^/(package\.json|THIRD-PARTY\.md)$' || true)"
  [ -z "$extra" ] || { echo "DUR: pakette beklenmeyen dosya:"; echo "$extra"; exit 1; }
}
get_ffmpeg win32 x64;    npx electron-builder --win --x64 --publish never;        check dist/win-unpacked/resources/app.asar
get_ffmpeg darwin x64;   npx electron-builder --mac dmg --x64 --publish never;    check "dist/mac/EA Player.app/Contents/Resources/app.asar"
get_ffmpeg darwin arm64; npx electron-builder --mac dmg --arm64 --publish never;  check "dist/mac-arm64/EA Player.app/Contents/Resources/app.asar"
mv dist/EAPlayer-Setup-*.exe dist/EAPlayer-Portable-*.exe dist/EAPlayer-*-mac-*.dmg "$OUT"/
rm -rf "$ROOT/dist/acik"; mkdir -p "$ROOT/dist/acik"; mv dist/win-unpacked "$ROOT/dist/acik/win"      # denetim için açık hâli
bash tools/tv/build.sh && mv dist/tv/EAPlayer-TV-imzasiz.wgt "$OUT"/
(cd "$OUT" && shasum -a 256 EAPlayer* > SHA256.txt && cat SHA256.txt)
