import { expect, it } from 'vitest';
import { Predictor } from '../src/engine/predict';
import { neutralBody } from '../src/pose/types';

const pose = (x: number) => new Float32Array(33 * 4).map((_, i) => (i % 4 === 0 ? x : i % 4 === 3 ? 1 : 0));

/** Postura que llega 20 veces por segundo y con 90 ms de retraso, como en un móvil real. */
function follow(move: (t: number) => number, seconds = 4) {
  const p = new Predictor();
  const out = new Float32Array(33 * 4);
  let plain = 0, ahead = 0, over = 0, seen = 0;
  for (let t = 0; t < seconds * 1000; t += 10) {
    if (t % 50 === 0) {
      seen = move((t - 90) / 1000);
      p.push(pose(seen), { ...neutralBody(), x: seen }, t);
    }
    const real = move(t / 1000);
    const shown = p.world(t, out)[0];
    plain += Math.abs(real - seen);
    ahead += Math.abs(real - shown);
    over = Math.max(over, Math.abs(shown) - 0.3);
  }
  return { gain: ahead / plain, over };
}

it('la predicción acerca el muñeco a donde está el cuerpo de verdad', () => {
  const { gain, over } = follow((t) => Math.sin(t * 5) * 0.3);
  expect(gain).toBeLessThan(0.65);
  expect(over).toBeLessThan(0.08);
});

it('un cuerpo quieto no se mueve y un frenazo no se pasa de largo', () => {
  expect(follow(() => 0.2).over).toBe(0);
  const punch = follow((t) => (t < 1 ? 0 : Math.min(0.3, (t - 1) * 4)), 2);
  expect(punch.over).toBeLessThan(0.17);
});
