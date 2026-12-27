import { Match } from './match';
import { OPPONENTS, type Opponent } from './opponents';

/** Un solo asalto por combate: el torneo tiene que fluir. */
export const TOURNEY_ROUND = 75;
/** Vida que se recupera entre combate y combate. */
export const TOURNEY_RECOVER = 30;
/** Segundos de presentación del siguiente rival. */
export const TOURNEY_INTRO = 5;
const START = 0.8;
const STEP = 0.06;
const CAP = 1.45;

export interface TournamentOptions {
  /** Multiplicador base (intensidad del perfil). */
  difficulty?: number;
  kicks?: boolean;
  roundSeconds?: number;
  rand?: () => number;
}

/** Clave del récord en `profile.records`: rivales ganados seguidos. */
export const tourneyKey = (kicks: boolean) => (kicks ? 'torneo-kick' : 'torneo');

/** Dificultad del combate número `stage` (desde 0): sube poco a poco hasta un tope. */
export const tourneyDifficulty = (stage: number, base = 1) => base * Math.min(CAP, START + STEP * stage);

/** Los rivales salen en orden; al dar la vuelta vuelven más fuertes y con más aguante. */
export function tourneyFoe(stage: number): Opponent {
  const o = OPPONENTS[stage % OPPONENTS.length];
  const lap = Math.floor(stage / OPPONENTS.length);
  return lap ? { ...o, health: Math.round(o.health * (1 + 0.12 * lap)), power: o.power * (1 + 0.08 * lap) } : o;
}

/** Torneo sin fin: un rival tras otro, cada uno más duro, hasta que pierdes. */
export class Tournament {
  /** Combate actual, desde 0. */
  stage = 0;
  /** Rivales ganados. */
  wins = 0;
  /** Puntos de los combates ya terminados. */
  points = 0;
  /** Vida recuperada antes del combate actual. */
  recovered = 0;
  done = false;
  match: Match;

  constructor(readonly opt: TournamentOptions = {}) {
    this.match = this.build(100);
  }

  private build(health: number) {
    const m = new Match(tourneyFoe(this.stage), {
      rounds: 1, roundSeconds: this.opt.roundSeconds ?? TOURNEY_ROUND, restSeconds: 0,
      difficulty: tourneyDifficulty(this.stage, this.opt.difficulty), kicks: this.opt.kicks, rand: this.opt.rand,
    });
    m.health = health;
    if (this.stage) m.timer = TOURNEY_INTRO;
    return m;
  }

  /** Puntos totales, contando el combate en marcha. */
  get score() {
    return this.points + (this.done ? 0 : this.match.score);
  }

  /** Tras acabar un combate: si sigues en pie, prepara el siguiente y devuelve true. */
  advance(): boolean {
    const m = this.match;
    if (this.done || m.phase !== 'over') return false;
    this.points += m.score;
    // Un nulo también vale: sigues en pie.
    if (m.winner === 'foe') {
      this.done = true;
      return false;
    }
    this.wins++;
    this.stage++;
    const health = Math.min(100, m.health + TOURNEY_RECOVER);
    this.recovered = Math.round(health - m.health);
    this.match = this.build(health);
    return true;
  }
}
