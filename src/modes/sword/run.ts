import { seeded } from '../../audio/songs';
import type { Sword, SwordStyle } from './blade';

// Fruta al vuelo: la fruta entra volando desde fuera de la pantalla (por abajo o por los lados),
// a veces rebota en la tarima, y se corta con la espada o con la mano. Las bombas no se cortan:
// cada una que se corta quita una vida. La escena no se mueve: solo vuela la fruta.

export interface Stage {
  id: string;
  name: string;
  text: string;
  seconds: number;
  /** Segundos entre lanzamientos. */
  gap: number;
  /** Parte de los lanzamientos que sacan dos o tres piezas a la vez. */
  burst: number;
  /** Parte de los lanzamientos que entran por un lado en vez de por abajo. */
  sides: number;
  /** Parte de las piezas que rebotan una vez en la tarima. */
  bounce: number;
  /** Parte de las piezas que son bombas. */
  bombs: number;
  gold: number;
  seed: number;
}

// Los ids no cambian: con ellos se guardan las estrellas y los récords.
export const STAGES: Stage[] = [
  { id: 'bosque', name: 'Huerto', text: 'Aprende el gesto: alguna bomba suelta', seconds: 60, gap: 1.55, burst: 0.1, sides: 0.3, bounce: 0.15, bombs: 0.06, gold: 0.06, seed: 3 },
  { id: 'templo', name: 'Mercado', text: 'Fruta por todos lados y más bombas', seconds: 75, gap: 1.2, burst: 0.25, sides: 0.5, bounce: 0.25, bombs: 0.12, gold: 0.07, seed: 17 },
  { id: 'tormenta', name: 'Tormenta tropical', text: 'Reflejos ninja: a puñados y sin respiro', seconds: 90, gap: 0.95, burst: 0.4, sides: 0.6, bounce: 0.3, bombs: 0.16, gold: 0.08, seed: 41 },
];
export const SWORD_STYLES: { v: SwordStyle; name: string; text: string }[] = [
  { v: 'two', name: 'A dos manos', text: 'Las dos manos juntas en la empuñadura' },
  { v: 'one', name: 'Una mano', text: 'La espada en tu mano buena' },
  { v: 'dual', name: 'Dos espadas', text: 'Una en cada mano: corta con las dos' },
];

export const FRUITS = ['sandia', 'naranja', 'manzana', 'limon', 'pina', 'kiwi'] as const;
export type FruitKind = (typeof FRUITS)[number] | 'bomba';
/** Radio de cada pieza, en metros. */
export const SIZE: Record<FruitKind, number> = { sandia: 0.16, naranja: 0.1, manzana: 0.095, limon: 0.085, pina: 0.12, kiwi: 0.08, bomba: 0.12 };
export const LIVES = 3;

/** Plano en el que vuela la fruta: al alcance de la hoja. */
export const FRUIT_Z = -0.95;
/** Gravedad suave: la fruta flota lo justo para dar tiempo a cortarla. */
export const GRAVITY = 4.6;
/** Altura de la tarima: ahí rebota la fruta, y si cae ahí sin rebote, se pierde. */
export const FLOOR = 0.15;
/** Cuánta velocidad conserva al rebotar. */
const BOUNCE = 0.72;
/** Más despacio, la hoja solo empuja. Bajo a propósito: vale un tajo tranquilo. */
export const MIN_SPEED = 1.1;
/** Holgura alrededor de la fruta: la cámara del móvil no es exacta. */
const REACH = 0.13;
/** Por fuera de la pantalla, a los lados y por debajo. */
const OUT_X = 2.5, OUT_Y = -0.45;

export interface Fruit {
  id: number;
  kind: FruitKind;
  /** Instante del lanzamiento, y desde dónde. */
  t: number;
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  r: number;
  gold: boolean;
  /** Cuándo toca la tarima por primera vez, con qué velocidad sale si rebota, y cuándo se da por perdida. */
  land: number;
  rebound: number;
  end: number;
  state: 'wait' | 'on' | 'cut' | 'miss';
  /** Dónde y cuándo se cortó, y la inclinación del tajo. */
  cutT: number;
  cutX: number;
  cutY: number;
  cutAngle: number;
  /** Giro propio, para que no vuelen todas igual. */
  spin: number;
}

export type SwordEvent =
  | { e: 'cut'; f: Fruit; perfect: boolean; points: number; speed: number; sword: Sword; multi: number }
  | { e: 'miss'; f: Fruit }
  | { e: 'bomb'; f: Fruit; sword: Sword; lives: number }
  | { e: 'bounce'; f: Fruit };

/** Posición de una pieza en un instante (sin cortar): un arco y, si rebota, otro más bajo. */
export function at(f: Fruit, now: number): [number, number] {
  const s = now - f.t;
  const x = f.x0 + f.vx * s;
  if (!f.rebound || s < f.land) return [x, f.y0 + f.vy * s - (GRAVITY / 2) * s * s];
  const u = s - f.land;
  return [x, FLOOR + f.rebound * u - (GRAVITY / 2) * u * u];
}

/** Instante (desde el lanzamiento) en que una pieza baja hasta la tarima. */
const landing = (y0: number, vy: number) => (vy + Math.sqrt(vy * vy + 2 * GRAVITY * (y0 - FLOOR))) / GRAVITY;

/** Lanzamientos de una partida: siempre los mismos para cada escenario. */
export function buildStage(stage: Stage): Fruit[] {
  const r = seeded(stage.seed * 7919);
  const list: Fruit[] = [];
  let id = 0;
  type From = 'abajo' | 'izquierda' | 'derecha';
  const make = (t: number, from: From, k: number, n: number, bomb: boolean): Fruit => {
    const kind: FruitKind = bomb ? 'bomba' : FRUITS[Math.floor(r() * FRUITS.length)];
    // Todas pasan por lo alto delante del jugador, a la altura del pecho o de la cabeza.
    const peakY = 1.35 + r() * 0.6;
    const spread = n > 1 ? -0.5 + (k + 0.5) / n : 0;
    let x0: number, y0: number, vx: number, vy: number;
    if (from === 'abajo') {
      x0 = n > 1 ? spread * 1.9 + (r() - 0.5) * 0.15 : (r() - 0.5) * 1.6;
      y0 = OUT_Y;
      vy = Math.sqrt(2 * GRAVITY * (peakY - y0));
      const air = landing(y0, vy);
      vx = (((r() - 0.5) * 0.7) - x0) / air;
    } else {
      // Desde un lado: entra en diagonal, llega a lo alto cerca del centro y sigue hacia el otro lado.
      const side = from === 'izquierda' ? -1 : 1;
      const peakX = side * (0.1 + r() * 0.3) + spread * 0.5;
      const rise = 1.15 + r() * 0.25;
      x0 = side * OUT_X;
      vx = (peakX - x0) / rise;
      vy = GRAVITY * rise;
      y0 = peakY - (GRAVITY / 2) * rise * rise;
    }
    const land = landing(y0, vy);
    // Rebota si al caer aún queda delante del jugador; si no, se iría fuera antes de poder cortarla.
    const xLand = x0 + vx * land;
    const bounces = r() < stage.bounce && Math.abs(xLand) < 0.9;
    const rebound = bounces ? BOUNCE * (GRAVITY * land - vy) : 0;
    const end = land + (bounces ? (2 * rebound) / GRAVITY : 0);
    return { id: id++, kind, t, x0, y0, vx, vy, r: SIZE[kind], gold: !bomb && r() < stage.gold, land, rebound, end, state: 'wait', cutT: 0, cutX: 0, cutY: 0, cutAngle: 0, spin: (r() - 0.5) * 6 };
  };
  // Tres segundos para colocarse antes de la primera.
  for (let t = 3; t < stage.seconds - 2; t += stage.gap * (0.85 + r() * 0.3)) {
    const n = r() < stage.burst ? 2 + (r() < 0.35 ? 1 : 0) : 1;
    const from: From = r() < stage.sides ? (r() < 0.5 ? 'izquierda' : 'derecha') : 'abajo';
    // La primera bomba no llega hasta pasado el arranque.
    for (let k = 0; k < n; k++) list.push(make(t + k * 0.14, from, k, n, t > 8 && r() < stage.bombs));
  }
  return list;
}

/** Distancia de un punto a un tramo, en el plano de la pantalla. */
function dist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay;
  const l = dx * dx + dy * dy;
  const k = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - dx * k, py - ay - dy * k);
}

/** ¿Ha pasado la espada (o la mano) por encima de un círculo entre dos fotogramas? Devuelve el sentido del tajo. */
export function slices(s: Sword, x: number, y: number, r: number): [number, number] | null {
  // De la punta a la empuñadura: vale cortar con cualquier parte, también con la mano sola.
  for (const k of [1, 0.8, 0.6, 0.4, 0.2, 0]) {
    const ax = s.prevGrip[0] + (s.prevTip[0] - s.prevGrip[0]) * k;
    const ay = s.prevGrip[1] + (s.prevTip[1] - s.prevGrip[1]) * k;
    const bx = s.grip[0] + (s.tip[0] - s.grip[0]) * k;
    const by = s.grip[1] + (s.tip[1] - s.grip[1]) * k;
    if (dist(x, y, ax, ay, bx, by) < r + REACH) return [bx - ax, by - ay];
  }
  // La hoja de través barriendo hacia arriba o abajo: la fruta queda a un lado antes y al otro después.
  const side = (g: number[], t: number[]) => (t[0] - g[0]) * (y - g[1]) - (t[1] - g[1]) * (x - g[0]);
  const within = (g: number[], t: number[]) => Math.min(g[0], t[0]) - r < x && x < Math.max(g[0], t[0]) + r;
  if (within(s.grip, s.tip) && side(s.prevGrip, s.prevTip) * side(s.grip, s.tip) < 0) return [s.tip[0] - s.prevTip[0], s.tip[1] - s.prevTip[1]];
  return null;
}

export class SwordRun {
  readonly fruits: Fruit[];
  score = 0;
  combo = 0;
  maxCombo = 0;
  cuts = 0;
  perfects = 0;
  coins = 0;
  bombs = 0;
  lives = LIVES;
  /** Sin vidas: la partida acaba antes de tiempo. */
  over = false;
  /** Velocidad de la hoja más rápida que ha cortado algo. */
  topSpeed = 0;
  /** Más frutas de un solo tajo. */
  bestMulti = 0;
  private events: SwordEvent[] = [];
  private from = 0;
  private swing = new Map<Sword, { t: number; n: number }>();
  /** Rebotes ya avisados (un Set que dice si el id es nuevo). */
  private bounced = { ids: new Set<number>(), add(id: number) { const fresh = !this.ids.has(id); this.ids.add(id); return fresh; } };

  constructor(readonly stage: Stage, readonly style: SwordStyle) {
    this.fruits = buildStage(stage);
  }

  get total() {
    return this.fruits.filter((f) => f.kind !== 'bomba').length;
  }
  get duration() {
    const last = this.fruits[this.fruits.length - 1];
    return last ? last.t + last.end + 1 : 0;
  }
  get multiplier() {
    return Math.min(4, 1 + Math.floor(this.combo / 6));
  }
  get ratio() {
    return this.total ? this.cuts / this.total : 0;
  }
  get stars() {
    const r = this.ratio;
    return r >= 0.85 ? 3 : r >= 0.65 ? 2 : r >= 0.4 ? 1 : 0;
  }

  drain() {
    const e = this.events;
    this.events = [];
    return e;
  }

  update(now: number, swords: Sword[]) {
    if (this.over) return;
    while (this.from < this.fruits.length && (this.fruits[this.from].state === 'cut' || this.fruits[this.from].state === 'miss')) this.from++;
    for (let i = this.from; i < this.fruits.length; i++) {
      const f = this.fruits[i];
      if (f.t > now) break;
      if (f.state === 'cut' || f.state === 'miss') continue;
      const fresh = f.state === 'wait';
      f.state = 'on';
      const [x, y] = at(f, now);
      if (!fresh && f.rebound && now - f.t >= f.land && this.bounced.add(f.id)) this.events.push({ e: 'bounce', f });
      // Ya ha caído del todo: perdida.
      if (now - f.t >= f.end) {
        f.state = 'miss';
        if (f.kind !== 'bomba') {
          this.combo = 0;
          this.events.push({ e: 'miss', f });
        }
        continue;
      }
      for (const s of swords) {
        if (!s.on || s.speed < MIN_SPEED) continue;
        const v = slices(s, x, y, f.r);
        if (!v) continue;
        f.state = 'cut';
        f.cutT = now;
        f.cutX = x;
        f.cutY = y;
        let angle = Math.atan2(v[1], v[0]);
        if (angle > Math.PI / 2) angle -= Math.PI;
        if (angle < -Math.PI / 2) angle += Math.PI;
        f.cutAngle = angle;
        if (f.kind === 'bomba') this.hitBomb(f, s);
        else this.cut(f, s, now);
        break;
      }
    }
  }

  private hitBomb(f: Fruit, s: Sword) {
    this.bombs++;
    this.combo = 0;
    this.lives--;
    if (this.lives <= 0) this.over = true;
    this.events.push({ e: 'bomb', f, sword: s, lives: this.lives });
  }

  private cut(f: Fruit, s: Sword, now: number) {
    // Frutas de una misma espada con menos de un tercio de segundo entre ellas: un solo tajo.
    const prev = this.swing.get(s);
    const multi = prev && now - prev.t < 0.35 ? prev.n + 1 : 1;
    this.swing.set(s, { t: now, n: multi });
    const perfect = s.speed > 3;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.bestMulti = Math.max(this.bestMulti, multi);
    this.cuts++;
    if (perfect) this.perfects++;
    this.topSpeed = Math.max(this.topSpeed, s.speed);
    const points = Math.round((100 + Math.min(50, Math.max(0, (s.speed - 1.5) * 12))) * (perfect ? 1.5 : 1) * this.multiplier * multi + (f.gold ? 300 : 0));
    if (f.gold) this.coins += 5;
    this.score += points;
    this.events.push({ e: 'cut', f, perfect, points, speed: s.speed, sword: s, multi });
  }
}
