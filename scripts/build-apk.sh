#!/usr/bin/env bash
# Compila las dos apps de Android sin Gradle: apk/KhameBox-TV.apk y apk/KhameBox-Movil.apk
#
# Necesita JDK 17+ y las herramientas del SDK. Con ANDROID_HOME se localizan solas; si no:
#   ANDROID_JAR  platforms/android-34/android.jar
#   D8_JAR       r8.jar (o `d8` en el PATH)
#   aapt2, zipalign y apksigner en el PATH
#
# DEBUG=1 permite inspeccionar las apps por USB (solo para pruebas; nunca afecta al AAB).
#
# AAB=1 compila además apk/KhameFitness.aab para Google Play. Necesita BUNDLETOOL (bundletool-all.jar) y la
# clave de subida, descrita en KB_UPLOAD (por defecto ~/Documents/claves/khamefitness-keystore.properties).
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
  local extra=()
  if [ "$app" = movil ]; then
    fine_model "$out/assets"
    extra=(-A "$out/assets")
    # TEST=1: copia de pruebas que convive con la de Play (otro paquete y otro nombre).
    if [ -n "${TEST:-}" ]; then
      mkdir -p "$out/testres/values"
      echo '<resources><string name="app_name">KhameBox TEST</string></resources>' > "$out/testres/values/strings.xml"
      aapt2 compile --dir "$out/testres" -o "$out/test.zip"
      extra+=(--rename-manifest-package com.khamesoul.khamefitness.test -R "$out/test.zip")
    fi
  fi
  aapt2 link ${DEBUG:+--debug-mode} -o "$out/base.apk" -I "$ANDROID_JAR" --manifest "android/$app/AndroidManifest.xml" \
    --min-sdk-version 26 --target-sdk-version 36 --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
    -A "$BUILD/assets" ${extra[@]+"${extra[@]}"} "$out/main.zip" "$out/app.zip"
  local cp=$ANDROID_JAR sep=: jars=()
  case "$(uname -s)" in MINGW* | MSYS*) sep=';' ;; esac
  if [ "$app" = movil ]; then
    libs "$out"
    jars=("$out"/jars/*.jar)
    for j in "${jars[@]}"; do cp="$cp$sep$j"; done
  fi
  javac -nowarn -Xlint:-options -source 11 -target 11 -encoding UTF-8 -classpath "$cp" -d "$out/classes" \
    $(find android/main/java "android/$app/java" -name '*.java')
  (cd "$out/classes" && python3 -m zipfile -c ../classes.jar com)
  if [ -n "${D8_JAR:-}" ]; then java -Xmx900m -cp "$D8_JAR" com.android.tools.r8.D8 --release --min-api 26 --lib "$ANDROID_JAR" --output "$out/dex" "$out/classes.jar" ${jars[@]+"${jars[@]}"} 2>&1 | grep -v -iE "^warning|^missing" || [ -f "$out/dex/classes.dex" ]
  else d8 --release --min-api 26 --lib "$ANDROID_JAR" --output "$out/dex" "$out/classes.jar" ${jars[@]+"${jars[@]}"}; fi
  python3 - "$out" <<'PY'
import glob, os, sys, zipfile
out = sys.argv[1]
with zipfile.ZipFile(out + '/base.apk', 'a', zipfile.ZIP_DEFLATED) as z:
    for f in sorted(glob.glob(out + '/dex/*.dex')): z.write(f, os.path.basename(f))
    for f in sorted(glob.glob(out + '/lib/*/*.so')): z.write(f, os.path.relpath(f, out).replace(os.sep, '/'))
PY
  zipalign -f 4 "$out/base.apk" "$out/aligned.apk"
  apksigner sign --ks "$KEY" --ks-pass "pass:$PASS" --key-pass "pass:$PASS" --out "apk/$2.apk" "$out/aligned.apk"
  rm -f "apk/$2.apk.idsig"
  echo "apk/$2.apk ($(du -h "apk/$2.apk" | cut -f1))"
}

# Detector del cuerpo para la app del móvil (MediaPipe y lo que necesita), con su huella comprobada.
LIBS=android/.libs
G=https://dl.google.com/dl/android/maven2/com/google/mediapipe M=https://repo1.maven.org/maven2/com/google
fetch() { # huella, dirección
  local file=$LIBS/${2##*/}
  [ -f "$file" ] || { mkdir -p "$LIBS"; curl -fsSL -o "$file" "$2"; }
  echo "$1  $file" | sha256sum -c --quiet - || { echo "Descarga no válida: $file" >&2; exit 1; }
}
fine_model() { # el modelo preciso solo lo usa la app del móvil
  fetch 5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1 https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task
  mkdir -p "$1/pose"
  cp "$LIBS/pose_landmarker_full.task" "$1/pose/"
}
libs() { # deja los .jar en $1/jars y las librerías nativas en $1/lib
  fetch 4ea4ba0b16442161e1aefed42143ca0ba1fe95c1c34e4e35911444760dec1fef $G/tasks-core/1.5.0/tasks-core-1.5.0.aar
  fetch e514e7220e07fe5b6ddced44759ffafe09a4daa8ff802b7111eb88c30507e0ae $G/tasks-vision/1.5.0/tasks-vision-1.5.0.aar
  fetch d57fc1475b85bad770c9cfd3cf6fecb75cb7d9b74029b9f1da3a7f9c314a9bd8 https://dl.google.com/dl/android/maven2/com/google/ai/edge/litert/litert/2.4.2/litert-2.4.2.aar
  fetch 3145669db60c7b1d63b4e1f7137ea1a5de6ea91c516a68e8cfdd25794d81b7c4 $M/flogger/flogger/0.6/flogger-0.6.jar
  fetch af7f9f049c79f67941e1e47637b20634594788398aa0aabcddbc7af0af3df5b1 $M/flogger/flogger-system-backend/0.6/flogger-system-backend-0.6.jar
  fetch caf0955aed29a1e6d149f85cfb625a89161b5cf88e0e246552b7ffa358204e28 $M/guava/guava/27.0.1-android/guava-27.0.1-android.jar
  fetch ae83d2b063988c4565462845269472ddc817117506b6e467a2c3222c96636829 $M/protobuf/protobuf-javalite/4.26.1/protobuf-javalite-4.26.1.jar
  python3 - "$LIBS" "$1" <<'PY'
import io, os, re, sys, zipfile
src, out = sys.argv[1:]
os.makedirs(out + '/jars', exist_ok=True)
# Fuera lo que manda estadísticas a Google; TasksStatsLoggerFactory es la nuestra (android/movil/java).
skip = re.compile(r'tasks/core/logging/(TasksStatsLoggerFactory|TasksStatsProtoLogger|RemoteLoggingClient)')
def classes(data, name):
    with zipfile.ZipFile(io.BytesIO(data)) as a, zipfile.ZipFile(f'{out}/jars/{name}.jar', 'w') as z:
        for n in a.namelist():
            if n.endswith('.class') and not skip.search(n) and not n.startswith('META-INF'): z.writestr(n, a.read(n))
for f in sorted(os.listdir(src)):
    data = open(f'{src}/{f}', 'rb').read()
    if f.endswith('.jar'): classes(data, f[:-4])
    if not f.endswith('.aar'): continue
    with zipfile.ZipFile(io.BytesIO(data)) as a:
        if not f.startswith('litert'): classes(a.read('classes.jar'), f[:-4]) # de LiteRT solo hace falta la librería nativa
        for n in a.namelist():
            abi = re.match(r'jni/(arm64-v8a|armeabi-v7a)/(.+\.so)$', n)
            if not abi: continue
            os.makedirs(f'{out}/lib/{abi[1]}', exist_ok=True)
            open(f'{out}/lib/{abi[1]}/{abi[2]}', 'wb').write(a.read(n))
PY
}

prop() { sed -n "s/^$1=//p" "$KB_UPLOAD" | tr -d '\r'; }
bundle() { # el mismo contenido que el APK, en el formato de Google Play
  : "${BUNDLETOOL:?Define BUNDLETOOL con la ruta de bundletool-all.jar}" "${KB_UPLOAD:=$HOME/Documents/claves/khamefitness-keystore.properties}"
  local out=$BUILD/movil mod=$BUILD/movil/base
  aapt2 link --proto-format -o "$out/proto.apk" -I "$ANDROID_JAR" --manifest android/movil/AndroidManifest.xml \
    --min-sdk-version 26 --target-sdk-version 36 --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
    -A "$BUILD/assets" -A "$out/assets" "$out/main.zip" "$out/app.zip"
  mkdir -p "$mod"
  python3 - "$out/proto.apk" "$out" "$out/base.zip" <<'PY'
import glob, os, sys, zipfile
src, out, dst = sys.argv[1:]
with zipfile.ZipFile(src) as a, zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as z:
    for n in a.namelist():
        z.writestr('manifest/' + n if n == 'AndroidManifest.xml' else n, a.read(n))
    for f in sorted(glob.glob(out + '/dex/*.dex')): z.write(f, 'dex/' + os.path.basename(f))
    for f in sorted(glob.glob(out + '/lib/*/*.so')): z.write(f, os.path.relpath(f, out).replace(os.sep, '/'))
PY
  rm -f apk/KhameFitness.aab
  java -jar "$BUNDLETOOL" build-bundle --modules="$out/base.zip" --output=apk/KhameFitness.aab
  KB_PASS=$(prop storePassword) jarsigner -keystore "$(prop storeFile)" -storepass:env KB_PASS -sigalg SHA256withRSA -digestalg SHA-256 \
    apk/KhameFitness.aab "$(prop keyAlias)" >/dev/null
  echo "apk/KhameFitness.aab ($(du -h apk/KhameFitness.aab | cut -f1))"
}
build tv KhameBox-TV
build movil KhameBox-Movil${TEST:+-TEST}
[ -z "${AAB:-}" ] || bundle
rm -rf "$BUILD"
