#!/usr/bin/env bash
# Compila las dos apps de Android sin Gradle: apk/KhameBox-TV.apk y apk/KhameBox-Movil.apk
#
# Necesita JDK 17+ y las herramientas del SDK. Con ANDROID_HOME se localizan solas; si no:
#   ANDROID_JAR  platforms/android-34/android.jar
#   D8_JAR       r8.jar (o `d8` en el PATH)
#   aapt2, zipalign y apksigner en el PATH
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "${ANDROID_HOME:-}" ]; then
  PATH="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1):$PATH"
  : "${ANDROID_JAR:=$(ls "$ANDROID_HOME"/platforms/android-*/android.jar | sort -V | tail -1)}"
fi
: "${ANDROID_JAR:?Define ANDROID_HOME o ANDROID_JAR}"
VERSION_NAME=$(node -p "require('./package.json').version")
VERSION_CODE=${VERSION_CODE:-$(node -p "const [a,b,c]=require('./package.json').version.split('.').map(Number);a*10000+b*100+c")}

[ "${SKIP_WEB:-}" ] || npm run build

BUILD=android/build
rm -rf "$BUILD"
mkdir -p "$BUILD/assets/www/wasm" apk
cp -r dist/. "$BUILD/assets/www/"
rm -f "$BUILD/assets/www/sw.js"
cp node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.{js,wasm} "$BUILD/assets/www/wasm/"

# Android solo instala una actualización si va firmada con la misma clave: guarda este archivo.
KEY=${KB_KEYSTORE:-android/khamebox.keystore}
PASS=${KB_KEYSTORE_PASS:-khamebox}
[ -f "$KEY" ] || keytool -genkeypair -keystore "$KEY" -storepass "$PASS" -keypass "$PASS" -alias khamebox \
  -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=KhameBox Fitness"

build() { # carpeta, nombre del APK
  local app=$1 out=$BUILD/$1
  mkdir -p "$out/classes" "$out/dex"
  aapt2 compile --dir android/main/res -o "$out/main.zip"
  aapt2 compile --dir "android/$app/res" -o "$out/app.zip"
  aapt2 link -o "$out/base.apk" -I "$ANDROID_JAR" --manifest "android/$app/AndroidManifest.xml" \
    --min-sdk-version 26 --target-sdk-version 34 --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
    -A "$BUILD/assets" "$out/main.zip" "$out/app.zip"
  javac -nowarn -Xlint:-options -source 11 -target 11 -encoding UTF-8 -classpath "$ANDROID_JAR" -d "$out/classes" \
    $(find android/main/java "android/$app/java" -name '*.java')
  (cd "$out/classes" && python3 -m zipfile -c ../classes.jar com)
  if [ -n "${D8_JAR:-}" ]; then java -Xmx400m -cp "$D8_JAR" com.android.tools.r8.D8 --release --min-api 26 --lib "$ANDROID_JAR" --output "$out/dex" "$out/classes.jar"
  else d8 --release --min-api 26 --lib "$ANDROID_JAR" --output "$out/dex" "$out/classes.jar"; fi
  python3 -c "import sys,zipfile; z=zipfile.ZipFile(sys.argv[1],'a',zipfile.ZIP_DEFLATED); z.write(sys.argv[2],'classes.dex')" "$out/base.apk" "$out/dex/classes.dex"
  zipalign -f 4 "$out/base.apk" "$out/aligned.apk"
  apksigner sign --ks "$KEY" --ks-pass "pass:$PASS" --key-pass "pass:$PASS" --out "apk/$2.apk" "$out/aligned.apk"
  rm -f "apk/$2.apk.idsig"
  echo "apk/$2.apk ($(du -h "apk/$2.apk" | cut -f1))"
}
build tv KhameBox-TV
build movil KhameBox-Movil
rm -rf "$BUILD"
