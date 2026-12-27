import { describe, expect, it } from 'vitest';
import { seeded } from '../src/audio/songs';
import type { Match } from '../src/modes/boxing/match';
import { OPPONENTS } from '../src/modes/boxing/opponents';
import { Tournament, TOURNEY_RECOVER, tourneyDifficulty, tourneyFoe, tourneyKey } from '../src/modes/boxing/tournament';
import { neutralBody, type PunchType } from '../src/pose/types';

const DT = 1 / 60;
type Skill = { rate: number; defend: number };

/** Juega el combate actual hasta el final con un jugador simulado. */
function play(m: Match, skill: Skill, rand: () => number) {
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
    const rate = open ? skill.rate * 3 : m.stamina < 45 ? 0 : skill.rate * 0.6;
    if (body.guard !== 'none' || rand() >= rate * DT) continue;
    m.punch({ k: 'punch', hand: rand() < 0.5 ? 'L' : 'R', type: types[Math.floor(rand() * 4)], power: 0.6, speed: 5, reach: 1 }, body);
  }
  // Deja correr la pausa final, como hace la escena.
  while (m.timer > 0) m.update(DT, body);
  return m;
}

function run(skill: Skill, seed: number, kicks = false) {
  const rand = seeded(seed);
  const t = new Tournament({ rand, kicks });
  const seen: { foe: string; difficulty: number; health: number }[] = [];
  while (!t.done && t.stage < 40) {
    seen.push({ foe: t.match.foeDef.id, difficulty: t.match.opt.difficulty, health: t.match.health });
    play(t.match, skill, rand);
    t.advance();
  }
  return { t, seen };
}

describe('torneo sin fin', () => {
  it('la dificultad sube con cada rival y tiene tope', () => {
    for (let s = 1; s < 30; s++) expect(tourneyDifficulty(s)).toBeGreaterThanOrEqual(tourneyDifficulty(s - 1));
    expect(tourneyDifficulty(0)).toBeLessThan(1);
    expect(tourneyDifficulty(8)).toBeGreaterThan(1.2);
    expect(tourneyDifficulty(100)).toBeLessThanOrEqual(1.45);
    expect(tourneyDifficulty(3, 1.1)).toBeCloseTo(tourneyDifficulty(3) * 1.1);
  });

  it('los rivales salen en orden y al dar la vuelta son más duros', () => {
    OPPONENTS.forEach((o, i) => expect(tourneyFoe(i)).toBe(o));
    const again = tourneyFoe(OPPONENTS.length);
    expect(again.id).toBe(OPPONENTS[0].id);
    expect(again.health).toBeGreaterThan(OPPONENTS[0].health);
    expect(again.power).toBeGreaterThan(OPPONENTS[0].power);
    expect(OPPONENTS[0].health).toBe(95); // el original no se toca
  });

  it('combates de un asalto, y con patadas si se pide', () => {
    const t = new Tournament({ kicks: true });
    expect(t.match.opt.rounds).toBe(1);
    expect(t.match.opt.kicks).toBe(true);
    expect(tourneyKey(true)).toBe('torneo-kick');
    expect(tourneyKey(false)).toBe('torneo');
  });

  it('quedarse quieto acaba en el primer combate sin ganar a nadie', () => {
    const { t, seen } = run({ rate: 0, defend: 0 }, 3);
    expect(t.done).toBe(true);
    expect(t.wins).toBe(0);
    expect(seen).toHaveLength(1);
    expect(t.advance()).toBe(false); // ya no hay más
  });

  it('un buen jugador gana varios seguidos, pero acaba cayendo', () => {
    const { t, seen } = run({ rate: 1.9, defend: 0.85 }, 11);
    expect(t.done).toBe(true);
    expect(t.wins).toBeGreaterThanOrEqual(3);
    expect(t.wins).toBeLessThan(40);
    expect(seen).toHaveLength(t.wins + 1);
    seen.forEach((s, i) => {
      expect(s.foe).toBe(tourneyFoe(i).id);
      expect(s.difficulty).toBeCloseTo(tourneyDifficulty(i));
    });
    expect(t.points).toBeGreaterThan(t.wins * 1000);
    expect(t.score).toBe(t.points);
  });

  it('la vida se arrastra de un combate a otro, con algo de recuperación', () => {
    const rand = seeded(5);
    const t = new Tournament({ rand });
    let tries = 0;
    while (tries++ < 20) {
      const m = play(t.match, { rate: 1.9, defend: 0.7 }, rand);
      const left = m.health;
      if (!t.advance()) break;
      expect(t.match).not.toBe(m);
      expect(t.match.health).toBeCloseTo(Math.min(100, left + TOURNEY_RECOVER));
      expect(t.recovered).toBe(Math.round(t.match.health - left));
      expect(t.match.stamina).toBe(100);
      if (left + TOURNEY_RECOVER < 100) return;
    }
    throw new Error('no hubo ningún combate con la vida tocada');
  });

  it('advance no hace nada a mitad de combate', () => {
    const t = new Tournament({ rand: seeded(1) });
    t.match.update(1, neutralBody());
    expect(t.advance()).toBe(false);
    expect(t.stage).toBe(0);
    expect(t.done).toBe(false);
  });
});
