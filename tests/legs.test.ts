import { expect, it } from 'vitest';
import { Bones } from '../src/pose/bones';
import { Legs } from '../src/pose/legs';
import { BodyAnimator } from '../src/pose/simulator';
import { LandmarkFilter } from '../src/pose/smoothing';
import { LM, neutralBody } from '../src/pose/types';

const DT = 1 / 14;
let seed = 1;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
/** Lo que ve la cámara: temblor, poco fondo, la pierna derecha más corta y, si se pide, un pie fuera del encuadre. */
function seen(world: Float32Array, hidden = false) {
  const out = world.slice();
  for (let i = 0; i < 33; i++) {
    for (let c = 0; c < 3; c++) out[i * 4 + c] = world[i * 4 + c] * (c === 2 ? 0.65 : 1) + rnd() * (c === 2 ? 0.07 : 0.02);
    if (i >= 25) out[i * 4 + 1] *= i % 2 ? 1 : 0.93;
    if (hidden && i >= 25 && i % 2 === 0) out[i * 4 + 3] = 0;
  }
  return out;
}
/** Altura de cada pie en el personaje, que tiene los dos huesos iguales. */
const heights = (w: Float32Array) => [0, 1].map((o) => {
  const dir = (a: number, b: number) => {
    const d = [0, 1, 2].map((c) => w[b * 4 + c] - w[a * 4 + c]);
    return d[1] / Math.hypot(...d);
  };
  return 0.28 * (dir(LM.hipL + o, LM.kneeL + o) + dir(LM.kneeL + o, LM.ankleL + o));
});
function play(move: (a: BodyAnimator, i: number) => void, { hidden = false, fixed = true, crouch = 0 } = {}) {
  seed = 1;
  const [anim, bones, legs, filter] = [new BodyAnimator(), new Bones(), new Legs(), new LandmarkFilter(1.5, 6, 0.5)];
  anim.target.stance = 0.7;
  const gaps: number[] = [];
  for (let i = 0; i < 80; i++) {
    move(anim, i);
    const w = filter.apply(seen(anim.update(DT), hidden && i > 15), i * DT * 1000 + 1);
    bones.learn(w, DT);
    bones.fix(w);
    if (fixed) legs.fix(w, { ...neutralBody(), crouch }, true, DT);
    const [l, r] = heights(w);
    if (i > 25) gaps.push(l - r);
  }
  return gaps;
}
const worst = (g: number[]) => Math.max(...g.map(Math.abs));

it('de pie, los dos pies pisan aunque la cámara vea una pierna más corta', () => {
  const [before, now] = [worst(play(() => {}, { fixed: false })), worst(play(() => {}))];
  process.stdout.write('## '+`pie en el aire, de 56 cm de pierna: antes ${(before * 100).toFixed(1)} cm, ahora ${(now * 100).toFixed(1)} cm`);
  expect(now).toBeLessThan(0.012);
});
it('con un pie fuera del encuadre tampoco cojea', () => {
  const crouch = (a: BodyAnimator, i: number) => { a.target.crouch = i > 30 ? 0.6 : 0; };
  process.stdout.write('## '+`con un pie sin ver: antes ${(worst(play(crouch, { hidden: true, fixed: false })) * 100).toFixed(1)} cm`);
  expect(worst(play(crouch, { hidden: true, crouch: 0.6 }))).toBeLessThan(0.012);
});
it('la rodilla que sube de verdad sí levanta el pie', () => {
  const g = play((a, i) => { if (i % 14 === 0) a.knee('R'); });
  expect(Math.max(...g)).toBeGreaterThan(0.08);
  expect(Math.min(...g)).toBeGreaterThan(-0.03);
});
it('al correr alterna los dos pies por igual', () => {
  const g = play((a) => { a.target.run = 0.5; });
  const [up, down] = [Math.max(...g), -Math.min(...g)];
  expect(Math.min(up, down)).toBeGreaterThan(0.03);
  expect(Math.max(up, down) / Math.min(up, down)).toBeLessThan(2.2);
});
it('las piernas se abren y las sentadillas bajan', () => {
  const legs = new Legs();
  const anim = new BodyAnimator();
  let wide = anim.world.slice();
  for (let i = 0; i < 40; i++) {
    wide = anim.world.slice();
    wide[LM.ankleL * 4] += 0.3;
    legs.fix(wide, { ...neutralBody(), crouch: 1 }, true, 0.03);
  }
  expect(wide[LM.ankleL * 4]).toBeGreaterThan(0.3);
  expect(wide[LM.ankleL * 4 + 1]).toBeLessThan(0.52);
});
