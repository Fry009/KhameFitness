import { LM } from './types';

/** Cada hueso de los brazos (las piernas las resuelve `Legs`): de qué punto cuelga, dónde acaba y qué puntos van detrás. La misma medida vale para los dos lados. */
const CHAINS = [0, 1].flatMap((o) => [
  { bone: 0, from: LM.shoulderL + o, to: LM.elbowL + o, tail: [LM.wristL + o, 17 + o, 19 + o, 21 + o] },
  { bone: 1, from: LM.elbowL + o, to: LM.wristL + o, tail: [17 + o, 19 + o, 21 + o] },
]);
const ease = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };

/**
 * Los huesos no cambian de largo. Una sola cámara mide bien lo ancho y lo alto, pero se queda corta con el fondo:
 * sabiendo lo que mide cada hueso, lo que le falta es justo lo que apunta hacia la cámara.
 */
export class Bones {
  readonly length = [0, 0];
  private mean = new Float32Array(CHAINS.length);

  /** Aprende las medidas con cada lectura nueva: un hueso se ve entero cuando está de lado. */
  learn(world: Float32Array, dt: number) {
    CHAINS.forEach(({ bone, from, to }, i) => {
      if (Math.min(world[from * 4 + 3], world[to * 4 + 3]) < 0.6) return;
      const now = Math.hypot(...[0, 1, 2].map((c) => world[to * 4 + c] - world[from * 4 + c]));
      this.mean[i] += (now - this.mean[i]) * (this.mean[i] ? Math.min(1, dt / 0.25) : 1);
      // Crece enseguida y mengua muy despacio, por si la primera medida fue mala.
      const known = this.length[bone];
      this.length[bone] = this.mean[i] > known ? this.mean[i] : known + (this.mean[i] - known) * Math.min(1, dt / 90);
    });
  }

  fix(world: Float32Array) {
    for (const { bone, from, to, tail } of CHAINS) {
      const long = this.length[bone];
      if (!long) continue;
      const [x, y, z] = [0, 1, 2].map((c) => world[to * 4 + c] - world[from * 4 + c]);
      const flat = Math.hypot(x, y);
      const k = Math.min(1, long / Math.max(flat, 1e-4)); // nunca más largo de lo que es
      const depth = Math.sqrt(Math.max(0, long * long - flat * flat));
      // Casi de lado no se sabe si va hacia delante o hacia atrás: ahí se deja como está.
      const sure = ease((Math.abs(z) / long - 0.12) / 0.3);
      const deep = Math.sign(z) * (Math.min(Math.abs(z), depth) * (1 - sure) + depth * sure);
      const move = [x * k - x, y * k - y, deep - z];
      for (const i of [to, ...tail]) for (let c = 0; c < 3; c++) world[i * 4 + c] += move[c];
    }
    return world;
  }
}
