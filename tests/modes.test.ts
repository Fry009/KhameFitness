import { describe, expect, it } from 'vitest';
import { BACKGROUND, parseTheme, seeded, SONGS } from '../src/audio/songs';
import { defaultProfile, applyWorkout, goalProgress, levelOf, streak, xpForLevel } from '../src/fitness/progress';
import { FitnessTracker } from '../src/fitness/tracker';
import { AdventureRun, bossSafe, enemySafe, gearOf } from '../src/modes/adventure/run';
import { WORLDS } from '../src/modes/adventure/worlds';
import { defended, Match } from '../src/modes/boxing/match';
import { OPPONENTS } from '../src/modes/boxing/opponents';
import { buildRoutine } from '../src/modes/gym/routine';
import { GymSession } from '../src/modes/gym/session';
import { buildChart, type Level } from '../src/modes/rhythm/chart';
import { RhythmRun } from '../src/modes/rhythm/run';
import { neutralBody, type BodyState, type PunchMove, type PunchType } from '../src/pose/types';

const punch = (hand: 'L' | 'R', type: PunchType = 'jab', power = 0.6): PunchMove => ({ k: 'punch', hand, type, power, speed: 5, reach: 1 });
const DT = 1 / 60;

type Skill = { rate: number; defend: number; /** Pega en los huecos y para a respirar. */ smart?: boolean };
function fight(foe: number, skill: Skill, seed: number, difficulty = 1, kicks = false) {
  const rand = seeded(seed);
  const m = new Match(OPPONENTS[foe], { rounds: 3, roundSeconds: 60, restSeconds: 5, difficulty, rand, kicks });
  const body = neutralBody();
  const types: PunchType[] = ['jab', 'cross', 'hook', 'uppercut'];
  let react = false;
  let steps = 0;
  while (m.phase !== 'over' && steps++ < 60 * 600) {
    m.update(DT, body);
    for (const e of m.drain()) if (e.e === 'telegraph') react = rand() < skill.defend;
    const threat = m.foe === 'telegraph' || m.foe === 'strike';
    body.guard = threat && react ? (/^(body|front)/.test(m.attack ?? '') ? 'low' : 'high') : 'none';
    const open = m.foe === 'recover' || m.foe === 'stunned';
    const rate = !skill.smart ? skill.rate : open ? skill.rate * 3 : m.stamina < 45 ? 0 : skill.rate * 0.6;
    if (body.guard !== 'none' || rand() >= rate * DT) continue;
    if (kicks && rand() < 0.2) m.kick({ k: 'kick', side: 'R', type: rand() < 0.5 ? 'front' : 'round', speed: 6, power: 0.6 }, body);
    else m.punch(punch(rand() < 0.5 ? 'L' : 'R', types[Math.floor(rand() * 4)]), body);
  }
  return m;
}
const winRate = (foe: number, skill: Skill, d = 1) => {
  let w = 0;
  for (let s = 1; s <= 30; s++) if (fight(foe, skill, s * 991, d).winner === 'player') w++;
  return w / 30;
};

describe('boxeo', () => {
  it('siempre termina y quedarse quieto pierde', () => {
    for (let f = 0; f < OPPONENTS.length; f++) {
      const m = fight(f, { rate: 0, defend: 0 }, 5);
      expect(m.phase).toBe('over');
      expect(m.winner).toBe('foe');
    }
  });
  it('dificultad creciente: el primero es asequible y el último exige defenderse', () => {
    expect(winRate(0, { rate: 1, defend: 0.3 })).toBeGreaterThan(0.8);
    expect(winRate(8, { rate: 1, defend: 0.2 })).toBeLessThan(0.35);
    expect(winRate(8, { rate: 1.9, defend: 0.85, smart: true })).toBeGreaterThan(0.75);
  });
  it('machacar sin parar se paga: sin fuerza no pegas ni aguantas', () => {
    expect(winRate(8, { rate: 3.5, defend: 0.85 })).toBeLessThan(0.15);
    expect(winRate(0, { rate: 3.5, defend: 0.85 })).toBeGreaterThan(0.9);
  });
  it('un combate da para hacer ejercicio', () => {
    for (const [f, least] of [[0, 25], [4, 45], [8, 60]]) {
      const m = fight(f, { rate: 1.6, defend: 0.8 }, 77);
      const seconds = (m.round - 1) * 60 + (60 - m.clock);
      expect(seconds).toBeGreaterThan(least);
    }
  });
  it('cada ataque se evita como toca', () => {
    const b = (p: Partial<BodyState>) => ({ ...neutralBody(), ...p });
    expect(defended('hookL', b({ crouch: 0.8 }))).toBe('evade');
    expect(defended('hookL', b({ x: 1 }))).toBeNull(); // hacia el golpe
    expect(defended('hookL', b({ x: -1 }))).toBe('evade');
    expect(defended('bodyR', b({ guard: 'high' }))).toBeNull();
    expect(defended('bodyR', b({ guard: 'low' }))).toBe('guard');
    expect(defended('jabL', b({}))).toBeNull();
  });
  it('con patadas el combate sigue equilibrado', () => {
    const wins = (foe: number, skill: Skill) =>
      Array.from({ length: 30 }, (_, i) => fight(foe, skill, (i + 1) * 991, 1, true)).filter((m) => m.winner === 'player').length / 30;
    expect(wins(0, { rate: 1, defend: 0.3 })).toBeGreaterThan(0.8);
    expect(wins(8, { rate: 1, defend: 0.2 })).toBeLessThan(0.35);
    expect(wins(8, { rate: 1.9, defend: 0.85, smart: true })).toBeGreaterThan(0.6);
  });
  it('patadas: la alta se esquiva agachado y la frontal se para abajo', () => {
    const b = (p: Partial<BodyState>) => ({ ...neutralBody(), ...p });
    expect(defended('highL', b({ crouch: 0.8 }))).toBe('evade');
    expect(defended('highL', b({ guard: 'high' }))).toBe('guard');
    expect(defended('frontR', b({ crouch: 0.8 }))).toBeNull();
    expect(defended('frontR', b({ guard: 'low' }))).toBe('guard');
    expect(defended('frontR', b({ x: 1 }))).toBe('evade');
  });
  it('la patada pega más y agachado se entra por debajo de la guardia', () => {
    const start = () => {
      const m = new Match(OPPONENTS[0], { rounds: 1, roundSeconds: 60, restSeconds: 5, difficulty: 1, rand: () => 0.99 });
      while (m.phase !== 'fight') m.update(DT, neutralBody());
      return m;
    };
    const a = start();
    a.punch(punch('R', 'cross'), neutralBody());
    const b = start();
    b.kick({ k: 'kick', side: 'R', type: 'round', speed: 6, power: 0.6 }, neutralBody());
    expect(b.foeHealth).toBeLessThan(a.foeHealth);
    expect(b.stamina).toBeLessThan(a.stamina);
    const c = start();
    c.foe = 'block';
    c.punch(punch('R', 'cross'), { ...neutralBody(), crouch: 0.8 });
    expect(c.drain().some((e) => e.e === 'hit' && e.body)).toBe(true);
  });
  it('los listos buscan el hueco de la guardia y los novatos no', () => {
    const toBody = (foe: number) => {
      let body = 0, all = 0;
      for (let s = 1; s <= 12; s++) {
        const m = new Match(OPPONENTS[foe], { rounds: 1, roundSeconds: 60, restSeconds: 5, difficulty: 1, rand: seeded(s * 77) });
        while (m.phase !== 'over') {
          m.health = 100;
          m.update(DT, { ...neutralBody(), guard: 'high' });
          for (const e of m.drain()) if (e.e === 'telegraph') { all++; if (e.attack.startsWith('body')) body++; }
        }
      }
      return body / all;
    };
    const vera = OPPONENTS.findIndex((o) => o.id === 'vera');
    const even = OPPONENTS[vera].combos.flat().filter((a) => a.startsWith('body')).length / OPPONENTS[vera].combos.flat().length;
    expect(toBody(vera)).toBeGreaterThan(even * 1.25);
    expect(toBody(0)).toBe(0);
  });
  it('cubrirse a la altura equivocada para la mitad', () => {
    const hurt = (guard: BodyState['guard']) => {
      const m = new Match(OPPONENTS[4], { rounds: 1, roundSeconds: 60, restSeconds: 5, difficulty: 1, rand: () => 0.1 });
      for (;;) {
        m.update(DT, { ...neutralBody(), guard });
        for (const e of m.drain()) if (e.e === 'hurt') return e.damage;
      }
    };
    expect(hurt('high')).toBeCloseTo(hurt('none') / 2);
  });
  it('se puede levantar de una caída con esfuerzo real', () => {
    const m = new Match(OPPONENTS[0], { rounds: 1, roundSeconds: 60, restSeconds: 5, difficulty: 1 });
    m.health = 1;
    while (m.phase !== 'playerDown') m.update(DT, neutralBody());
    for (let i = 0; i < 16; i++) m.punch(punch('L'), neutralBody());
    m.update(DT, neutralBody());
    expect(m.phase).toBe('fight');
    expect(m.health).toBeGreaterThan(30);
  });
});

describe('ritmo', () => {
  const levels: Level[] = ['facil', 'normal', 'dificil'];
  it('coreografías humanas, deterministas y con dificultad creciente', () => {
    for (const song of SONGS) {
      const counts = levels.map((l) => {
        const c = buildChart(song, l);
        expect(buildChart(song, l)).toEqual(c);
        expect(c.obstacles.length).toBeGreaterThan(2);
        for (let i = 1; i < c.notes.length; i++) expect(c.notes[i].t - c.notes[i - 1].t).toBeGreaterThan(0.2);
        for (const o of c.obstacles) expect(c.notes.some((n) => n.t > o.t - 0.3 && n.t < o.t + o.dur)).toBe(false);
        return c.notes.length;
      });
      expect(counts[0]).toBeLessThan(counts[1]);
      expect(counts[1]).toBeLessThan(counts[2]);
    }
  });
  it('partida perfecta y partida sin moverse', () => {
    const chart = buildChart(SONGS[0], 'normal');
    const good = new RhythmRun(chart, 'normal', 0.1);
    const bad = new RhythmRun(chart, 'normal', 0.1);
    const type = { recto: 'jab', gancho: 'hook', uppercut: 'uppercut' } as const;
    let i = 0;
    for (let t = 0; t < chart.duration + 1; t += DT) {
      while (chart.notes[i] && chart.notes[i].t + 0.1 <= t) {
        good.punch(chart.notes[i].hand, type[chart.notes[i].shape], t);
        i++;
      }
      const o = chart.obstacles.find((x) => t > x.t && t < x.t + x.dur + 0.15);
      const b = neutralBody();
      if (o) { b.crouch = o.kind === 'agachar' ? 1 : 0; b.x = o.kind === 'izquierda' ? -1 : o.kind === 'derecha' ? 1 : 0; }
      good.update(t, b);
      bad.update(t, neutralBody());
    }
    expect(good.grade).toBe('S');
    expect(good.crashed).toBe(0);
    expect(good.maxCombo).toBe(chart.notes.length);
    expect(bad.score).toBe(0);
    expect(bad.crashed).toBe(chart.obstacles.length);
  });
});

describe('gimnasio', () => {
  it.each([5, 10, 15, 20, 30])('rutina de %i minutos exacta', (min) => {
    for (const focus of ['mixto', 'boxeo', 'cardio', 'piernas', 'agilidad'] as const)
      for (const rest of [0, 10, 20, 40]) {
        const r = buildRoutine(min, focus, 'media', rest);
        expect(r.reduce((s, b) => s + b.seconds, 0)).toBe(min * 60);
        expect(r.every((b) => b.seconds > 0)).toBe(true);
        expect(r[0].stage).toBe('calentamiento');
        expect(r[r.length - 1].stage).toBe('calma');
      }
  });
  it('cuenta solo el ejercicio pedido y acaba a su hora', () => {
    const s = new GymSession([
      { kind: 'work', exercise: 'sentadillas', seconds: 10, stage: 'principal' },
      { kind: 'rest', exercise: 'combos', seconds: 5, stage: 'principal' },
      { kind: 'work', exercise: 'combos', seconds: 10, stage: 'principal' },
    ], 'media', 'orthodox');
    const b = neutralBody();
    s.move({ k: 'squat', depth: 1 }, b);
    s.move(punch('L'), b);
    expect(s.reps).toBe(1);
    for (let t = 0; t < 15.1; t += DT) s.update(DT);
    expect(s.block.exercise).toBe('combos');
    s.move(punch('L'), b);
    s.move(punch('R', 'cross'), b);
    expect(s.combosDone).toBe(1);
    for (let t = 0; t < 10; t += DT) s.update(DT);
    expect(s.over).toBe(true);
  });
});

describe('aventura', () => {
  it.each(WORLDS.map((w) => [w.name, w] as const))('%s se completa jugando bien', (_n, w) => {
    const run = new AdventureRun(w, gearOf({}), true, seeded(9));
    const b = neutralBody();
    let next = 0;
    let t = 0;
    for (; !run.over && t < 900; t += DT) {
      b.run = 0.7;
      const e = run.entities.find((x) => x.state === 'on' && x.kind !== 'coin' && x.d - run.d < 4);
      b.crouch = e?.kind === 'beam' ? 1 : 0;
      b.x = e?.kind === 'wall' ? e.lane : 0;
      b.guard = 'none';
      if (e?.kind === 'hurdle' && e.d - run.d < 2) run.move({ k: 'knee', side: 'L' });
      if (run.phase === 'boss' && (run.bossState === 'telegraph' || run.bossState === 'strike')) {
        const a = run.bossAttack;
        b.crouch = a === 'barrido' ? 1 : 0;
        b.x = a === 'izquierda' ? 1 : a === 'derecha' ? -1 : 0;
        b.guard = a === 'proyectil' ? 'high' : 'none';
        expect(bossSafe(a, b)).toBe(true);
      } else if (t > next) {
        next = t + 0.5;
        run.move(punch(Math.random() < 0.5 ? 'L' : 'R'));
      }
      run.update(DT, b);
    }
    expect(run.phase).toBe('won');
    expect(run.stars).toBe(3);
    expect(t / 60).toBeGreaterThan(1.2);
    expect(t / 60).toBeLessThan(7);
  });
  it('patadas y ganchos hacen más daño, y esquivar da ventaja', () => {
    const boss = () => {
      const r = new AdventureRun(WORLDS[0], gearOf({}));
      r.phase = 'boss';
      r.bossState = 'open';
      return r;
    };
    const hit = (m: Parameters<AdventureRun['move']>[0]) => {
      const r = boss();
      const from = r.bossHp;
      r.move(m);
      return from - r.bossHp;
    };
    const jab = hit(punch('L', 'jab'));
    const hook = hit(punch('L', 'hook'));
    const upper = hit(punch('L', 'uppercut'));
    const kick = hit({ k: 'kick', side: 'R', type: 'front', speed: 6, power: 0.6 });
    expect(hook).toBeGreaterThan(jab);
    expect(upper).toBeGreaterThan(hook);
    expect(kick).toBeGreaterThan(upper);

    const b = (p: Partial<BodyState>) => ({ ...neutralBody(), ...p });
    expect(enemySafe('alto', b({ crouch: 0.8 }))).toBe(true);
    expect(enemySafe('izquierda', b({ x: 0.8 }))).toBe(true);
    expect(enemySafe('izquierda', b({ x: -0.8 }))).toBe(false);
    expect(enemySafe('derecha', b({ guard: 'high' }))).toBe(true);
    const run = new AdventureRun(WORLDS[0], gearOf({}), true, seeded(3));
    for (let t = 0; t < 400 && !run.countering; t += DT) {
      const e = run.blocker;
      if (e && e.kind !== 'enemy') run.move(punch('L'));
      run.update(DT, b({ run: 1, guard: 'high' }));
      run.hearts = 5;
    }
    expect(run.countering).toBe(true);
  });
  it('sin correr se avanza despacio, corriendo mucho más, y sin defenderse se pierde', () => {
    const still = new AdventureRun(WORLDS[0], gearOf({}));
    const fast = new AdventureRun(WORLDS[0], gearOf({}));
    for (let t = 0; t < 2; t += DT) {
      still.update(DT, neutralBody());
      fast.update(DT, { ...neutralBody(), run: 1 });
    }
    expect(still.d).toBeGreaterThan(1);
    expect(fast.d).toBeGreaterThan(still.d * 2.5);
    const run = new AdventureRun(WORLDS[0], gearOf({}));
    for (let t = 0; t < 300 && !run.over; t += DT) {
      run.update(DT, { ...neutralBody(), run: 1 });
      if (run.blocker) run.move(punch('L'));
    }
    expect(run.phase).toBe('lost');
  });
});

describe('progreso físico', () => {
  const session = (at: number, minutes = 5) => {
    const tr = new FitnessTracker(70, 'media');
    for (let t = 0; t < minutes * 60; t += 0.5) {
      tr.move(punch(t % 1 ? 'L' : 'R'));
      tr.update(0.5, neutralBody());
    }
    return { ...tr.finish('gym', 'x', 10, true), at };
  };
  it('calorías en un rango creíble', () => {
    const idle = new FitnessTracker(70, 'media');
    for (let i = 0; i < 600; i++) idle.update(1, neutralBody());
    expect(idle.counters.calories).toBeLessThan(20);
    expect(idle.counters.activeSeconds).toBe(0);
    const r = session(0, 10);
    expect(r.calories).toBeGreaterThan(70); // boxeo de 10 min con 70 kg: ~90-130 kcal
    expect(r.calories).toBeLessThan(135);
  });
  it('niveles, racha, objetivos y logros', () => {
    expect(levelOf(0).level).toBe(1);
    expect(levelOf(xpForLevel(5)).level).toBe(5);
    const now = new Date(2026, 11, 24, 18).getTime();
    const day = 864e5;
    expect(streak([{ at: now - day }, { at: now - 2 * day }], now)).toBe(2);
    expect(streak([{ at: now - 2 * day }], now)).toBe(0);
    const p = defaultProfile();
    p.goals.dailyMinutes = 4;
    const r = session(now);
    const out = applyWorkout(p, r, [r]);
    expect(out.rewards.goalsMet).toContain('Minutos activos hoy');
    expect(out.rewards.achievements.map((a) => a.id)).toContain('cien');
    expect(out.profile.totals.sessions).toBe(1);
    expect(p.totals.sessions).toBe(0);
    expect(goalProgress(out.profile, [r], now)[2].value).toBe(1);
  });
});

describe('Onda Khame', () => {
  const jack = { k: 'jack' } as const;
  const wave = { k: 'wave', power: 0.8 } as const;
  const jab = { k: 'punch', hand: 'L', type: 'jab', speed: 6, power: 1, reach: 1 } as const;
  const runTo = (r: AdventureRun, stop: () => boolean) => {
    const body = { ...neutralBody(), run: 1, guard: 'high' as const };
    for (let i = 0; i < 60 * 240 && !stop(); i++) {
      if (r.blocker && r.blocker.kind !== 'enemy') r.move(jab);
      r.hearts = 5;
      r.update(1 / 60, body);
    }
  };
  it('el primer monstruo la enseña: no ataca, no cae a puñetazos y la onda lo vence', () => {
    const r = new AdventureRun(WORLDS[0], gearOf({}), true, seeded(4), true);
    runTo(r, () => r.lesson);
    expect(r.lesson).toBe(true);
    const foe = r.blocker!;
    for (let i = 0; i < 30; i++) r.move(jab);
    expect(foe.state).toBe('on');
    r.drain();
    r.move(wave);
    expect(r.drain().map((e) => e.e)).toEqual(['noCharge']);
    for (let i = 0; i < 4; i++) r.move(jack);
    expect(r.charge).toBe(3);
    r.move(wave);
    expect(r.drain().map((e) => e.e)).toEqual(['charge', 'charge', 'charge', 'wave', 'learned', 'smash']);
    expect([foe.state, r.charge, r.lesson]).toEqual(['done', 0, false]);
  });
  it('si no se consigue, la lección termina sola', () => {
    const r = new AdventureRun(WORLDS[0], gearOf({}), true, seeded(4), true);
    runTo(r, () => r.lesson);
    runTo(r, () => !r.lesson);
    expect(r.lesson).toBe(false);
  });
  it('contra el jefe pega más que cualquier golpe, también cubierto', () => {
    const r = new AdventureRun(WORLDS[5], gearOf({}));
    r.phase = 'boss';
    const hit = (m: Parameters<AdventureRun['move']>[0]) => { const hp = r.bossHp; r.move(m); return hp - r.bossHp; };
    const kick = hit({ k: 'kick', side: 'R', type: 'round', speed: 9, power: 1 });
    for (let i = 0; i < 3; i++) r.move(jack);
    expect(hit(wave)).toBeGreaterThan(kick * 3);
  });
});

describe('combinaciones del gimnasio', () => {
  it('un roce flojo con la otra mano no reinicia la combinación', () => {
    const s = new GymSession([{ kind: 'work', exercise: 'combos', seconds: 30, stage: 'principal' }], 'media', 'orthodox');
    const punch = (hand: 'L' | 'R', power: number) =>
      s.move({ k: 'punch', hand, type: hand === 'L' ? 'jab' : 'cross', speed: 3, reach: 1, up: 0, power }, neutralBody());
    punch('L', 0.6);
    expect(s.comboAt).toBe(1);
    punch('L', 0.2); // el combo 1 pide ahora la derecha
    expect(s.comboAt).toBe(1);
    punch('L', 0.8);
    expect(s.comboAt).toBe(0);
  });
});

describe('clase de fitboxing', () => {
  it('dura lo pedido, va por rondas y alterna combinaciones con cardio', async () => {
    const { buildRoutine } = await import('../src/modes/gym/routine');
    for (const minutes of [5, 10, 20, 30]) {
      const blocks = buildRoutine(minutes, 'fitboxing', 'media', 15);
      expect(blocks.reduce((s, b) => s + b.seconds, 0)).toBe(minutes * 60);
      const rounds = blocks.filter((b) => b.exercise === 'combos' && b.kind === 'work');
      expect(rounds.length).toBeGreaterThanOrEqual(2);
      expect(rounds.map((b) => b.round)).toEqual(rounds.map((_, i) => i + 1));
      expect(blocks.every((b) => b.seconds > 0)).toBe(true);
      // Tras cada ronda de combinaciones, un arreón de cardio.
      for (const r of rounds) expect(blocks[blocks.indexOf(r) + 1].exercise).not.toBe('combos');
    }
  });
  it('las primeras rondas usan combinaciones cortas', () => {
    const s = new GymSession([{ kind: 'work', exercise: 'combos', seconds: 60, stage: 'principal', round: 1, rounds: 3 }], 'media', 'orthodox');
    const lengths = new Set<number>();
    for (let i = 0; i < 12; i++) {
      lengths.add(s.combo.length);
      for (const c of [...s.combo]) s.move({ k: 'punch', hand: c.hand, type: c.type, speed: 4, reach: 1, up: 0, power: 0.6 }, neutralBody());
    }
    expect(Math.max(...lengths)).toBeLessThanOrEqual(3);
  });
});

describe('música', () => {
  it('cada tema escrito tiene compases completos y encaja con sus acordes', () => {
    for (const song of [...SONGS, ...Object.values(BACKGROUND)]) {
      if (!song.theme) continue;
      expect(song.theme.length % song.chords.length).toBe(0);
      for (const bar of song.theme) expect(bar.split(' ')).toHaveLength(16);
      for (const bar of parseTheme(song.theme)) for (const n of bar) if (n) expect(Number.isFinite(n.d)).toBe(true);
    }
  });
});
