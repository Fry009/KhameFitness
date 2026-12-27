// Cada movimiento sale una vez y los puñetazos nunca salen solos: brazos al correr, recoger o
// volver a la guardia con una mano, la otra mano moviéndose, piernas medio fuera del encuadre.
import { describe, expect, it } from 'vitest';
import { Calibrator, type Calibration } from '../src/pose/calibration';
import { Recognizer } from '../src/pose/recognizer';
import { BodyAnimator } from '../src/pose/simulator';
import { projectToImage, synthPose, type SynthState } from '../src/pose/synth';
import { LM, type Hand, type Move, type PoseFrame, type PunchType } from '../src/pose/types';

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

/** Puntos de un brazo: codo, muñeca y nudillos. */
const ARM: Record<Hand, number[]> = {
  L: [LM.elbowL, LM.wristL, 17, 19, 21],
  R: [LM.elbowR, LM.wristR, 18, 20, 22],
};
const ease = (t: number) => t * t * (3 - 2 * t);

/** Animador que exagera el balanceo de los brazos al correr, como quien bombea los puños. */
class Pumping extends BodyAnimator {
  constructor(private gain = 3) {
    super();
  }
  override update(dt: number) {
    super.update(dt);
    this.state.swing *= this.gain;
    return synthPose(this.state, this.world);
  }
}

/** Una sola mano va de una guardia a otra (las demás piezas no se tocan). */
interface OneArm { hand: Hand; from: SynthState['guard']; to: SynthState['guard']; start: number; seconds: number }

class Rig {
  t = 1000;
  rec!: Recognizer;
  moves: Move[] = [];
  oneArm: OneArm | null = null;
  /** Retoca cada fotograma antes de dárselo al reconocedor. */
  tweak: ((f: PoseFrame) => void) | null = null;
  private rand: () => number;
  constructor(public anim: BodyAnimator = new BodyAnimator(), private fps = 30, seed = 1, private noise = 0.006) {
    this.rand = rng(seed);
    const cal = new Calibrator();
    let result: Calibration | undefined;
    for (let i = 0; i < 120 && !result; i++) result = cal.update(this.frame()).result;
    if (!result) throw new Error('no calibra');
    this.rec = new Recognizer(result);
  }
  gauss = () => (this.rand() + this.rand() + this.rand() + this.rand() - 2) * 1.2;
  frame(): PoseFrame {
    const dt = 1 / this.fps;
    for (let i = 0; i < 4; i++) this.anim.update(dt / 4);
    this.t += dt * 1000;
    const world = this.anim.world.slice();
    const a = this.oneArm;
    if (a) {
      // Las dos posturas del brazo, mezcladas con la misma curva que usa el animador.
      const p = ease(Math.min(1, Math.max(0, (this.t - a.start) / (a.seconds * 1000))));
      const from = synthPose({ ...this.anim.state, guard: a.from, punchL: null, punchR: null });
      const to = synthPose({ ...this.anim.state, guard: a.to, punchL: null, punchR: null });
      for (const i of ARM[a.hand]) for (let c = 0; c < 3; c++) world[i * 4 + c] = from[i * 4 + c] + (to[i * 4 + c] - from[i * 4 + c]) * p;
    }
    const image = projectToImage(world, this.anim.state, 4 / 3);
    for (let i = 0; i < 33; i++) {
      for (let c = 0; c < 3; c++) world[i * 4 + c] += this.gauss() * this.noise * (c === 2 ? 2 : 1);
      image[i * 4] += this.gauss() * 0.0015;
      image[i * 4 + 1] += this.gauss() * 0.0015;
    }
    const f = { t: this.t, world, image, aspect: 4 / 3 };
    this.tweak?.(f);
    return f;
  }
  run(seconds: number) {
    const from = this.moves.length;
    for (let i = 0; i < seconds * this.fps; i++) this.moves.push(...this.rec.update(this.frame()));
    return this.moves.slice(from);
  }
  /** Mueve una sola mano de una guardia a otra en `seconds`. */
  moveArm(hand: Hand, from: SynthState['guard'], to: SynthState['guard'], seconds = 0.3) {
    this.oneArm = { hand, from, to, start: this.t, seconds };
  }
}

const punches = (m: Move[]) => m.filter((x) => x.k === 'punch');
const kinds = (m: Move[], k: Move['k']) => m.filter((x) => x.k === k).length;

describe('cada movimiento, una vez', () => {
  it.each([20, 30])('una clase completa a %i fps sale tal cual', (fps) => {
    let exact = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const rig = new Rig(new BodyAnimator(), fps, seed);
      rig.run(0.5);
      const got: string[] = [];
      const log = (m: Move[]) => {
        for (const x of m) {
          if (x.k === 'punch') got.push(x.hand + x.type);
          else if (x.k === 'kick') got.push('kick' + x.side + x.type);
          else if (x.k === 'knee') got.push('knee' + x.side);
          else if (x.k === 'dodge') got.push('dodge' + x.dir);
          else if (x.k === 'squat' || x.k === 'armsUp') got.push(x.k);
        }
      };
      const seq: [Hand, PunchType][] = [['L', 'jab'], ['R', 'cross'], ['L', 'hook'], ['R', 'hook'], ['L', 'uppercut'], ['R', 'uppercut']];
      for (const [hand, type] of seq) {
        rig.anim.punch(hand, type);
        log(rig.run(0.8));
      }
      rig.anim.kick('L', 'front');
      log(rig.run(1.2));
      rig.anim.kick('R', 'round');
      log(rig.run(1.3));
      rig.anim.knee('L');
      log(rig.run(0.8));
      rig.anim.target.crouch = 1;
      log(rig.run(0.8));
      rig.anim.target.crouch = 0;
      log(rig.run(0.8));
      rig.anim.target.x = 0.45;
      log(rig.run(0.7));
      rig.anim.target.x = 0;
      log(rig.run(0.9));
      rig.anim.target.armsUp = 1;
      log(rig.run(0.7));
      rig.anim.target.armsUp = 0;
      log(rig.run(0.8));
      const want = ['Ljab', 'Rcross', 'Lhook', 'Rhook', 'Luppercut', 'Ruppercut', 'kickLfront', 'kickRround', 'kneeL', 'squat', 'dodge1', 'armsUp'];
      if (got.join() === want.join()) exact++;
      expect(got.filter((g) => !want.includes(g) && !g.startsWith('dodge'))).toEqual([]);
    }
    expect(exact).toBeGreaterThanOrEqual(5);
  });

  it('gancho y directo no se confunden, ni despacio ni en postura de boxeo', () => {
    for (const speed of [0.75, 1, 1.4]) {
      let ok = 0, n = 0;
      for (let seed = 1; seed <= 8; seed++) {
        const rig = new Rig(new BodyAnimator(), 30, seed);
        rig.anim.target.stance = 1;
        rig.run(0.6);
        for (const [hand, type] of [['R', 'cross'], ['R', 'hook'], ['L', 'jab'], ['L', 'hook']] as [Hand, PunchType][]) {
          rig.anim.punch(hand, type, speed);
          const p = punches(rig.run(0.9));
          n++;
          if (p.length === 1 && p[0].k === 'punch' && p[0].hand === hand && p[0].type === type) ok++;
        }
      }
      expect(ok / n).toBeGreaterThan(0.9);
    }
  });

  it.each([0.6, 1.6])('con sensibilidad %s cada golpe limpio sale una vez', (sensitivity) => {
    for (const [hand, type] of [['L', 'jab'], ['R', 'cross'], ['L', 'hook'], ['R', 'uppercut']] as [Hand, PunchType][]) {
      let ok = 0;
      for (let seed = 1; seed <= 8; seed++) {
        const rig = new Rig(new BodyAnimator(), 30, seed);
        rig.rec.config.sensitivity = sensitivity;
        rig.run(0.5);
        rig.anim.punch(hand, type);
        const p = punches(rig.run(0.9));
        if (p.length === 1 && p[0].k === 'punch' && p[0].hand === hand && p[0].type === type) ok++;
      }
      expect(ok, `${hand} ${type}`).toBeGreaterThanOrEqual(7);
    }
  });

  it('un 1-2 rápido son dos golpes', () => {
    let ok = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const rig = new Rig(new BodyAnimator(), 30, seed);
      rig.run(0.5);
      rig.anim.punch('L', 'jab');
      const p = punches(rig.run(0.2));
      rig.anim.punch('R', 'cross');
      p.push(...punches(rig.run(0.9)));
      if (p.map((x) => x.k === 'punch' && x.hand + x.type).join() === 'Ljab,Rcross') ok++;
    }
    expect(ok).toBeGreaterThanOrEqual(9);
  });
});

describe('ningún puñetazo solo', () => {
  it.each([20, 30])('corriendo con los brazos bombeando (%i fps), en guardia o con los brazos sueltos', (fps) => {
    for (const guard of ['high', 'low', 'none'] as const) {
      for (const run of [0.5, 1]) {
        const rig = new Rig(new Pumping(2), fps, 7);
        rig.anim.target.guard = guard;
        rig.run(0.5);
        rig.anim.target.run = run;
        rig.run(4);
        rig.anim.target.run = 0;
        rig.run(1.5);
        expect(punches(rig.moves), `${guard} ${run}`).toHaveLength(0);
      }
    }
  });

  it('con la sensibilidad al máximo tampoco', () => {
    const rig = new Rig(new Pumping(2.5), 30, 11);
    rig.rec.config.sensitivity = 1.6;
    rig.anim.target.run = 0.8;
    rig.run(4);
    rig.anim.target.run = 0;
    rig.run(1.5);
    expect(punches(rig.moves)).toHaveLength(0);
  });

  it.each(['L', 'R'] as Hand[])('bajar la mano %s a descansar y volverla a subir', (hand) => {
    for (const seconds of [0.2, 0.3, 0.5]) {
      for (let seed = 1; seed <= 4; seed++) {
        const rig = new Rig(new BodyAnimator(), 30, seed);
        rig.run(0.5);
        rig.moveArm(hand, 'high', 'none', seconds);
        rig.run(1.2);
        rig.moveArm(hand, 'none', 'high', seconds);
        rig.run(1);
        rig.moveArm(hand, 'high', 'low', seconds);
        rig.run(0.8);
        rig.moveArm(hand, 'low', 'high', seconds);
        rig.run(0.8);
        expect(punches(rig.moves), `${seconds}s semilla ${seed}`).toHaveLength(0);
      }
    }
  });

  it('volver a la guardia con las dos manos desde los brazos caídos', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const rig = new Rig(new BodyAnimator(), 30, seed);
      rig.anim.target.guard = 'none';
      rig.run(1.5);
      rig.anim.target.guard = 'high';
      rig.run(1);
      rig.anim.target.guard = 'none';
      rig.run(1);
      rig.anim.target.guard = 'low';
      rig.run(1);
      expect(punches(rig.moves)).toHaveLength(0);
    }
  });

  it('tras descansar, el primer golpe de verdad sí cuenta', () => {
    let ok = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const rig = new Rig(new BodyAnimator(), 30, seed);
      rig.anim.target.guard = 'none';
      rig.run(1.5);
      rig.anim.target.guard = 'high';
      rig.run(0.8);
      rig.anim.punch('R', 'uppercut');
      const p = punches(rig.run(0.9));
      if (p.length === 1 && p[0].k === 'punch' && p[0].type === 'uppercut') ok++;
    }
    expect(ok).toBeGreaterThanOrEqual(7);
  });

  it('una mano golpea y la otra no se dispara', () => {
    let extra = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const rig = new Rig(new BodyAnimator(), 30, seed);
      rig.run(0.5);
      for (const type of ['jab', 'hook', 'uppercut'] as PunchType[]) {
        rig.anim.punch('L', type, 1.3);
        extra += punches(rig.run(0.8)).filter((p) => p.k === 'punch' && p.hand === 'R').length;
      }
    }
    expect(extra).toBe(0);
  });
});

describe('piernas medio vistas', () => {
  it.each([['L', 'front'], ['R', 'round']] as const)('la patada %s %s sale aunque el pie apenas se vea', (side, type) => {
    let ok = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const rig = new Rig(new BodyAnimator(), 30, seed);
      rig.run(0.5);
      rig.tweak = (f) => {
        for (const i of [LM.ankleL, LM.ankleR, LM.heelL, LM.heelR, LM.footL, LM.footR]) {
          f.image[i * 4 + 3] = 0.25;
          f.world[i * 4 + 3] = 0.3;
        }
        for (const i of [LM.kneeL, LM.kneeR]) f.image[i * 4 + 3] = 0.45;
      };
      rig.anim.kick(side, type);
      const k = rig.run(1.3).filter((m) => m.k === 'kick');
      if (k.length === 1 && k[0].k === 'kick' && k[0].side === side && k[0].type === type) ok++;
      expect(punches(rig.moves)).toHaveLength(0);
    }
    expect(ok).toBeGreaterThanOrEqual(7);
  });

  it('sentadillas, rodillas y carrera siguen contando', () => {
    const rig = new Rig(new BodyAnimator(), 30, 2);
    rig.run(0.5);
    for (let i = 0; i < 2; i++) {
      rig.anim.target.crouch = 1;
      rig.run(0.8);
      rig.anim.target.crouch = 0;
      rig.run(0.8);
    }
    rig.anim.knee('R');
    rig.run(0.7);
    rig.anim.target.run = 0.7;
    rig.run(3);
    expect(kinds(rig.moves, 'squat')).toBe(2);
    expect(kinds(rig.moves, 'knee')).toBeGreaterThanOrEqual(1);
    expect(kinds(rig.moves, 'step')).toBeGreaterThan(4);
    expect(rig.rec.body.run).toBeGreaterThan(0.3);
    expect(punches(rig.moves)).toHaveLength(0);
  });
});
