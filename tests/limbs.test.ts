import { describe, expect, it } from 'vitest';
import { ARM, ArmPose, LEG, LegPose } from '../src/engine/limbs';
import { restState, synthPose } from '../src/pose/synth';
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
