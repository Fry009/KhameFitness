import { LM } from './types';

/** Brazos, de la raíz a la punta: cada punto cuelga del anterior de su cadena. */
const CHAINS = [0, 1].map((o) => [
  [LM.elbowL + o, LM.shoulderL + o],
  [LM.wristL + o, LM.elbowL + o],
  [17 + o, LM.wristL + o],
  [19 + o, LM.wristL + o],
  [21 + o, LM.wristL + o],
]);
const MIN_VIS = 0.5;
/** Focal de una cámara de móvil normal, en altos de imagen (unos 60° en vertical). Errar aquí cambia poco. */
const FOCAL = 0.85;

/**
 * Coloca los brazos con los puntos de la imagen, que son los que se dibujan sobre la cámara y casi nunca fallan,
 * y deja el fondo a los de `world`, que es lo único que la imagen no sabe.
 * Los `world` de MediaPipe salen de otra estimación y en los golpes rápidos llevan el puño a otro sitio.
 * Mismos ejes en los dos (x a la derecha de la imagen, y hacia abajo); `aspect` = ancho / alto.
 */
export function fuseArms(world: Float32Array, image: Float32Array, aspect: number): Float32Array {
  const out = world.slice();
  const w = (i: number, c: number) => world[i * 4 + c];
  const im = (i: number, c: number) => (c ? image[i * 4 + 1] : image[i * 4] * aspect);
  const flat = (f: (i: number, c: number) => number, a: number, b: number) => Math.hypot(f(a, 0) - f(b, 0), f(a, 1) - f(b, 1));
  const mid = (f: (i: number, c: number) => number, a: number, c: number) => (f(a, c) + f(a + 1, c)) / 2;
  const torso = (f: (i: number, c: number) => number) =>
    Math.hypot(mid(f, LM.shoulderL, 0) - mid(f, LM.hipL, 0), mid(f, LM.shoulderL, 1) - mid(f, LM.hipL, 1));
  const core = [LM.shoulderL, LM.shoulderR, LM.hipL, LM.hipR];
  if (core.some((i) => image[i * 4 + 3] < MIN_VIS || world[i * 4 + 3] < MIN_VIS)) return out;
  // Metros por unidad de imagen, con el tronco: hombros y cadera se ven casi siempre y no cambian de medida.
  const span = flat(im, LM.shoulderL, LM.shoulderR) + torso(im);
  if (span < 1e-3) return out;
  const scale = (flat(w, LM.shoulderL, LM.shoulderR) + torso(w)) / span;
  // Perspectiva: lo que se acerca a la cámara se ve más grande y se desplaza desde el centro de la imagen.
  // A qué distancia está el tronco lo dice su tamaño; lo que está delante o detrás de él, `world`.
  const far = FOCAL * scale;
  const body = (mid(w, LM.shoulderL, 2) + mid(w, LM.hipL, 2)) / 2;
  const metric = (i: number, c: number) => (im(i, c) - (c ? 0.5 : 0.5 * aspect)) * scale * Math.max(0.3, 1 + (w(i, 2) - body) / far);
  for (const chain of CHAINS) {
    for (const [i, from] of chain) {
      const sure = image[i * 4 + 3] >= MIN_VIS && image[from * 4 + 3] >= MIN_VIS;
      // Sin imagen fiable, el punto acompaña a su articulación tal como lo pone `world`.
      for (const c of [0, 1]) out[i * 4 + c] = out[from * 4 + c] + (sure ? metric(i, c) - metric(from, c) : w(i, c) - w(from, c));
      out[i * 4 + 2] = out[from * 4 + 2] + w(i, 2) - w(from, 2);
    }
  }
  return out;
}
