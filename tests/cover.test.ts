import { expect, it } from 'vitest';
import { cover } from '../src/modes/boxing/cover';
import { Match, defended } from '../src/modes/boxing/match';
import { OPPONENTS } from '../src/modes/boxing/opponents';
import { BodyAnimator } from '../src/pose/simulator';
import { LM, neutralBody, type Hand } from '../src/pose/types';

const pose = (guard: 'high' | 'low' | 'none') => {
  const a = new BodyAnimator();
  a.target.guard = guard;
  for (let i = 0; i < 40; i++) a.update(0.03);
  return a.world.slice();
};
/** Lleva una mano a un sitio respecto a la cabeza (x: + hacia la izquierda del jugador; y: + hacia abajo). */
const put = (world: Float32Array, hand: Hand, x: number, y: number) => {
  const o = hand === 'L' ? 0 : 1;
  const [e, w] = [LM.elbowL + o, LM.wristL + o];
  const [hx, hy] = [0, 1].map((c) => (world[LM.earL * 4 + c] + world[LM.earR * 4 + c]) / 2);
  world.set([hx + x, hy + y, -0.2], w * 4);
  world.set([hx + x * 1.3, hy + y + 0.24, -0.1], e * 4);
  return world;
};
const HEAD = ['jabL', 'jabR', 'hookL', 'hookR', 'highL', 'highR'] as const;

it('con los brazos caídos no se para nada', () => {
  const down = pose('none');
  for (const a of [...HEAD, 'upperL', 'bodyL', 'bodyR', 'frontL'] as const) expect(cover(a, down)).toBeNull();
});

it('un solo guante para lo que llega por su lado y deja pasar lo del otro', () => {
  // Mano derecha junto a la sien derecha: para la izquierda del rival.
  const right = put(pose('none'), 'R', -0.14, 0.04);
  expect(cover('hookL', right)).toBe('R');
  expect(cover('highL', right)).toBe('R');
  expect(cover('hookR', right)).toBeNull();
  const left = put(pose('none'), 'L', 0.14, 0.04);
  expect(cover('hookR', left)).toBe('L');
  expect(cover('hookL', left)).toBeNull();
});

it('delante de la cara para el directo; abajo, el golpe al cuerpo', () => {
  expect(cover('jabL', put(pose('none'), 'R', -0.03, 0.05))).toBe('R');
  expect(cover('bodyL', put(pose('none'), 'R', -0.03, 0.05))).toBeNull();
  const low = pose('low');
  expect(cover('bodyL', low)).not.toBeNull();
  expect(cover('hookL', low)).toBeNull();
});

it('un brazo estirado no cubre, y una mano que no se ve tampoco', () => {
  const w = put(pose('none'), 'R', -0.03, 0.05);
  w[LM.wristR * 4 + 3] = 0.1;
  expect(cover('jabL', w)).toBeNull();
});

it('en el combate, parar con un guante cuenta como cubrirse', () => {
  const w = put(pose('none'), 'R', -0.14, 0.04);
  expect(defended('hookL', neutralBody(), w)).toBe('guard');
  expect(defended('hookL', neutralBody())).toBeNull();
  const lost = (world?: Float32Array) => {
    const m = new Match({ ...OPPONENTS[0], combos: [['hookL']] }, { rounds: 1, roundSeconds: 60, restSeconds: 5, difficulty: 1, rand: () => 0.5 });
    for (let i = 0; i < 60 * 12; i++) {
      m.update(1 / 60, neutralBody(), world);
      const e = m.drain().find((x) => x.e === 'guarded' || x.e === 'hurt');
      if (e) return { e, lost: 100 - m.health };
    }
    throw new Error('no ataca');
  };
  const [open, shut] = [lost(), lost(w)];
  expect(open.e.e).toBe('hurt');
  expect(shut.e).toMatchObject({ e: 'guarded', hand: 'R' });
  expect(shut.lost).toBeLessThan(open.lost * 0.3);
});
