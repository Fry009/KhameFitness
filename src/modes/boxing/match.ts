import type { BodyState, Hand, KickMove, PunchMove } from '../../pose/types';
import { clamp } from '../../pose/types';
import { isKick, type Strike } from '../blows';
import { cover } from './cover';
import type { Attack, Opponent } from './opponents';

export type Phase = 'intro' | 'fight' | 'rest' | 'foeDown' | 'playerDown' | 'over';
export type FoeState = 'idle' | 'telegraph' | 'strike' | 'recover' | 'block' | 'dodge' | 'stunned' | 'down';
export type FightEvent =
  | { e: 'hit'; power: number; counter: boolean; damage: number; hand: Hand; type: Strike; body: boolean }
  | { e: 'blocked' } | { e: 'whiff' } | { e: 'hurt'; damage: number; attack: Attack; half: boolean }
  /** El rival te ha cogido el truco, o cambia de plan. */
  | { e: 'plan'; plan: Plan } | { e: 'guarded'; attack: Attack; hand: Hand } | { e: 'evaded' }
  | { e: 'telegraph'; attack: Attack } | { e: 'bell' } | { e: 'down'; who: 'foe' | 'player' } | { e: 'count'; n: number }
  | { e: 'up'; who: 'foe' | 'player' } | { e: 'over' }
  /** El jugador se ha quedado sin fuerza de tanto pegar. */
  | { e: 'gassed' };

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
export type Plan = 'body' | 'head' | 'upper' | 'press' | 'fury' | 'feint';
export type Outcome = 'KO' | 'KOT' | 'puntos' | 'nulo';

const DAMAGE: Record<Strike, number> = { jab: 1.6, cross: 2.3, hook: 2.8, uppercut: 3.4, front: 3.8, round: 4.6 };
const COST: Record<Strike, number> = { jab: 3, cross: 5, hook: 6.5, uppercut: 8, front: 10, round: 13 };
/** Alcance lateral: cuánto puede apartarse el blanco sin que el golpe falle. */
const WIDTH: Record<Strike, number> = { jab: 0.55, cross: 0.55, hook: 0.85, uppercut: 0.42, front: 0.5, round: 1 };
/** A partir de aquí el jugador pega agachado, por debajo de la guardia. */
export const LOW = 0.42;
const STRIKE_SECONDS = 0.24;
/** Con menos fuerza que esto los golpes empiezan a perder daño. */
const FRESH = 55;
/** Ventana en la que los golpes cuentan como una misma ráfaga. */
const FLURRY_SECONDS = 1.6;
const GET_UP_WORK = 16;

export const attackSide = (a: Attack): Hand => (a.endsWith('L') ? 'L' : 'R');
export const attackKind = (a: Attack) => a.slice(0, -1) as 'jab' | 'hook' | 'upper' | 'body' | 'front' | 'high';

/** Qué defensas sirven contra cada ataque; con `world`, también vale un solo guante en el camino del golpe. */
export function defended(a: Attack, b: BodyState, world?: Float32Array): 'evade' | 'guard' | null {
  const kind = attackKind(a);
  const shift = b.x * 0.6 + b.lean * 1.3;
  if (kind === 'hook' || kind === 'high' ? b.crouch > LOW : kind === 'jab' && b.crouch > 0.5) return 'evade';
  // Un gancho barre de lado: solo se evita alejándose del brazo que pega. El rival está de frente,
  // así que su izquierda llega por la derecha del jugador.
  const away = attackSide(a) === 'L' ? -1 : 1;
  if (kind === 'hook' || kind === 'high' ? shift * away > 0.5 : Math.abs(shift) > 0.42) return 'evade';
  if (kind === 'body' || kind === 'front' ? b.guard === 'low' : b.guard === 'high') return 'guard';
  return world && cover(a, world) ? 'guard' : null;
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
  /** Costumbres del jugador en los últimos segundos: parte del tiempo que pasa en cada postura. */
  private habit = { high: 0, low: 0, crouch: 0 };
  private planAt: Partial<Record<Plan, number>> = {};
  private fought = 0;
  private feinted = false;
  /** Instantes (en tiempo de combate) de los últimos golpes del jugador. */
  private strikes: number[] = [];
  private lastStrike = -99;
  private gassed = false;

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
    const press = this.foeStamina > 40 && (this.stamina < 30 || this.health < 35) ? this.foeDef.style.press : 0;
    if (press > 0.35) this.plan('press');
    const hurry = (1 - press * 0.45) * (1 - this.raging * 0.3);
    this.setFoe('idle', ((this.foeDef.pause * 0.9) / this.opt.difficulty) * tired * hurry * (0.6 + this.rand() * 0.8));
  }

  /** Cada plan se anuncia como mucho una vez cada 15 segundos. */
  private plan(p: Plan) {
    if (this.fought - (this.planAt[p] ?? -99) < 15) return;
    this.planAt[p] = this.fought;
    this.emit({ e: 'plan', plan: p });
  }
  private get hurtFoe() { return this.foeHealth < this.foeDef.health * 0.35; }
  private get raging() { return this.hurtFoe ? this.foeDef.style.fury : 0; }

  /** Elige combinación: cuanto mejor te lee, más busca lo que llevas descubierto. */
  private choose(): Attack[] {
    const { read } = this.foeDef.style;
    const { high, low, crouch } = this.habit;
    const open = (a: Attack) => {
      const kind = attackKind(a);
      if (kind === 'body' || kind === 'front') return high;
      return kind === 'upper' ? Math.max(crouch * 1.5, 1 - high) : Math.max(0, 1 - high - crouch * 0.5);
    };
    const value = this.combos.map((c) => 1 + read * 8 * (c.reduce((s, a) => s + open(a), 0) / c.length));
    let r = this.rand() * value.reduce((a, b) => a + b, 0);
    const pick = this.combos[Math.max(0, value.findIndex((v) => (r -= v) < 0))];
    const first = attackKind(pick[0]);
    if (read >= 0.4) {
      if ((first === 'body' || first === 'front') && high > 0.6) this.plan('body');
      else if (first === 'upper' && crouch > 0.35) this.plan('upper');
      else if (first !== 'body' && first !== 'front' && low > 0.5) this.plan('head');
    }
    return [...pick];
  }

  /** `world`: la postura del jugador, si la ve una cámara. */
  update(dt: number, body: BodyState, world?: Float32Array) {
    this.timer -= dt;
    // Recién pegado casi no se recupera; parando a respirar, deprisa.
    const still = this.fought - this.lastStrike;
    const regen = this.phase !== 'fight' ? 18 : still < 0.4 ? 3 : still > 1.2 ? 16 : 13;
    this.stamina = clamp(this.stamina + dt * regen, 0, 100);
    if (this.gassed && this.stamina > 40) this.gassed = false;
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
        this.watch(dt, body);
        this.updateFoe(dt, body, world);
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

  private watch(dt: number, body: BodyState) {
    this.fought += dt;
    const k = 1 - Math.exp(-dt / 4);
    const { habit } = this;
    habit.high += ((body.guard === 'high' ? 1 : 0) - habit.high) * k;
    habit.low += ((body.guard === 'low' ? 1 : 0) - habit.low) * k;
    habit.crouch += ((body.crouch > LOW ? 1 : 0) - habit.crouch) * k;
    if (this.raging > 0.25) this.plan('fury');
  }

  skipRest() {
    if (this.phase === 'rest') this.timer = Math.min(this.timer, 0.01);
  }

  private updateFoe(dt: number, body: BodyState, world?: Float32Array) {
    this.foeTimer -= dt;
    this.foeT = clamp(1 - this.foeTimer / this.foeSpan);
    // Balanceo del rival; al esquivar se desplaza de verdad y los golpes rectos fallan.
    const sway = Math.sin(this.clock * 1.7) * 0.18;
    const target = this.foe === 'dodge' ? this.dodgeSide * 0.95 : this.foe === 'stunned' ? 0 : sway;
    this.foeX += (target - this.foeX) * (1 - Math.exp(-dt / 0.07));

    // La cámara te ve con algo de retraso: hasta que el golpe acaba de pasar aún vale la defensa.
    if (this.foe === 'strike' && !this.struck && this.foeT > 0.55 && (this.foeT > 0.97 || defended(this.attack!, body, world))) {
      this.struck = true;
      this.resolveAttack(body, world);
      if (this.phase !== 'fight') return;
    }
    if (this.foeTimer > 0) return;
    switch (this.foe) {
      case 'telegraph':
        if (!this.feinted && this.rand() < this.foeDef.style.feint) {
          const other = this.combos[Math.floor(this.rand() * this.combos.length)][0];
          if (other !== this.attack) {
            this.feinted = true;
            this.plan('feint');
            this.sequence.unshift(other);
            this.startAttack(0.75);
            break;
          }
        }
        this.setFoe('strike', STRIKE_SECONDS);
        break;
      case 'strike':
        if (this.sequence.length) this.startAttack(0.62);
        else this.setFoe('recover', 0.55 / this.opt.difficulty);
        break;
      case 'idle': {
        this.feinted = false;
        this.sequence = this.choose();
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
    this.setFoe('telegraph', (this.foeDef.telegraph * speed * (1 - this.raging * 0.12)) / this.opt.difficulty);
    this.emit({ e: 'telegraph', attack: this.attack });
  }

  private resolveAttack(body: BodyState, world?: Float32Array) {
    const a = this.attack!;
    const how = defended(a, body, world);
    if (how === 'evade') {
      this.score += 60;
      this.stamina = Math.min(100, this.stamina + 12); // esquivar da aire
      this.emit({ e: 'evaded' });
      this.sequence = [];
      this.setFoe('recover', 0.95); // premio: ventana para contraatacar
      return;
    }
    const mult = { jab: 1, hook: 1.35, upper: 1.6, body: 1.15, front: 1.4, high: 1.7 }[attackKind(a)];
    let dmg = this.foeDef.power * 0.5 * mult * this.opt.difficulty * (this.foeStamina < 30 ? 0.7 : 1);
    if (how === 'guard') {
      // Sin fuerza la guardia cede: los brazos ya no aguantan el golpe.
      dmg *= this.stamina < 15 ? 0.4 : 0.12;
      this.stamina = Math.max(0, this.stamina - 6);
      this.score += 25;
      // Con las dos manos arriba para la del lado por el que llega.
      this.emit({ e: 'guarded', attack: a, hand: (world && cover(a, world)) ?? (attackSide(a) === 'L' ? 'R' : 'L') });
    } else {
      // Cubierto a la altura que no era: algo para.
      const half = body.guard !== 'none';
      if (half) dmg *= 0.5;
      this.combo = 0;
      this.hurts++;
      this.emit({ e: 'hurt', damage: dmg, attack: a, half });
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
    this.strikes = this.strikes.filter((t) => this.fought - t < FLURRY_SECONDS);
    this.strikes.push(this.fought);
    this.lastStrike = this.fought;
    // Cuántos golpes lleva seguidos sin parar: cada uno de más cuesta más.
    const flurry = Math.max(0, this.strikes.length - 3);
    const counter = this.foe === 'recover' || this.foe === 'stunned' || (this.foe === 'telegraph' && this.foeT < 0.75);
    const force = 0.05 + 0.95 * clamp(this.stamina / FRESH);
    this.stamina = Math.max(0, this.stamina - COST[type] * (0.7 + power * 0.5) * (1 + flurry * 0.3) * (counter ? 0.5 : 1));
    if (this.stamina < 12 && !this.gassed) {
      this.gassed = true;
      this.emit({ e: 'gassed' });
    }
    this.recent.push(type);
    if (this.recent.length > 4) this.recent.shift();

    // Repetir siempre lo mismo hace previsible al jugador.
    const same = this.recent.length === 4 && this.recent.every((t) => t === type) ? 1.7 : 1;
    if (this.foe === 'idle') {
      const r = this.rand();
      const k = same * this.opt.difficulty * (this.foeStamina < 25 ? 0.5 : 1) * (this.hurtFoe ? 1.3 - this.raging * 0.9 : 1);
      // Contra una lluvia de golpes, o un rival sin fuerza, se cierra en guardia y espera su momento.
      const shell = 1 + flurry * 0.35 + (this.stamina < 30 ? 0.4 : 0);
      if (r < this.foeDef.dodge * k) {
        this.dodgeSide = this.rand() < 0.5 ? -1 : 1;
        this.setFoe('dodge', 0.45);
        this.foeX = this.dodgeSide * 0.7;
      } else if (r < this.foeDef.dodge * k + (this.foeDef.block + 0.05) * k * shell) this.setFoe('block', 0.6);
    }

    const aim = clamp(body.x, -1, 1) * 0.5;
    if (Math.abs(this.foeX - aim) > WIDTH[type]) {
      this.combo = 0;
      this.emit({ e: 'whiff' });
      this.answer();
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
      else this.answer();
      return;
    }
    this.combo++;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.comboTimer = 2;
    let dmg = DAMAGE[type] * (0.45 + power * 0.85) * (1 + Math.min(this.combo, 10) * 0.03);
    if (counter) dmg *= 1.7;
    dmg *= force;
    if (low) this.foeStamina = Math.max(0, this.foeStamina - 9);
    this.score += Math.round(dmg * 25);
    this.emit({ e: 'hit', power, counter, damage: dmg, hand, type, body: low || type === 'front' });
    if (this.foe === 'telegraph' && counter && power > (isKick(type) ? 0.4 : 0.65)) {
      this.sequence = [];
      this.setFoe('stunned', 0.7);
    }
    this.damageFoe(dmg);
  }

  /** Contragolpe: si te ha parado o esquivado, puede salir pegando. */
  private answer() {
    // Si te ve sin fuerza, aprovecha más.
    const chance = this.foeDef.style.counter * 0.75 + (this.stamina < 25 ? 0.25 : 0);
    if ((this.foe !== 'block' && this.foe !== 'dodge') || this.foeStamina < 20 || this.rand() > chance) return;
    this.feinted = true;
    this.sequence = this.choose().slice(0, 1);
    this.startAttack(0.85);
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
