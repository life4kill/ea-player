#!/bin/bash
# EA Player TV: paketle (.wgt) ve Samsung TV'ye kur.
# Kullanım:  tools/tv/build.sh [TV_IP]     (TV_IP verilirse TV'ye kurar ve açar)
# Gerekenler: ~/tizen-studio (CLI), Samsung sertifika profili (varsayılan adı: EAPlayer; TIZEN_PROFILE ile değişir)
set -e
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TIZEN="${TIZEN_HOME:-$HOME/tizen-studio}"
PROFILE="${TIZEN_PROFILE:-EAPlayer}"
OUT="$ROOT/dist/tv"
rm -rf "$OUT" && mkdir -p "$OUT/app"
# uygulama dosyaları. tv/local/ (kendi hesabınız) yalnızca KENDİ TV'nize kurarken pakete girer;
# TV_IP vermeden üretilen paket imzasızdır ve kişisel bilgi içermez.
rsync -a --exclude local "$ROOT/tv/" "$OUT/app/"
if [ -n "$1" ] && [ -f "$ROOT/tv/local/preset.json" ]; then
  printf 'window.EA_PRESET = %s;\n' "$(cat "$ROOT/tv/local/preset.json")" > "$OUT/app/js/preset.js"
else
  echo '/* hesap ön ayarı yok */' > "$OUT/app/js/preset.js"
fi
if [ -z "$1" ]; then
  # Paylaşılabilir paket: İMZASIZ. Samsung imzası sertifika sahibinin e-postasını ve TV'nin DUID'ini dosyaya yazar!
  (cd "$OUT/app" && zip -qrX "$OUT/EAPlayer-TV-imzasiz.wgt" . -x '*.DS_Store')
  echo "Paket (imzasız, paylaşılabilir): $OUT/EAPlayer-TV-imzasiz.wgt"
  exit 0
fi
"$TIZEN/tools/ide/bin/tizen" package -t wgt -s "$PROFILE" -o "$OUT" -- "$OUT/app"
mv "$OUT"/*.wgt "$OUT/EAPlayer.wgt"
WGT="$OUT/EAPlayer.wgt"
echo "Paket: $WGT"
if [ -n "$1" ]; then
  SDB="$TIZEN/tools/sdb"
  "$SDB" connect "$1:26101" >/dev/null || true
  SERIAL="$1:26101"
  "$TIZEN/tools/ide/bin/tizen" install -n "$(basename "$WGT")" -s "$SERIAL" -- "$OUT"
  "$TIZEN/tools/ide/bin/tizen" run -p EAPlayerTV.EAPlayer -s "$SERIAL" || true
fi
