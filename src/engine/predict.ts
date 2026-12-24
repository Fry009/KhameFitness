import { neutralBody, type BodyState } from '../pose/types';

/** Lo que se adelanta la postura: compensa buena parte de lo que tardan la cámara y el detector en verte. */
const LEAD = 0.09;
/** Sin postura nueva se sigue adelantando solo un poco más: después se espera. */
const COAST = 0.09;
/** Tope del adelanto, para que un golpe que frena en seco no se pase de largo. */
const REACH = 0.16;
const MOVING = ['x', 'lean', 'crouch', 'twist'] as const;
const SPAN = { x: 0.35, lean: 0.25, crouch: 0.3, twist: 0.3 };

const soft = (d: number, max: number) => (d * max) / (max + Math.abs(d));

/** Entre postura y postura (15-30 por segundo) continúa el movimiento que llevaba el cuerpo. */
export class Predictor {
  private pose: Float32Array | null = null;
  private speed = new Float32Array(33 * 3);
  private body: BodyState = neutralBody();
  private rate = { x: 0, lean: 0, crouch: 0, twist: 0 };
  private at = 0;

  push(world: Float32Array, body: BodyState, now: number) {
    const dt = (now - this.at) / 1000;
    const fresh = !this.pose || dt > 0.3;
    if (!fresh && dt < 0.004) return; // dos mensajes pegados: el segundo no dice nada de la velocidad
    const k = 0.65;
    for (let i = 0; i < 33; i++) {
      for (let c = 0; c < 3; c++) {
        const v = fresh ? 0 : (world[i * 4 + c] - this.pose![i * 4 + c]) / dt;
        this.speed[i * 3 + c] = fresh ? 0 : this.speed[i * 3 + c] * (1 - k) + v * k;
      }
    }
    for (const f of MOVING) this.rate[f] = fresh ? 0 : this.rate[f] * (1 - k) + ((body[f] - this.body[f]) / dt) * k;
    this.pose = world;
    this.body = body;
    this.at = now;
  }

  private ahead = (now: number) => LEAD + Math.min(COAST, Math.max(0, now - this.at) / 1000);

  world(now: number, out: Float32Array) {
    const t = this.ahead(now);
    const p = this.pose!;
    for (let i = 0; i < 33; i++) {
      const [x, y, z] = [this.speed[i * 3] * t, this.speed[i * 3 + 1] * t, this.speed[i * 3 + 2] * t];
      const m = REACH / (REACH + Math.hypot(x, y, z));
      out[i * 4] = p[i * 4] + x * m;
      out[i * 4 + 1] = p[i * 4 + 1] + y * m;
      out[i * 4 + 2] = p[i * 4 + 2] + z * m;
      out[i * 4 + 3] = p[i * 4 + 3];
    }
    return out;
  }

  state(now: number): BodyState {
    const t = this.ahead(now);
    const out = { ...this.body };
    for (const f of MOVING) out[f] += soft(this.rate[f] * t, SPAN[f]);
    out.crouch = Math.max(0, out.crouch);
    return out;
  }
}
