// La espada sale de la mano y sigue al antebrazo y a la muñeca: vale cualquier cosa que se sujete
// (un paraguas cerrado, un tubo de cartón) o la mano vacía. Todo en metros, en los ejes de la escena:
// X a la derecha del jugador, Y arriba, -Z hacia la pantalla.
import { LM, type Hand } from '../../pose/types';

export type V3 = [number, number, number];
/** A dos manos, una espada en la mano buena, o una en cada mano. */
export type SwordStyle = 'two' | 'one' | 'dual';

export const BLADE = 0.95;
/** Altura de los hombros en la escena: el jugador mide lo mismo para todos. */
export const SHOULDER_Y = 1.42;
/** La cámara del móvil mide peor la profundidad que lo demás. */
const DEPTH = 0.8;
/** Hasta esta separación entre muñecas, las dos manos sujetan la misma empuñadura. */
const TOGETHER = 0.3;
const PINKY = { L: 17, R: 18 }, INDEX = { L: 19, R: 20 };

export interface Sword {
  hand: Hand | 'both';
  on: boolean;
  grip: V3;
  tip: V3;
  prevGrip: V3;
  prevTip: V3;
  /** Velocidad de la punta, m/s. */
  speed: number;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

const sword = (hand: Sword['hand']): Sword => ({ hand, on: false, grip: [0, 1.2, -0.4], tip: [0, 2, -0.6], prevGrip: [0, 1.2, -0.4], prevTip: [0, 2, -0.6], speed: 0 });

export class Blades {
  readonly swords: Sword[];
  private dirs: V3[] = [];
  private fresh = true;
  /** Cuánto ha bajado el cuerpo al agacharse. */
  private drop = 0;

  /** `lead`: la mano buena, la que lleva la espada a una mano o cuando se separan las dos. */
  constructor(readonly style: SwordStyle, readonly lead: Hand = 'R') {
    this.swords = style === 'dual' ? [sword('L'), sword('R')] : [sword(style === 'two' ? 'both' : lead)];
    this.dirs = this.swords.map(() => [0, 0.6, -0.8]);
  }

  /** Un punto del cuerpo en la escena, respecto al centro de los hombros. */
  private point(world: Float32Array, i: number, x: number): V3 {
    const m = (c: number) => (world[LM.shoulderL * 4 + c] + world[LM.shoulderR * 4 + c]) / 2;
    return [-(world[i * 4] - m(0)) + x, -(world[i * 4 + 1] - m(1)) + SHOULDER_Y - this.drop, (world[i * 4 + 2] - m(2)) * DEPTH];
  }

  /** Mano y hacia dónde apunta lo que sujeta. */
  private hand(world: Float32Array, h: Hand, x: number): { at: V3; dir: V3; seen: boolean } {
    const o = h === 'L' ? 0 : 1;
    const wrist = this.point(world, LM.wristL + o, x);
    const elbow = this.point(world, LM.elbowL + o, x);
    let dir = norm(sub(wrist, elbow));
    // Los nudillos dicen cuánto se dobla la muñeca, pero lejos de la cámara bailan: pesan menos que el antebrazo.
    if (world[INDEX[h] * 4 + 3] > 0.5 && world[PINKY[h] * 4 + 3] > 0.5) {
      const knuckles = add(this.point(world, INDEX[h], x), this.point(world, PINKY[h], x));
      dir = norm(add(dir, norm(sub([knuckles[0] / 2, knuckles[1] / 2, knuckles[2] / 2], wrist)), 0.6));
    }
    // Una espada en el puño sale algo levantada respecto al brazo.
    dir = norm(add(dir, [0, 1, 0], 0.3));
    return { at: add(wrist, dir, 0.06), dir, seen: world[(LM.wristL + o) * 4 + 3] > 0.3 && world[(LM.elbowL + o) * 4 + 3] > 0.3 };
  }

  /** Los puntos van respecto a los hombros: el sitio del cuerpo lo ponen `bodyX` y `crouch`. */
  update(world: Float32Array, dt: number, bodyX = 0, crouch = 0) {
    const x = bodyX * 0.5;
    this.drop = crouch * 0.55;
    const hands = { L: this.hand(world, 'L', x), R: this.hand(world, 'R', x) };
    const k = this.fresh ? 1 : 1 - Math.exp(-Math.max(dt, 1e-3) / 0.025);
    this.swords.forEach((s, i) => {
      let want: { at: V3; dir: V3; seen: boolean };
      if (s.hand === 'both') {
        const { L, R } = hands;
        const apart = len(sub(L.at, R.at));
        // Con las manos juntas, la empuñadura entre las dos y la hoja hacia donde apuntan ambas.
        want = apart < TOGETHER && L.seen && R.seen
          ? { at: [(L.at[0] + R.at[0]) / 2, (L.at[1] + R.at[1]) / 2, (L.at[2] + R.at[2]) / 2], dir: norm(add(L.dir, R.dir)), seen: true }
          : hands[this.lead].seen ? hands[this.lead] : hands[this.lead === 'L' ? 'R' : 'L'];
      } else want = hands[s.hand];
      s.on = want.seen;
      s.prevGrip = s.grip;
      s.prevTip = s.tip;
      const d = this.dirs[i];
      for (let c = 0; c < 3; c++) d[c] += (want.dir[c] - d[c]) * k;
      const dir = norm(d);
      const grip: V3 = this.fresh ? want.at : [0, 1, 2].map((c) => s.grip[c] + (want.at[c] - s.grip[c]) * k) as V3;
      s.grip = grip;
      s.tip = add(grip, dir, BLADE);
      if (this.fresh) {
        s.prevGrip = s.grip;
        s.prevTip = s.tip;
      }
      const v = len(sub(s.tip, s.prevTip)) / Math.max(dt, 1e-3);
      s.speed += (v - s.speed) * (1 - Math.exp(-Math.max(dt, 1e-3) / 0.05));
    });
    this.fresh = false;
  }
}

export interface Crossing {
  /** Altura del corte. */
  y: number;
  /** Hacia dónde iba la hoja al cruzar, en el plano de la pantalla. */
  vx: number;
  vy: number;
}

/**
 * ¿Ha atravesado la hoja una caña vertical en `x` entre `y0` y `y1`? Se mira en el plano de la pantalla:
 * la profundidad la pone el momento en que la caña pasa por delante.
 */
export function sweep(s: Sword, x: number, y0: number, y1: number): Crossing | null {
  // Puntos de la hoja de la mitad a la punta: cada uno barre un tramo entre los dos fotogramas.
  for (const k of [1, 0.85, 0.7, 0.55, 0.4]) {
    const a0 = s.prevGrip[0] + (s.prevTip[0] - s.prevGrip[0]) * k;
    const b0 = s.prevGrip[1] + (s.prevTip[1] - s.prevGrip[1]) * k;
    const a1 = s.grip[0] + (s.tip[0] - s.grip[0]) * k;
    const b1 = s.grip[1] + (s.tip[1] - s.grip[1]) * k;
    if ((a0 - x) * (a1 - x) > 0 || a0 === a1) continue;
    const f = (x - a0) / (a1 - a0);
    const y = b0 + (b1 - b0) * f;
    if (y >= y0 && y <= y1) return { y, vx: a1 - a0, vy: b1 - b0 };
  }
  // Tajo de arriba abajo con la hoja de través: la caña queda entre la empuñadura y la punta las dos veces.
  const at = (g: V3, t: V3) => {
    if ((g[0] - x) * (t[0] - x) > 0 || g[0] === t[0]) return null;
    const f = (x - g[0]) / (t[0] - g[0]);
    return f < 0.35 ? null : g[1] + (t[1] - g[1]) * f;
  };
  const p = at(s.prevGrip, s.prevTip);
  const q = at(s.grip, s.tip);
  if (p === null || q === null || Math.abs(q - p) < 0.05) return null;
  const lo = Math.min(p, q), hi = Math.max(p, q);
  if (hi < y0 || lo > y1) return null;
  return { y: Math.max(y0, Math.min(y1, (p + q) / 2)), vx: 0, vy: q - p };
}
