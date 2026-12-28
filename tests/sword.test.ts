import { describe, expect, it } from 'vitest';
import { Blades, BLADE, type Sword, type V3 } from '../src/modes/sword/blade';
import { at, buildStage, FRUIT_Z, slices, STAGES, SwordRun, type Fruit } from '../src/modes/sword/run';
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
  ({ hand, on: true, prevGrip: from[0], prevTip: from[1], grip: to[0], tip: to[1], speed, slashing: speed >= 2 });
/** Un tajo de lado a lado que pasa por (x, y) con la punta. */
const across = (x: number, y: number, speed = 4): Sword =>
  sword([[x - 0.9, y - 0.3, -0.4], [x - 0.5, y, -1.2]], [[x + 0.1, y - 0.3, -0.4], [x + 0.5, y, -1.2]], speed);
/** ¿Está al alcance de la hoja? */
const near = ([x, y]: [number, number]) => Math.abs(x) < 0.9 && y > 0.6 && y < 2.1;
/** Instante en medio de su primer paso por delante del jugador. */
const peak = (f: Fruit) => {
  let a = 0;
  while (a < f.end && !near(at(f, f.t + a))) a += 0.01;
  let b = a;
  while (b < f.end && near(at(f, f.t + b))) b += 0.01;
  return f.t + (a + b) / 2;
};
/** Mueve la espada durante `secs` con poses a `fps`; dice si en algún momento ha cortado. */
function wield(style: 'one' | 'two', secs: number, fps: number, at: (t: number) => { x: number; y: number; body?: number }) {
  const b = new Blades(style, 'R');
  let cut = false;
  let w = pose({}), body = 0;
  for (let i = 0, last = -1; i < secs * 60; i++) {
    const k = Math.floor((i / 60) * fps);
    if (k !== last) {
      last = k;
      const p = at(k / fps);
      // Coordenadas del detector: la derecha del jugador es X negativa, y arriba, Y negativa.
      const wrist = (o: number): [number, number, number] => [-p.x + o, -0.45 - p.y, -0.4];
      w = pose({ [LM.wristL]: wrist(0.04), [LM.wristR]: wrist(-0.04), [LM.elbowL]: [0.12 - p.x * 0.4, -0.25, -0.15], [LM.elbowR]: [-0.12 - p.x * 0.4, -0.25, -0.15] });
      body = p.body ?? 0;
    }
    b.update(w, 1 / 60, body);
    cut ||= b.swords[0].slashing;
  }
  return cut;
}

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
    expect(y).toBeGreaterThan(1);
    run.update(t, [across(x, y)]);
    expect(f.state).toBe('cut');
    expect(run.drain()[0]).toMatchObject({ e: 'cut' });
    run.update(g.t + g.end + 0.01, []);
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

  it('la espada puesta en medio, moviéndose despacio, temblando o andando con ella, no corta', () => {
    for (const style of ['one', 'two'] as const) for (const fps of [15, 20, 30]) {
      expect(wield(style, 3, fps, () => ({ x: 0, y: 0 }))).toBe(false);
      // Paseándola de lado a lado en un segundo y medio.
      expect(wield(style, 3, fps, (t) => ({ x: 0.35 * Math.sin((t * Math.PI) / 1.5), y: 0.05 }))).toBe(false);
      // Temblor de la cámara, de una pose a la siguiente.
      expect(wield(style, 3, fps, (t) => ({ x: Math.round(t * fps) % 2 ? 0.03 : -0.03, y: 0 }))).toBe(false);
      // Dos pasos a un lado con la espada quieta.
      expect(wield(style, 2, fps, (t) => ({ x: 0, y: 0, body: t < 0.5 ? 0 : 2 }))).toBe(false);
    }
  });

  it('un tajo rápido corta en cualquier dirección, aunque lleguen pocas poses', () => {
    const go = (t: number) => Math.max(0, Math.min(1, (t - 0.5) / 0.25));
    for (const style of ['one', 'two'] as const) for (const fps of [15, 20, 30]) {
      expect(wield(style, 1.2, fps, (t) => ({ x: 0.4 - 0.8 * go(t), y: 0 }))).toBe(true);
      expect(wield(style, 1.2, fps, (t) => ({ x: -0.4 + 0.8 * go(t), y: 0 }))).toBe(true);
      expect(wield(style, 1.2, fps, (t) => ({ x: 0, y: 0.4 - 0.8 * go(t) }))).toBe(true);
      expect(wield(style, 1.2, fps, (t) => ({ x: 0.3 - 0.6 * go(t), y: 0.35 - 0.6 * go(t) }))).toBe(true);
    }
  });

  it('dos frutas del mismo tajo cuentan juntas; las de dos tajos seguidos, no', () => {
    for (const [stroke, multi] of [[1, 2], [2, 1]]) {
      const run = new SwordRun(STAGES[0], 'one');
      const [f, g] = run.fruits.filter((x) => x.kind !== 'bomba');
      Object.assign(g, { ...f, id: g.id, t: f.t + 0.1 });
      const t = peak(f);
      run.fruits.forEach((o) => { if (o !== f && o !== g) o.state = 'miss'; });
      g.state = 'miss';
      run.update(t, [Object.assign(across(...at(f, t)), { stroke: 1 })]);
      g.state = 'on';
      const s = Object.assign(across(...at(g, t + 0.1)), { stroke });
      // La misma espada, que sigue su tajo o empieza otro.
      const same = (run as unknown as { swing: Map<Sword, unknown> }).swing;
      const [[, last]] = [...same];
      same.set(s, last);
      run.update(t + 0.1, [s]);
      expect(run.drain().filter((e) => e.e === 'cut').map((e) => (e as { multi: number }).multi)).toEqual([1, multi]);
    }
  });

  it('la mano quieta no corta aunque la punta pase rápido', () => {
    const flick = sword([[0, 1.2, -0.5], [-0.6, 1.8, -1]], [[0.02, 1.2, -0.5], [0.6, 1.8, -1]], 6);
    expect(slices(flick, 0, 1.2, 0.1)).toBeNull();
    expect(slices(flick, 0, 1.8, 0.1)).not.toBeNull();
  });

  it('un tajo lento solo empuja, y moverse rápido da tajo limpio', () => {
    const run = new SwordRun(STAGES[0], 'one');
    const f = run.fruits[0];
    const [x, y] = at(f, peak(f));
    run.update(peak(f), [across(x, y, 0.6)]);
    expect(f.state).toBe('on');
    run.update(peak(f) + 0.01, [across(...at(f, peak(f) + 0.01), 6)]);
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

  it('la fruta entra de todas partes, siempre desde fuera de la pantalla', () => {
    for (const st of STAGES) {
      const all = buildStage(st);
      const some = (ok: (f: Fruit) => boolean) => expect(all.filter(ok).length).toBeGreaterThan(1);
      some((f) => Math.abs(f.x0) < 1 && f.y0 < 0); // desde abajo
      some((f) => Math.abs(f.x0) < 1 && f.y0 > 2.2); // desde arriba
      for (const side of [-1, 1]) {
        some((f) => f.x0 * side > 1.8 && f.y0 < 0.3); // esquina de abajo
        some((f) => f.x0 * side > 1.8 && f.y0 > 0.3 && f.y0 < 1.5); // de lado
        some((f) => f.x0 * side > 1.8 && f.y0 > 2.2); // esquina de arriba
      }
      for (const f of all) {
        expect(Math.abs(f.x0) > 1.8 || f.y0 < 0 || f.y0 > 2.3).toBe(true);
        if (Math.abs(f.x0) > 1.8) expect(Math.sign(f.vx)).toBe(-Math.sign(f.x0));
      }
      for (let i = 1; i < all.length; i++) expect(all[i].t).toBeGreaterThanOrEqual(all[i - 1].t);
      // Nunca más piezas a la vez de las que caben en la escena.
      for (let t = 0; t < st.seconds + 4; t += 0.1) expect(all.filter((f) => f.t <= t && t < f.t + f.end + 1.6).length).toBeLessThanOrEqual(18);
    }
  });

  it('la que rebota vuelve a subir delante del jugador y se puede cortar tras el bote', () => {
    const run = new SwordRun(STAGES[2], 'one');
    const f = run.fruits.find((x) => x.rebound > 0 && x.kind !== 'bomba')!;
    expect(f).toBeDefined();
    const after = f.t + f.land + f.rebound / f.g; // en lo alto del bote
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
        expect(near(at(f, peak(f)))).toBe(true);
        // Tiempo al alcance de los brazos: lo justo para reaccionar.
        let reach = 0;
        for (let t = 0; t < f.end; t += 0.02) {
          if (near(at(f, f.t + t))) reach += 0.02;
        }
        expect(reach).toBeGreaterThan(1);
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
