import { LM } from './types';

/** De qué punto cuelga cada uno: si se tapa, lo acompaña en vez de quedarse clavado en el aire. */
const PARENT: Record<number, number> = {};
for (const o of [0, 1]) {
  Object.assign(PARENT, {
    [LM.elbowL + o]: LM.shoulderL + o, [LM.wristL + o]: LM.elbowL + o, [LM.kneeL + o]: LM.hipL + o, [LM.ankleL + o]: LM.kneeL + o,
    [LM.heelL + o]: LM.ankleL + o, [LM.footL + o]: LM.ankleL + o,
  });
  for (const i of [17, 19, 21]) PARENT[i + o] = LM.wristL + o;
}

const alpha = (cutoff: number, dt: number) => {
  const r = 2 * Math.PI * cutoff * dt;
  return r / (r + 1);
};

/**
 * Filtro One Euro por coordenada: suaviza mucho en reposo y casi nada en movimiento rápido,
 * así el temblor desaparece sin retrasar los golpes.
 * Los puntos que se tapan conservan su última posición fiable respecto a la articulación de la que cuelgan.
 */
export class LandmarkFilter {
  private value: Float32Array | null = null;
  private rate = new Float32Array(33 * 3);
  private lastT = 0;

  constructor(
    private minCutoff: number,
    private beta: number,
    private minVisibility: number,
  ) {}

  reset() {
    this.value = null;
    this.rate.fill(0);
  }

  apply(input: Float32Array, t: number): Float32Array {
    const dt = (t - this.lastT) / 1000;
    this.lastT = t;
    if (!this.value || dt > 0.3 || dt <= 0) {
      this.value = input.slice();
      this.rate.fill(0);
      return this.value.slice();
    }
    const out = this.value;
    const before = out.slice();
    for (let i = 0; i < 33; i++) {
      const o = i * 4;
      const vis = input[o + 3];
      out[o + 3] = vis;
      if (vis < this.minVisibility) {
        const up = PARENT[i];
        if (up !== undefined) for (let c = 0; c < 3; c++) out[o + c] += out[up * 4 + c] - before[up * 4 + c];
        continue;
      }
      const hands = i >= LM.elbowL && i <= 22;
      for (let c = 0; c < 3; c++) {
        const prev = out[o + c];
        const raw = input[o + c];
        const r = i * 3 + c;
        this.rate[r] += alpha(4, dt) * ((raw - prev) / dt - this.rate[r]);
        const cutoff = this.minCutoff * (hands ? 1.6 : 1) + this.beta * Math.abs(this.rate[r]);
        out[o + c] = prev + alpha(cutoff, dt) * (raw - prev);
      }
    }
    return out.slice();
  }
}
