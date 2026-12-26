# Checkpoint — 26-12-2026

## Dónde estamos

- **Google Play** (`com.khamesoul.khamefitness`, ficha en `store/ficha.md`):
  - 1.0.0 y 1.0.1 publicadas en producción (178 países).
  - **1.0.2 (10002) enviada a revisión** el 26-12-2026, lanzamiento al 100 %. Notas solo en `es-ES`.
- **Git**: `main` en github.com/Fry009/KhameFitness. Última versión: «KhameBox 1.0.2».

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

## Pendiente

- **Probar la espada con la cámara de verdad.** Los tests cubren la lógica, pero con el teclado no se puede cortar.
- **Precio de 1,99 €.** Play no deja pasar a pago una app que salió gratis. Propuesto: desbloqueo con un solo pago dentro de la app, con algo gratis para probar. Falta que Fran decida qué queda gratis. Las cuentas de KhameSoul, como testers de licencia, lo tendrían sin pagar.
- **Aventura**: obstáculos para golpear agachado y para moverse de lado.
- **Voz del robot** (la de Loquendo se descartó).
- **Promo** de KhameBox y de EasyPDF: necesita el OK de Fran antes de publicar.

## Cómo compilar y subir

- Web: `npm run build`. Tests: `npx vitest run` (145).
- APK/AAB: `scripts/build-apk.sh` (con `AAB=1` sale el bundle de Play).
  - La firma está en `~/Documents/claves/khamefitness-keystore.properties`, fuera del repo.
  - La versión sale de `package.json`: código `a*10000+b*100+c`.
- Play Console por CDP en el Chrome del puerto 9222:
  1. «Crear nueva versión» en el canal de producción.
  2. Subir el `.aab`, escribir las notas y pulsar «Siguiente».
  3. «Guardar» y, en Resumen de publicación, «Enviar cambios a revisión».
- Móvil de pruebas: Poco X3 Pro `33e6dfb4`. MIUI pide aceptar en pantalla cada instalación.
- `tests/_replay.test.ts` es un banco de pruebas local con grabaciones: no va a git.
