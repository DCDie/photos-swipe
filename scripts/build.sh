#!/usr/bin/env bash
# APK без Gradle: aapt2 -> javac -> d8 -> zip -> zipalign -> apksigner. Результат: out/App.apk
# DEBUG=1 — отлаживаемая сборка; KEYSTORE, KEYSTORE_PASS — ключ подписи (alias a).
set -euo pipefail
cd "$(dirname "$0")/.."
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
BT="$SDK/build-tools/34.0.0"
AJ="$SDK/platforms/android-34/android.jar"
PKG=com/gphotos/swipe
KEYSTORE="${KEYSTORE:-ks.jks}"
export KEYSTORE_PASS="${KEYSTORE_PASS:-android}"

# случайный ключ в CI сломал бы обновление уже установленных приложений
if [ ! -f "$KEYSTORE" ] && [ -n "${CI:-}" ]; then
  echo "ERROR: keystore '$KEYSTORE' not found; CI must not generate a new signing key" >&2
  exit 1
fi

node scripts/check_swipe.mjs

rm -rf compiled.zip classes dex gen out/base.apk out/aligned.apk out/App.apk out/App.apk.idsig
mkdir -p classes dex gen out

"$BT/aapt2" compile --dir res -o compiled.zip
"$BT/aapt2" link -I "$AJ" --manifest AndroidManifest.xml -R compiled.zip --auto-add-overlay --java gen \
  -o out/base.apk --min-sdk-version 24 --target-sdk-version 34 \
  $([ "${DEBUG:-}" = 1 ] && echo --debug-mode)
javac --release 11 -cp "$AJ" -d classes src/*.java "gen/$PKG/R.java"
"$BT/d8" --lib "$AJ" --output dex classes/$PKG/*.class
(cd dex && zip -j ../out/base.apk classes.dex)
"$BT/zipalign" -f 4 out/base.apk out/aligned.apk
[ -f "$KEYSTORE" ] || keytool -genkeypair -keystore "$KEYSTORE" -storepass:env KEYSTORE_PASS -keypass:env KEYSTORE_PASS \
  -alias a -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=swipe"
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASS --key-pass env:KEYSTORE_PASS \
  --out out/App.apk out/aligned.apk
"$BT/apksigner" verify out/App.apk
ls -l out/App.apk
