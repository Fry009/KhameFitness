import { LM, clamp, type BodyState } from './types';

const SIDES = [0, 1].map((o) => ({ sign: o ? -1 : 1, hip: LM.hipL + o, knee: LM.kneeL + o, ankle: LM.ankleL + o, foot: [LM.heelL + o, LM.footL + o] }));
/** Largo de la pierna entera; los dos huesos iguales, como en el personaje. */
const LONG = 0.84;
const BONE = LONG / 2;
/** Rodillas sueltas: nadie boxea con las piernas tiesas. */
const TALL = 0.972 * LONG;
const DROP = 0.36;
const ease = (t: number) => { const k = clamp(t); return k * k * (3 - 2 * k); };

/**
 * Piernas que pisan. La cámara mide cada pierna con un largo distinto y pierde de vista los pies: copiada tal cual,
 * una pierna salía más corta que la otra y el personaje cojeaba. Aquí los dos pies están en el suelo mientras
 * no se levante uno de verdad, y las rodillas se doblan lo justo para llegar.
 */
export class Legs {
  /** De cada pie: a un lado y al fondo de su cadera, y cuánto está levantado. */
  private at = SIDES.map(({ sign }) => ({ x: sign * 0.064, z: -sign * 0.09, lift: 0, seen: 0 }));
  /** Lo que la cámara baja siempre un pie respecto al otro: no es que lo tenga levantado. */
  private skew = 0;

  fix(world: Float32Array, body: BodyState, visible: boolean, dt: number) {
    const w = (i: number, c: number) => world[i * 4 + c];
    const sure = SIDES.map(({ knee, ankle }) => visible && Math.min(w(knee, 3), w(ankle, 3)) > 0.5);
    const gap = w(SIDES[0].ankle, 1) - w(SIDES[1].ankle, 1);
    // Al correr sube un pie y luego el otro: la media sigue siendo la diferencia fija.
    if (sure[0] && sure[1]) this.skew += clamp(gap - this.skew, -0.12, 0.12) * (1 - Math.exp(-dt / 2.5));
    this.skew = clamp(this.skew, -0.1, 0.1);
    const feet = SIDES.map(({ sign, hip, ankle }, i) => {
      const f = this.at[i];
      f.seen += ((sure[i] ? 1 : 0) - f.seen) * (1 - Math.exp(-dt / 0.2));
      // Solo se sabe si un pie está en el aire comparándolo con el otro.
      const up = sure[0] && sure[1] ? Math.max(0, -sign * (gap - this.skew)) : 0;
      const lift = up * ease((up - 0.06) / 0.08);
      const air = ease(lift / 0.25);
      // Sin verlo, en postura; en el suelo, el fondo se cree a medias, que es lo que peor mide la cámara.
      const x = sure[i] ? clamp(w(ankle, 0) - w(hip, 0), -0.55, 0.55) : sign * 0.064;
      const z = sure[i] ? clamp((w(ankle, 2) - w(hip, 2)) * (0.6 + 0.4 * air), -0.2 - 0.6 * air, 0.2 + 0.4 * air) : -sign * 0.09;
      // Quieto no tiembla; en cuanto se mueve de verdad, va detrás sin retraso.
      const go = (from: number, to: number, slack: number) => from + (to - from) * (1 - Math.exp(-dt / (0.22 - 0.19 * ease(Math.abs(to - from) / slack))));
      f.x = go(f.x, x, 0.12);
      f.z = go(f.z, z, 0.22);
      f.lift = go(f.lift, lift, 0.1);
      return f;
    });
    // Los dos pies a la misma altura: con las piernas abiertas baja la cadera, no se despega un pie.
    let tall = TALL - DROP * clamp(body.crouch, 0, 1.15);
    for (const f of feet) if (f.lift < 0.05) tall = Math.min(tall, Math.sqrt(Math.max(0.09, (0.99 * LONG) ** 2 - f.x * f.x - f.z * f.z)));

    SIDES.forEach(({ sign, hip, knee, ankle, foot }, i) => {
      const f = feet[i];
      const to = [f.x, tall - f.lift, f.z];
      const far = Math.hypot(...to) || 1e-4;
      const long = clamp(far, 0.3, 0.99 * LONG);
      const u = to.map((v) => v / far);
      // La rodilla mira al frente y algo hacia fuera; en el aire manda la del jugador.
      const own = ease(f.lift / 0.3) * f.seen;
      const seen = [0, 1, 2].map((c) => (w(knee, c) - w(hip, c)) / BONE);
      const pole = [sign * 0.22, -0.4 * f.lift, -1].map((v, c) => v + (seen[c] - v) * own * 0.6);
      const dot = pole.reduce((s, v, c) => s + v * u[c], 0);
      const side = pole.map((v, c) => v - u[c] * dot);
      const n = Math.hypot(...side) || 1;
      const out = Math.sqrt(Math.max(0, BONE * BONE - (long * long) / 4));
      const was = [0, 1, 2].map((c) => w(ankle, c));
      for (let c = 0; c < 3; c++) {
        const h = w(hip, c);
        world[knee * 4 + c] = h + (u[c] * long) / 2 + (side[c] / n) * out;
        world[ankle * 4 + c] = h + u[c] * long;
        for (const p of foot) world[p * 4 + c] += world[ankle * 4 + c] - was[c];
      }
    });
    return world;
  }
}
