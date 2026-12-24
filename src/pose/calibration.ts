import { LM, clamp, type PoseFrame } from './types';

export interface Calibration {
  /** Posición neutra en la imagen, en unidades de altura de imagen. */
  centerX: number;
  shoulderY: number;
  hipY: number;
  /** Metros por unidad de imagen a la distancia del jugador. */
  metersPerUnit: number;
  armLength: number;
  torso: number;
  thigh: number;
  leanBase: number;
  /** Giro e inclinación de la cámara en radianes: el móvil rara vez queda recto. */
  roll: number;
  pitch: number;
  /** false si solo se ve el tronco: se desactivan pasos, rodillas y técnica de sentadilla. */
  legs: boolean;
}

export type CalibrationStatus =
  | 'searching' | 'too-close' | 'too-far' | 'move-left' | 'move-right' | 'show-legs' | 'stand' | 'hold' | 'done';

const HOLD_MS = 1500;
const LEGS_PATIENCE_MS = 6000;
const SHOULDER_WIDTH_M = 0.36;

const dist = (a: Float32Array, i: number, j: number) =>
  Math.hypot(a[i * 4] - a[j * 4], a[i * 4 + 1] - a[j * 4 + 1], a[i * 4 + 2] - a[j * 4 + 2]);

export function measure(f: PoseFrame) {
  const { image: m, world: w, aspect } = f;
  const X = (i: number) => m[i * 4] * aspect;
  const Y = (i: number) => m[i * 4 + 1];
  return {
    centerX: (X(LM.shoulderL) + X(LM.shoulderR) + X(LM.hipL) + X(LM.hipR)) / 4,
    shoulderY: (Y(LM.shoulderL) + Y(LM.shoulderR)) / 2,
    hipY: (Y(LM.hipL) + Y(LM.hipR)) / 2,
    shoulderWidth: Math.hypot(X(LM.shoulderL) - X(LM.shoulderR), Y(LM.shoulderL) - Y(LM.shoulderR)),
    armLength:
      (dist(w, LM.shoulderL, LM.elbowL) + dist(w, LM.elbowL, LM.wristL) +
        dist(w, LM.shoulderR, LM.elbowR) + dist(w, LM.elbowR, LM.wristR)) / 2,
    torso: (dist(w, LM.shoulderL, LM.hipL) + dist(w, LM.shoulderR, LM.hipR)) / 2,
    thigh: (dist(w, LM.hipL, LM.kneeL) + dist(w, LM.hipR, LM.kneeR)) / 2,
    leanBase: (w[LM.shoulderL * 4] + w[LM.shoulderR * 4] - w[LM.hipL * 4] - w[LM.hipR * 4]) / 2,
  };
}

type Sample = ReturnType<typeof measure>;

/** Endereza un fotograma como si la cámara estuviera a nivel. */
export function level(f: PoseFrame, roll: number, pitch: number): PoseFrame {
  if (!roll && !pitch) return f;
  const world = f.world.slice();
  const image = f.image.slice();
  const [cr, sr, cp, sp] = [Math.cos(roll), Math.sin(roll), Math.cos(pitch), Math.sin(pitch)];
  for (let o = 0; o < world.length; o += 4) {
    const x = world[o] * cr + world[o + 1] * sr;
    const y = -world[o] * sr + world[o + 1] * cr;
    const z = world[o + 2];
    world[o] = x;
    world[o + 1] = y * cp - z * sp;
    world[o + 2] = z * cp + y * sp;
    const ix = (image[o] - 0.5) * f.aspect;
    const iy = image[o + 1] - 0.5;
    image[o] = 0.5 + (ix * cr + iy * sr) / f.aspect;
    image[o + 1] = 0.5 - ix * sr + iy * cr;
  }
  return { ...f, world, image };
}

/** Desviación de la vertical del cuerpo en reposo = desviación de la cámara. */
function tilt(f: PoseFrame, legs: boolean) {
  const mid = (a: Float32Array, i: number, c: number) => (a[i * 4 + c] + a[(i + 1) * 4 + c]) / 2;
  const base = legs ? LM.ankleL : LM.hipL;
  const dx = (mid(f.image, LM.shoulderL, 0) - mid(f.image, base, 0)) * f.aspect;
  const dy = mid(f.image, base, 1) - mid(f.image, LM.shoulderL, 1);
  const rise = mid(f.world, LM.hipL, 1) - mid(f.world, LM.shoulderL, 1);
  const depth = mid(f.world, LM.shoulderL, 2) - mid(f.world, LM.hipL, 2);
  return { roll: Math.atan2(dx, dy), pitch: Math.atan2(depth, Math.max(0.1, rise)) };
}

const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];

/** Calibración automática: basta con ponerse de pie, quieto y dentro del encuadre. */
export class Calibrator {
  private samples: { s: Sample; f: PoseFrame }[] = [];
  private holdStart = 0;
  private noLegsSince = 0;

  reset() {
    this.samples = [];
    this.holdStart = 0;
    this.noLegsSince = 0;
  }

  update(f: PoseFrame | null): { status: CalibrationStatus; progress: number; result?: Calibration } {
    const fail = (status: CalibrationStatus) => {
      this.samples = [];
      this.holdStart = 0;
      return { status, progress: 0 };
    };
    if (!f) return fail('searching');
    const vis = (i: number) => f.image[i * 4 + 3];
    const core = [LM.nose, LM.shoulderL, LM.shoulderR, LM.hipL, LM.hipR];
    if (core.some((i) => vis(i) < 0.6)) return fail('searching');

    const s = measure(f);
    if (s.shoulderWidth > 0.34) return fail('too-close');
    if (s.shoulderWidth < 0.06) return fail('too-far');
    const cx = s.centerX / f.aspect;
    // La imagen no está en espejo: a la izquierda de la imagen queda la derecha del jugador.
    if (cx < 0.25) return fail('move-left');
    if (cx > 0.75) return fail('move-right');

    const inFrame = (i: number) => vis(i) > 0.5 && f.image[i * 4 + 1] < 1.02;
    const legs = [LM.kneeL, LM.kneeR, LM.ankleL, LM.ankleR].every(inFrame);
    if (legs) this.noLegsSince = 0;
    else {
      this.noLegsSince ||= f.t;
      if (f.t - this.noLegsSince < LEGS_PATIENCE_MS) return fail('show-legs');
    }

    // Calibrar en cuclillas o con una rodilla arriba falsearía todas las medidas.
    if (legs) {
      const y = (i: number) => f.world[i * 4 + 1];
      const low = Math.min(y(LM.kneeL) - y(LM.hipL), y(LM.kneeR) - y(LM.hipR));
      if (low < s.thigh * 0.72) return fail('stand');
    }

    const first = this.samples[0]?.s;
    if (first && (Math.abs(s.centerX - first.centerX) > 0.03 || Math.abs(s.shoulderY - first.shoulderY) > 0.03)) {
      return fail('hold');
    }
    if (!first) this.holdStart = f.t;
    this.samples.push({ s, f });
    const progress = clamp((f.t - this.holdStart) / HOLD_MS);
    if (progress < 1 || this.samples.length < 12) return { status: 'hold', progress };

    // Mediana: resiste algún fotograma malo mejor que la media.
    const tilts = this.samples.map((x) => tilt(x.f, legs));
    const roll = clamp(median(tilts.map((x) => x.roll)), -0.5, 0.5);
    const pitch = clamp(median(tilts.map((x) => x.pitch)), -0.6, 0.6);
    const flat = this.samples.map((x) => measure(level(x.f, roll, pitch)));
    const med = (k: keyof Sample) => median(flat.map((x) => x[k]));
    const result: Calibration = {
      centerX: med('centerX'),
      shoulderY: med('shoulderY'),
      hipY: med('hipY'),
      metersPerUnit: SHOULDER_WIDTH_M / med('shoulderWidth'),
      armLength: clamp(med('armLength'), 0.35, 0.75),
      torso: clamp(med('torso'), 0.3, 0.7),
      thigh: clamp(med('thigh'), 0.25, 0.6),
      leanBase: med('leanBase'),
      roll,
      pitch,
      legs,
    };
    this.reset();
    return { status: 'done', progress: 1, result };
  }
}
