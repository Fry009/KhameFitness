import { expect, it } from 'vitest';
import { Calibrator, type Calibration } from '../src/pose/calibration';
import { Recognizer } from '../src/pose/recognizer';
import { BodyAnimator } from '../src/pose/simulator';
import { projectToImage } from '../src/pose/synth';
import type { Hand, PoseFrame, PunchType } from '../src/pose/types';

const TYPES: Record<Hand, PunchType[]> = { L: ['jab', 'hook', 'uppercut'], R: ['cross', 'hook', 'uppercut'] };
const ARMS = [[11, [13, 15, 17, 19, 21]], [12, [14, 16, 18, 20, 22]]] as [number, number[]][];

/** Jugador visto por un móvil cargado: lecturas irregulares, con temblor y el fondo medido a la baja. `short`: parte del recorrido que hace el brazo. */
function player(seed: number, fps: number, short = 1) {
  let s = seed;
  const rand = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  const gauss = () => (rand() + rand() + rand() + rand() - 2) * 1.2;
  const anim = new BodyAnimator();
  let t = 1000;
  let rest = anim.world.slice();
  const frame = (): PoseFrame => {
    const dt = (1 / fps) * (1 + (rand() * 2 - 1) * 0.35);
    for (let i = 0; i < 6; i++) anim.update(dt / 6);
    t += dt * 1000;
    const world = anim.world.slice();
    if (!anim.state.punchL && !anim.state.punchR) rest = world.slice();
    const image = projectToImage(world, anim.state, 0.75);
    for (const [root, list] of ARMS) for (const i of list) for (let c = 0; c < 3; c++) {
      const from = rest[i * 4 + c] - rest[root * 4 + c];
      world[i * 4 + c] = world[root * 4 + c] + from + (world[i * 4 + c] - world[root * 4 + c] - from) * short;
    }
    for (let i = 0; i < 33; i++) {
      world[i * 4 + 2] *= 0.65;
      for (let c = 0; c < 3; c++) world[i * 4 + c] += gauss() * 0.01 * (c === 2 ? 2 : 1);
    }
    return { t, world, image, aspect: 0.75 };
  };
  const cal = new Calibrator();
  let result: Calibration | undefined;
  for (let i = 0; i < 300 && !result; i++) result = cal.update(frame()).result;
  const rec = new Recognizer(result!);
  for (let i = 0; i < 10; i++) rec.update(frame());
  return { anim, rand, now: () => t, punches: () => rec.update(frame()).filter((m) => m.k === 'punch') };
}

/** Parte de los golpes lanzados que se ven, y los inventados. */
function seen(fps: number, o: { gap: number; speed?: number; short?: number; same?: boolean }) {
  let thrown = 0, got = 0, extra = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const p = player(seed, fps, o.short);
    const open: { hand: Hand; t: number }[] = [];
    let hand: Hand = 'L';
    for (let i = 0; i < 20; i++, thrown++) {
      if (!o.same) hand = hand === 'L' ? 'R' : 'L';
      p.anim.punch(hand, TYPES[hand][Math.floor(p.rand() * 3)], o.speed);
      open.push({ hand, t: p.now() });
      for (const end = p.now() + o.gap * 1000; p.now() < end;) for (const m of p.punches()) {
        const at = open.findIndex((x) => m.k === 'punch' && x.hand === m.hand && p.now() - x.t < 560);
        if (at < 0) extra++;
        else {
          open.splice(at, 1);
          got++;
        }
      }
    }
  }
  return { rate: got / thrown, extra };
}

it.each([
  ['en combinación', { gap: 0.22, speed: 1.2 }, 0.93],
  ['repitiendo mano', { gap: 0.36, speed: 1.3, same: true }, 0.92],
  ['muy rápidos', { gap: 0.5, speed: 1.8 }, 0.87],
  ['cortos', { gap: 0.6, short: 0.65 }, 0.78],
  ['flojos', { gap: 0.9, speed: 0.55 }, 0.82],
] as const)('no se come golpes %s', (_n, o, least) => {
  const { rate, extra } = seen(18, o);
  expect(rate).toBeGreaterThan(least);
  expect(extra).toBeLessThanOrEqual(1);
});

it('esquivar, girar y cambiar la guardia no son golpes', () => {
  let n = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const p = player(seed * 7, 18);
    for (let i = 0; i < 18 * 20; i++) {
      const t = i / 18;
      if (seed % 2) p.anim.target.guard = (['high', 'low', 'none'] as const)[Math.floor(t) % 3];
      else Object.assign(p.anim.target, { x: Math.sin(t * 3) * 0.4, lean: Math.sin(t * 2.3) * 0.4, twist: Math.sin(t * 4) * 0.35, crouch: Math.max(0, Math.sin(t * 1.7)) });
      n += p.punches().length;
    }
  }
  expect(n).toBeLessThanOrEqual(1);
});
