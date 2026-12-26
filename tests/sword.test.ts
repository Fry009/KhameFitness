import { describe, expect, it } from 'vitest';
import { Blades, BLADE, sweep, type Sword, type V3 } from '../src/modes/sword/blade';
import { buildStage, CUT_Z, STAGES, SwordRun, type Bamboo } from '../src/modes/sword/run';
import { LM } from '../src/pose/types';

/** Postura mínima en coordenadas del detector (Y abajo, Z hacia la cámara negativa). */
function pose(parts: Partial<Record<number, [number, number, number]>>) {
  const w = new Float32Array(33 * 4);
  const set = (i: number, p: [number, number, number]) => w.set([...p, 1], i * 4);
  set(LM.shoulderL, [0.18, -0.45, 0]);
  set(LM.shoulderR, [-0.18, -0.45, 0]);
  set(LM.elbowL, [0.22, -0.2, -0.1]);
  set(LM.elbowR, [-0.22, -0.2, -0.1]);
  set(LM.wristL, [0.2, -0.3, -0.35]);
  set(LM.wristR, [-0.2, -0.3, -0.35]);
  for (const [i, p] of Object.entries(parts)) set(Number(i), p!);
  return w;
}

const sword = (from: [V3, V3], to: [V3, V3], speed = 4, hand: Sword['hand'] = 'R'): Sword =>
  ({ hand, on: true, prevGrip: from[0], prevTip: from[1], grip: to[0], tip: to[1], speed });

describe('espada', () => {
  it('la hoja sale de la mano, mide lo que debe y sigue al antebrazo', () => {
    const b = new Blades('one', 'R');
    b.update(pose({}), 1 / 30);
    const s = b.swords[0];
    expect(s.on).toBe(true);
    expect(Math.hypot(s.tip[0] - s.grip[0], s.tip[1] - s.grip[1], s.tip[2] - s.grip[2])).toBeCloseTo(BLADE, 2);
    // Mano derecha a la derecha del jugador, hoja por encima de la mano y hacia la pantalla.
    expect(s.grip[0]).toBeGreaterThan(0.1);
    expect(s.tip[1]).toBeGreaterThan(s.grip[1]);
    expect(s.tip[2]).toBeLessThan(s.grip[2]);
  });

  it('a dos manos la empuñadura queda entre las dos', () => {
    const b = new Blades('two', 'R');
    b.update(pose({ [LM.wristL]: [0.05, -0.3, -0.35], [LM.wristR]: [-0.05, -0.3, -0.35] }), 1 / 30);
    expect(Math.abs(b.swords[0].grip[0])).toBeLessThan(0.05);
  });

  it('un barrido de lado corta a la altura por la que pasa', () => {
    const s = sword([[-0.3, 1.2, -0.5], [-0.6, 1.5, -1.3]], [[0.3, 1.2, -0.5], [0.6, 1.5, -1.3]]);
    const hit = sweep(s, 0.1, 0.25, 2)!;
    expect(hit).not.toBeNull();
    expect(hit.y).toBeGreaterThan(1.2);
    expect(hit.vx).toBeGreaterThan(0);
    expect(sweep(s, 0.1, 1.8, 2)).toBeNull(); // por encima de la caña cortada no
    expect(sweep(s, 0.9, 0.25, 2)).toBeNull(); // no llega
  });

  it('un tajo vertical con la hoja de través también corta', () => {
    const s = sword([[-0.3, 1.6, -0.6], [0.6, 1.6, -1.2]], [[-0.3, 1.0, -0.6], [0.6, 1.0, -1.2]]);
    expect(sweep(s, 0.2, 0.25, 2)).not.toBeNull();
  });

  it('se corta cuando la caña está al alcance; si pasa de largo, se pierde', () => {
    const run = new SwordRun(STAGES[0], 'one');
    const b: Bamboo = run.bamboos[0];
    const slash = sword([[b.x - 0.5, 1.3, -0.5], [b.x - 0.8, 1.4, -1.3]], [[b.x + 0.5, 1.3, -0.5], [b.x + 0.8, 1.4, -1.3]]);
    run.update(b.t - 2, [slash]); // aún lejos
    expect(b.state).toBe('on');
    run.update(b.t, [slash]);
    expect(b.state).toBe('cut');
    expect(run.drain()[0]).toMatchObject({ e: 'cut' });
    const next = run.bamboos[1];
    run.update(next.t + 1, []);
    expect(next.state).toBe('miss');
    expect(run.combo).toBe(0);
  });

  it('el corte marcado premia la inclinación correcta', () => {
    const at = (dir: Bamboo['dir'], from: V3, to: V3) => {
      const run = new SwordRun(STAGES[0], 'one');
      const b = run.bamboos[0];
      b.dir = dir;
      const off = (p: V3): V3 => [p[0] + b.x, p[1], p[2]];
      run.update(b.t, [sword([off(from), off([from[0], from[1] + 0.9, -1.2])], [off(to), off([to[0], to[1] + 0.9, -1.2])])]);
      return run.drain().find((e) => e.e === 'cut');
    };
    // Bajando hacia la derecha: «\».
    expect(at('dr', [-0.4, 1.6, -0.5], [0.4, 0.9, -0.5])).toMatchObject({ perfect: true });
    expect(at('h', [-0.4, 1.6, -0.5], [0.4, 0.9, -0.5])).toMatchObject({ perfect: false });
  });

  it('con dos espadas cada caña de color pide su mano', () => {
    const run = new SwordRun(STAGES[0], 'dual');
    const b = run.bamboos[0];
    const wrong = b.hand === 'L' ? 'R' : 'L';
    run.update(b.t, [sword([[b.x - 0.5, 1.3, -0.5], [b.x - 0.8, 1.4, -1.3]], [[b.x + 0.5, 1.3, -0.5], [b.x + 0.8, 1.4, -1.3]], 4, wrong)]);
    expect(b.state).toBe('on');
    expect(run.drain().some((e) => e.e === 'wrong')).toBe(true);
  });

  it('cada escenario es siempre igual y más exigente que el anterior', () => {
    const n = STAGES.map((s) => buildStage(s, 'two'));
    expect(buildStage(STAGES[1], 'two')).toEqual(n[1]);
    expect(n[1].length / STAGES[1].seconds).toBeGreaterThan(n[0].length / STAGES[0].seconds);
    expect(n[2].length / STAGES[2].seconds).toBeGreaterThan(n[1].length / STAGES[1].seconds);
    expect(n[0].every((b) => b.h > 1.5)).toBe(true); // en el primero no hay que agacharse
    expect(n[2].some((b) => b.h < 1.1)).toBe(true);
    expect(CUT_Z).toBeLessThan(-0.8);
  });
});
