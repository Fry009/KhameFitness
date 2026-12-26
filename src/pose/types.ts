export type Hand = 'L' | 'R';
export type PunchType = 'jab' | 'cross' | 'hook' | 'uppercut';
/** Patada frontal (empuje hacia delante) o circular (barre de lado). */
export type KickType = 'front' | 'round';
export type Guard = 'none' | 'low' | 'high';
export type FormHint = 'squat-bend' | 'squat-shallow' | 'guard-drop' | 'short-punch';

/** Movimientos discretos. Izquierda/derecha son siempre las del jugador. `up`: altura del puño sobre su hombro, en brazos. */
export type Move =
  | { k: 'punch'; hand: Hand; type: PunchType; speed: number; power: number; reach: number; up?: number }
  | { k: 'kick'; side: Hand; type: KickType; speed: number; power: number }
  | { k: 'dodge'; dir: -1 | 1 }
  | { k: 'squat'; depth: number }
  | { k: 'knee'; side: Hand }
  | { k: 'step'; side: Hand }
  | { k: 'armsUp' }
  /** Salto de payaso: manos arriba con los pies separados. */
  | { k: 'jack' }
  /** Onda Khame: las dos manos juntas salen a la vez hacia delante. */
  | { k: 'wave'; power: number }
  | { k: 'form'; hint: FormHint };

export type PunchMove = Extract<Move, { k: 'punch' }>;
export type KickMove = Extract<Move, { k: 'kick' }>;

/** Estado corporal continuo. */
export interface BodyState {
  /** Desplazamiento lateral; +1 = un paso (45 cm) a la derecha del jugador. */
  x: number;
  /** Inclinación del torso; + hacia la derecha del jugador. */
  lean: number;
  /** 0 de pie, 1 agachado. */
  crouch: number;
  /** 0 quieto, ~0.5 marcha, 1 carrera. */
  run: number;
  /** Pasos por segundo. */
  cadence: number;
  /** Giro del torso en radianes. */
  twist: number;
  /** 1 si ambas manos están por encima de la cabeza. */
  armsUp: number;
  guard: Guard;
}

export const neutralBody = (): BodyState => ({
  x: 0, lean: 0, crouch: 0, run: 0, cadence: 0, twist: 0, armsUp: 0, guard: 'none',
});

/**
 * Un fotograma de pose: 33 puntos × (x, y, z, visibilidad).
 * world: metros con origen en la cadera (x a la derecha de la imagen, y hacia abajo, z alejándose).
 * image: coordenadas normalizadas 0..1 de la imagen sin espejo.
 */
export interface PoseFrame {
  t: number;
  world: Float32Array;
  image: Float32Array;
  aspect: number;
}

export const LM = {
  nose: 0, earL: 7, earR: 8,
  shoulderL: 11, shoulderR: 12,
  elbowL: 13, elbowR: 14,
  wristL: 15, wristR: 16,
  hipL: 23, hipR: 24,
  kneeL: 25, kneeR: 26,
  ankleL: 27, ankleR: 28,
  heelL: 29, heelR: 30, footL: 31, footR: 32,
} as const;

export const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
