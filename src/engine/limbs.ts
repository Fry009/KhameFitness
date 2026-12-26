// Brazos y piernas en primera persona: hombro, codo y muñeca de verdad, en los ejes de la cámara
// (X a la derecha, Y arriba, -Z hacia el rival). Sin dibujo, para poder probarlo.
import * as THREE from 'three';
import { LM, type Hand, type KickType, type PunchType } from '../pose/types';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const ARM = { upper: 0.3, fore: 0.29 };
export const LEG = { thigh: 0.42, shin: 0.42 };
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const ramp = (t: number, a: number, b: number) => smooth(clamp01((t - a) / (b - a)));

const u = V(0, 0, 0), q = V(0, 0, 0);
/** Codo o rodilla: `end` se recorta al alcance y `mid` se dobla hacia `pole`. */
export function bend(root: THREE.Vector3, end: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, mid: THREE.Vector3) {
  u.subVectors(end, root);
  const len = Math.max(Math.abs(l1 - l2) + 0.02, Math.min((l1 + l2) * 0.985, u.length()));
  u.normalize();
  end.copy(root).addScaledVector(u, len);
  const along = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
  q.copy(pole).addScaledVector(u, -pole.dot(u)).normalize();
  mid.copy(root).addScaledVector(u, along).addScaledVector(q, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
}

const mx = new THREE.Matrix4(), bx = V(0, 0, 0), bz = V(0, 0, 0), by = V(0, 0, 0);
/** Orienta una pieza: su eje Y sigue `y` y su eje Z queda lo más cerca posible de `z`. */
export function aim(out: THREE.Quaternion, y: THREE.Vector3, z: THREE.Vector3) {
  by.copy(y).normalize();
  bz.copy(z).addScaledVector(by, -z.dot(by));
  if (bz.lengthSq() < 1e-5) bz.set(by.y, by.z, by.x).addScaledVector(by, -(by.y * by.x + by.z * by.y + by.x * by.z));
  bz.normalize();
  bx.crossVectors(by, bz);
  return out.setFromRotationMatrix(mx.makeBasis(bx, by, bz));
}

/** Todo para la derecha; la izquierda es el espejo. `palm`: hacia dónde mira la palma. */
interface Stroke {
  /** Hacia dónde se abre el arco antes de llegar, y punto de impacto. */
  via: THREE.Vector3; hit: THREE.Vector3;
  /** Lo que sigue de largo tras el impacto. */
  carry: THREE.Vector3;
  time: number; pole: THREE.Vector3; palm: THREE.Vector3; point: THREE.Vector3; turn: number;
}
const curve = (...p: THREE.Vector3[]) => new THREE.CatmullRomCurve3(p, false, 'centripetal');
type StrokeId = PunchType | 'wave';
const STROKES: Record<StrokeId, Stroke> = {
  // Recto: el puño gira hasta dejar la palma abajo.
  jab: { via: V(0.12, -0.18, -0.62), hit: V(0.05, -0.1, -0.86), carry: V(0, 0, 0), time: 0.32, pole: V(0.5, -1, 0.1), palm: V(-0.1, -1, 0), point: V(-0.05, 0.05, -1), turn: 0.09 },
  cross: { via: V(0.14, -0.18, -0.62), hit: V(0.02, -0.09, -0.9), carry: V(0, 0, 0), time: 0.36, pole: V(0.7, -0.8, 0.1), palm: V(-0.1, -1, 0), point: V(-0.1, 0.05, -1), turn: 0.15 },
  // Gancho corto: el codo sube y el puño entra en arco hasta el centro, sin cruzar toda la pantalla.
  hook: { via: V(0.44, -0.12, -0.62), hit: V(0.05, -0.1, -0.76), carry: V(-0.08, -0.01, 0.03), time: 0.42, pole: V(1, 0.1, 0.15), palm: V(-0.1, -0.75, 0.65), point: V(-0.9, 0.05, -0.55), turn: 0.13 },
  // Uppercut: baja un poco y sube por el centro, con la palma hacia uno mismo.
  uppercut: { via: V(0.15, -0.56, -0.68), hit: V(0.05, -0.12, -0.74), carry: V(-0.01, 0.07, 0.04), time: 0.42, pole: V(0.25, -1, 0.1), palm: V(-0.15, 0.2, 1), point: V(-0.1, 1, -0.4), turn: 0.1 },
  wave: { via: V(0.12, -0.36, -0.4), hit: V(0.085, -0.17, -0.74), carry: V(0, 0, 0), time: 0.7, pole: V(1, -0.7, 0), palm: V(0, 0.1, -1), point: V(0.12, 1, -0.45), turn: 0.08 },
};

/** Cómo ha sido el golpe de verdad: fuerza 0..1, brazo estirado 0..1 y altura del puño sobre el hombro, en brazos. */
export interface Blow { power?: number; reach?: number; up?: number; /** Dónde está el rival, en los ejes de la cámara. */ at?: THREE.Vector3 }
/** Altura a la que se dan los golpes a la cara: por debajo, van al cuerpo. */
export const FACE_UP: Record<PunchType, number> = { jab: 0.1, cross: 0.1, hook: 0.1, uppercut: 0 };
/** Cuánto baja (o sube) un golpe respecto al normal. El uppercut se reconoce a mitad de subida: su altura aún no dice nada. */
export const slope = (type: PunchType, up?: number) =>
  up === undefined || type === 'uppercut' ? 0 : Math.max(-0.7, Math.min(0.3, up - FACE_UP[type]));

const SHOULDER = V(0.2, -0.34, -0.26);
const GUARD_PALM = V(-1, -0.1, 0.55);
const DOWN_PALM = V(-0.15, -1, 0.1);
const REST_POLE = V(0.45, -1, 0.15);

export class ArmPose {
  readonly shoulder = V(0, 0, 0);
  readonly elbow = V(0, 0, 0);
  readonly wrist = V(0, 0, 0);
  readonly glove = new THREE.Quaternion();
  readonly fore = new THREE.Quaternion();
  readonly upper = new THREE.Quaternion();
  /** 0..1: cuánto manda ahora el golpe sobre la pose real. */
  weight = 0;
  private live = V(0, 0, 0);
  /** Hombro respecto a los ojos, y su sitio de reposo: girar o inclinarse mueve las manos con él. */
  private rest = V(0, 0, 0);
  private sway = V(0, 0, 0);
  private middle = 0;
  private pole = REST_POLE.clone();
  private palm = GUARD_PALM.clone();
  private stroke: Stroke | null = null;
  private wave = false;
  private hitBack = 0;
  private t = 0;
  /** Dónde estaba la mano al reconocerse el golpe: de ahí sale, sin saltos. */
  private from = V(0, 0, 0);
  private started = false;
  private a = V(0, 0, 0);
  private b = V(0, 0, 0);
  private s: 1 | -1;

  constructor(hand: Hand) {
    this.s = hand === 'L' ? -1 : 1;
  }

  /** Un golpe del rival en este guante: lo empuja hacia la cara. */
  knock(power: number) {
    this.hitBack = power;
  }

  strike(id: StrokeId, { power = 0.6, reach = 1, up, at }: Blow = {}) {
    const base = STROKES[id];
    this.stroke = base;
    if (id !== 'wave') {
      const drop = slope(id, up) * 0.5;
      const straight = id === 'jab' || id === 'cross';
      // Fuerte: más rápido, con más hombro y más recorrido. Flojo o corto: se ve flojo o corto.
      const hit = base.hit.clone();
      if (at && at.z < -0.3) {
        // El puño va a donde está el rival, dentro de lo que da el brazo.
        const k = hit.z / at.z;
        hit.x += Math.max(-0.2, Math.min(0.2, this.s * at.x * k + (id === 'hook' ? 0.05 : 0.02) - hit.x));
        hit.y += Math.max(-0.3, Math.min(0.2, at.y * k - hit.y));
      }
      hit.y += drop;
      if (straight) hit.z *= 0.72 + 0.28 * clamp01((reach - 0.55) / 0.35);
      const via = base.via.clone();
      via.y += (hit.y - base.hit.y) * 0.7;
      this.stroke = { ...base, hit, via, carry: base.carry.clone().multiplyScalar(0.4 + power), time: base.time * (1.2 - 0.35 * power), turn: base.turn * (0.6 + 0.7 * power) };
    }
    this.wave = id === 'wave';
    this.t = 0;
    this.from.copy(this.wrist);
    this.from.x *= this.s;
  }

  /** `lead`: adelanto del otro hombro; al golpear gira todo el tronco. `away`: brazos abiertos, al patear. */
  update(world: Float32Array, dt: number, lead = 0, away = 0) {
    const { a, b, s, live, pole, wrist, shoulder, elbow } = this;
    const o = s < 0 ? 0 : 1;
    const at = (i: number, out: THREE.Vector3) => out.set(-world[i * 4], -world[i * 4 + 1], world[i * 4 + 2]);
    // Brazo real: posición de la muñeca respecto a su hombro, a la escala de este brazo.
    const root = at(LM.shoulderL + o, u).clone();
    const el = at(LM.elbowL + o, b).sub(root);
    const wr = at(LM.wristL + o, a).sub(root);
    const size = (ARM.upper + ARM.fore) / Math.max(0.3, el.length() + el.distanceTo(wr));
    wr.multiplyScalar(size);
    const k = this.started ? 1 - Math.exp(-dt / 0.03) : 1;
    live.lerp(wr, k);
    // La profundidad solo sirve para el giro: se compara un hombro con el otro.
    const eyes = (c: number) => (world[LM.earL * 4 + c] + world[LM.earR * 4 + c]) / 2;
    const off = q.set(root.x + eyes(0), root.y + eyes(1), (root.z - world[(LM.shoulderR - o) * 4 + 2]) / 2);
    if (!this.started) this.rest.set(off.x, off.y, 0);
    off.sub(this.rest);
    if (off.length() < 0.12) this.rest.addScaledVector(q.set(off.x, off.y, 0), 1 - Math.exp(-dt / 6));
    this.sway.lerp(a.set(root.x + eyes(0) - this.rest.x, root.y + eyes(1) - this.rest.y, (root.z - world[(LM.shoulderR - o) * 4 + 2]) * 0.5).multiplyScalar(size * 0.8).clampLength(0, 0.16), this.started ? 1 - Math.exp(-dt / 0.05) : 1);
    // Al girar, la guardia entera se va a un lado: el centro entre las manos va con ella.
    const both = Math.max(-0.14, Math.min(0.14, (world[LM.shoulderR * 4 + 2] - world[LM.shoulderL * 4 + 2]) * 0.55 * size));
    this.middle += (both - this.middle) * (this.started ? 1 - Math.exp(-dt / 0.05) : 1);
    // El codo real manda, con un poco de postura natural para que el ruido no lo voltee.
    el.normalize();
    el.x *= s;
    pole.lerp(el.lerp(REST_POLE, 0.45), this.started ? 1 - Math.exp(-dt / 0.06) : 1);
    this.started = true;

    let w = 0, p = 0, turn = 0;
    const stroke = this.stroke;
    if (stroke) {
      this.t += dt / stroke.time;
      if (this.t >= 1) this.stroke = null;
      else {
        w = ramp(this.t, 0, 0.135) * (1 - ramp(this.t, 0.52, 1));
        p = clamp01(this.t / 0.34);
        turn = stroke.turn * w;
      }
    }
    this.weight = w;

    const { sway } = this;
    const back = sway.z + Math.max(0, lead * 0.5 - Math.max(0, sway.z));
    shoulder.set(s * (SHOULDER.x - turn * 0.5) + sway.x, SHOULDER.y + turn * 0.35 + sway.y, SHOULDER.z + back + (Math.min(back, -turn) - back) * w);
    wrist.copy(shoulder).add(live);
    // Nunca pegado a la lente. Recogido no se cruza con la otra mano; al estirarse, sí.
    wrist.z = Math.min(wrist.z, -0.41);
    wrist.x = this.middle + s * (Math.max(0.13 - 0.22 * ramp(-wrist.z, 0.56, 0.74), (wrist.x - this.middle) * s) + away * 0.24);
    wrist.y -= away * 0.06;
    this.hitBack *= Math.exp(-dt / 0.09);
    wrist.z += this.hitBack * 0.09;
    wrist.y += this.hitBack * 0.03;
    const dirPole = b.copy(pole);
    if (stroke && w) {
      // Curva desde la mano hasta el impacto. Si el brazo ya venía cerca, el arco se queda corto y no se repite el golpe.
      const { via, hit, carry } = stroke;
      const { from } = this;
      const e = p * (2 - p);
      const open = ramp(from.distanceTo(hit), 0.1, 0.38);
      a.copy(hit).lerp(via, open).multiplyScalar(2 * e * (1 - e)).addScaledVector(from, (1 - e) ** 2).addScaledVector(hit, e * e);
      a.addScaledVector(carry, ramp(this.t, 0.3, 0.55));
      a.x *= s;
      wrist.lerp(a, w);
      dirPole.lerp(stroke.pole, w);
    }
    dirPole.x *= s;
    bend(shoulder, wrist, ARM.upper, ARM.fore, dirPole, elbow);

    // Palma: de lado en guardia, hacia abajo al estirar, y la propia de cada golpe.
    const out = ramp(shoulder.distanceTo(wrist) / (ARM.upper + ARM.fore), 0.72, 0.98);
    const palm = a.copy(GUARD_PALM).lerp(DOWN_PALM, out);
    if (stroke && w) palm.lerp(stroke.palm, w);
    this.palm.lerp(palm, 1 - Math.exp(-dt / 0.035));
    palm.copy(this.palm);
    palm.x *= s;

    const fore = b.subVectors(wrist, elbow).normalize();
    aim(this.fore, fore, palm);
    // La muñeca apunta el guante al objetivo, pero solo lo que da una muñeca (la onda, más).
    if (stroke && w) {
      const point = u.copy(stroke.point);
      point.x *= s;
      fore.lerp(point.normalize(), w * (this.wave ? 0.75 : 0.35)).normalize();
    }
    aim(this.glove, fore, palm);
    aim(this.upper, b.subVectors(elbow, shoulder).normalize(), palm);
    return turn;
  }
}

interface Kick { path: THREE.CatmullRomCurve3; time: number; pole: THREE.Vector3 }
const KICKS: Record<KickType, Kick> = {
  front: { path: curve(V(0.12, -1.15, -0.35), V(0.1, -0.78, -0.5), V(0.05, -0.27, -0.98), V(0.1, -0.75, -0.55), V(0.12, -1.2, -0.3)), time: 0.46, pole: V(0.1, 1, -0.5) },
  round: { path: curve(V(0.3, -1.15, -0.25), V(0.68, -0.6, -0.5), V(0.2, -0.24, -0.98), V(-0.2, -0.32, -0.86), V(0.2, -1.2, -0.35)), time: 0.5, pole: V(0.9, 0.8, -0.3) },
};

export class LegPose {
  readonly hip = V(0, 0, 0);
  readonly knee = V(0, 0, 0);
  readonly ankle = V(0, 0, 0);
  readonly thigh = new THREE.Quaternion();
  readonly shin = new THREE.Quaternion();
  readonly foot = new THREE.Quaternion();
  active = false;
  /** 0..1..0 a lo largo de la patada. */
  lift = 0;
  private kick = KICKS.front;
  private t = 1;
  private a = V(0, 0, 0);
  private b = V(0, 0, 0);
  private s: 1 | -1;

  constructor(side: Hand) {
    this.s = side === 'L' ? -1 : 1;
  }

  strike(type: KickType) {
    this.kick = KICKS[type];
    this.t = 0;
    this.active = true;
  }

  update(dt: number) {
    if (!this.active) return;
    const { a, b, s, kick } = this;
    this.t += dt / kick.time;
    if (this.t >= 1) {
      this.active = false;
      this.lift = 0;
      return;
    }
    // Sale rápido, se clava un instante y recoge.
    const p = this.t < 0.34 ? 0.5 * smooth(this.t / 0.34) : this.t < 0.46 ? 0.5 + (this.t - 0.34) * 0.5 : 0.56 + 0.44 * smooth((this.t - 0.46) / 0.54);
    const up = (this.lift = Math.sin(Math.PI * this.t));
    this.hip.set(s * 0.13, -0.86 + up * 0.24, -0.12 - up * 0.16);
    kick.path.getPoint(p, this.ankle);
    this.ankle.x *= s;
    a.copy(kick.pole);
    a.x *= s;
    bend(this.hip, this.ankle, LEG.thigh, LEG.shin, a, this.knee);
    a.subVectors(this.knee, this.hip);
    aim(this.thigh, a, b.set(0, 1, 0));
    a.subVectors(this.ankle, this.knee).normalize();
    aim(this.shin, a, b.set(0, 1, 0));
    // Frontal: la suela por delante y la punta arriba. Circular: empeine estirado hacia el rival.
    if (kick === KICKS.front) aim(this.foot, a.negate(), b.set(0, 1, 0.2));
    else {
      b.copy(a);
      aim(this.foot, a.set(-s, 0.35, -0.35), b);
    }
  }
}
