import { seeded } from '../../audio/songs';
import type { Sword, SwordStyle } from './blade';

// Fruta al vuelo: la fruta entra volando desde fuera de la pantalla por cualquier sitio (abajo, las
// esquinas, los lados y arriba), suelta o en oleadas, a veces rebota en la tarima, y se corta con la espada o con la mano. Las bombas no se cortan:
// cada una que se corta quita una vida. La escena no se mueve: solo vuela la fruta.

/** Por dónde entra la fruta. */
export type From = 'abajo' | 'esquinaI' | 'esquinaD' | 'izquierda' | 'derecha' | 'arriba' | 'altoI' | 'altoD';
/** Oleadas: abanico (todas a la vez desde abajo), cruce (una por cada lado), lluvia (desde arriba),
 * ráfaga (una tras otra por el mismo sitio) y rodeo (de todas partes). */
export type Volley = 'abanico' | 'cruce' | 'lluvia' | 'rafaga' | 'rodeo';

export interface Stage {
  id: string;
  name: string;
  text: string;
  seconds: number;
  /** Segundos entre lanzamientos. */
  gap: number;
  /** Parte de los lanzamientos que son una oleada de varias piezas. */
  burst: number;
  volleys: Volley[];
  /** Piezas de más en cada oleada. */
  extra: number;
  /** Parte de las piezas que rebotan una vez en la tarima. */
  bounce: number;
  /** Parte de las piezas que son bombas. */
  bombs: number;
  gold: number;
  seed: number;
}

// Los ids no cambian: con ellos se guardan las estrellas y los récords.
export const STAGES: Stage[] = [
  { id: 'bosque', name: 'Huerto', text: 'Aprende el gesto: alguna bomba suelta', seconds: 60, gap: 1.55, burst: 0.12, volleys: ['abanico', 'cruce'], extra: 0, bounce: 0.15, bombs: 0.06, gold: 0.06, seed: 3 },
  { id: 'templo', name: 'Mercado', text: 'Fruta por todos lados y más bombas', seconds: 75, gap: 1.2, burst: 0.28, volleys: ['abanico', 'cruce', 'lluvia', 'rafaga'], extra: 0, bounce: 0.25, bombs: 0.12, gold: 0.07, seed: 17 },
  { id: 'tormenta', name: 'Tormenta tropical', text: 'Reflejos ninja: a puñados y sin respiro', seconds: 90, gap: 0.95, burst: 0.42, volleys: ['abanico', 'cruce', 'lluvia', 'rafaga', 'rodeo'], extra: 1, bounce: 0.3, bombs: 0.16, gold: 0.08, seed: 41 },
];
export const SWORD_STYLES: { v: SwordStyle; name: string; text: string }[] = [
  { v: 'two', name: 'A dos manos', text: 'Las dos manos juntas en la empuñadura' },
  { v: 'one', name: 'Una mano', text: 'La espada en tu mano buena' },
  { v: 'dual', name: 'Dos espadas', text: 'Una en cada mano: corta con las dos' },
];

export const FRUITS = ['sandia', 'naranja', 'manzana', 'limon', 'pina', 'kiwi'] as const;
export type FruitKind = (typeof FRUITS)[number] | 'bomba';
/** Radio de cada pieza, en metros. */
export const SIZE: Record<FruitKind, number> = { sandia: 0.3, naranja: 0.2, manzana: 0.19, limon: 0.17, pina: 0.24, kiwi: 0.165, bomba: 0.18 };
export const LIVES = 3;
/** Velocidad de la punta (m/s) para un tajo limpio. */
export const PERFECT = 5;

/** Plano en el que vuela la fruta: al alcance de la hoja. */
export const FRUIT_Z = -0.95;
/** Gravedad suave: la fruta flota lo justo para dar tiempo a cortarla. */
export const GRAVITY = 4.6;
/** Altura de la tarima: ahí rebota la fruta, y si cae ahí sin rebote, se pierde. */
export const FLOOR = 0.15;
/** Cuánta velocidad conserva al rebotar. */
const BOUNCE = 0.72;
/** Holgura alrededor de la fruta: la cámara del móvil no es exacta. */
const REACH = 0.1;
/** Con las bombas, ninguna: solo estallan si la hoja las toca de verdad. */
const REACH_BOMB = 0.02;
/** Un punto de la espada corta si se mueve al menos esta parte de lo que se mueve la punta: la mano quieta no. */
const MOVING = 0.35;
/** Por fuera de la pantalla: a los lados, por debajo y por arriba. */
const OUT_X = 2.3, OUT_Y = -0.45, OUT_TOP = 2.5;
/** Ritmo del vuelo: con menos de 1 hace el mismo arco, pero flota más rato. */
const FLOAT = 0.76;
const EVERYWHERE: From[] = ['abajo', 'abajo', 'esquinaI', 'esquinaD', 'izquierda', 'derecha', 'arriba', 'altoI', 'altoD'];

export interface Fruit {
  id: number;
  kind: FruitKind;
  /** Instante del lanzamiento, y desde dónde. */
  t: number;
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  /** Su gravedad: la que cae de arriba o cruza de lado flota más, para dar tiempo. */
  g: number;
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
  if (!f.rebound || s < f.land) return [x, f.y0 + f.vy * s - (f.g / 2) * s * s];
  const u = s - f.land;
  return [x, FLOOR + f.rebound * u - (f.g / 2) * u * u];
}

/** Instante (desde el lanzamiento) en que una pieza baja hasta la tarima. */
const landing = (y0: number, vy: number, g: number) => (vy + Math.sqrt(vy * vy + 2 * g * (y0 - FLOOR))) / g;

/** Lanzamientos de una partida: siempre los mismos para cada escenario. */
export function buildStage(stage: Stage): Fruit[] {
  const r = seeded(stage.seed * 7919);
  const list: Fruit[] = [];
  let id = 0;
  const pick = <T,>(l: readonly T[]) => l[Math.floor(r() * l.length)];
  /** `spread`: sitio dentro de la oleada, de -0.5 a 0.5. */
  const make = (t: number, from: From, spread: number, bomb: boolean): Fruit => {
    const kind: FruitKind = bomb ? 'bomba' : pick(FRUITS);
    const side = from === 'izquierda' || from === 'esquinaI' || from === 'altoI' ? -1 : 1;
    // Todas pasan delante del jugador, a la altura del pecho o de la cabeza.
    const peakY = 1.35 + r() * 0.6;
    let g = GRAVITY, x0: number, y0: number, vx: number, vy: number;
    if (from === 'abajo') {
      x0 = spread * 1.9 + (r() - 0.5) * (spread ? 0.15 : 1.6);
      y0 = OUT_Y;
      vy = Math.sqrt(2 * g * (peakY - y0));
      vx = ((r() - 0.5) * 0.7 - x0) / landing(y0, vy, g);
    } else if (from === 'arriba') {
      // Cae a plomo, algo hacia el centro.
      g = 1.2;
      x0 = spread * 1.5 + (r() - 0.5) * (spread ? 0.15 : 1.3);
      y0 = OUT_TOP;
      vy = 0;
      vx = -x0 * (0.1 + r() * 0.25);
    } else if (from === 'altoI' || from === 'altoD') {
      // Desde una esquina de arriba, en diagonal hacia el lado contrario.
      g = 1.2;
      x0 = side * (1.9 + r() * 0.3);
      y0 = OUT_TOP - 0.1 + spread * 0.2;
      vy = 0.2;
      vx = -side * (1.45 + r() * 0.25);
    } else {
      // De lado, casi plana y a la altura del pecho; o desde una esquina de abajo, con más arco.
      const low = from === 'esquinaI' || from === 'esquinaD';
      const rise = low ? 1 : 1.05 + r() * 0.15;
      g = low ? 3.6 : 1.5;
      const peakX = side * (0.1 + r() * 0.25) + spread * 0.4;
      x0 = side * (low ? 2.05 : OUT_X);
      vx = (peakX - x0) / rise;
      vy = g * rise;
      y0 = peakY - (g / 2) * rise * rise;
    }
    vx *= FLOAT;
    vy *= FLOAT;
    g *= FLOAT * FLOAT;
    const land = landing(y0, vy, g);
    // Rebota si al caer aún queda delante del jugador; si no, se iría fuera antes de poder cortarla.
    const bounces = r() < stage.bounce && Math.abs(x0 + vx * land) < 0.9;
    const rebound = bounces ? BOUNCE * (g * land - vy) : 0;
    // Se pierde al caer del todo o al salir por el otro lado.
    const out = vx ? (Math.sign(vx) * (OUT_X + 0.3) - x0) / vx : Infinity;
    const end = Math.min(out, land + (2 * rebound) / g);
    return { id: id++, kind, t, x0, y0, vx, vy, g, r: SIZE[kind], gold: !bomb && r() < stage.gold, land, rebound, end, state: 'wait', cutT: 0, cutX: 0, cutY: 0, cutAngle: 0, spin: (r() - 0.5) * 6 };
  };
  /** Piezas de una oleada: por dónde, su sitio y cuánto después de la primera. */
  const volley = (kind: Volley): { from: From; spread: number; wait: number }[] => {
    const n = 2 + stage.extra + (r() < 0.4 ? 1 : 0);
    const row = (from: From, gap: number) => Array.from({ length: n }, (_, k) => ({ from, spread: (k + 0.5) / n - 0.5 || 0.01, wait: k * gap }));
    if (kind === 'abanico') return row('abajo', 0.05);
    if (kind === 'lluvia') return row('arriba', 0.22);
    if (kind === 'rafaga') return row(pick(EVERYWHERE.filter((x) => x !== 'abajo' && x !== 'arriba')), 0.3);
    if (kind === 'cruce') {
      const pair = pick([['izquierda', 'derecha'], ['esquinaI', 'esquinaD'], ['altoI', 'altoD']] as [From, From][]);
      return Array.from({ length: n }, (_, k) => ({ from: pair[k % 2], spread: 0, wait: Math.floor(k / 2) * 0.35 }));
    }
    return (['abajo', 'izquierda', 'arriba', 'derecha'] as From[]).map((from, k) => ({ from, spread: 0, wait: k * 0.12 }));
  };
  // Los sitios van saliendo barajados: en cada vuelta se pasa por todos.
  let bag: From[] = [];
  const next = () => {
    if (!bag.length) bag = [...EVERYWHERE];
    return bag.splice(Math.floor(r() * bag.length), 1)[0];
  };
  // Tres segundos para colocarse antes de la primera, y las dos primeras suben desde abajo, de una en una.
  let count = 0;
  for (let t = 3; t < stage.seconds - 2; count++) {
    const wave = count > 2 && r() < stage.burst ? volley(pick(stage.volleys)) : [{ from: count < 2 ? 'abajo' as From : next(), spread: 0, wait: 0 }];
    // La primera bomba no llega hasta pasado el arranque, y como mucho una por oleada.
    let bomb = false;
    for (const w of wave) {
      const is: boolean = !bomb && t > 8 && r() < stage.bombs;
      bomb ||= is;
      list.push(make(t + w.wait, w.from, w.spread, is));
    }
    // Tras una oleada, un respiro.
    t += stage.gap * (0.85 + r() * 0.3) + (wave.length - 1) * 0.2;
  }
  return list.sort((a, b) => a.t - b.t);
}

/** Distancia de un punto a un tramo, en el plano de la pantalla. */
function dist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay;
  const l = dx * dx + dy * dy;
  const k = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - dx * k, py - ay - dy * k);
}

/** ¿Ha pasado la espada (o la mano) por encima de un círculo entre dos fotogramas? Devuelve el sentido del tajo. */
export function slices(s: Sword, x: number, y: number, r: number, reach = REACH): [number, number] | null {
  const tip = Math.hypot(s.tip[0] - s.prevTip[0], s.tip[1] - s.prevTip[1]);
  // De la punta a la empuñadura: vale cortar con cualquier parte que se mueva, también con la mano sola.
  for (const k of [1, 0.8, 0.6, 0.4, 0.2, 0]) {
    const ax = s.prevGrip[0] + (s.prevTip[0] - s.prevGrip[0]) * k;
    const ay = s.prevGrip[1] + (s.prevTip[1] - s.prevGrip[1]) * k;
    const bx = s.grip[0] + (s.tip[0] - s.grip[0]) * k;
    const by = s.grip[1] + (s.tip[1] - s.grip[1]) * k;
    if (Math.hypot(bx - ax, by - ay) < tip * MOVING) continue;
    if (dist(x, y, ax, ay, bx, by) < r + reach) return [bx - ax, by - ay];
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
  private swing = new Map<Sword, { t: number; n: number; stroke?: number }>();
  /** Rebotes ya avisados (un Set que dice si el id es nuevo). */
  private bounced = { ids: new Set<number>(), add(id: number) { const fresh = !this.ids.has(id); this.ids.add(id); return fresh; } };

  constructor(readonly stage: Stage, readonly style: SwordStyle) {
    this.fruits = buildStage(stage);
  }

  get total() {
    return this.fruits.filter((f) => f.kind !== 'bomba').length;
  }
  get duration() {
    return this.fruits.reduce((m, f) => Math.max(m, f.t + f.end + 1), 0);
  }
  get multiplier() {
    return Math.min(4, 1 + Math.floor(this.combo / 6));
  }
  get ratio() {
    return this.total ? this.cuts / this.total : 0;
  }
  get stars() {
    const r = this.ratio;
    return r >= 0.8 ? 3 : r >= 0.6 ? 2 : r >= 0.35 ? 1 : 0;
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
        // Solo un tajo de verdad corta: en guardia, la espada no hace nada.
        if (!s.on || !s.slashing) continue;
        const v = slices(s, x, y, f.r, f.kind === 'bomba' ? REACH_BOMB : REACH);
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
    // Frutas del mismo tajo de una espada.
    const prev = this.swing.get(s);
    const multi = prev && prev.stroke === s.stroke && now - prev.t < 0.35 ? prev.n + 1 : 1;
    this.swing.set(s, { t: now, n: multi, stroke: s.stroke });
    const perfect = s.speed > PERFECT;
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
