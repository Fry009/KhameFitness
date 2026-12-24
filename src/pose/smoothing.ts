import { LM } from './types';

const alpha = (cutoff: number, dt: number) => {
  const r = 2 * Math.PI * cutoff * dt;
  return r / (r + 1);
};

/**
 * Filtro One Euro por coordenada: suaviza mucho en reposo y casi nada en movimiento rápido,
 * así el temblor desaparece sin retrasar los golpes.
 * Los puntos con poca visibilidad conservan su última posición fiable.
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
    for (let i = 0; i < 33; i++) {
      const o = i * 4;
      const vis = input[o + 3];
      out[o + 3] = vis;
      if (vis < this.minVisibility) continue;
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
