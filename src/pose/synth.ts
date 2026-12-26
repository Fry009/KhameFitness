// Cuerpo paramétrico: genera los 33 puntos de MediaPipe a partir de un estado sencillo.
// Lo usan el modo teclado, los rivales, el entrenador y las pruebas del reconocedor, de modo que
// todos los personajes se animan por el mismo camino que un jugador real.
import { LM, clamp, lerp, type Hand, type KickType, type PunchType } from './types';

type V3 = [number, number, number];

export interface PunchAnim { type: PunchType; p: number }
export interface KickAnim { type: KickType; p: number }

export interface SynthState {
  /** Metros, + hacia la derecha del personaje. */
  x: number;
  lean: number;
  crouch: number;
  /** Flexión hacia delante sin bajar la cadera. */
  bend: number;
  twist: number;
  kneeL: number;
  kneeR: number;
  guard: 'none' | 'low' | 'high';
  /** 0..1, manos arriba. */
  armsUp: number;
  /** 0..1, brazos en cruz. */
  armsOut: number;
  punchL: PunchAnim | null;
  punchR: PunchAnim | null;
  kickL: KickAnim | null;
  kickR: KickAnim | null;
  /** 0..1, pies separados. */
  legsOut: number;
  /** Avance de la Onda Khame: recoger junto a la cadera y extender las dos manos. */
  wave: number | null;
  /** Desplazamiento extra de la muñeca al correr. */
  swing: number;
  /** 0..1, postura de boxeador: pie y hombro izquierdos delante. */
  stance: number;
}

export const restState = (): SynthState => ({
  x: 0, lean: 0, crouch: 0, bend: 0, twist: 0, kneeL: 0, kneeR: 0, guard: 'high',
  armsUp: 0, armsOut: 0, punchL: null, punchR: null, kickL: null, kickR: null, legsOut: 0, wave: null, swing: 0, stance: 0,
});

const SHOULDER = 0.18, HIP = 0.1, TORSO = 0.5, UPPER = 0.28, FORE = 0.26, THIGH = 0.42, SHIN = 0.42;
export const HIP_HEIGHT = THIGH + SHIN + 0.06;

const mix = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const ease = (t: number) => t * t * (3 - 2 * t);

// Posición de la muñeca respecto al hombro: [hacia la línea media, arriba, adelante].
const GUARD = { high: [0.09, 0.07, 0.2], low: [0.06, -0.16, 0.24], none: [-0.05, -0.46, 0.06] } as Record<string, V3>;
const KEYS: Record<PunchType, V3[]> = {
  jab: [[0.13, 0.05, 0.51]],
  cross: [[0.15, 0.05, 0.51]],
  hook: [[-0.2, 0.03, 0.2], [0.24, 0.06, 0.34]],
  uppercut: [[0.04, -0.24, 0.2], [0.12, 0.2, 0.32]],
};

/**
 * Onda Khame: las manos se juntan a un lado, a la altura de la cadera, cargan un momento y salen juntas al frente.
 * La recogida es distinta para cada mano porque las dos van al mismo sitio, a la derecha del jugador.
 */
const WAVE_LOAD: Record<Hand, V3> = { L: [0.3, -0.47, 0.03], R: [0.02, -0.51, 0.05] };
const WAVE_OUT: V3 = [0.17, -0.04, 0.5];
/** Recoge, carga, extiende, aguanta y vuelve. */
function waveWrist(base: V3, p: number, hand: Hand): V3 {
  const load = WAVE_LOAD[hand];
  if (p < 0.25) return mix(base, load, ease(p / 0.25));
  if (p < 0.5) return load;
  if (p < 0.62) return mix(load, WAVE_OUT, ease((p - 0.5) / 0.12));
  if (p < 0.82) return WAVE_OUT;
  return mix(WAVE_OUT, base, ease((p - 0.82) / 0.18));
}

function wrist(base: V3, punch: PunchAnim | null): V3 {
  if (!punch) return base;
  const keys = KEYS[punch.type];
  const { p } = punch;
  if (keys.length === 1) {
    return p < 0.4 ? mix(base, keys[0], ease(p / 0.4)) : mix(keys[0], base, ease((p - 0.4) / 0.6));
  }
  if (p < 0.25) return mix(base, keys[0], ease(p / 0.25));
  if (p < 0.55) return mix(keys[0], keys[1], ease((p - 0.25) / 0.3));
  return mix(keys[1], base, ease((p - 0.55) / 0.45));
}

// Posición del tobillo respecto a la cadera, con los mismos ejes: recoger la rodilla y extender.
const FOOT_REST: V3 = [-0.05, -(THIGH + SHIN), 0];
const KICKS: Record<KickType, V3[]> = {
  front: [[0, -0.42, 0.3], [0.04, 0.02, 0.8]],
  round: [[-0.55, -0.4, 0.12], [0.2, 0.12, 0.78]],
};
function kickFoot(k: KickAnim): V3 {
  const [chamber, hit] = KICKS[k.type];
  const { p } = k;
  if (p < 0.3) return mix(FOOT_REST, chamber, ease(p / 0.3));
  if (p < 0.52) return mix(chamber, hit, ease((p - 0.3) / 0.22));
  if (p < 0.75) return mix(hit, chamber, ease((p - 0.52) / 0.23));
  return mix(chamber, FOOT_REST, ease((p - 0.75) / 0.25));
}

/** Articulación intermedia de una cadena de dos huesos; `pole` indica hacia dónde se dobla. */
function joint(a: V3, b: V3, l1: number, l2: number, pole: V3): { mid: V3; end: V3 } {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  let len = Math.hypot(...d) || 1e-4;
  const max = (l1 + l2) * 0.995;
  const u: V3 = [d[0] / len, d[1] / len, d[2] / len];
  len = clamp(len, Math.abs(l1 - l2) + 0.01, max);
  const end: V3 = [a[0] + u[0] * len, a[1] + u[1] * len, a[2] + u[2] * len];
  const along = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const dot = pole[0] * u[0] + pole[1] * u[1] + pole[2] * u[2];
  const q: V3 = [pole[0] - u[0] * dot, pole[1] - u[1] * dot, pole[2] - u[2] * dot];
  const qn = Math.hypot(...q) || 1;
  return {
    mid: [a[0] + u[0] * along + (q[0] / qn) * h, a[1] + u[1] * along + (q[1] / qn) * h, a[2] + u[2] * along + (q[2] / qn) * h],
    end,
  };
}

/** Escribe la pose en coordenadas world de MediaPipe. */
export function synthPose(s: SynthState, out: Float32Array = new Float32Array(33 * 4)): Float32Array {
  // Se trabaja en ejes del personaje: X hacia SU izquierda, Y arriba, Z adelante; cadera en el origen.
  const set = (i: number, v: V3) => {
    out[i * 4] = v[0];
    out[i * 4 + 1] = -v[1];
    out[i * 4 + 2] = -v[2];
    out[i * 4 + 3] = 1;
  };
  const drop = s.crouch * 0.36;
  const pitch = s.crouch * 0.45 + s.bend * 1.2;
  const side = -s.lean * TORSO;
  const chestY = Math.sqrt(Math.max(0.01, TORSO * TORSO - side * side)) * Math.cos(pitch);
  const chest: V3 = [side, chestY, Math.sin(pitch) * TORSO];
  const c = Math.cos(s.twist);
  const sn = Math.sin(s.twist);
  // + = hombro izquierdo atrás, como lo mide el reconocedor: al pegar, el hombro que golpea va delante.
  const turn = (v: V3): V3 => [v[0] * c + v[2] * sn, v[1], v[2] * c - v[0] * sn];
  // La cadera acompaña a medias.
  const hc = Math.cos(s.twist * 0.45);
  const hs = Math.sin(s.twist * 0.45);
  const at = (o: V3, v: V3): V3 => [o[0] + v[0], o[1] + v[1], o[2] + v[2]];

  const nose = at(chest, [side * 0.35, 0.22 * Math.cos(pitch * 0.4), 0.1 + Math.sin(pitch) * 0.06]);
  for (let i = 0; i <= 10; i++) set(i, nose);
  set(LM.earL, at(nose, [0.08, 0.02, -0.1]));
  set(LM.earR, at(nose, [-0.08, 0.02, -0.1]));

  for (const hand of ['L', 'R'] as Hand[]) {
    const k = hand === 'L' ? 1 : -1;
    const o = hand === 'L' ? 0 : 1;
    const shoulder = at(chest, turn([k * SHOULDER, 0, 0]));
    let base = GUARD[s.guard];
    // En postura, la mano adelantada mide la distancia y la otra se queda en la barbilla.
    base = [base[0], base[1], base[2] + k * (s.swing + 0.035 * s.stance)];
    base = mix(base, [0.02, 0.5, 0.05], s.armsUp);
    base = mix(base, [-0.5, 0.02, 0.05], s.armsOut);
    const w = s.wave === null ? wrist(base, hand === 'L' ? s.punchL : s.punchR) : waveWrist(base, s.wave, hand);
    // El golpe va hacia el rival aunque el tronco gire.
    const punch = hand === 'L' ? s.punchL : s.punchR;
    const own: V3 = [-k * w[0], w[1], w[2]];
    const target = at(shoulder, mix(turn(own), own, punch ? Math.sin(Math.PI * clamp(punch.p)) : 0));
    const arm = joint(shoulder, target, UPPER, FORE, [k * 0.55, -1, -0.15]);
    set(LM.shoulderL + o, shoulder);
    set(LM.elbowL + o, arm.mid);
    set(LM.wristL + o, arm.end);
    for (const f of [17, 19, 21]) set(f + o, at(arm.end, [0, 0.02, 0.05]));

    const hip: V3 = [k * HIP * hc, 0, -k * HIP * hs];
    const lift = hand === 'L' ? s.kneeL : s.kneeR;
    const foot: V3 = [k * (HIP + 0.05 + s.legsOut * 0.24 + s.stance * 0.02), -(THIGH + SHIN) + drop, k * s.stance * 0.13];
    let knee: V3;
    let ankle: V3;
    const kick = hand === 'L' ? s.kickL : s.kickR;
    if (kick) {
      const f = kickFoot(kick);
      const leg = joint(hip, at(hip, turn([-k * f[0], f[1], f[2]])), THIGH, SHIN, [k * (kick.type === 'round' ? 0.7 : 0.1), 0.8, 0.7]);
      knee = leg.mid;
      ankle = leg.end;
    } else if (lift > 0.01) {
      const a = lift * 1.65;
      knee = [k * HIP, -Math.cos(a) * THIGH, Math.sin(a) * THIGH];
      ankle = at(knee, [0, -SHIN * Math.cos(a * 0.25), -SHIN * Math.sin(a * 0.25)]);
    } else {
      const leg = joint(hip, foot, THIGH, SHIN, [k * 0.25, 0, 1]);
      knee = leg.mid;
      ankle = leg.end;
    }
    set(LM.hipL + o, hip);
    set(LM.kneeL + o, knee);
    set(LM.ankleL + o, ankle);
    set(LM.heelL + o, at(ankle, [0, -0.05, -0.04]));
    set(LM.footL + o, at(ankle, [k * (0.03 + (k < 0 ? 0.06 * s.stance : 0)), -0.06, 0.13]));
  }
  return out;
}

/** Proyecta la pose como la vería un móvil apoyado bajo la TV, para probar el reconocedor entero. */
export function projectToImage(world: Float32Array, s: SynthState, aspect: number, distance = 2.6): Float32Array {
  const out = new Float32Array(33 * 4);
  const camHeight = 0.6;
  const tilt = 0.12;
  const focal = 1 / (2 * Math.tan((62 * Math.PI) / 360));
  const hipY = HIP_HEIGHT - s.crouch * 0.36;
  for (let i = 0; i < 33; i++) {
    const X = world[i * 4] - s.x;
    const Y = hipY - world[i * 4 + 1] - camHeight;
    const Z = distance + world[i * 4 + 2];
    const y = Y * Math.cos(tilt) - Z * Math.sin(tilt);
    const z = Y * Math.sin(tilt) + Z * Math.cos(tilt);
    out[i * 4] = 0.5 + ((X / z) * focal) / aspect;
    out[i * 4 + 1] = 0.5 - (y / z) * focal;
    out[i * 4 + 2] = world[i * 4 + 2];
    out[i * 4 + 3] = 1;
  }
  return out;
}
