import { describe, expect, it } from 'vitest';
import { Blades, BLADE, type Sword, type V3 } from '../src/modes/sword/blade';
import { at, buildStage, FRUIT_Z, GRAVITY, slices, STAGES, SwordRun, type Fruit } from '../src/modes/sword/run';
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
  ({ hand, on: true, prevGrip: from[0], prevTip: from[1], grip: to[0], tip: to[1], speed, slashing: speed >= 1.8 });
/** Un tajo de lado a lado que pasa por (x, y) con la punta. */
const across = (x: number, y: number, speed = 4): Sword =>
  sword([[x - 0.9, y - 0.3, -0.4], [x - 0.5, y, -1.2]], [[x + 0.1, y - 0.3, -0.4], [x + 0.5, y, -1.2]], speed);
/** Primer instante en que la fruta está en lo alto. */
const peak = (f: Fruit) => f.t + f.vy / GRAVITY;

describe('fruta al vuelo', () => {
  it('la hoja sale de la mano, mide lo que debe y sigue al antebrazo', () => {
    const b = new Blades('one', 'R');
    b.update(pose({}), 1 / 30);
    const s = b.swords[0];
    expect(s.on).toBe(true);
    expect(Math.hypot(s.tip[0] - s.grip[0], s.tip[1] - s.grip[1], s.tip[2] - s.grip[2])).toBeCloseTo(BLADE, 2);
    expect(s.grip[0]).toBeGreaterThan(0.1);
    expect(s.tip[1]).toBeGreaterThan(s.grip[1]);
    expect(s.tip[2]).toBeLessThan(s.grip[2]);
  });

  it('a dos manos la empuñadura queda entre las dos', () => {
    const b = new Blades('two', 'R');
    b.update(pose({ [LM.wristL]: [0.05, -0.3, -0.35], [LM.wristR]: [-0.05, -0.3, -0.35] }), 1 / 30);
    expect(Math.abs(b.swords[0].grip[0])).toBeLessThan(0.05);
  });

  it('corta con cualquier parte de la hoja, también con la mano, y con margen', () => {
    expect(slices(across(0.2, 1.5), 0.2, 1.5, 0.1)).not.toBeNull(); // con la punta
    expect(slices(across(0.2, 1.5), 0.0, 1.35, 0.1)).not.toBeNull(); // a media hoja
    expect(slices(across(0.2, 1.5), 0.2, 1.68, 0.1)).not.toBeNull(); // rozando por encima
    expect(slices(across(0.2, 1.5), 0.2, 2.1, 0.1)).toBeNull(); // demasiado lejos
    // La hoja de través bajando de golpe también corta lo que queda en medio.
    const chop = sword([[-0.3, 1.9, -0.5], [0.6, 1.9, -1.2]], [[-0.3, 1.1, -0.5], [0.6, 1.1, -1.2]]);
    expect(slices(chop, 0.2, 1.5, 0.1)).not.toBeNull();
  });

  it('la fruta sube, se corta en el aire y si cae al suelo se pierde', () => {
    const run = new SwordRun(STAGES[0], 'one');
    const [f, g] = run.fruits;
    const t = peak(f);
    const [x, y] = at(f, t);
    expect(y).toBeGreaterThan(1.3);
    run.update(t, [across(x, y)]);
    expect(f.state).toBe('cut');
    expect(run.drain()[0]).toMatchObject({ e: 'cut' });
    run.update(g.t + 2 * g.vy / GRAVITY + 0.1, []);
    expect(g.state).toBe('miss');
    expect(run.combo).toBe(0);
    expect(run.drain().some((e) => e.e === 'miss')).toBe(true);
  });

  it('en guardia la espada no corta: solo un tajo de verdad', () => {
    const b = new Blades('two', 'R');
    // Quieto en guardia, con el temblor normal de la cámara.
    for (let i = 0; i < 30; i++) {
      const j = (i % 2 ? 1 : -1) * 0.008;
      b.update(pose({ [LM.wristL]: [0.05 + j, -0.55, -0.3], [LM.wristR]: [-0.05 + j, -0.55, -0.3] }), 1 / 30);
      expect(b.swords[0].slashing).toBe(false);
    }
    // Un tajo amplio de un lado a otro sí.
    let slashed = false;
    for (let i = 0; i <= 8; i++) {
      const x = 0.35 - i * 0.09;
      b.update(pose({ [LM.wristL]: [x + 0.05, -0.5 + i * 0.03, -0.35], [LM.wristR]: [x - 0.05, -0.5 + i * 0.03, -0.35], [LM.elbowL]: [x + 0.1, -0.25, -0.1], [LM.elbowR]: [x, -0.25, -0.1] }), 1 / 30);
      slashed ||= b.swords[0].slashing;
    }
    expect(slashed).toBe(true);
  });

  it('un tajo lento solo empuja, y moverse rápido da tajo limpio', () => {
    const run = new SwordRun(STAGES[0], 'one');
    const f = run.fruits[0];
    const [x, y] = at(f, peak(f));
    run.update(peak(f), [across(x, y, 0.6)]);
    expect(f.state).toBe('on');
    run.update(peak(f) + 0.01, [across(...at(f, peak(f) + 0.01), 3.5)]);
    expect(run.drain().find((e) => e.e === 'cut')).toMatchObject({ perfect: true });
  });

  it('cada bomba cortada quita una vida; sin vidas se acaba', () => {
    const run = new SwordRun(STAGES[2], 'two');
    const bombs = run.fruits.filter((f) => f.kind === 'bomba').slice(0, 3);
    expect(bombs.length).toBe(3);
    run.combo = 5;
    bombs.forEach((b, i) => {
      const t = peak(b);
      // Las demás, fuera de la escena para este tajo.
      run.fruits.forEach((f) => { if (f !== b && f.t <= t && f.state !== 'cut') f.state = 'miss'; });
      run.update(t, [across(...at(b, t))]);
      expect(b.state).toBe('cut');
      expect(run.lives).toBe(2 - i);
    });
    expect(run.combo).toBe(0);
    expect(run.over).toBe(true);
    expect(run.drain().filter((e) => e.e === 'bomb').length).toBe(3);
  });

  it('las bombas que caen solas no cuentan como fruta perdida', () => {
    const run = new SwordRun(STAGES[1], 'one');
    const b = run.fruits.find((f) => f.kind === 'bomba')!;
    run.update(b.t + 0.01, []);
    run.update(b.t + b.end + 0.01, []);
    expect(b.state).toBe('miss');
    expect(run.drain().some((e) => e.e === 'miss' && e.f === b)).toBe(false);
    expect(run.lives).toBe(3);
  });

  it('la fruta entra desde abajo y desde los lados, fuera de la pantalla', () => {
    const all = buildStage(STAGES[1]);
    expect(all.some((f) => f.x0 < -2)).toBe(true);
    expect(all.some((f) => f.x0 > 2)).toBe(true);
    expect(all.some((f) => Math.abs(f.x0) < 1 && f.y0 < 0)).toBe(true);
    // Desde un lado viene hacia el centro.
    for (const f of all) if (Math.abs(f.x0) > 2) expect(Math.sign(f.vx)).toBe(-Math.sign(f.x0));
  });

  it('la que rebota vuelve a subir delante del jugador y se puede cortar tras el bote', () => {
    const run = new SwordRun(STAGES[2], 'one');
    const f = run.fruits.find((x) => x.rebound > 0 && x.kind !== 'bomba')!;
    expect(f).toBeDefined();
    const after = f.t + f.land + f.rebound / GRAVITY; // en lo alto del bote
    const [x, y] = at(f, after);
    expect(Math.abs(x)).toBeLessThan(1.1);
    expect(y).toBeGreaterThan(0.6);
    run.fruits.forEach((o) => { if (o !== f && o.t <= after) o.state = 'miss'; });
    run.update(f.t + f.land - 0.05, []);
    run.update(f.t + f.land + 0.05, []);
    expect(run.drain().some((e) => e.e === 'bounce')).toBe(true);
    run.update(after, [across(x, y)]);
    expect(f.state).toBe('cut');
  });

  it('toda la fruta pasa por donde llegan los brazos y vuela lo bastante', () => {
    for (const st of STAGES) {
      for (const f of buildStage(st)) {
        const [x, y] = at(f, peak(f));
        expect(Math.abs(x)).toBeLessThan(0.9);
        expect(y).toBeGreaterThan(1.3);
        expect(y).toBeLessThan(2.0);
        // Tiempo al alcance de los brazos: lo justo para reaccionar.
        let reach = 0;
        for (let t = 0; t < f.end; t += 0.02) {
          const [px, py] = at(f, f.t + t);
          if (Math.abs(px) < 0.9 && py > 0.6 && py < 2.1) reach += 0.02;
        }
        expect(reach).toBeGreaterThan(0.75);
      }
    }
    expect(FRUIT_Z).toBeLessThan(-0.6);
  });

  it('cada escenario es siempre igual y más exigente que el anterior', () => {
    const n = STAGES.map((s) => buildStage(s));
    expect(buildStage(STAGES[1])).toEqual(n[1]);
    expect(n[1].length / STAGES[1].seconds).toBeGreaterThan(n[0].length / STAGES[0].seconds);
    expect(n[2].length / STAGES[2].seconds).toBeGreaterThan(n[1].length / STAGES[1].seconds);
    // Más bombas cuanto más difícil, y ninguna en el arranque.
    const share = (l: Fruit[]) => l.filter((f) => f.kind === 'bomba').length / l.length;
    expect(share(n[2])).toBeGreaterThan(share(n[0]));
    for (const l of n) expect(l.filter((f) => f.t < 8).every((f) => f.kind !== 'bomba')).toBe(true);
  });
});
