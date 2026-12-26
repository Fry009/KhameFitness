import { seeded } from '../../audio/songs';
import type { Hand } from '../../pose/types';
import { sweep, type Sword, type SwordStyle } from './blade';

/** Cómo hay que cortar: de través o en diagonal bajando hacia un lado (vistos por el jugador). */
export type CutDir = 'any' | 'h' | 'dr' | 'dl';

export interface Stage {
  id: string;
  name: string;
  text: string;
  seconds: number;
  /** Segundos entre cañas. */
  gap: number;
  /** Lo que tarda una caña desde que aparece hasta llegar al alcance. */
  approach: number;
  /** Parte de las cañas que piden un corte concreto, que salen por parejas o que están bajas. */
  dirs: number;
  doubles: number;
  low: number;
  gold: number;
  seed: number;
}

export const STAGES: Stage[] = [
  { id: 'bosque', name: 'Bosque de bambú', text: 'Corta como quieras: aprende el gesto', seconds: 60, gap: 1.7, approach: 3.2, dirs: 0.2, doubles: 0, low: 0, gold: 0.06, seed: 3 },
  { id: 'templo', name: 'Templo de la niebla', text: 'Cortes marcados y cañas bajas', seconds: 75, gap: 1.3, approach: 2.8, dirs: 0.6, doubles: 0.15, low: 0.15, gold: 0.07, seed: 17 },
  { id: 'tormenta', name: 'Tormenta de hojas', text: 'Rápido, por parejas y sin respiro', seconds: 90, gap: 1.0, approach: 2.35, dirs: 0.8, doubles: 0.3, low: 0.25, gold: 0.08, seed: 41 },
];
export const SWORD_STYLES: { v: SwordStyle; name: string; text: string }[] = [
  { v: 'two', name: 'A dos manos', text: 'Las dos manos juntas en la empuñadura' },
  { v: 'one', name: 'Una mano', text: 'La espada en tu mano buena' },
  { v: 'dual', name: 'Dos espadas', text: 'Rojo con la izquierda, azul con la derecha' },
];

/** Profundidad a la que la caña queda al alcance de la hoja, y cuánto margen hay antes y después. */
export const CUT_Z = -1.05;
const EARLY = 0.75, LATE = 0.6;
/** Desde dónde llegan. */
export const FAR_Z = -26;
/** Más despacio, la hoja solo empuja la caña. */
export const MIN_SPEED = 1.6;

export interface Bamboo {
  id: number;
  /** Instante en que llega al alcance. */
  t: number;
  x: number;
  /** Alto de la caña; las bajas obligan a agacharse. */
  h: number;
  dir: CutDir;
  /** Con dos espadas, la que tiene que cortarla. */
  hand: Hand | null;
  gold: boolean;
  state: 'on' | 'cut' | 'miss';
  /** Corte: altura e inclinación (radianes, 0 = de través). */
  cutY: number;
  cutAngle: number;
  /** Hacia dónde sale despedido el trozo de arriba. */
  push: number;
}

export type SwordEvent =
  | { e: 'cut'; b: Bamboo; perfect: boolean; points: number; speed: number; sword: Sword }
  | { e: 'miss'; b: Bamboo }
  | { e: 'wrong'; b: Bamboo };

const ANGLE: Record<Exclude<CutDir, 'any'>, number> = { h: 0, dr: -Math.PI / 4, dl: Math.PI / 4 };

/** Cañas de una partida: siempre las mismas para cada escenario. */
export function buildStage(stage: Stage, style: SwordStyle): Bamboo[] {
  const r = seeded(stage.seed * 7919 + style.length);
  const list: Bamboo[] = [];
  let id = 0;
  let lastX = 0;
  const make = (t: number, x: number, hand: Hand | null): Bamboo => {
    const low = r() < stage.low;
    const pick = r();
    const dir: CutDir = r() < stage.dirs ? (pick < 0.4 ? 'h' : pick < 0.7 ? 'dr' : 'dl') : 'any';
    return { id: id++, t, x, h: low ? 0.85 + r() * 0.15 : 1.55 + r() * 0.5, dir, hand, gold: r() < stage.gold, state: 'on', cutY: 0, cutAngle: 0, push: 1 };
  };
  // Tres segundos para colocarse antes de la primera.
  for (let t = 3 + stage.approach; t < stage.seconds; t += stage.gap * (0.85 + r() * 0.3)) {
    if (r() < stage.doubles) {
      list.push(make(t, -0.42, style === 'dual' ? 'L' : null), make(t, 0.42, style === 'dual' ? 'R' : null));
      continue;
    }
    // Sin repetir sitio dos veces seguidas: obliga a moverse.
    let x = (r() - 0.5) * 1.2;
    if (Math.abs(x - lastX) < 0.25) x = -Math.sign(lastX || 1) * (0.2 + r() * 0.4);
    lastX = x;
    list.push(make(t, x, style === 'dual' ? (x < 0 ? 'L' : 'R') : null));
  }
  return list;
}

export class SwordRun {
  readonly bamboos: Bamboo[];
  score = 0;
  combo = 0;
  maxCombo = 0;
  cuts = 0;
  perfects = 0;
  coins = 0;
  /** Velocidad de la hoja más rápida que ha cortado algo. */
  topSpeed = 0;
  private events: SwordEvent[] = [];
  private from = 0;
  readonly speed: number;

  constructor(readonly stage: Stage, readonly style: SwordStyle) {
    this.bamboos = buildStage(stage, style);
    this.speed = (CUT_Z - FAR_Z) / stage.approach;
  }

  get duration() {
    return (this.bamboos[this.bamboos.length - 1]?.t ?? 0) + 2;
  }
  get multiplier() {
    return Math.min(4, 1 + Math.floor(this.combo / 6));
  }
  get ratio() {
    return this.bamboos.length ? this.cuts / this.bamboos.length : 0;
  }
  get stars() {
    const r = this.ratio;
    return r >= 0.9 ? 3 : r >= 0.75 ? 2 : r >= 0.5 ? 1 : 0;
  }
  /** Profundidad de una caña en este instante. */
  z(b: Bamboo, now: number) {
    return CUT_Z - (b.t - now) * this.speed;
  }

  drain() {
    const e = this.events;
    this.events = [];
    return e;
  }

  update(now: number, swords: Sword[]) {
    while (this.from < this.bamboos.length && this.bamboos[this.from].state !== 'on') this.from++;
    for (let i = this.from; i < this.bamboos.length; i++) {
      const b = this.bamboos[i];
      if (b.state !== 'on') continue;
      const z = this.z(b, now);
      if (z < CUT_Z - EARLY) break;
      if (z > CUT_Z + LATE) {
        b.state = 'miss';
        this.combo = 0;
        this.events.push({ e: 'miss', b });
        continue;
      }
      for (const s of swords) {
        if (!s.on || s.speed < MIN_SPEED) continue;
        // Se puede cortar desde un palmo sobre el suelo hasta la punta de la caña.
        const hit = sweep(s, b.x, 0.25, b.h);
        if (!hit) continue;
        if (b.hand && s.hand !== b.hand) {
          this.events.push({ e: 'wrong', b });
          continue;
        }
        this.cut(b, s, hit.vx, hit.vy, hit.y);
        break;
      }
    }
  }

  private cut(b: Bamboo, s: Sword, vx: number, vy: number, y: number) {
    // La inclinación del corte es la del movimiento de la hoja, llevada a ±90°.
    let angle = Math.atan2(vy, vx);
    if (angle > Math.PI / 2) angle -= Math.PI;
    if (angle < -Math.PI / 2) angle += Math.PI;
    const perfect = b.dir === 'any' ? s.speed > 3.2 : Math.abs(angle - ANGLE[b.dir]) < 0.55;
    b.state = 'cut';
    b.cutY = y;
    b.cutAngle = angle;
    b.push = Math.sign(vx) || 1;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.cuts++;
    if (perfect) this.perfects++;
    this.topSpeed = Math.max(this.topSpeed, s.speed);
    const points = Math.round((100 + Math.min(50, Math.max(0, (s.speed - 2) * 12))) * (perfect ? 1.5 : 1) * this.multiplier + (b.gold ? 300 : 0));
    if (b.gold) this.coins += 5;
    this.score += points;
    this.events.push({ e: 'cut', b, perfect, points, speed: s.speed, sword: s });
  }
}
