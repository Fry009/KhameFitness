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
/** Y ya juntas, no se sueltan hasta esta otra: en pleno tajo las muñecas bailan. */
const APART = 0.42;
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
  /** En pleno tajo, rápido y con dirección: solo entonces corta. En guardia, temblando o moviéndose despacio, no. */
  slashing: boolean;
  /** Número de tajo: las frutas con el mismo número caen de un solo tajo. */
  stroke?: number;
}

/** Un tajo de verdad: en este rato (s)... */
const SLASH_TIME = 0.15;
/** ...la punta avanza al menos esto en línea recta (m), visto desde la pantalla... */
export const SLASH_REACH = 0.42;
/** ...sin ir y volver: lo avanzado frente a lo recorrido. */
const SLASH_STRAIGHT = 0.8;
/** Deja de cortar en cuanto la punta baja de esta velocidad (m/s), medida en este rato (s). */
const KEEP_SPEED = 2;
const KEEP_TIME = 0.1;
/** Si la espada salta (se pierde la mano, o cambia de mano), un momento sin cortar. */
const QUIET = 0.12;

/** Dónde estaba la espada hace un momento; `x`, `y`: la punta sin contar lo que se mueve el cuerpo. */
interface Mark { t: number; grip: V3; tip: V3; x: number; y: number }

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

const sword = (hand: Sword['hand']): Sword => ({ hand, on: false, grip: [0, 1.2, -0.4], tip: [0, 2, -0.6], prevGrip: [0, 1.2, -0.4], prevTip: [0, 2, -0.6], speed: 0, slashing: false });

export class Blades {
  readonly swords: Sword[];
  private dirs: V3[] = [];
  private fresh = true;
  /** Cuánto ha bajado el cuerpo al agacharse. */
  private drop = 0;
  private time = 0;
  private marks: Mark[][];
  private quiet: number[];
  /** Qué mano lleva cada espada: si cambia, la espada salta. */
  private held: string[];
  /** Sitio del cuerpo, suavizado igual que la espada. */
  private base = [0, 0];

  /** `lead`: la mano buena, la que lleva la espada a una mano o cuando se separan las dos. */
  constructor(readonly style: SwordStyle, readonly lead: Hand = 'R') {
    this.swords = style === 'dual' ? [sword('L'), sword('R')] : [sword(style === 'two' ? 'both' : lead)];
    this.dirs = this.swords.map(() => [0, 0.6, -0.8]);
    this.marks = this.swords.map(() => []);
    this.quiet = this.swords.map(() => 0);
    this.held = this.swords.map(() => '');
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
    this.time += dt;
    this.base[0] += (x - this.base[0]) * k;
    this.base[1] += (this.drop - this.base[1]) * k;
    this.swords.forEach((s, i) => {
      let want: { at: V3; dir: V3; seen: boolean };
      let held: string = s.hand;
      if (s.hand === 'both') {
        const { L, R } = hands;
        const apart = len(sub(L.at, R.at));
        // Con las manos juntas, la empuñadura entre las dos y la hoja hacia donde apuntan ambas.
        const both = apart < (this.held[i] === 'both' ? APART : TOGETHER) && L.seen && R.seen;
        const h = hands[this.lead].seen ? this.lead : this.lead === 'L' ? 'R' : 'L';
        held = both ? 'both' : h;
        want = both
          ? { at: [(L.at[0] + R.at[0]) / 2, (L.at[1] + R.at[1]) / 2, (L.at[2] + R.at[2]) / 2], dir: norm(add(L.dir, R.dir)), seen: true }
          : hands[h];
      } else want = hands[s.hand];
      if (!want.seen || !s.on || held !== this.held[i]) this.quiet[i] = this.time + QUIET;
      this.held[i] = held;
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
      this.slash(s, i);
    });
    this.fresh = false;
  }

  /** ¿Es un tajo? Cuenta lo que avanza la punta, no lo que tiembla ni lo que se mueve el cuerpo. */
  private slash(s: Sword, i: number) {
    const marks = this.marks[i];
    // Una espada a dos manos que se suelta a mitad de tajo sigue cortando; una que aparece de golpe, no.
    if (!s.on || (this.time < this.quiet[i] && !s.slashing)) {
      marks.length = 0;
      s.slashing = false;
      return;
    }
    marks.push({ t: this.time, grip: s.grip, tip: s.tip, x: s.tip[0] - this.base[0], y: s.tip[1] + this.base[1] });
    while (marks.length > 2 && this.time - marks[1].t >= SLASH_TIME - 1e-6) marks.shift();
    const last = marks[marks.length - 1];
    /** Avance en línea recta desde una marca, y cuánto de lo recorrido ha sido avance. */
    const since = (from: number) => {
      let path = 0;
      for (let j = from + 1; j < marks.length; j++) path += Math.hypot(marks[j].x - marks[j - 1].x, marks[j].y - marks[j - 1].y);
      const net = Math.hypot(last.x - marks[from].x, last.y - marks[from].y);
      return { net, straight: path > 0 ? net / path : 0 };
    };
    if (s.slashing) {
      let from = marks.length - 1;
      while (from > 0 && last.t - marks[from].t < KEEP_TIME - 1e-6) from--;
      s.slashing = since(from).net > KEEP_SPEED * Math.max(last.t - marks[from].t, 1e-3);
      return;
    }
    const { net, straight } = since(0);
    if (net < SLASH_REACH || straight < SLASH_STRAIGHT) return;
    s.slashing = true;
    s.stroke = (s.stroke ?? 0) + 1;
    // El tajo se reconoce ya empezado: lo que barrió desde que arrancó también cuenta.
    s.prevGrip = marks[0].grip;
    s.prevTip = marks[0].tip;
  }
}
