#!/usr/bin/env bash
# Страница скачивания: site/ + APK с подставленными версией, датой, размером, sha256 и коммитом.
# Usage: bash scripts/site.sh [apk=out/App.apk] [каталог=out/site]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APK="${1:-$ROOT/out/App.apk}"
OUT="${2:-$ROOT/out/site}"
[ -f "$APK" ] || { echo "ERROR: no APK at $APK (run scripts/build.sh)" >&2; exit 1; }

VERSION="$(sed -n 's/.*android:versionName="\([^"]*\)".*/\1/p' "$ROOT/AndroidManifest.xml")"
DATE="$(date -u +%Y-%m-%d)" # ISO читается одинаково на обоих языках
SIZE="$(( ($(wc -c < "$APK") + 1023) / 1024 ))" # КБ / KB дописывает сама страница
SHA="$(shasum -a 256 "$APK" | cut -d' ' -f1)"
COMMIT="$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo local)"

mkdir -p "$OUT"
page="$(sed -e "s/__VERSION__/$VERSION/g" -e "s/__DATE__/$DATE/g" -e "s/__SIZE__/$SIZE/g" \
  -e "s/__SHA256__/$SHA/g" -e "s/__COMMIT__/$COMMIT/g" "$ROOT/site/index.html")"
printf '%s\n' "$page" > "$OUT/index.html"
[ "$OUT" -ef "$ROOT/site" ] || cp -R "$ROOT/site/icon.png" "$ROOT/site/img" "$OUT/"
cp "$APK" "$OUT/swipoteka.apk"
cp "$APK" "$OUT/photos-swipe.apk" # старое имя: внешние ссылки должны работать
