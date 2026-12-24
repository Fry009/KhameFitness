import type { BodyState, Move } from '../../pose/types';
import { clamp } from '../../pose/types';
import { buildLevel, type BossAttack, type Entity, type World } from './worlds';

export type AdvEvent =
  | { e: 'coin'; ent: Entity } | { e: 'clear'; ent: Entity } | { e: 'crash'; ent: Entity } | { e: 'smash'; ent: Entity }
  | { e: 'strike'; ent: Entity } | { e: 'boss' } | { e: 'bossTelegraph'; attack: BossAttack } | { e: 'bossHit'; damage: number }
  | { e: 'bossMiss' } | { e: 'hurt' } | { e: 'evade' } | { e: 'bossDown' } | { e: 'over' };

export interface Gear { damage: number; speed: number; hearts: number; magnet: boolean }
export const gearOf = (eq: { gloves?: string; boots?: string; charm?: string }): Gear => ({
  damage: eq.gloves === 'g-cometa' ? 1.5 : eq.gloves === 'g-hierro' ? 1.25 : 1,
  speed: eq.boots === 'b-trueno' ? 1.3 : eq.boots === 'b-pluma' ? 1.15 : 1,
  hearts: eq.charm === 'c-corazon' ? 6 : 5,
  magnet: eq.charm === 'c-iman',
});

const MAX_SPEED = 6.2;
/** Distancia a la que un objeto queda al alcance de los puños. */
export const REACH = 2.1;
const LANE = 0.5;

export class AdventureRun {
  phase: 'run' | 'boss' | 'won' | 'lost' = 'run';
  d = 0;
  speed = 0;
  hearts: number;
  coins = 0;
  score = 0;
  cleared = 0;
  crashes = 0;
  entities: Entity[];
  /** Enemigo o caja que corta el paso. */
  blocker: Entity | null = null;
  bossHp: number;
  bossState: 'idle' | 'telegraph' | 'strike' | 'open' = 'idle';
  bossAttack: BossAttack = 'izquierda';
  bossT = 0;
  over = false;
  time = 0;
  events: AdvEvent[] = [];

  private kneeAt = -9;
  private invulnerable = 0;
  private bossTimer = 2.2;
  private bossSpan = 2.2;
  private enemyTimer = 0;
  private from = 0;
  private endTimer = 0;
  private rand: () => number;

  constructor(readonly world: World, readonly gear: Gear, private legs = true, rand: () => number = Math.random) {
    this.rand = rand;
    this.entities = buildLevel(world);
    this.hearts = gear.hearts;
    this.bossHp = world.boss.hp;
  }

  get stars() {
    return this.phase !== 'won' ? 0 : this.crashes <= 1 ? 3 : this.crashes <= 4 ? 2 : 1;
  }

  drain() {
    const e = this.events;
    this.events = [];
    return e;
  }

  move(m: Move) {
    if (this.over || this.endTimer) return;
    if (m.k === 'knee') this.kneeAt = this.time;
    if (m.k !== 'punch') return;
    const dmg = (0.6 + m.power * 0.7) * this.gear.damage;
    if (this.phase === 'run') {
      const t = this.blocker ?? this.entities.find((e) => e.state === 'on' && (e.kind === 'crate' || e.kind === 'enemy' || e.kind === 'chest') && e.d - this.d < REACH + 0.6 && e.d > this.d - 0.5);
      if (!t) return;
      t.hp -= t.kind === 'enemy' ? dmg : 1;
      this.enemyTimer = Math.max(this.enemyTimer, 0.8);
      if (t.hp > 0) {
        this.events.push({ e: 'strike', ent: t });
        return;
      }
      t.state = 'done';
      this.blocker = null;
      this.cleared++;
      const loot = t.kind === 'chest' ? 15 : t.kind === 'enemy' ? 4 : 3;
      this.coins += loot;
      this.score += loot * 25;
      this.events.push({ e: 'smash', ent: t });
      return;
    }
    if (this.phase !== 'boss') return;
    // Solo encaja daño completo cuando está abierto; fuera de ahí se cubre.
    const open = this.bossState === 'open';
    const d = dmg * (open ? 3.2 : 0.7);
    this.bossHp = Math.max(0, this.bossHp - d);
    this.score += Math.round(d * 20);
    this.events.push(open ? { e: 'bossHit', damage: d } : { e: 'bossMiss' });
    if (this.bossHp <= 0) {
      this.phase = 'won';
      this.coins += 25;
      this.score += 1500 + this.hearts * 200;
      this.endTimer = 3.2;
      this.events.push({ e: 'bossDown' });
    }
  }

  private hurt() {
    if (this.invulnerable > 0) return;
    this.hearts--;
    this.invulnerable = 1.3;
    this.events.push({ e: 'hurt' });
    if (this.hearts <= 0) {
      this.phase = 'lost';
      this.endTimer = 2.4;
    }
  }

  update(dt: number, body: BodyState) {
    if (this.over) return;
    this.time += dt;
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    if (this.endTimer) {
      this.speed *= 0.9;
      if ((this.endTimer -= dt) <= 0) {
        this.over = true;
        this.events.push({ e: 'over' });
      }
      return;
    }
    if (this.phase === 'boss') return this.updateBoss(dt, body);

    // Si la cámara no ve las piernas, el paso avanza solo a ritmo de marcha.
    const want = (this.legs ? body.run : 0.5) * MAX_SPEED * this.gear.speed;
    this.speed += (want - this.speed) * (1 - Math.exp(-dt / 0.35));
    if (this.blocker) {
      this.speed = 0;
      if (this.blocker.kind === 'enemy' && (this.enemyTimer -= dt) <= 0) {
        this.enemyTimer = 2.2;
        if (body.guard !== 'high' && Math.abs(body.x) < 0.5) this.hurt();
      }
    }
    this.from = this.d;
    this.d += this.speed * dt;
    const lane = body.x + body.lean * 0.8;

    for (const e of this.entities) {
      if (e.state !== 'on') continue;
      if (e.d > this.d + 3) break;
      if (e.kind === 'crate' || e.kind === 'enemy' || e.kind === 'chest') {
        if (e.d - this.d < REACH && this.blocker !== e) {
          this.blocker = e;
          this.enemyTimer = 2.4;
          this.d = Math.max(this.from, e.d - REACH);
        }
        continue;
      }
      if (e.d > this.d) continue;
      e.state = 'done';
      if (e.kind === 'coin') {
        const near = Math.abs(clamp(lane, -1, 1) - e.lane) < 0.62;
        if (near || this.gear.magnet) {
          this.coins++;
          this.score += 10;
          this.events.push({ e: 'coin', ent: e });
        }
        continue;
      }
      const ok =
        e.kind === 'beam' ? body.crouch > 0.4
        : e.kind === 'wall' ? lane * e.lane > LANE
        : !this.legs || this.time - this.kneeAt < 1.1;
      if (ok) {
        this.cleared++;
        this.score += 100;
        this.events.push({ e: 'clear', ent: e });
      } else {
        this.crashes++;
        this.speed *= 0.3;
        this.events.push({ e: 'crash', ent: e });
        this.hurt();
        if (this.phase !== 'run') return;
      }
    }
    if (this.d >= this.world.length) {
      this.d = this.world.length;
      this.speed = 0;
      this.phase = 'boss';
      this.setBoss('idle', 2.4);
      this.events.push({ e: 'boss' });
    }
  }

  private setBoss(s: AdventureRun['bossState'], secs: number) {
    this.bossState = s;
    this.bossTimer = this.bossSpan = secs;
    this.bossT = 0;
  }

  private updateBoss(dt: number, body: BodyState) {
    this.bossTimer -= dt;
    this.bossT = clamp(1 - this.bossTimer / this.bossSpan);
    if (this.bossTimer > 0) return;
    const { boss } = this.world;
    // Al perder vida se acelera, pero la ventana para pegar no se acorta.
    const rage = 1 - 0.3 * (1 - this.bossHp / boss.hp);
    if (this.bossState === 'idle' || this.bossState === 'open') {
      this.bossAttack = boss.attacks[Math.floor(this.rand() * boss.attacks.length)];
      this.setBoss('telegraph', boss.telegraph * rage);
      this.events.push({ e: 'bossTelegraph', attack: this.bossAttack });
    } else if (this.bossState === 'telegraph') {
      this.setBoss('strike', 0.3);
      if (bossSafe(this.bossAttack, body)) {
        this.score += 80;
        this.events.push({ e: 'evade' });
      } else {
        this.crashes++;
        this.hurt();
      }
    } else this.setBoss('open', 3);
  }
}

/** `izquierda`/`derecha` indican el lado por el que pega el jefe, visto por el jugador. */
export function bossSafe(a: BossAttack, b: BodyState) {
  const lane = b.x + b.lean * 0.8;
  if (a === 'barrido') return b.crouch > 0.4;
  if (a === 'proyectil') return b.guard === 'high' || Math.abs(lane) > 0.6;
  return a === 'izquierda' ? lane > 0.45 : lane < -0.45;
}
