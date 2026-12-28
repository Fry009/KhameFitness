# Checkpoint — 27-12-2026

## Dónde estamos

- **Google Play** (`com.khamesoul.khamefitness`, ficha en `store/ficha.md`):
  - 1.0.0, 1.0.1 y 1.0.2 publicadas en producción (178 países).
  - **1.0.3 (10003) enviada a revisión** el 27-12-2026, lanzamiento al 100 %. Notas solo en `es-ES`. Ya publicada.
  - La 1.0.3 también está instalada en el Poco X3 Pro.
- **Git**: `main` en github.com/Fry009/KhameFitness. Última versión: «KhameBox 1.0.3».

## Qué trae cada versión

- **1.0.1**
  - Correr en el sitio (rebote de cadera).
  - Reconocedor sin golpes fantasma: descarta brazos bajos, los dos brazos a la vez y lo que llega justo después de correr.
  - Música nueva.
  - Barra de **Fuerza** en el boxeo: pegar sin parar cansa; esquivar y contraatacar la recuperan. Los rivales se cubren y responden más.
- **1.0.2**
  - **Senda del Bambú** (`src/modes/sword/`): espada a dos manos, a una mano o dos espadas. Tres sendas: bosque, templo y tormenta.
    - La hoja se calcula con muñeca, codo y nudillos (`blade.ts`). Con `input.free` el InputBus no recoloca los brazos en guardia.
    - Progreso guardado en `stars['espada-<id>']` y `songs['espada:<id>']`.
  - **Clase de fitboxing** (`routine.ts`, `buildFitboxing`): calentamiento, rondas de combos que crecen poco a poco, cardio, descanso y vuelta a la calma. Golpear a ritmo da +6.
  - **Cámara frontal gran angular** (`WideCamera.java`, cabecera `x-lens: front`). Solo aparece si el móvil tiene una frontal más abierta que la normal; en el Poco X3 Pro, probablemente no.
  - **Menú del móvil con las tarjetas de la tele** (`src/mobile/Chooser.tsx`, dibujos compartidos en `src/tv/modeArt.ts`). El catálogo envía estrellas, récords, rivales ganados y el siguiente combate.

- **1.0.3**
  - **Torneo sin fin** (`src/modes/boxing/tournament.ts`): rivales seguidos, cada vez más difíciles, hasta que aguantes. Récords en `records['torneo']`.
  - **Golpes sin fantasmas**: el reconocedor ignora la mano que vuelve del reposo, los uppercuts desde muy abajo y el braceo al correr. Las patadas ya no disparan rodillazos. Tests en `tests/recognizer.phantoms.test.ts`.
  - **Tu perfil**: personaje (peinados, ropa, altura, color, «Sorpréndeme»), 27 logros, progreso y ajustes.
  - **Fruta al vuelo** (sustituye a la Senda del Bambú):
    - La fruta entra por abajo y por los lados y bota una vez.
    - Hay bombas y tienes 3 vidas.
    - Solo corta un tajo de verdad (`slashing` en `blade.ts`); en guardia no corta.
    - El zumo salpica la pared.
  - **Menús con el mando**: el botón enfocado se ve claro y abajo sale qué hace (`src/tv/FocusHint.tsx`). El móvil muestra lo seleccionado en la tele (mensaje `focus`).
  - **Móvil**: la vista de la cámara muestra el fotograma entero (`object-fit: contain`). Tiene «Seguir» en la pausa y el menú vuelve a abrirse al salir de una partida.

- **1.0.4** (10004, publicada el 28-12-2026):
  - **Emparejar con QR**: «Escanear QR» en la app. El QR lleva la IP y el nombre Bluetooth: si no hay WiFi, pasa a Bluetooth. Con la cámara del móvil abre `/abrir`, que lanza la app.
  - El servidor del PC sigue los cambios de IP (antes el QR se quedaba con la vieja).
  - **Música deportiva** en menú, gimnasio, combate, aventura y fruta, y dos canciones de ritmo nuevas (estilo `sport` en `songs.ts`). Efectos rehechos en `audio.ts`.

  - Si se suelta el cable, la app sigue por WiFi (`cablePc` en `MainActivity`). Falta confirmarlo con un móvil de verdad.

- **1.0.5** (10005, publicada el 28-12-2026): gimnasio.
  - Ejercicios nuevos en `src/modes/gym/`: conos, bajo la barra, reflejos (`orders.ts`), baja y pega, saltos y patadas. Rutina «Agilidad».
  - Cada rutina empieza por un ejercicio distinto, celebra el objetivo cumplido y, si la cámara no ve las piernas, cambia lo que no se puede contar (`withoutLegs`).
  - Falta probarlo con la cámara de verdad: umbrales en `CONE` y `LOW`.

- **1.1.0** (10100, enviada a revisión el 28-12-2026 al 100 %): Fruta al vuelo más arcade.
  - Solo corta un tajo rápido y con dirección: la punta avanza 42 cm en 0,15 s casi en línea recta (`SLASH_REACH`, `KEEP_SPEED` en `blade.ts`). No cuentan el temblor, los pasos ni la mano quieta.
  - La fruta entra por ocho sitios (abajo, esquinas, lados y arriba) y en oleadas: abanico, cruce, lluvia, ráfaga y rodeo (`run.ts`).
  - Fruta casi el doble de grande en pantalla y un 30 % más de vuelo (`SIZE`, `FLOAT`). Cortar varias de un tajo, o la dorada, da cámara lenta, acercamiento y destello (`SLOW` en `SwordScene.tsx`).
  - Las bombas solo estallan si la hoja las toca de verdad.

## Pendiente

- **Probar Fruta al vuelo y las ayudas del menú con la cámara de verdad.** Ajustar si hace falta:
  - velocidad de la fruta que entra por los lados
  - cantidad de bombas
  - umbral del tajo (`SLASH_REACH`, `KEEP_SPEED`)
- **Precio de 1,99 €.** Play no deja pasar a pago una app que salió gratis. Propuesto: desbloqueo con un solo pago dentro de la app, con algo gratis para probar. Falta que Fran decida qué queda gratis. Las cuentas de KhameSoul, como testers de licencia, lo tendrían sin pagar.
- **Aventura**: obstáculos para golpear agachado y para moverse de lado.
- **Voz del robot** (la de Loquendo se descartó).
- **Promo** de KhameBox y de EasyPDF: necesita el OK de Fran antes de publicar.

## Cómo compilar y subir

- Web: `npm run build`. Tests: `npx vitest run` (200).
- APK/AAB: `scripts/build-apk.sh` (con `AAB=1` sale el bundle de Play).
  - La firma está en `~/Documents/claves/khamefitness-keystore.properties`, fuera del repo.
  - La versión sale de `package.json`: código `a*10000+b*100+c`.
- Play Console por CDP en el Chrome del puerto 9222:
  1. «Crear nueva versión» en el canal de producción.
  2. Subir el `.aab`, escribir las notas y pulsar «Siguiente».
  3. «Guardar» y, en Resumen de publicación, «Enviar cambios a revisión».
- Móvil de pruebas: Poco X3 Pro `33e6dfb4`. MIUI pide aceptar en pantalla cada instalación. Si la cancela sola (`INSTALL_FAILED_USER_RESTRICTED`): `adb push` a `/data/local/tmp` y `adb shell pm install -r`.
- `tests/_replay.test.ts` es un banco de pruebas local con grabaciones: no va a git.
