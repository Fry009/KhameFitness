import { LM, type Hand } from '../../pose/types';
import type { Attack } from './opponents';

/** Medio guante propio más medio del rival. */
const TOUCH = 0.16;
/** Brazo más estirado que esto: está pegando, no cubriendo. */
const STRETCHED = 0.85;

/**
 * Qué mano se ha cruzado en el camino del golpe, si alguna. Mira el guante y el antebrazo de verdad y solo a lo ancho y a lo
 * alto, que es lo que una cámara mide bien. Así un solo guante bien puesto también para.
 */
export function cover(attack: Attack, world: Float32Array): Hand | null {
  const at = (i: number, c: number) => world[i * 4 + c];
  const mid = (i: number, c: number) => (at(i, c) + at(i + 1, c)) / 2;
  const kind = attack.slice(0, -1);
  // El rival está de frente: su izquierda llega por la derecha del jugador, que en estos ejes es -x.
  const side = attack.endsWith('L') ? -1 : 1;
  const head = [mid(LM.earL, 0), mid(LM.earL, 1)];
  const torso = mid(LM.hipL, 1) - mid(LM.shoulderL, 1);

  /** Distancia del punto al centro del golpe: por debajo de 1, lo para. */
  const near = (x: number, y: number) => {
    switch (kind) {
      case 'jab': return Math.hypot(x - head[0], y - head[1]) / TOUCH;
      // De lado: el guante tiene que estar entre la cabeza y el puño que viene.
      case 'hook':
      case 'high': return Math.hypot((x - head[0] - side * 0.13) / 1.1, y - head[1]) / TOUCH;
      // Desde abajo: bajo la barbilla.
      case 'upper': return Math.hypot(x - head[0], (y - head[1] - 0.19) / 1.1) / TOUCH;
      // Al cuerpo: la boca del estómago.
      default: return Math.hypot((x - mid(LM.shoulderL, 0) * 0.6 - mid(LM.hipL, 0) * 0.4) / 1.1, (y - mid(LM.shoulderL, 1) - torso * 0.45) / 1.4) / TOUCH;
    }
  };

  let best: Hand | null = null;
  let least = 1;
  for (const hand of ['L', 'R'] as Hand[]) {
    const o = hand === 'L' ? 0 : 1;
    const [s, e, w] = [LM.shoulderL + o, LM.elbowL + o, LM.wristL + o];
    if (at(w, 3) < 0.5 || at(e, 3) < 0.4) continue;
    const span = (a: number, b: number) => Math.hypot(at(a, 0) - at(b, 0), at(a, 1) - at(b, 1), at(a, 2) - at(b, 2));
    if (span(s, w) / Math.max(0.2, span(s, e) + span(e, w)) > STRETCHED) continue;
    // De medio antebrazo a los nudillos, que quedan más allá de la muñeca.
    for (const t of [0.5, 0.75, 1, 1.3]) {
      const d = near(at(e, 0) + (at(w, 0) - at(e, 0)) * t, at(e, 1) + (at(w, 1) - at(e, 1)) * t);
      if (d < least) [least, best] = [d, hand];
    }
  }
  return best;
}
