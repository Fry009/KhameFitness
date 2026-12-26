import { describe, expect, it } from 'vitest';
import { Calibrator, level, type Calibration } from '../src/pose/calibration';
import { Recognizer } from '../src/pose/recognizer';
import { BodyAnimator } from '../src/pose/simulator';
import { projectToImage } from '../src/pose/synth';
import type { Hand, Move, PoseFrame, PunchType } from '../src/pose/types';

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

/** Jugador simulado visto por una cámara con ruido, a los fps indicados. */
class Rig {
  anim = new BodyAnimator();
  t = 1000;
  rec!: Recognizer;
  moves: Move[] = [];
  private rand: () => number;
  constructor(private fps = 30, private noise = 0.008, seed = 1, private aspect = 4 / 3, private tilt = [0, 0]) {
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
    const image = projectToImage(world, this.anim.state, this.aspect);
    for (let i = 0; i < 33; i++) {
      for (let c = 0; c < 3; c++) world[i * 4 + c] += this.gauss() * this.noise * (c === 2 ? 2 : 1);
      image[i * 4] += this.gauss() * 0.0015;
      image[i * 4 + 1] += this.gauss() * 0.0015;
    }
    return level({ t: this.t, world, image, aspect: this.aspect }, this.tilt[0], this.tilt[1]);
  }
  run(seconds: number, each?: () => void) {
    const from = this.moves.length;
    for (let i = 0; i < seconds * this.fps; i++) {
      this.moves.push(...this.rec.update(this.frame()));
      each?.();
    }
    return this.moves.slice(from);
  }
  punches = (m = this.moves) => m.filter((x) => x.k === 'punch');
}

const ALL: [Hand, PunchType, PunchType][] = [
  ['L', 'jab', 'jab'], ['R', 'cross', 'cross'],
  ['L', 'hook', 'hook'], ['R', 'hook', 'hook'],
  ['L', 'uppercut', 'uppercut'], ['R', 'uppercut', 'uppercut'],
];

describe.each([20, 30, 60])('reconocedor a %i fps', (fps) => {
  it.each(ALL)('mano %s %s', (hand, type, expected) => {
    let ok = 0, extra = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const rig = new Rig(fps, 0.006, seed);
      rig.run(0.5);
      rig.anim.punch(hand, type);
      const p = rig.punches(rig.run(0.9));
      if (p[0]?.k === 'punch' && p[0].hand === hand && p[0].type === expected) ok++;
      extra += Math.max(0, p.length - 1);
    }
    expect(ok).toBeGreaterThanOrEqual(9);
    expect(extra).toBeLessThanOrEqual(1);
  });

  it('no inventa golpes en reposo, al subir la guardia ni al agacharse', () => {
    const rig = new Rig(fps);
    rig.run(3);
    rig.anim.target.guard = 'none';
    rig.run(1);
    rig.anim.target.crouch = 1;
    rig.run(1);
    rig.anim.target.crouch = 0;
    rig.run(1);
    expect(rig.punches()).toHaveLength(0);
  });
});

describe.each([20, 30, 60])('patadas a %i fps', (fps) => {
  it.each([['L', 'front'], ['R', 'front'], ['L', 'round'], ['R', 'round']] as const)('pierna %s %s', (side, type) => {
    let ok = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const rig = new Rig(fps, 0.006, seed);
      rig.run(0.5);
      rig.anim.kick(side, type);
      const kicks = rig.run(1.2).filter((m) => m.k === 'kick');
      if (kicks.length === 1 && kicks[0].k === 'kick' && kicks[0].side === side && kicks[0].type === type) ok++;
      expect(rig.punches()).toHaveLength(0);
    }
    expect(ok).toBeGreaterThanOrEqual(9);
  });
  it('rodillas, marcha, carrera y sentadillas no son patadas', () => {
    const rig = new Rig(fps);
    for (let i = 0; i < 4; i++) {
      rig.anim.knee(i % 2 ? 'L' : 'R');
      rig.run(0.7);
    }
    for (const run of [0.4, 1, 0]) {
      rig.anim.target.run = run;
      rig.run(2);
    }
    rig.anim.target.crouch = 1;
    rig.run(0.8);
    rig.anim.target.crouch = 0;
    rig.run(0.8);
    expect(rig.moves.filter((m) => m.k === 'kick')).toHaveLength(0);
  });
});

describe('calibración', () => {
  it('no calibra agachado ni con una pierna levantada', () => {
    const rig = new Rig();
    const cal = new Calibrator();
    rig.anim.target.crouch = 1;
    for (let i = 0; i < 30; i++) rig.frame();
    for (let i = 0; i < 90; i++) expect(cal.update(rig.frame()).status).toBe('stand');
  });
});

describe('cuerpo', () => {
  it('distingue zurdo de diestro', () => {
    const rig = new Rig();
    rig.rec.config.stance = 'southpaw';
    rig.run(0.4);
    rig.anim.punch('R', 'jab');
    expect(rig.punches(rig.run(0.8))[0]).toMatchObject({ hand: 'R', type: 'jab' });
  });

  it('cuenta sentadillas y no las confunde con doblar la espalda', () => {
    const rig = new Rig();
    for (let i = 0; i < 3; i++) {
      rig.anim.target.crouch = 1;
      rig.run(0.8);
      rig.anim.target.crouch = 0;
      rig.run(0.8);
    }
    expect(rig.moves.filter((m) => m.k === 'squat')).toHaveLength(3);
    rig.anim.target.bend = 1;
    rig.run(0.8);
    rig.anim.target.bend = 0;
    const m = rig.run(0.8);
    expect(m.some((x) => x.k === 'squat')).toBe(false);
    expect(m.some((x) => x.k === 'form')).toBe(true);
  });

  it('esquiva hacia el lado correcto', () => {
    const rig = new Rig();
    rig.anim.target.x = 0.45;
    const m = rig.run(0.6);
    expect(m).toContainEqual({ k: 'dodge', dir: 1 });
    expect(rig.rec.body.x).toBeGreaterThan(0.7);
    rig.anim.target.x = 0;
    rig.run(0.6);
    rig.anim.target.lean = -0.5;
    expect(rig.run(0.6)).toContainEqual({ k: 'dodge', dir: -1 });
  });

  it('marcha y carrera con distinta intensidad y sin golpes falsos', () => {
    const rig = new Rig();
    rig.anim.target.run = 0.4;
    rig.run(4);
    const walk = rig.rec.body.run;
    rig.anim.target.run = 1;
    rig.run(4);
    expect(walk).toBeGreaterThan(0.3);
    expect(rig.rec.body.run).toBeGreaterThan(walk + 0.15);
    rig.anim.target.run = 0;
    rig.run(3);
    expect(rig.rec.body.run).toBeLessThan(0.05);
    expect(rig.punches()).toHaveLength(0);
  });

  it('elevación de rodillas, guardias y brazos arriba', () => {
    const rig = new Rig();
    rig.run(0.5);
    expect(rig.rec.body.guard).toBe('high');
    rig.anim.target.guard = 'low';
    rig.run(0.5);
    expect(rig.rec.body.guard).toBe('low');
    rig.anim.knee('R');
    expect(rig.run(0.6)).toContainEqual({ k: 'knee', side: 'R' });
    rig.anim.target.armsUp = 1;
    expect(rig.run(0.8)).toContainEqual({ k: 'armsUp' });
    expect(rig.punches()).toHaveLength(0);
  });

  it.each([20, 30, 60])('subir y bajar los dos brazos no es golpear (%i fps)', (fps) => {
    for (const guard of ['high', 'low', 'none'] as const) {
      const rig = new Rig(fps, 0.006, 5);
      rig.anim.target.guard = guard;
      rig.run(1);
      for (let i = 0; i < 4; i++) {
        rig.anim.target.armsUp = 1;
        rig.run(0.6);
        rig.anim.target.armsUp = 0;
        rig.run(0.6);
      }
      expect(rig.punches()).toHaveLength(0);
      expect(rig.moves.filter((m) => m.k === 'armsUp')).toHaveLength(4);
    }
  });

  it('ignora saltos imposibles del detector y manos no visibles', () => {
    const rig = new Rig();
    rig.run(0.5);
    for (let i = 0; i < 10; i++) {
      const f = rig.frame();
      f.world[15 * 4 + 2] -= i % 3 === 0 ? 0.9 : 0;
      if (i % 2) f.world[16 * 4 + 3] = 0.1;
      rig.moves.push(...rig.rec.update(f));
    }
    expect(rig.punches()).toHaveLength(0);
  });
});

describe.each([
  ['horizontal', 4 / 3, 0, 0], ['vertical', 3 / 4, 0, 0],
  ['vertical torcido', 9 / 16, 0.14, 0.3], ['horizontal torcido', 16 / 9, -0.14, 0.25],
] as const)('móvil en %s', (_n, aspect, roll, pitch) => {
  it('calibra, nivela y reconoce todo', () => {
    const rig = new Rig(30, 0.006, 3, aspect, [roll, pitch]);
    expect(rig.rec.cal.legs).toBe(true);
    expect(Math.abs(rig.rec.cal.roll + roll)).toBeLessThan(0.04);
    for (const [hand, type] of ALL) {
      rig.run(0.3);
      rig.anim.punch(hand, type);
      expect(rig.punches(rig.run(0.8))[0]).toMatchObject({ hand, type });
    }
    rig.anim.target.crouch = 1;
    rig.run(0.8);
    rig.anim.target.crouch = 0;
    expect(rig.run(0.8).some((m) => m.k === 'squat')).toBe(true);
    rig.anim.target.x = -0.45;
    expect(rig.run(0.6)).toContainEqual({ k: 'dodge', dir: -1 });
    rig.anim.target.x = 0;
    rig.anim.target.run = 0.6;
    rig.run(3);
    expect(rig.rec.body.run).toBeGreaterThan(0.3);
  });
});

describe.each([20, 30, 60])('Onda Khame a %i fps', (fps) => {
  it('cuenta cada salto de payaso una vez, sin inventar golpes', () => {
    let exact = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const rig = new Rig(fps, 0.006, seed);
      rig.run(0.5);
      for (let i = 0; i < 3; i++) {
        rig.anim.jack();
        rig.run(1.1);
      }
      if (rig.moves.filter((m) => m.k === 'jack').length === 3) exact++;
      expect(rig.moves.filter((m) => m.k === 'punch' || m.k === 'kick' || m.k === 'wave')).toHaveLength(0);
    }
    expect(exact).toBeGreaterThanOrEqual(9);
  });
  it('reconoce la onda y no la confunde con puñetazos', () => {
    let ok = 0, extra = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const rig = new Rig(fps, 0.006, seed);
      rig.run(0.5);
      rig.anim.wave();
      const m = rig.run(1.8);
      if (m.filter((x) => x.k === 'wave').length === 1) ok++;
      extra += rig.punches(m).length;
    }
    expect(ok).toBeGreaterThanOrEqual(9);
    expect(extra).toBeLessThanOrEqual(1);
  });
  it('golpear, cubrirse o levantar los brazos no son ni saltos ni ondas', () => {
    const rig = new Rig(fps);
    for (const [hand, type] of ALL) {
      rig.anim.punch(hand, type);
      rig.run(0.25);
      rig.anim.punch(hand === 'L' ? 'R' : 'L', 'jab');
      rig.run(0.6);
    }
    rig.anim.target.guard = 'none';
    rig.run(0.6);
    rig.anim.target.armsUp = 1;
    rig.run(0.8);
    rig.anim.target.armsUp = 0;
    rig.anim.target.guard = 'high';
    rig.run(0.8);
    expect(rig.moves.filter((m) => m.k === 'jack' || m.k === 'wave')).toHaveLength(0);
  });
});

/** Un móvil que además dibuja el juego: pocas lecturas, irregulares, y el fondo medido a la baja. */
describe('con las lecturas de un móvil justo', () => {
  const player = (seed: number, fps: number) => {
    const rand = rng(seed);
    const anim = new BodyAnimator();
    let t = 1000;
    const gauss = () => (rand() + rand() + rand() + rand() - 2) * 1.2;
    const frame = (): PoseFrame => {
      const dt = (1 / fps) * (1 + (rand() * 2 - 1) * 0.35);
      for (let i = 0; i < 6; i++) anim.update(dt / 6);
      t += dt * 1000;
      const world = anim.world.slice();
      const image = projectToImage(world, anim.state, 0.75);
      for (let i = 0; i < 33; i++) {
        world[i * 4 + 2] *= 0.65;
        for (let c = 0; c < 3; c++) world[i * 4 + c] += gauss() * 0.01 * (c === 2 ? 2 : 1);
      }
      return { t, world, image, aspect: 0.75 };
    };
    const cal = new Calibrator();
    let result: Calibration | undefined;
    for (let i = 0; i < 200 && !result; i++) result = cal.update(frame()).result;
    return { anim, frame, rand, rec: new Recognizer(result!), now: () => t };
  };

  it.each([[20, 0.92], [17, 0.86], [13, 0.78]])('a %i lecturas por segundo salen casi todos los golpes', (fps, least) => {
    let thrown = 0, right = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const p = player(seed, fps);
      for (let i = 0; i < 16; i++) {
        const [hand, type] = ALL[Math.floor(p.rand() * ALL.length)];
        p.anim.punch(hand, type);
        thrown++;
        let got: Move | undefined;
        for (const end = p.now() + 600; p.now() < end;) got = p.rec.update(p.frame()).find((m) => m.k === 'punch') ?? got;
        if (got?.k === 'punch' && got.hand === hand && got.type === type) right++;
      }
    }
    expect(right / thrown).toBeGreaterThan(least);
  });

  it('la Onda Khame sale con el gesto completo aunque la cámara mida corto el fondo', () => {
    let ok = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const p = player(seed, 17);
      for (let i = 0; i < 20; i++) p.rec.update(p.frame());
      p.anim.wave();
      let waves = 0;
      for (const end = p.now() + 2200; p.now() < end;) waves += p.rec.update(p.frame()).filter((m) => m.k === 'wave').length;
      if (waves === 1) ok++;
    }
    expect(ok).toBeGreaterThanOrEqual(9);
  });

  it('la guardia aguanta aunque los guantes se tapen, sin inventar golpes, y cae al bajar los brazos', () => {
    let held = 0, frames = 0, punches = 0;
    const p = player(3, 15);
    for (let i = 0; i < 15; i++) p.rec.update(p.frame());
    for (let i = 0; i < 300; i++) {
      const f = p.frame();
      if (p.rand() < 0.25) f.world[(p.rand() < 0.5 ? 15 : 16) * 4 + 3] = 0.2;
      punches += p.rec.update(f).filter((m) => m.k === 'punch').length;
      frames++;
      if (p.rec.body.guard === 'high') held++;
    }
    expect(held / frames).toBeGreaterThan(0.97);
    expect(punches).toBe(0);
    p.anim.target.guard = 'none';
    for (let i = 0; i < 15; i++) p.rec.update(p.frame());
    expect(p.rec.body.guard).toBe('none');
  });
});
