import { describe, expect, it } from 'vitest';
import { ARM, ArmPose, LEG, LegPose, type Blow } from '../src/engine/limbs';
import { Vector3 } from 'three';
import { restState, synthPose, type SynthState } from '../src/pose/synth';
import type { Hand, PunchType } from '../src/pose/types';

const world = synthPose(restState());
const settle = (hand: Hand) => {
  const arm = new ArmPose(hand);
  for (let i = 0; i < 60; i++) arm.update(world, 1 / 60);
  return arm;
};
/** Copia de cada fotograma del golpe. */
const film = (hand: Hand, type: PunchType) => {
  const arm = settle(hand);
  arm.strike(type);
  return Array.from({ length: 40 }, () => {
    arm.update(world, 1 / 60);
    return { shoulder: arm.shoulder.clone(), elbow: arm.elbow.clone(), wrist: arm.wrist.clone(), weight: arm.weight };
  });
};

describe('brazos en primera persona', () => {
  it('los huesos no se estiran en ningún golpe', () => {
    for (const hand of ['L', 'R'] as Hand[]) for (const type of ['jab', 'cross', 'hook', 'uppercut'] as PunchType[]) {
      for (const f of film(hand, type)) {
        expect(f.shoulder.distanceTo(f.elbow)).toBeCloseTo(ARM.upper, 3);
        expect(f.elbow.distanceTo(f.wrist)).toBeCloseTo(ARM.fore, 3);
      }
    }
  });
  it('el gancho cruza de fuera adentro con el codo doblado y arriba', () => {
    const f = film('R', 'hook').filter((x) => x.weight > 0.95);
    const end = f[f.length - 1];
    expect(end.wrist.x).toBeLessThan(0);
    expect(end.elbow.x - end.wrist.x).toBeGreaterThan(0.2);
    expect(Math.abs(end.elbow.y - end.wrist.y)).toBeLessThan(0.12);
  });
  it('el uppercut sube y el recto llega más lejos', () => {
    const up = film('L', 'uppercut').filter((x) => x.weight > 0.9);
    expect(up[up.length - 1].wrist.y - up[0].wrist.y).toBeGreaterThan(0.25);
    const far = (t: PunchType) => Math.min(...film('L', t).map((x) => x.wrist.z));
    expect(far('jab')).toBeLessThan(far('hook') - 0.05);
  });
  it('si el golpe se reconoce tarde, sigue desde la mano sin saltar ni repetirse', () => {
    for (const type of ['hook', 'uppercut'] as PunchType[]) {
      // El brazo real ya está al final del golpe cuando llega el aviso.
      const late = synthPose({ ...restState(), punchR: { type, p: 0.55 } });
      const arm = new ArmPose('R');
      for (let i = 0; i < 60; i++) arm.update(late, 1 / 60);
      let last = arm.wrist.clone();
      const start = last.clone();
      arm.strike(type);
      let jump = 0;
      let out = 0;
      for (let i = 0; i < 40; i++) {
        arm.update(late, 1 / 60);
        jump = Math.max(jump, arm.wrist.distanceTo(last));
        out = Math.max(out, type === 'hook' ? arm.wrist.x - start.x : start.y - arm.wrist.y);
        last = arm.wrist.clone();
      }
      expect(jump, type).toBeLessThan(0.09);
      expect(out, type).toBeLessThan(0.16);
    }
  });
  it('el golpe dibujado sigue al de verdad: altura, alcance y fuerza', () => {
    const best = (blow: Blow, type: PunchType = 'jab') => {
      const arm = settle('R');
      arm.strike(type, blow);
      let far = arm.wrist.clone(), frames = 0;
      for (let i = 0; i < 60; i++) {
        arm.update(world, 1 / 60);
        if (arm.weight > 0) frames++;
        if (arm.wrist.z < far.z) far = arm.wrist.clone();
      }
      return { far, frames };
    };
    const face = best({ power: 0.8, reach: 1, up: 0.1 });
    expect(best({ power: 0.8, reach: 1, up: -0.45 }).far.y).toBeLessThan(face.far.y - 0.15);
    expect(best({ power: 0.8, reach: 0.6, up: 0.1 }).far.z).toBeGreaterThan(face.far.z + 0.08);
    expect(best({ power: 0.1, reach: 1, up: 0.1 }).frames).toBeGreaterThan(face.frames);
  });
  it('el puño va hacia donde está el rival', () => {
    const end = (x: number, type: PunchType) => {
      const arm = settle('R');
      arm.strike(type, { at: new Vector3(x, -0.15, -1.3) });
      let far = arm.wrist.clone();
      for (let i = 0; i < 30; i++) {
        arm.update(world, 1 / 60);
        if (arm.wrist.z < far.z) far = arm.wrist.clone();
      }
      return far.x;
    };
    for (const type of ['cross', 'uppercut'] as PunchType[]) expect(end(0.2, type) - end(-0.2, type), type).toBeGreaterThan(0.15);
  });
  it('al girar o inclinarse, las manos se mueven con el cuerpo', () => {
    const arm = settle('R');
    const rest = arm.wrist.clone();
    const go = (s: Partial<SynthState>) => {
      const pose = synthPose({ ...restState(), ...s });
      for (let i = 0; i < 25; i++) arm.update(pose, 1 / 60);
      return arm.wrist.clone().sub(rest);
    };
    const [a, b] = [go({ twist: -0.5 }), go({ twist: 0.5 })];
    // Hombro derecho atrás: la mano se acerca y se va a la derecha.
    expect(a.z - b.z).toBeGreaterThan(0.05);
    expect(a.x - b.x).toBeGreaterThan(0.1);
    expect(go({}).length()).toBeLessThan(0.03);
  });
  it('en guardia los guantes no se atraviesan', () => {
    expect(settle('R').wrist.x - settle('L').wrist.x).toBeGreaterThan(0.18);
  });
  it('las patadas conservan la pierna y terminan', () => {
    for (const type of ['front', 'round'] as const) {
      const leg = new LegPose('R');
      leg.strike(type);
      for (let i = 0; i < 40; i++) {
        leg.update(1 / 60);
        if (leg.active) expect(leg.hip.distanceTo(leg.knee) + leg.knee.distanceTo(leg.ankle)).toBeCloseTo(LEG.thigh + LEG.shin, 3);
      }
      expect(leg.active).toBe(false);
    }
  });
});
