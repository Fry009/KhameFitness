import { expect, it } from 'vitest';
import { Bones } from '../src/pose/bones';
import { BodyAnimator } from '../src/pose/simulator';
import { LandmarkFilter } from '../src/pose/smoothing';
import { LM } from '../src/pose/types';

/** Lo que ve una sola cámara: el fondo corto y algo de temblor. */
const seen = (world: Float32Array, i: number) => world.map((v, j) => (j % 4 === 2 ? v * 0.65 : v) + (j % 4 === 3 ? 0 : Math.sin(i * 7.3 + j * 3.1) * 0.006));
const off = (a: Float32Array, b: Float32Array, i: number) =>
  Math.hypot(...[0, 1, 2].map((c) => a[i * 4 + c] - a[LM.shoulderL * 4 + c] - b[i * 4 + c] + b[LM.shoulderL * 4 + c]));

it('recupera la profundidad que pierde la cámara al estirar el brazo', () => {
  const anim = new BodyAnimator();
  const bones = new Bones();
  anim.target.guard = 'none';
  let i = 0;
  for (; i < 90; i++) bones.learn(seen(anim.update(1 / 30), i), 1 / 30);
  expect(bones.length[0]).toBeGreaterThan(0.26);
  expect(bones.length[0]).toBeLessThan(0.31);
  anim.target.guard = 'high';
  for (let j = 0; j < 30; j++) anim.update(1 / 30);
  let plain = 0, fixed = 0;
  anim.punch('L', 'jab');
  for (let j = 0; j < 12; j++, i++) {
    const real = anim.update(1 / 30).slice();
    const cam = seen(real, i);
    plain += off(cam, real, LM.wristL);
    fixed += off(bones.fix(cam.slice()), real, LM.wristL);
  }
  expect(fixed / plain).toBeLessThan(0.65);
});

it('un hueso nunca se estira más de lo que mide', () => {
  const bones = new Bones();
  const world = new BodyAnimator().world.slice();
  bones.learn(world, 0.03);
  world[LM.wristL * 4] += 0.6;
  bones.fix(world);
  const long = Math.hypot(...[0, 1, 2].map((c) => world[LM.wristL * 4 + c] - world[LM.elbowL * 4 + c]));
  expect(long).toBeLessThan(bones.length[1] + 0.005);
});

it('una mano tapada acompaña a su brazo en vez de quedarse en el aire', () => {
  const f = new LandmarkFilter(1.5, 6, 0.5);
  const world = new BodyAnimator().world.slice();
  f.apply(world, 0);
  const gap = world[LM.wristL * 4] - world[LM.elbowL * 4];
  world[LM.wristL * 4 + 3] = 0.1;
  let out: Float32Array = world;
  for (let i = 1; i < 20; i++) {
    for (const p of [LM.shoulderL, LM.elbowL]) world[p * 4] += 0.02;
    out = f.apply(world, i * 33);
  }
  expect(out[LM.wristL * 4] - out[LM.elbowL * 4]).toBeCloseTo(gap, 2);
});
