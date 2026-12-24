import type { BodyState, Hand, KickMove, PunchMove } from '../../pose/types';
import { clamp } from '../../pose/types';
import { isKick, type Strike } from '../blows';
import type { Attack, Opponent } from './opponents';

export type Phase = 'intro' | 'fight' | 'rest' | 'foeDown' | 'playerDown' | 'over';
export type FoeState = 'idle' | 'telegraph' | 'strike' | 'recover' | 'block' | 'dodge' | 'stunned' | 'down';
export type FightEvent =
  | { e: 'hit'; power: number; counter: boolean; damage: number; hand: Hand; type: Strike; body: boolean }
  | { e: 'blocked' } | { e: 'whiff' } | { e: 'hurt'; damage: number; attack: Attack } | { e: 'guarded' } | { e: 'evaded' }
  | { e: 'telegraph'; attack: Attack } | { e: 'bell' } | { e: 'down'; who: 'foe' | 'player' } | { e: 'count'; n: number }
  | { e: 'up'; who: 'foe' | 'player' } | { e: 'over' };

export interface MatchOptions {
  rounds: number;
  roundSeconds: number;
  restSeconds: number;
  /** 0.8 fácil, 1 normal, 1.25 difícil. */
  difficulty: number;
  /** El rival también da patadas. */
  kicks?: boolean;
  rand?: () => number;
}
export type Outcome = 'KO' | 'KOT' | 'puntos' | 'nulo';

const DAMAGE: Record<Strike, number> = { jab: 1.6, cross: 2.3, hook: 2.8, uppercut: 3.4, front: 3.8, round: 4.6 };
const COST: Record<Strike, number> = { jab: 3, cross: 5, hook: 6.5, uppercut: 8, front: 10, round: 13 };
/** Alcance lateral: cuánto puede apartarse el blanco sin que el golpe falle. */
const WIDTH: Record<Strike, number> = { jab: 0.55, cross: 0.55, hook: 0.85, uppercut: 0.42, front: 0.5, round: 1 };
/** A partir de aquí el jugador pega agachado, por debajo de la guardia. */
export const LOW = 0.42;
const STRIKE_SECONDS = 0.24;
const GET_UP_WORK = 16;

export const attackSide = (a: Attack): Hand => (a.endsWith('L') ? 'L' : 'R');
export const attackKind = (a: Attack) => a.slice(0, -1) as 'jab' | 'hook' | 'upper' | 'body' | 'front' | 'high';

/** Qué defensas sirven contra cada ataque; se usa también para las ayudas en pantalla. */
export function defended(a: Attack, b: BodyState): 'evade' | 'guard' | null {
  const kind = attackKind(a);
  const shift = b.x * 0.6 + b.lean * 1.3;
  if (kind === 'hook' || kind === 'high' ? b.crouch > LOW : kind === 'jab' && b.crouch > 0.5) return 'evade';
  // Un gancho barre de lado: solo se evita alejándose del brazo que pega. El rival está de frente,
  // así que su izquierda llega por la derecha del jugador.
  const away = attackSide(a) === 'L' ? -1 : 1;
  if (kind === 'hook' || kind === 'high' ? shift * away > 0.5 : Math.abs(shift) > 0.42) return 'evade';
  if (kind === 'body' || kind === 'front' ? b.guard === 'low' : b.guard === 'high') return 'guard';
  return null;
}

/** Combate completo sin dibujar nada: reglas, IA, resistencia, caídas y tarjetas. */
export class Match {
  phase: Phase = 'intro';
  timer = 3.2;
  round = 1;
  clock: number;
  health = 100;
  stamina = 100;
  foeHealth: number;
  foeStamina = 100;
  foe: FoeState = 'idle';
  foeX = 0;
  attack: Attack | null = null;
  /** 0..1 dentro del estado actual del rival. */
  foeT = 0;
  combo = 0;
  bestCombo = 0;
  score = 0;
  knockdowns = { foe: 0, player: 0 };
  count = 0;
  getUp = 0;
  cards: { player: number; foe: number }[] = [];
  winner: 'player' | 'foe' | 'draw' | null = null;
  outcome: Outcome | null = null;
  /** Golpes encajados: cada uno enrojece los bordes de la pantalla. */
  hurts = 0;
  events: FightEvent[] = [];

  private foeTimer = 0;
  private foeSpan = 1;
  private sequence: Attack[] = [];
  private roundDamage = { player: 0, foe: 0 };
  private comboTimer = 0;
  private recent: Strike[] = [];
  private readonly combos: Attack[][];
  private foeWillRise = false;
  private rand: () => number;
  private struck = false;

  constructor(readonly foeDef: Opponent, readonly opt: MatchOptions) {
    this.clock = opt.roundSeconds;
    this.foeHealth = foeDef.health;
    this.combos = opt.kicks ? [...foeDef.combos, ...foeDef.kicks] : foeDef.combos;
    this.rand = opt.rand ?? Math.random;
    this.setFoe('idle', 1.2);
  }

  private emit(e: FightEvent) {
    this.events.push(e);
  }
  drain() {
    const e = this.events;
    this.events = [];
    return e;
  }

  private setFoe(s: FoeState, seconds: number) {
    this.foe = s;
    this.foeTimer = this.foeSpan = seconds;
    this.foeT = 0;
    this.struck = false;
  }
  private idle() {
    this.attack = null;
    const tired = this.foeStamina < 30 ? 1.5 : 1;
    this.setFoe('idle', (this.foeDef.pause / this.opt.difficulty) * tired * (0.6 + this.rand() * 0.8));
  }

  update(dt: number, body: BodyState) {
    this.timer -= dt;
    this.stamina = clamp(this.stamina + dt * (this.phase === 'fight' ? (body.guard === 'high' ? 6 : 10) : 18), 0, 100);
    this.foeStamina = clamp(this.foeStamina + dt * 8, 0, 100);
    if (this.comboTimer > 0 && (this.comboTimer -= dt) <= 0) this.combo = 0;

    switch (this.phase) {
      case 'intro':
        if (this.timer <= 0) {
          this.phase = 'fight';
          this.emit({ e: 'bell' });
        }
        break;
      case 'fight':
        this.clock -= dt;
        this.updateFoe(dt, body);
        if (this.phase === 'fight' && this.clock <= 0) this.endRound();
        break;
      case 'rest':
        this.health = Math.min(100, this.health + dt * 0.9);
        this.foeHealth = Math.min(this.foeDef.health, this.foeHealth + dt * 0.6);
        if (this.timer <= 0) {
          this.round++;
          this.clock = this.opt.roundSeconds;
          this.phase = 'fight';
          this.idle();
          this.emit({ e: 'bell' });
        }
        break;
      case 'foeDown':
      case 'playerDown':
        this.updateCount();
        break;
    }
  }

  skipRest() {
    if (this.phase === 'rest') this.timer = Math.min(this.timer, 0.01);
  }

  private updateFoe(dt: number, body: BodyState) {
    this.foeTimer -= dt;
    this.foeT = clamp(1 - this.foeTimer / this.foeSpan);
    // Balanceo del rival; al esquivar se desplaza de verdad y los golpes rectos fallan.
    const sway = Math.sin(this.clock * 1.7) * 0.18;
    const target = this.foe === 'dodge' ? this.dodgeSide * 0.95 : this.foe === 'stunned' ? 0 : sway;
    this.foeX += (target - this.foeX) * (1 - Math.exp(-dt / 0.07));

    if (this.foe === 'strike' && !this.struck && this.foeT > 0.55) {
      this.struck = true;
      this.resolveAttack(body);
      if (this.phase !== 'fight') return;
    }
    if (this.foeTimer > 0) return;
    switch (this.foe) {
      case 'telegraph':
        this.setFoe('strike', STRIKE_SECONDS);
        break;
      case 'strike':
        if (this.sequence.length) this.startAttack(0.62);
        else this.setFoe('recover', 0.55 / this.opt.difficulty);
        break;
      case 'idle': {
        const { combos } = this;
        this.sequence = [...combos[Math.floor(this.rand() * combos.length)]];
        this.startAttack(1);
        break;
      }
      default:
        this.idle();
    }
  }

  private dodgeSide = 1;

  private startAttack(speed: number) {
    this.attack = this.sequence.shift()!;
    this.foeStamina = Math.max(0, this.foeStamina - 7);
    this.setFoe('telegraph', (this.foeDef.telegraph * speed) / this.opt.difficulty);
    this.emit({ e: 'telegraph', attack: this.attack });
  }

  private resolveAttack(body: BodyState) {
    const a = this.attack!;
    const how = defended(a, body);
    if (how === 'evade') {
      this.score += 60;
      this.emit({ e: 'evaded' });
      this.sequence = [];
      this.setFoe('recover', 0.95); // premio: ventana para contraatacar
      return;
    }
    const mult = { jab: 1, hook: 1.35, upper: 1.6, body: 1.15, front: 1.4, high: 1.7 }[attackKind(a)];
    let dmg = this.foeDef.power * 0.5 * mult * this.opt.difficulty * (this.foeStamina < 30 ? 0.7 : 1);
    if (how === 'guard') {
      dmg *= 0.12;
      this.stamina = Math.max(0, this.stamina - 6);
      this.score += 25;
      this.emit({ e: 'guarded' });
    } else {
      this.combo = 0;
      this.hurts++;
      this.emit({ e: 'hurt', damage: dmg, attack: a });
    }
    this.health = Math.max(0, this.health - dmg);
    this.roundDamage.foe += dmg;
    if (this.health <= 0) this.playerFalls();
  }

  punch(p: PunchMove, body: BodyState) {
    this.strike(p.type, p.hand, p.power, body);
  }

  kick(m: KickMove, body: BodyState) {
    this.strike(m.type, m.side, m.power, body);
  }

  /** Golpe real del jugador, con la mano o con el pie. */
  private strike(type: Strike, hand: Hand, power: number, body: BodyState) {
    if (this.phase === 'playerDown') {
      this.getUp += 1;
      return;
    }
    if (this.phase !== 'fight') return;
    const tired = this.stamina < 15;
    this.stamina = Math.max(0, this.stamina - COST[type] * (0.7 + power * 0.5));
    this.recent.push(type);
    if (this.recent.length > 4) this.recent.shift();

    // Repetir siempre lo mismo hace previsible al jugador.
    const same = this.recent.length === 4 && this.recent.every((t) => t === type) ? 1.7 : 1;
    if (this.foe === 'idle') {
      const r = this.rand();
      const k = same * this.opt.difficulty * (this.foeStamina < 25 ? 0.5 : 1);
      if (r < this.foeDef.dodge * k) {
        this.dodgeSide = this.rand() < 0.5 ? -1 : 1;
        this.setFoe('dodge', 0.45);
        this.foeX = this.dodgeSide * 0.7;
      } else if (r < (this.foeDef.dodge + this.foeDef.block) * k) this.setFoe('block', 0.6);
    }

    const aim = clamp(body.x, -1, 1) * 0.5;
    if (Math.abs(this.foeX - aim) > WIDTH[type]) {
      this.combo = 0;
      this.emit({ e: 'whiff' });
      return;
    }
    // Agachado se pega al cuerpo: entra por debajo de la guardia y le quita el aire.
    const low = body.crouch > LOW && !isKick(type);
    if (this.foe === 'block' && type !== 'uppercut' && !low) {
      // Parar una patada cuesta el doble.
      this.foeStamina = Math.max(0, this.foeStamina - (isKick(type) ? 12 : 6) * (0.5 + power));
      this.damageFoe(DAMAGE[type] * (isKick(type) ? 0.25 : 0.12));
      if (this.phase !== 'fight') return;
      this.emit({ e: 'blocked' });
      if (this.foeStamina <= 0) this.setFoe('stunned', 1.6); // guardia rota
      return;
    }
    const counter = this.foe === 'recover' || this.foe === 'stunned' || (this.foe === 'telegraph' && this.foeT < 0.75);
    this.combo++;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.comboTimer = 2;
    let dmg = DAMAGE[type] * (0.45 + power * 0.85) * (1 + Math.min(this.combo, 10) * 0.03);
    if (counter) dmg *= 1.5;
    if (tired) dmg *= 0.5;
    if (low) this.foeStamina = Math.max(0, this.foeStamina - 9);
    this.score += Math.round(dmg * 25);
    this.emit({ e: 'hit', power, counter, damage: dmg, hand, type, body: low || type === 'front' });
    if (this.foe === 'telegraph' && counter && power > (isKick(type) ? 0.4 : 0.65)) {
      this.sequence = [];
      this.setFoe('stunned', 0.7);
    }
    this.damageFoe(dmg);
  }

  /** Rodillas y pasos también cuentan para levantarse. */
  effort() {
    if (this.phase === 'playerDown') this.getUp += 1;
  }

  private damageFoe(d: number) {
    this.foeHealth = Math.max(0, this.foeHealth - d);
    this.roundDamage.player += d;
    if (this.foeHealth > 0) return;
    this.knockdowns.foe++;
    this.phase = 'foeDown';
    this.timer = 10;
    this.count = 0;
    this.attack = null;
    this.setFoe('down', 99);
    this.foeWillRise = this.knockdowns.foe < 3 && this.rand() < this.foeDef.heart * 1.1 - (this.knockdowns.foe - 1) * 0.35;
    this.score += 500;
    this.emit({ e: 'down', who: 'foe' });
  }

  private playerFalls() {
    this.knockdowns.player++;
    this.phase = 'playerDown';
    this.timer = 10;
    this.count = 0;
    this.getUp = 0;
    this.attack = null;
    this.sequence = [];
    this.emit({ e: 'down', who: 'player' });
  }

  get getUpNeeded() {
    return GET_UP_WORK + (this.knockdowns.player - 1) * 8;
  }

  private updateCount() {
    const n = Math.min(10, Math.floor(10 - this.timer));
    if (n !== this.count) {
      this.count = n;
      this.emit({ e: 'count', n });
    }
    if (this.phase === 'foeDown') {
      if (this.foeWillRise && this.timer < 3) {
        this.foeHealth = this.foeDef.health * (0.45 - this.knockdowns.foe * 0.08);
        this.foeStamina = 60;
        this.phase = 'fight';
        this.idle();
        this.emit({ e: 'up', who: 'foe' });
      } else if (this.timer <= 0) this.finish('player', 'KO');
      return;
    }
    if (this.knockdowns.player >= 3) {
      if (this.timer < 8) this.finish('foe', 'KOT');
    } else if (this.getUp >= this.getUpNeeded) {
      this.health = 50 - this.knockdowns.player * 10;
      this.stamina = 70;
      this.phase = 'fight';
      this.idle();
      this.emit({ e: 'up', who: 'player' });
    } else if (this.timer <= 0) this.finish('foe', 'KO');
  }

  private endRound() {
    const { player, foe } = this.roundDamage;
    // Sistema de 10 puntos: 10-9 al dominador y un punto menos por cada caída.
    const card = { player: player >= foe ? 10 : 9, foe: foe >= player ? 10 : 9 };
    card.player -= this.downsThisRound.player;
    card.foe -= this.downsThisRound.foe;
    this.cards.push(card);
    this.marked = { ...this.knockdowns };
    this.roundDamage = { player: 0, foe: 0 };
    this.emit({ e: 'bell' });
    if (this.round >= this.opt.rounds) {
      const sum = (k: 'player' | 'foe') => this.cards.reduce((s, c) => s + c[k], 0);
      const d = sum('player') - sum('foe');
      this.finish(d > 0 ? 'player' : d < 0 ? 'foe' : 'draw', d ? 'puntos' : 'nulo');
      return;
    }
    this.phase = 'rest';
    this.timer = this.opt.restSeconds;
    this.attack = null;
    this.sequence = [];
    this.setFoe('idle', 1);
  }

  private marked = { foe: 0, player: 0 };
  private get downsThisRound() {
    return { foe: this.knockdowns.foe - this.marked.foe, player: this.knockdowns.player - this.marked.player };
  }

  private finish(winner: 'player' | 'foe' | 'draw', outcome: Outcome) {
    this.phase = 'over';
    this.winner = winner;
    this.outcome = outcome;
    if (winner === 'player') this.score += 1000 + Math.round(this.health * 10);
    this.timer = 3.5;
    this.emit({ e: 'over' });
  }
}
