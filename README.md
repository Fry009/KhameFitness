# KhameBox Fitness

**Tu cuerpo es el mando. Tu salón es el gimnasio.**

Videojuego 3D de boxeo, ritmo, gimnasio y aventura que se controla moviéndose delante de una cámara. Sin mandos, sin gafas y sin que ninguna imagen salga del aparato que graba.

## Formas de jugar

| | Captura | Pantalla | Conexión |
|---|---|---|---|
| **TV + móvil** | App móvil | App Android TV | WiFi, o Bluetooth si no hay red |
| **Cualquier tele + móvil** | App móvil | Navegador de la tele | WiFi |
| **PC + móvil** | App móvil o navegador | Navegador del PC | Cable USB, WiFi o Bluetooth |
| **Tablet todo en uno** | Cámara selfie | La propia tablet | Ninguna |

### En la tele sin instalar nada en ella

Solo hace falta la app del móvil, y que los dos estén en la misma WiFi. El móvil dibuja el juego y se lo manda a la tele como vídeo en directo; la tele solo lo enseña en su navegador.

1. Abre KhameBox en el móvil.
2. Abre el juego en la tele:
   - **LG**: pulsa **Abrir en mi tele LG** y acepta el aviso que sale en la tele.
   - **Otras**: abre el navegador de la tele y escribe la dirección que muestra el móvil, por ejemplo `192.168.0.20:8000`.
3. Elige el juego en el móvil. Ahí mismo están sus opciones: primera o tercera persona, dificultad, asaltos, velocidad o tipo de rutina.
4. Apóyalo bajo la tele, con la cámara hacia ti, y aléjate hasta que se te vea entero.
5. Sale tu personaje, cuenta atrás de 5 segundos y a jugar.

Al terminar la partida, el móvil vuelve a mostrar los juegos. No cambies de app mientras juegas: es el móvil quien dibuja y la partida se pausa. El progreso se guarda en el móvil.

Para que responda antes, activa el **Modo Juego** de la tele. Arriba, el móvil muestra las imágenes por segundo y el retraso aproximado del vídeo.

### TV + móvil

1. Instala `KhameBox-TV.apk` en la TV y `KhameBox-Movil.apk` en el móvil.
2. Abre las dos, en la misma WiFi. El móvil encuentra la TV solo; si no, escanea el QR de la pantalla.
3. Apoya el móvil bajo la TV, en vertical u horizontal, y sigue el tutorial: encuadre, calibración y prueba de movimientos.

Sin WiFi: empareja ambos aparatos en los ajustes de Bluetooth y elige la TV en la app.

### PC + móvil

`npm run play` en el PC y abre `http://localhost:8080`. En el móvil, la app KhameBox Móvil lista el PC sola:

- **Cable USB**: con la depuración USB activada y `adb` instalado. El túnel se rehace solo si se suelta el cable. Es lo más rápido.
- **WiFi**: los dos en la misma red. El PC se anuncia como una TV más.
- **Bluetooth** (Windows): empareja el móvil con el PC en los ajustes y elígelo en la app.

Sin la app también vale el navegador del móvil: `http://localhost:8080/movil` con cable, o el QR con WiFi.

### Poco espacio: gran angular 0,6×

La app del móvil puede usar la lente gran angular trasera: pulsa **0,6×**, apoya el móvil con la cámara de atrás hacia ti y sigue el encuadre en la TV. Se cabe entero desde bastante más cerca. El botón solo aparece si el móvil deja abrir esa lente a otras apps; las cámaras frontales no suelen tenerla. Con la frontal, poner el móvil en vertical también ayuda.

### Teles sin Android (LG webOS, Samsung Tizen)

El APK de TV es solo para Android TV y Google TV. En las demás, juega [solo con el móvil](#en-la-tele-sin-instalar-nada-en-ella). También sirve el PC: con `npm run play` en marcha en el PC, abre en el navegador de la tele la dirección «Televisión» que muestra el servidor (por ejemplo `http://192.168.0.17:8080`). En el móvil, elige el PC en la app: entra en la última pantalla abierta. Hace falta un navegador de 2021 o posterior con WebGL 2.

Si la tele va lenta, conecta el PC por HDMI y juega desde ahí.

### Tablet

Instala `KhameBox-Movil.apk` y pulsa **Jugar en esta tablet**.

## Combate

| Golpe | Cómo se hace | Daño |
|---|---|---|
| Jab, directo | Estirar el brazo al frente | Bajo |
| Gancho, uppercut | Codo doblado, de lado o de abajo arriba | Medio |
| Patada frontal, circular | Estirar la pierna al frente o girando la cadera | Alto, pero cansa más |

- **Boxeo o Kickboxing**: se elige en el menú del combate. En kickboxing el rival también patea; en boxeo solo valen los puños.
- **Primera o tercera persona**: en el menú, en la pausa o con la tecla `C`.
- En **primera persona** los brazos tienen hombro, codo y muñeca y siguen los tuyos; cada golpe y cada patada tiene su recorrido.
- **Agacharse** esquiva ganchos y patadas altas, y los puñetazos van al cuerpo por debajo de la guardia.
- En la **aventura** los enemigos avisan antes de pegar. Esquivar da ventaja al siguiente golpe.

Las patadas necesitan que la cámara vea las piernas.

### Onda Khame

Ataque especial de la **aventura**, el que más daño hace:

1. **Carga**: tres saltos de payaso, abriendo piernas y subiendo los brazos por encima de la cabeza. Cada uno enciende un punto de energía.
2. **Lanza**: empuja las dos manos juntas hacia delante.

Alcanza desde lejos y atraviesa la guardia de los jefes. El entrenador la enseña con el primer enemigo.

## Compilar las apps

```bash
npm install
npm run apk      # -> apk/KhameBox-TV.apk y apk/KhameBox-Movil.apk
```

Hace falta JDK 17+, Python 3 y el SDK de Android (`ANDROID_HOME`, con `build-tools` y una plataforma). Más opciones en `scripts/build-apk.sh`.

La primera vez se crea `android/khamebox.keystore`, que no se sube al repositorio. **Guárdalo**: sin él no podrás publicar actualizaciones de las apps instaladas.

### Google Play

La app del móvil se publica como `com.khamesoul.khamefitness`. Para el paquete de la tienda:

```bash
BUNDLETOOL=ruta/bundletool-all.jar npm run aab   # -> apk/KhameFitness.aab
```

Sube antes la versión de `package.json`: Play no admite repetirla. La clave de subida está fuera del repositorio (`Documentos/claves/khamefitness-*`). Textos, imágenes y respuestas de la ficha, en [store/ficha.md](store/ficha.md); la web y la privacidad, en `site/`.

## Desarrollar en el navegador

```bash
npm run dev      # recarga en caliente
npm run play     # compila y sirve la versión final
npm test
```

El servidor muestra dos direcciones: la de la pantalla (HTTP) y la del móvil (HTTPS, porque los navegadores solo dan la cámara en conexión segura; avisará del certificado casero). Variables: `PORT`, `HTTPS_PORT`, `KB_HOST` (IP, si no se detecta), `KB_CERT` y `KB_KEY` (certificado propio), `PUBLIC_URL`.

Sin cámara:

- **Probar con teclado**, en la pantalla de conexión. *Ver teclas* muestra los controles. `T` hace un salto de payaso e `Y` lanza la Onda Khame.
- `/movil?sala=CODIGO&sim=1` simula un jugador que pasa por la calibración y el reconocedor reales. Se maneja desde la consola: `__sim.punch('L', 'hook')`, `__sim.target.crouch = 1`.

## Arquitectura

```
cámara → MediaPipe → calibración → reconocedor →  red  → InputBus → modo de juego → escena 3D
└──────────── móvil (src/mobile, src/pose) ────┘        └──────── TV (src/tv, src/modes) ───┘
```

| Carpeta | Contenido |
|---|---|
| `src/pose` | Suavizado, nivelado de cámara, calibración y reconocimiento. Sin dependencias: se prueba sin cámara |
| `src/mobile` | Interfaz móvil, cámara y MediaPipe |
| `src/cast` | Emisión a la tele: el 3D y el sonido por WebRTC, y los marcadores aparte como texto para que salgan nítidos |
| `src/net` | Protocolo (poses binarias de 282 bytes + eventos) y reconexión |
| `src/engine` | Entrada única, teclado, física ligera y piezas 3D comunes |
| `src/characters` | Personaje GLB y su animación a partir de 33 puntos |
| `src/modes/*` | Cada modo separa las reglas (`match`, `run`, `session`: sin dibujo) de su escena |
| `src/fitness` | Calorías, objetivos, logros y guardado en IndexedDB |
| `src/audio` | Música y efectos sintetizados: no hay archivos ni licencias |
| `src/tv` | Menús, tutorial, marcadores y navegación por mando o gestos |
| `server` | Servidor de desarrollo (Node) |
| `android` | Apps nativas (Java, sin librerías): servidor local, descubrimiento, WiFi y Bluetooth |

Todos los personajes, también rivales y entrenador, se mueven con poses de 33 puntos (`src/pose/synth.ts`), igual que el jugador. Ese mismo cuerpo simulado sirve para probar el reconocedor.

## Arte 3D

Todo se modela en Blender con los scripts de `art/`, así que se puede regenerar y retocar por código. La copia editable está en `art/khamebox.blend`.

| Script | Modelo | Contenido |
|---|---|---|
| `art/fighter.py` | `public/models/fighter.glb` | Personaje por piezas: cada nodo se llama como su articulación y cada material como lo que colorea |
| `art/park.py` | `public/models/park.glb` | Bahía Khame: parque, playa, faro, globos, barcos, plaza y grada |
| `art/props.py` | `public/models/props.glb` | Decorado de los seis mundos de la aventura |

En la consola de Python de Blender, con la ruta del proyecto en `R`:

```python
exec(open(R + '/art/run.py', encoding='utf8').read(), {'ROOT': R, 'PARTS': ['fighter', 'park', 'props']})
```

Trabaja en su propia escena (`KhameFitness`) y no toca las demás. Al cambiar un modelo, sube la versión de `CACHE` en `public/sw.js`.

## Privacidad y salud

Se transmiten coordenadas, nunca imágenes. El servidor bloquea las estadísticas de uso que MediaPipe enviaría a Google, y el progreso se guarda en el aparato que muestra el juego. Las calorías son una estimación (MET × peso × tiempo), no una medida médica.
