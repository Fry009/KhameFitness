import type { BodyState } from '../../pose/types';

/** Lo que pide el entrenador en los ejercicios de desplazarse y reaccionar. `zone`: -1 izquierda, 0 centro, 1 derecha del jugador. */
export interface Order {
  kind: 'zona' | 'agachar' | 'brazos' | 'golpe';
  zone: -1 | 0 | 1;
  /** En una zona: además hay que agacharse allí. */
  low: boolean;
  text: string;
  life: number;
  span: number;
}

/** Distancia del cono al centro, en pasos (un paso son 45 cm). */
export const CONE = 0.8;
export const LOW = 0.45;
const NEAR = 0.3;
const ZONES = [-1, 0, 1] as const;
const SIDE = { '-1': 'izquierda', 0: 'centro', 1: 'derecha' } as const;

export const zoneOf = (x: number) => ZONES.find((z) => Math.abs(x - z * CONE) < NEAR + (z && Math.sign(x) === z && Math.abs(x) > CONE ? 1 : 0)) ?? null;

export function orderDone(o: Order, b: BodyState): boolean {
  switch (o.kind) {
    case 'zona': return zoneOf(b.x) === o.zone && (!o.low || b.crouch > LOW);
    case 'agachar': return b.crouch > LOW;
    case 'brazos': return b.armsUp > 0.8;
    case 'golpe': return false; // llega como golpe, no como postura
  }
}

const pick = <T,>(list: T[], rand: () => number) => list[Math.min(list.length - 1, Math.floor(rand() * list.length))];

/** Siguiente cono: siempre otro distinto del que se pisa. Uno de cada tres se toca agachado. */
export function nextCone(from: number | null, n: number, rand: () => number): Order {
  const zone = pick(ZONES.filter((z) => z !== from), rand);
  const low = n % 3 === 2;
  return { kind: 'zona', zone, low, text: `${zone ? `A la ${SIDE[zone]}` : 'Al centro'}${low ? ' y abajo' : ''}`, life: Infinity, span: Infinity };
}

/** Siguiente orden de reflejos: nunca la misma dos veces ni una que ya se esté cumpliendo. */
export function nextReflex(last: Order | null, b: BodyState, span: number, rand: () => number): Order {
  const base = { zone: 0 as const, low: false, life: span, span };
  const all: Order[] = [
    { ...base, kind: 'zona', zone: -1, text: '¡Izquierda!' },
    { ...base, kind: 'zona', zone: 1, text: '¡Derecha!' },
    { ...base, kind: 'agachar', text: '¡Agáchate!' },
    { ...base, kind: 'brazos', text: '¡Brazos arriba!' },
    { ...base, kind: 'golpe', text: '¡Golpea!' },
  ];
  return pick(all.filter((o) => o.text !== last?.text && !orderDone(o, b)), rand);
}

/** Pasar bajo una barra: hay que cruzar el centro agachado y levantarse al otro lado. */
export class BarPass {
  /** Lado en el que se está de pie; 0 al empezar. */
  side: -1 | 0 | 1 = 0;
  private crossed: 'bien' | 'mal' | null = null;
  private lastX = 0;

  update(b: BodyState): 'pasa' | 'toca' | null {
    const { x, crouch } = b;
    const from = this.side;
    let out: 'pasa' | 'toca' | null = null;
    if (from && Math.sign(x) === -from && Math.sign(this.lastX || from) === from) {
      const bad = crouch < LOW;
      if (bad && this.crossed !== 'mal') out = 'toca';
      this.crossed = bad ? 'mal' : 'bien';
    }
    if (x) this.lastX = x;
    if (Math.abs(x) > 0.38 && crouch < 0.3) {
      const now = Math.sign(x) as -1 | 1;
      if (from && now !== from && this.crossed === 'bien') out = 'pasa';
      if (now !== from || this.crossed) this.crossed = null;
      this.side = now;
    }
    return out;
  }
}
