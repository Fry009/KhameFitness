import { describe, expect, it } from 'vitest';
import { seeded } from '../src/audio/songs';
import { BarPass, CONE } from '../src/modes/gym/orders';
import { buildRoutine, EXERCISES, withoutLegs, type ExerciseId } from '../src/modes/gym/routine';
import { GymSession } from '../src/modes/gym/session';
import { Calibrator, level, type Calibration } from '../src/pose/calibration';
import { Recognizer } from '../src/pose/recognizer';
import { BodyAnimator } from '../src/pose/simulator';
import { projectToImage } from '../src/pose/synth';
import { neutralBody, type PoseFrame } from '../src/pose/types';

const DT = 1 / 30;
const session = (exercise: ExerciseId, seconds = 60) => new GymSession([{ kind: 'work', exercise, seconds, stage: 'principal' }], 'media', 'orthodox', false, seeded(3));

/** Una persona simulada delante de la cámara, con el reconocedor real. */
function person() {
  const anim = new BodyAnimator();
  let t = 1000;
  const frame = (): PoseFrame => {
    for (let i = 0; i < 4; i++) anim.update(DT / 4);
    t += DT * 1000;
    const world = anim.world.slice();
    return level({ t, world, image: projectToImage(world, anim.state, 4 / 3), aspect: 4 / 3 }, 0, 0);
  };
  const cal = new Calibrator();
  let result: Calibration | undefined;
  for (let i = 0; i < 120 && !result; i++) result = cal.update(frame()).result;
  const rec = new Recognizer(result!);
  return { anim, rec, step: () => rec.update(frame()) };
}
function play(gym: GymSession, seconds: number, act: (t: number, a: BodyAnimator, gym: GymSession) => void) {
  const p = person();
  for (let t = 0; t < seconds; t += DT) {
    act(t, p.anim, gym);
    for (const m of p.step()) gym.move(m, p.rec.body);
    gym.update(DT, p.rec.body);
  }
  return p;
}

describe('ejercicios de desplazarse', () => {
  it('bajo la barra: cuenta agachado y avisa si se cruza de pie', () => {
    const bar = new BarPass();
    const go = (x: number, crouch: number) => bar.update({ ...neutralBody(), x, crouch });
    expect([go(-0.6, 0), go(-0.2, 0.7), go(0.2, 0.8), go(0.6, 0.6)]).toEqual([null, null, null, null]);
    expect(go(0.7, 0.1)).toBe('pasa');
    expect(go(0.7, 0.1)).toBeNull();
    expect([go(0.2, 0.1), go(-0.1, 0.1), go(-0.6, 0.1)]).toEqual([null, 'toca', null]);
    // Asomarse y volver no cuenta.
    expect([go(-0.1, 0.8), go(-0.6, 0)]).toEqual([null, null]);
  });
  it('bajo la barra, con el cuerpo simulado y el reconocedor de verdad', () => {
    const gym = session('barra');
    play(gym, 26, (t, a) => {
      a.target.x = -Math.cos((t / 5) * Math.PI * 2) * 0.36;
      a.target.crouch = Math.exp(-((a.target.x / 0.2) ** 2));
    });
    expect(gym.reps).toBeGreaterThanOrEqual(8);
    expect(gym.reps).toBeLessThanOrEqual(11);
    expect(gym.misses).toBe(0);
  });
  it('de cono en cono: quien sigue los conos suma y quien no se mueve no', () => {
    const gym = session('conos');
    play(gym, 30, (_t, a, g) => {
      a.target.x = (g.order?.zone ?? 0) * CONE * 0.45;
      a.target.crouch = g.order?.low ? 0.9 : 0;
    });
    expect(gym.reps).toBeGreaterThan(12);
    const still = session('conos');
    play(still, 20, () => {});
    expect(still.reps).toBeLessThanOrEqual(1);
  });
  it('reflejos: obedecer suma, quedarse quieto falla', () => {
    const gym = session('reflejos');
    let last: unknown = null;
    play(gym, 30, (_t, a, g) => {
      const o = g.order;
      a.target.x = (o?.zone ?? 0) * CONE * 0.45;
      a.target.crouch = o?.kind === 'agachar' ? 0.9 : 0;
      a.target.armsUp = o?.kind === 'brazos' ? 1 : 0;
      if (o?.kind === 'golpe' && o !== last) a.punch('R', 'cross');
      last = o;
    });
    expect(gym.reps).toBeGreaterThan(10);
    expect(gym.misses).toBeLessThan(4);
    const still = session('reflejos');
    play(still, 20, () => {});
    expect(still.reps).toBe(0);
    expect(still.misses).toBeGreaterThan(4);
  });
  it('baja y pega: hace falta la sentadilla antes de los dos golpes', () => {
    const gym = session('bajapega');
    const b = neutralBody();
    const hit = () => gym.move({ k: 'punch', hand: 'L', type: 'jab', power: 0.6, speed: 5, reach: 1 }, b);
    hit(); hit(); hit();
    expect(gym.reps).toBe(0);
    gym.move({ k: 'squat', depth: 1 }, b);
    hit(); hit();
    expect(gym.reps).toBe(1);
  });
});

describe('rutinas', () => {
  it('cambia de una vez a otra sin cambiar de duración', () => {
    const a = buildRoutine(10, 'agilidad', 'media', 15, undefined, 0), b = buildRoutine(10, 'agilidad', 'media', 15, undefined, 2);
    expect(a.map((x) => x.exercise)).not.toEqual(b.map((x) => x.exercise));
    expect(b.reduce((s, x) => s + x.seconds, 0)).toBe(600);
  });
  it('sin piernas a la vista no pide nada que no se pueda contar', () => {
    for (const focus of ['mixto', 'cardio', 'piernas', 'fitboxing'] as const) {
      const ids = withoutLegs(buildRoutine(30, focus, 'media', 15)).map((b) => b.exercise);
      for (const id of ['marcha', 'carrera', 'rodillas', 'saltos', 'patadas']) expect(ids).not.toContain(id);
    }
  });
  it('avisa una sola vez al cumplir el objetivo', () => {
    const gym = session('saltos', 20);
    for (let i = 0; i < gym.goal + 5; i++) gym.move({ k: 'jack' }, neutralBody());
    expect(gym.drain().filter((e) => e.e === 'goal')).toHaveLength(1);
    expect(Object.values(EXERCISES).every((e) => e.name && e.cue)).toBe(true);
  });
});
