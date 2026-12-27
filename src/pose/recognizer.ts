import type { Calibration } from './calibration';
import { level, measure } from './calibration';
import { fuseArms } from './fuse';
import { LandmarkFilter } from './smoothing';
import {
  LM, clamp, lerp, neutralBody,
  type BodyState, type FormHint, type Hand, type Move, type PoseFrame, type PunchType,
} from './types';

type V3 = [number, number, number];
interface ArmSample { t: number; rel: V3; v: V3; speed: number; reach: number }

const MIN_VIS = 0.5;
/** Ningún golpe humano pasa de ~14 m/s: por encima es un salto del detector. */
const MAX_SPEED = 14;
/** Una sola cámara se queda corta con lo que va hacia ella: así un directo cuenta como un gancho igual de rápido. */
const DEPTH = 1.35;
const PUNCH_WINDOW_MS = 260;
const REFRACTORY_MS = 170;
/** Por debajo de esto (en brazos bajo el hombro) la mano está suelta, no en guardia. */
const REST_HEIGHT = -0.55;
/** Con la mano suelta más de esto, lo siguiente es volver a la guardia, no golpear. */
const REST_MS = 450;
/** Nadie suelta las dos manos a la vez: un 1-2 rápido ya va separado más de 150 ms. */
const BOTH_HANDS_MS = 140;
const BOTH_HANDS_RUNNING_MS = 220;
/** Un uppercut carga bajando un poco la mano, pero nunca desde el brazo colgando (-1). */
const UPPERCUT_BOTTOM = -0.78;
/** Una rodilla arriba con la espinilla colgando este rato ya no es el principio de una patada. */
const KNEE_HOLD_MS = 260;
/** Lo rápido que vuelve la otra mano, respecto al golpe, para tomarlo por el vaivén de correr. */
const SWING_RATIO = 0.6;

class Arm {
  history: ArmSample[] = [];
  strike: ArmSample[] | null = null;
  peak = 0;
  cooldownUntil = 0;
  /** Cuándo salió su último golpe. */
  lastAt = -1e9;
  armed = true;
  /** Hacia dónde fue el último golpe. */
  went: V3 = [0, 0, 0];
  /** El último rato con la mano suelta, abajo: desde cuándo y hasta cuándo. */
  lowFrom = -1e9;
  lowTo = -1e9;
  low = false;
  constructor(readonly hand: Hand) {}
  clear() {
    this.history = [];
    this.strike = null;
    this.armed = true;
  }
}

/** Una pierna en el aire: se espera al punto más alto para saber qué patada es. */
class Leg {
  last: { t: number; x: number; y: number; z: number } | null = null;
  armed = true;
  out = 0;
  peak = 0;
  high = 0;
  since = 0;
  constructor(readonly side: Hand) {}
  clear() {
    this.last = null;
    this.out = this.peak = this.high = this.since = 0;
  }
}

export interface RecognizerConfig {
  stance: 'orthodox' | 'southpaw';
  /** 0.6 (exigente) .. 1.6 (muy sensible) */
  sensitivity: number;
}

/**
 * Convierte poses en movimientos. No sabe nada de cámara, red ni juego:
 * entra un PoseFrame, sale un BodyState y una lista de Move.
 */
export class Recognizer {
  body: BodyState = neutralBody();
  world: Float32Array = new Float32Array(33 * 4);
  config: RecognizerConfig = { stance: 'orthodox', sensitivity: 1 };

  private worldFilter = new LandmarkFilter(1.5, 6, MIN_VIS);
  private imageFilter = new LandmarkFilter(2, 12, 0.3);
  /** La postura que se enseña: los brazos colocados con la imagen (ver `fuseArms`). */
  private shownFilter = new LandmarkFilter(1.5, 6, MIN_VIS);
  private arms = [new Arm('L'), new Arm('R')];
  private legs = [new Leg('L'), new Leg('R')];
  private out: Move[] = [];
  private lastT = 0;
  private dodgeDir: -1 | 0 | 1 = 0;
  private squat: { start: number; depth: number; hip: number; bend: number } | null = null;
  private kneeUp: Record<Hand, boolean> = { L: false, R: false };
  /** Cuándo subió una rodilla que aún no se ha contado (0: ninguna). */
  private kneeAt: Record<Hand, number> = { L: 0, R: 0 };
  private lastStep: Hand | null = null;
  private stepTimes: number[] = [];
  /** Lo que se separan las rodillas al alternar, con memoria corta. */
  private legAmp = 0;
  private legMid = 0;
  /**
   * El bote de la cadera al trotar: de frente las rodillas apenas se separan en la imagen, pero la
   * cadera sube y baja con cada pisada.
   */
  private hipMid = -1;
  private hipAmp = 0;
  private hipDown = false;
  private bounceTimes: number[] = [];
  private armsWereUp = false;
  /** Un salto cuenta una vez; hay que bajar las manos para el siguiente. */
  private jackReady = true;
  /** Última vez que las dos manos estaban juntas y recogidas: el principio de la onda. */
  private gatheredAt = -1e9;
  /** Lo adelantadas que estaban las manos al cargar la onda. */
  private gatherFront = 0;
  private waveUntil = 0;
  /** Última lectura con la guardia puesta. */
  private guardAt = -1e9;
  /** Tras correr los brazos siguen balanceándose un rato: hasta entonces se exige como corriendo. */
  private runHold = -1e9;
  private hintAt: Partial<Record<FormHint, number>> = {};

  constructor(public cal: Calibration) {}

  reset(cal = this.cal) {
    this.cal = cal;
    this.body = neutralBody();
    this.worldFilter.reset();
    this.imageFilter.reset();
    this.shownFilter.reset();
    this.arms.forEach((a) => {
      a.clear();
      a.lowFrom = a.lowTo = -1e9;
      a.low = false;
    });
    this.legs.forEach((l) => l.clear());
    this.squat = null;
    this.kneeAt = { L: 0, R: 0 };
    this.dodgeDir = 0;
    this.stepTimes = [];
    this.bounceTimes = [];
    this.hipMid = -1;
    this.hipAmp = this.legAmp = this.legMid = 0;
  }

  update(raw: PoseFrame): Move[] {
    this.out = [];
    const dt = (raw.t - this.lastT) / 1000;
    if (dt <= 0) return this.out;
    if (dt > 0.3) {
      this.arms.forEach((a) => a.clear());
      this.legs.forEach((l) => l.clear());
    }
    this.lastT = raw.t;
    const flat = level(raw, this.cal.roll, this.cal.pitch);
    const f: PoseFrame = {
      ...raw,
      world: this.worldFilter.apply(flat.world, raw.t),
      image: this.imageFilter.apply(flat.image, raw.t),
    };
    this.world = this.shownFilter.apply(level({ ...raw, world: fuseArms(raw.world, raw.image, raw.aspect) }, this.cal.roll, this.cal.pitch).world, raw.t);
    const core = [LM.shoulderL, LM.shoulderR, LM.hipL, LM.hipR];
    if (core.some((i) => raw.world[i * 4 + 3] < MIN_VIS)) return this.out;

    this.updateBody(f, Math.min(dt, 0.1));
    if (this.cal.legs) {
      this.updateLegs(f);
      this.updateKicks(f);
    }
    this.updateHands(f);
    for (const arm of this.arms) this.updateArm(arm, f);
    return this.out;
  }

  private p(f: PoseFrame, i: number): V3 {
    return [f.world[i * 4], f.world[i * 4 + 1], f.world[i * 4 + 2]];
  }

  private hint(h: FormHint, t: number) {
    if (t - (this.hintAt[h] ?? -1e9) < 5000) return;
    this.hintAt[h] = t;
    this.out.push({ k: 'form', hint: h });
  }

  private updateBody(f: PoseFrame, dt: number) {
    const { cal, body } = this;
    const m = measure(f);
    const k = 1 - Math.exp(-dt / 0.025);
    const xTarget = clamp(((cal.centerX - m.centerX) * cal.metersPerUnit) / 0.45, -2, 2);
    const drop = (m.shoulderY - cal.shoulderY) * cal.metersPerUnit;
    const hipDrop = (m.hipY - cal.hipY) * cal.metersPerUnit;
    body.x = lerp(body.x, xTarget, k);
    body.lean = lerp(body.lean, clamp(-(m.leanBase - cal.leanBase) / cal.torso, -1, 1), k);
    body.crouch = lerp(body.crouch, clamp(drop / 0.34, 0, 1.3), k);

    const sl = this.p(f, LM.shoulderL);
    const sr = this.p(f, LM.shoulderR);
    body.twist = lerp(body.twist, clamp(Math.atan2(sl[2] - sr[2], Math.max(0.05, sl[0] - sr[0])), -1.2, 1.2), k);

    // El jugador deriva poco a poco por el salón: recentra solo cuando está en reposo.
    if (Math.abs(body.x) < 0.35 && body.crouch < 0.15 && Math.abs(body.lean) < 0.12) {
      const a = dt / 9;
      cal.centerX = lerp(cal.centerX, m.centerX, a);
      cal.shoulderY = lerp(cal.shoulderY, m.shoulderY, a);
      cal.hipY = lerp(cal.hipY, m.hipY, a);
    }

    const d = body.x * 0.6 + body.lean * 1.3;
    if (this.dodgeDir === 0 && Math.abs(d) > 0.42) {
      this.dodgeDir = d > 0 ? 1 : -1;
      this.out.push({ k: 'dodge', dir: this.dodgeDir });
    } else if (this.dodgeDir !== 0 && d * this.dodgeDir < 0.2) {
      this.dodgeDir = 0;
    }

    const shoulders = (sl[2] + sr[2]) / 2;
    const bend = Math.abs(shoulders) / cal.torso;
    if (!this.squat && body.crouch > 0.55) this.squat = { start: f.t, depth: 0, hip: 0, bend: 0 };
    if (this.squat) {
      const s = this.squat;
      s.depth = Math.max(s.depth, body.crouch);
      s.hip = Math.max(s.hip, hipDrop);
      s.bend = Math.max(s.bend, bend);
      if (body.crouch < 0.28) {
        const long = f.t - s.start > 300;
        // Bajar solo la espalda sirve para esquivar, pero no cuenta como sentadilla.
        if (long && cal.legs && s.hip < 0.15) this.hint(s.bend > 0.55 ? 'squat-bend' : 'squat-shallow', f.t);
        else if (long) this.out.push({ k: 'squat', depth: clamp(s.depth) });
        this.squat = null;
      }
    }
  }

  private updateLegs(f: PoseFrame) {
    const { cal, body } = this;
    // Las rodillas se leen en la imagen: al trotar en el sitio apenas suben y la profundidad del
    // modelo las mueve más que el propio paso. Basta con que se vean a medias (los pies suelen
    // quedar fuera del encuadre).
    const y = (i: number) => f.image[i * 4 + 1] * cal.metersPerUnit;
    if ([LM.hipL, LM.hipR].every((i) => f.image[i * 4 + 3] > 0.3)) {
      // Cada pisada hunde la cadera unos centímetros. Se mide contra su altura media reciente, así
      // que acercarse, alejarse o agacharse despacio no cuenta.
      const hipY = (y(LM.hipL) + y(LM.hipR)) / 2;
      if (this.hipMid < 0) this.hipMid = hipY;
      this.hipMid = lerp(this.hipMid, hipY, 0.06);
      const dev = hipY - this.hipMid;
      this.hipAmp = Math.max(Math.abs(dev), this.hipAmp * 0.97);
      const hb = Math.max(0.03, this.hipAmp * 0.4);
      if (!this.hipDown && dev > hb) {
        this.hipDown = true;
        if (f.t - (this.bounceTimes[this.bounceTimes.length - 1] ?? -1e9) > 150) {
          this.bounceTimes.push(f.t);
          if (this.bounceTimes.length > 5) this.bounceTimes.shift();
        }
      } else if (this.hipDown && dev < -hb * 0.5) this.hipDown = false;
    }
    const seen = [LM.kneeL, LM.kneeR, LM.hipL, LM.hipR].every((i) => f.image[i * 4 + 3] > 0.3);
    if (seen) {
      const lift = (hip: number, knee: number) => clamp(1 - (y(knee) - y(hip)) / cal.thigh, 0, 2);
      const l = lift(LM.hipL, LM.kneeL);
      const r = lift(LM.hipR, LM.kneeR);
      // Sin el desnivel de fondo: una rodilla puede leerse siempre un poco más alta que la otra.
      this.legMid = lerp(this.legMid, l - r, 0.03);
      const d = l - r - this.legMid;
      // Umbral que se adapta a lo que sube cada uno: trotar suave alterna ±0,1, una zancada ±0,5.
      this.legAmp = Math.max(Math.abs(d), this.legAmp * 0.97);
      const h = Math.max(0.05, this.legAmp * 0.35);
      const lead: Hand | null = d > h ? 'L' : d < -h ? 'R' : null;
      const quick = f.t - (this.stepTimes[this.stepTimes.length - 1] ?? -1e9) < 110;
      if (lead && lead !== this.lastStep && !quick) {
        this.lastStep = lead;
        this.stepTimes.push(f.t);
        if (this.stepTimes.length > 5) this.stepTimes.shift();
        this.out.push({ k: 'step', side: lead });
      }
      // Toda patada empieza subiendo la rodilla: la rodilla cuenta cuando baja sin haber estirado la
      // pierna, o cuando lleva un momento arriba con la espinilla colgando.
      for (const [side, own, other] of [['L', l, r], ['R', r, l]] as [Hand, number, number][]) {
        const o = side === 'L' ? 0 : 1;
        if (!this.kneeUp[side] && own > 0.6 && other < 0.4) {
          this.kneeUp[side] = true;
          this.kneeAt[side] = f.t;
        } else if (own < 0.35) this.kneeUp[side] = false;
        const at = this.kneeAt[side];
        if (!at) continue;
        const ankle = LM.ankleL + o;
        const hang = (y(ankle) - y(LM.kneeL + o)) / cal.thigh;
        const kicked = !this.legs[o].armed || (f.image[ankle * 4 + 3] > 0.2 && hang < 0.5);
        if (kicked) this.kneeAt[side] = 0;
        else if (f.t - at >= KNEE_HOLD_MS || own < 0.45) {
          this.kneeAt[side] = 0;
          this.out.push({ k: 'knee', side });
        }
      }
    }
    const rate = (times: number[]) => {
      const last = times[times.length - 1] ?? -1e9;
      if (f.t - last > 1000) {
        times.length = 0;
        return 0;
      }
      if (times.length < 3) return 0;
      const mean = (last - times[0]) / (times.length - 1);
      return clamp(1000 / Math.max(mean, f.t - last), 0, 6);
    };
    const steps = rate(this.stepTimes);
    if (!this.stepTimes.length) this.lastStep = null;
    body.cadence = Math.max(steps, rate(this.bounceTimes));
    const target = body.cadence < 0.9 ? 0 : clamp(0.25 + (body.cadence - 0.9) * 0.36, 0, 1);
    body.run = lerp(body.run, target, 0.12);
    if (body.run < 0.02) body.run = 0;
  }

  /**
   * Patada: un pie sube mucho más que el otro con la rodilla estirada. Al levantar solo la rodilla la
   * espinilla cuelga, y al correr el pie se va hacia atrás: ninguna de las dos cuenta. Se apoya en la
   * altura y el movimiento lateral, que una sola cámara mide mejor que la profundidad.
   */
  private updateKicks(f: PoseFrame) {
    const length = this.cal.thigh * 2;
    // La altura sale de la imagen, que la mide mejor que la profundidad estimada del modelo.
    const y = (i: number) => f.image[i * 4 + 1] * this.cal.metersPerUnit;
    const raise = (o: number) => 1 - (y(LM.ankleL + o) - y(LM.hipL + o)) / length;
    const running = this.body.run > 0.3;
    for (const leg of this.legs) {
      const o = leg.side === 'L' ? 0 : 1;
      const joints = [LM.hipL + o, LM.kneeL + o, LM.ankleL + o];
      // El pie suele asomar con poca confianza: al patear entra en el encuadre desde abajo.
      if (joints.some((i, n) => f.image[i * 4 + 3] < (n === 2 ? 0.2 : 0.4))) {
        leg.clear();
        continue;
      }
      const [hip, , ankle] = joints.map((i) => this.p(f, i));
      const up = raise(o);
      const { last } = leg;
      const here = { t: f.t, x: ankle[0] - hip[0], y: ankle[1] - hip[1], z: ankle[2] - hip[2] };
      leg.last = here;
      if (up < 0.2) {
        leg.out = leg.peak = leg.high = leg.since = 0;
        leg.armed = true;
        continue;
      }
      if (last) {
        const v = Math.hypot(here.x - last.x, here.y - last.y, here.z - last.z) / ((f.t - last.t) / 1000);
        if (v < MAX_SPEED * 1.3) leg.peak = Math.max(leg.peak, v);
      }
      // Hacia fuera: a la izquierda del cuerpo con la pierna izquierda, y al revés.
      leg.out = Math.max(leg.out, (leg.side === 'L' ? here.x : -here.x) / length);
      if (!leg.armed) continue;
      const other = f.image[(LM.ankleL + 1 - o) * 4 + 3] > 0.2 ? raise(1 - o) : 0;
      const hanging = (y(LM.ankleL + o) - y(LM.kneeL + o)) / this.cal.thigh;
      const behind = here.z / length > 0.12;
      const need = (running ? 0.62 : 0.5) / Math.sqrt(this.config.sensitivity);
      const kicking = up > need && up - other > 0.35 && (hanging < 0.85 || up > 0.75) && !behind && leg.peak > 2 / this.config.sensitivity;
      if (!kicking) continue;
      leg.since ||= f.t;
      const rising = up > leg.high + 0.02;
      leg.high = Math.max(leg.high, up);
      if (rising && f.t - leg.since < 130) continue;
      leg.armed = false;
      this.out.push({
        k: 'kick', side: leg.side, type: leg.out > 0.36 ? 'round' : 'front', speed: leg.peak,
        power: clamp((leg.peak - 1.5) / 7 + (leg.high - 0.5) * 0.5, 0.2, 1),
      });
    }
  }

  /** Si los pies se mueven: un paso o un bote de cadera hace poco. */
  private stepping(t: number) {
    const last = Math.max(this.stepTimes[this.stepTimes.length - 1] ?? -1e9, this.bounceTimes[this.bounceTimes.length - 1] ?? -1e9);
    return t - last < 700;
  }

  private elbowAngle(f: PoseFrame, hand: Hand) {
    const o = hand === 'L' ? 0 : 1;
    const s = this.p(f, LM.shoulderL + o);
    const e = this.p(f, LM.elbowL + o);
    const w = this.p(f, LM.wristL + o);
    const a = [s[0] - e[0], s[1] - e[1], s[2] - e[2]];
    const b = [w[0] - e[0], w[1] - e[1], w[2] - e[2]];
    const c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b) || 1);
    return (Math.acos(clamp(c, -1, 1)) * 180) / Math.PI;
  }

  private updateHands(f: PoseFrame) {
    const { body } = this;
    const nose = this.p(f, LM.nose);
    const wl = this.p(f, LM.wristL);
    const wr = this.p(f, LM.wristR);
    const sy = (f.world[LM.shoulderL * 4 + 1] + f.world[LM.shoulderR * 4 + 1]) / 2;
    const seen = f.world[LM.wristL * 4 + 3] > MIN_VIS && f.world[LM.wristR * 4 + 3] > MIN_VIS;
    if (!seen) {
      // Los guantes delante de la cara se tapan entre sí: no verlos un momento no es bajar la guardia.
      if (f.t - this.guardAt > 600) body.guard = 'none';
      body.armsUp = 0;
      return;
    }
    const up = wl[1] < nose[1] - 0.12 && wr[1] < nose[1] - 0.12;
    body.armsUp = up ? 1 : 0;
    if (up && !this.armsWereUp) this.out.push({ k: 'armsUp' });
    this.armsWereUp = up;

    this.updateSpecial(f, up, sy);
    // Cuesta poco ponerla y menos aún mantenerla: con ella puesta se perdona más.
    const on = body.guard !== 'none';
    const widest = Math.max(this.elbowAngle(f, 'L'), this.elbowAngle(f, 'R'));
    const bent = (g: BodyState['guard']) => widest < (body.guard === g ? 132 : 115);
    const near = (w: V3) => Math.abs(w[0] - nose[0]) < (on ? 0.4 : 0.33);
    const high = (w: V3) => w[1] < sy + (body.guard === 'high' ? 0.11 : 0.07) && w[1] > nose[1] - 0.24;
    const low = (w: V3) => !high(w) && w[1] >= sy + 0.06 && w[1] < -0.02;
    if (bent('high') && !up && high(wl) && high(wr) && near(wl) && near(wr)) body.guard = 'high';
    else if (bent('low') && low(wl) && low(wr) && near(wl) && near(wr)) body.guard = 'low';
    else if (up || widest > 140 || f.t - this.guardAt > 220) body.guard = 'none';
    else return;
    if (body.guard !== 'none') this.guardAt = f.t;
  }

  /** Distancia entre las muñecas. */
  private handGap(f: PoseFrame) {
    const [a, b] = [this.p(f, LM.wristL), this.p(f, LM.wristR)];
    return Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] - b[2]) * 0.6);
  }

  private updateSpecial(f: PoseFrame, up: boolean, sy: number) {
    const wl = this.p(f, LM.wristL);
    const wr = this.p(f, LM.wristR);
    const feet = [LM.ankleL, LM.ankleR];
    const seen = this.cal.legs && feet.every((i) => f.world[i * 4 + 3] > 0.4);
    // Sin piernas a la vista basta con los brazos: el salto se da por bueno.
    const apart = !seen || Math.abs(f.world[feet[0] * 4] - f.world[feet[1] * 4]) > 0.46;
    if (up && apart && this.jackReady) {
      this.jackReady = false;
      this.out.push({ k: 'jack' });
    } else if (Math.min(wl[1], wr[1]) > this.p(f, LM.nose)[1] + 0.06) this.jackReady = true; // vale con volver a la guardia

    // Onda Khame: las manos juntas se cargan (en el pecho o a un lado de la cadera) y luego salen juntas al frente.
    const [el, er] = [this.elbowAngle(f, 'L'), this.elbowAngle(f, 'R')];
    if (this.handGap(f) > 0.27) return;
    const [sl, sr] = [this.p(f, LM.shoulderL), this.p(f, LM.shoulderR)];
    const front = (wl[2] + wr[2]) / 2 - (sl[2] + sr[2]) / 2;
    const chest = (w: V3) => w[1] > sy - 0.25 && w[1] < sy + 0.32;
    const hip = (w: V3) => w[1] >= sy + 0.2 && w[1] < 0.3;
    if ((hip(wl) && hip(wr)) || (chest(wl) && chest(wr) && el < 118 && er < 118)) {
      // Mientras se carga se guarda dónde están: lo que cuenta luego es cuánto avanzan, porque el fondo la cámara lo mide corto.
      this.gatheredAt = f.t;
      this.gatherFront = front;
      return;
    }
    // Estirar los codos o adelantar las manos: de frente a la cámara lo segundo es lo único que se ve.
    const out = (el > 135 && er > 135) || front - this.gatherFront < -0.16;
    if (chest(wl) && chest(wr) && out && f.t - this.gatheredAt < 900 && f.t > this.waveUntil) {
      this.waveUntil = f.t + 900;
      this.gatheredAt = -1e9;
      this.out.push({ k: 'wave', power: clamp((Math.max(this.arms[0].peak, this.arms[1].peak) - 1) / 5, 0.4, 1) });
    }
  }

  private updateArm(arm: Arm, f: PoseFrame) {
    const o = arm.hand === 'L' ? 0 : 1;
    const [si, ei, wi] = [LM.shoulderL + o, LM.elbowL + o, LM.wristL + o];
    if (f.world[wi * 4 + 3] < MIN_VIS || f.world[ei * 4 + 3] < 0.4) {
      arm.clear();
      return;
    }
    const s = this.p(f, si);
    const w = this.p(f, wi);
    const rel: V3 = [w[0] - s[0], w[1] - s[1], w[2] - s[2]];
    const prev = arm.history[arm.history.length - 1];
    // Con cámaras a 60 fps se deriva sobre dos muestras para no amplificar ruido.
    const ref = [...arm.history].reverse().find((h) => f.t - h.t >= 28) ?? prev;
    const v: V3 = [0, 0, 0];
    if (ref) {
      const dt = (f.t - ref.t) / 1000;
      for (let i = 0; i < 3; i++) v[i] = (rel[i] - ref.rel[i]) / dt;
    }
    const sample: ArmSample = {
      t: f.t, rel, v, speed: Math.hypot(v[0], v[1], v[2] * DEPTH), reach: Math.hypot(...rel) / this.cal.armLength,
    };
    if (sample.speed > MAX_SPEED) {
      arm.clear();
      return;
    }
    arm.history.push(sample);
    while (arm.history.length && f.t - arm.history[0].t > 400) arm.history.shift();
    if (-rel[1] / this.cal.armLength < REST_HEIGHT) {
      if (!arm.low) arm.lowFrom = f.t;
      arm.low = true;
      arm.lowTo = f.t;
    } else arm.low = false;

    if (this.body.run > 0.3) this.runHold = f.t + 700;
    const running = f.t < this.runHold;
    const threshold = (running ? 2.1 : 1.15) / this.config.sensitivity;
    // Listo otra vez si se para o si ya recoge: repitiendo mano deprisa, entre dos lecturas no se le ve parado.
    const back = v[0] * arm.went[0] + v[1] * arm.went[1] + v[2] * arm.went[2] < -0.5 * Math.hypot(...v) * Math.hypot(...arm.went);
    if (!arm.armed && (sample.speed < threshold * 0.6 || (back && !running))) arm.armed = true;

    if (!arm.strike) {
      if (sample.speed > threshold && f.t > arm.cooldownUntil && arm.armed) {
        arm.strike = [sample];
        arm.peak = sample.speed;
      }
      // Si entre dos lecturas el brazo ya se ha estirado, no se espera a la siguiente.
      if (!arm.strike || !prev || f.t - prev.t < 40 || sample.reach - prev.reach < 0.2 || -v[2] < sample.speed * 0.85) return;
    } else arm.strike.push(sample);
    arm.peak = Math.max(arm.peak, sample.speed);
    const start = arm.strike[0].t;
    const extended = sample.reach > 0.9 && (arm.strike.length >= 3 || f.t - start >= 60);
    if (sample.speed > arm.peak * 0.7 && f.t - start < PUNCH_WINDOW_MS && !extended) return;

    const strike = arm.strike;
    arm.strike = null;
    const kind = this.classify(arm, strike, f, running);
    if (!kind) return; // amago, recogida o subida de guardia: el brazo sigue listo
    const other = this.arms[arm.hand === 'L' ? 1 : 0];
    // Dos golpes en el mismo instante no los da nadie: es el cuerpo entero moviéndose. Vale el primero.
    if (f.t - other.lastAt < (running ? BOTH_HANDS_RUNNING_MS : BOTH_HANDS_MS)) {
      arm.armed = false;
      arm.cooldownUntil = f.t + REFRACTORY_MS;
      return;
    }
    arm.lastAt = f.t;
    arm.armed = false;
    arm.went = [0, 1, 2].map((i) => strike.reduce((s, x) => s + x.v[i], 0)) as V3;
    arm.cooldownUntil = f.t + REFRACTORY_MS;
    const end = strike.reduce((a, b) => (b.reach > a.reach ? b : a));
    const { reach } = end;
    this.out.push({
      k: 'punch', hand: arm.hand, type: kind,
      speed: arm.peak, reach: clamp(reach, 0, 1.2), up: clamp(-end.rel[1] / this.cal.armLength, -1, 1),
      power: clamp(((arm.peak - 1.2) / 5) * 0.8 + clamp(reach) * 0.2, 0.1, 1),
    });
    if ((kind === 'jab' || kind === 'cross') && reach < 0.72) this.hint('short-punch', f.t);
    const otherWrist = this.p(f, arm.hand === 'L' ? LM.wristR : LM.wristL);
    if (!running && otherWrist[1] > -0.05) this.hint('guard-drop', f.t);
  }

  private classify(arm: Arm, strike: ArmSample[], f: PoseFrame, running: boolean): PunchType | null {
    // Dirección media de la parte rápida del gesto.
    const d: V3 = [0, 0, 0];
    for (const s of strike) if (s.speed > arm.peak * 0.6) for (let i = 0; i < 3; i++) d[i] += s.v[i];
    const n = Math.hypot(...d) || 1;
    const across = (arm.hand === 'L' ? -d[0] : d[0]) / n;
    const up = -d[1] / n;
    const forward = -d[2] / n;

    // La postura de antes de salir. Con pocas lecturas por segundo la anterior ya queda lejos en el tiempo, pero es la que vale.
    const at = arm.history.indexOf(strike[0]);
    const before = arm.history.slice(0, Math.max(1, at)).reverse().find((h) => h.t <= strike[0].t - 45) ?? arm.history[0];
    const end = strike.reduce((a, b) => (b.reach > a.reach ? b : a));
    // Lo más lejos que ha llegado la mano: en un gancho o un uppercut no es donde más estirado está el brazo.
    const travel = Math.max(...strike.map((x) => Math.hypot(x.rel[0] - before.rel[0], x.rel[1] - before.rel[1], (x.rel[2] - before.rel[2]) * DEPTH)));
    const growth = end.reach - before.reach;
    // Al correr los brazos se balancean: ahí se pide más.
    if (travel < (running ? 0.2 : 0.11)) return null;
    if (forward < -0.35 || up < -0.6 || across < -0.6) return null;
    // Un golpe acaba a la altura de la cara o del pecho. Con la mano por debajo es el brazo suelto balanceándose.
    const top = Math.max(...strike.map((x) => -x.rel[1])) / this.cal.armLength;
    const last = -strike[strike.length - 1].rel[1] / this.cal.armLength;
    if (top < (running ? -0.25 : -0.4) || last < -0.45) return null;
    // Con la mano suelta un rato, subirla es volver a la guardia: solo vale si de verdad llega arriba y sale al frente.
    const fromRest = arm.lowTo - arm.lowFrom > REST_MS && strike[0].t - arm.lowTo < 400;
    if (fromRest && (top < -0.15 || forward < 0.5)) return null;
    // Donde más se estira el brazo es donde pega: un directo o un gancho no acaban a la altura de la cadera.
    const endUp = -end.rel[1] / this.cal.armLength;

    const other = this.arms[arm.hand === 'L' ? 1 : 0];
    // Si suben las dos manos a la vez es guardia o brazos arriba, aunque una vaya algo retrasada.
    const mateUp = Math.max(0, ...other.history.filter((h) => h.t >= strike[0].t - 80).map((h) => -h.v[1]));
    if (up > 0.45 && mateUp > 0.4 * arm.peak * up) return null;

    // Las dos manos juntas y a la vez hacia delante son la onda, no dos puñetazos.
    const mate = other.history[other.history.length - 1];
    const mateOut = Math.max(0, ...other.history.filter((h) => h.t >= strike[0].t - 60).map((h) => -h.v[2]));
    if (mate && f.t - mate.t < 80 && mateOut > 0.5 * arm.peak * Math.max(0.3, forward) && this.handGap(f) < 0.3) return null;
    // Con los pies en marcha, una mano que va al frente mientras la otra vuelve igual de rápido es el
    // vaivén de los brazos al trotar, aunque el trote aún no se haya notado del todo.
    if (this.stepping(f.t) && forward > 0.4) {
      const mateBack = Math.max(0, ...other.history.filter((h) => h.t >= strike[0].t - 40).map((h) => h.v[2] * DEPTH));
      if (mateBack > SWING_RATIO * arm.peak * forward) return null;
    }

    const elbow = this.elbowAngle(f, arm.hand);
    if (up > 0.6 && up > forward && elbow < 145) {
      // Acaba a la altura de la barbilla y sale con fuerza: subir el brazo sin más no lo es.
      if (top < -0.2 || last < -0.3) return null;
      // Y sale de la guardia, con el codo doblado: si arranca con el brazo colgando es recoger la mano.
      const bottom = Math.min(-before.rel[1], ...strike.map((x) => -x.rel[1])) / this.cal.armLength;
      if (bottom < UPPERCUT_BOTTOM) return null;
      return arm.peak < (running ? 3 : 2.2) / this.config.sensitivity ? null : 'uppercut';
    }
    if (endUp < (running ? -0.35 : -0.5)) return null;
    if (across > 0.5 && across > forward * 0.8 && elbow < 155 && forward > -0.3) return 'hook';
    if ((forward > 0.5 || growth > (running ? 0.18 : 0.14)) && growth > 0.05) {
      return (arm.hand === 'L') === (this.config.stance === 'orthodox') ? 'jab' : 'cross';
    }
    return null;
  }
}
