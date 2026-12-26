import { expect, it } from 'vitest';
import { fuseArms } from '../src/pose/fuse';
import { BodyAnimator } from '../src/pose/simulator';
import { projectToImage } from '../src/pose/synth';
import { LM } from '../src/pose/types';

const ASPECT = 16 / 9;
/** Dónde queda un punto respecto a su hombro, solo en lo ancho y lo alto. */
const flatOff = (a: Float32Array, b: Float32Array, i: number, s: number) =>
  Math.hypot(...[0, 1].map((c) => a[i * 4 + c] - a[s * 4 + c] - b[i * 4 + c] + b[s * 4 + c]));

it('los brazos van donde los ve la imagen aunque `world` lleve el puño a otro sitio', () => {
  const anim = new BodyAnimator();
  anim.target.guard = 'high';
  for (let j = 0; j < 30; j++) anim.update(1 / 30);
  let bad = 0, fused = 0;
  for (const [hand, type] of [['L', 'jab'], ['R', 'hook'], ['L', 'uppercut']] as const) {
    anim.punch(hand, type);
    for (let j = 0; j < 10; j++) {
      const real = anim.update(1 / 30).slice();
      const image = projectToImage(real, anim.state, ASPECT);
      // Lo que hace MediaPipe en un golpe rápido: el puño y el codo `world` se van unos centímetros.
      const world = real.map((v, k) => {
        const i = k >> 2, c = k % 4;
        if (c > 1 || ![LM.elbowL, LM.elbowR, LM.wristL, LM.wristR, 17, 18, 19, 20, 21, 22].includes(i)) return v;
        return v + (c ? -0.06 : 0.09) * (i % 2 ? -1 : 1);
      });
      const out = fuseArms(world, image, ASPECT);
      for (const [w, s] of [[LM.wristL, LM.shoulderL], [LM.wristR, LM.shoulderR]]) {
        bad += flatOff(world, real, w, s);
        fused += flatOff(out, real, w, s);
      }
      // El fondo y el tronco no los toca.
      expect(out[LM.shoulderL * 4]).toBe(world[LM.shoulderL * 4]);
      expect(out[LM.wristL * 4 + 2] - out[LM.elbowL * 4 + 2]).toBeCloseTo(world[LM.wristL * 4 + 2] - world[LM.elbowL * 4 + 2], 5);
    }
  }
  expect(fused / bad).toBeLessThan(0.4);
});

it('sin hombros o caderas en la imagen deja la postura como estaba', () => {
  const real = new BodyAnimator().world.slice();
  const image = new Float32Array(33 * 4);
  expect([...fuseArms(real, image, ASPECT)]).toEqual([...real]);
});
