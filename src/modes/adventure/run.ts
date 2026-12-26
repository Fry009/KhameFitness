import type { BodyState, Move } from '../../pose/types';
import { clamp } from '../../pose/types';
import { blowOf, isKick, type Blow } from '../blows';
import { buildLevel, type BossAttack, type Entity, type World } from './worlds';

export type AdvEvent =
  | { e: 'coin'; ent: Entity } | { e: 'clear'; ent: Entity } | { e: 'crash'; ent: Entity } | { e: 'smash'; ent: Entity; blow: Blow }
  | { e: 'strike'; ent: Entity; blow: Blow; counter: boolean } | { e: 'enemyMiss'; ent: Entity } | { e: 'boss' } | { e: 'bossTelegraph'; attack: BossAttack } | { e: 'bossHit'; damage: number; blow: Blow }
  | { e: 'charge'; n: number } | { e: 'wave'; at: number } | { e: 'noCharge' } | { e: 'learned' }
  | { e: 'bossMiss' } | { e: 'hurt' } | { e: 'evade' } | { e: 'bossDown' } | { e: 'over' };

export interface Gear { damage: number; speed: number; hearts: number; magnet: boolean }
export const gearOf = (eq: { gloves?: string; boots?: string; charm?: string }): Gear => ({
  damage: eq.gloves === 'g-cometa' ? 1.5 : eq.gloves === 'g-hierro' ? 1.25 : 1,
  speed: eq.boots === 'b-trueno' ? 1.3 : eq.boots === 'b-pluma' ? 1.15 : 1,
  hearts: eq.charm === 'c-corazon' ? 6 : 5,
  magnet: eq.charm === 'c-iman',
});

const MAX_SPEED = 6.2;
/** Lo que se avanza sin correr, en fracción de la carrera. */
const STROLL = 0.32;
/** Distancia a la que un objeto queda al alcance de los puños. */
export const REACH = 2.1;
const LANE = 0.5;
/** Cada golpe pega lo suyo, y las patadas por encima de cualquier puño. */
export const BLOW_DAMAGE: Record<Blow, number> = { jab: 1, cross: 1.15, hook: 1.35, uppercut: 1.5, front: 2.1, round: 2.5, wave: 9 };
/** Saltos de payaso que cargan la Onda Khame, y hasta dónde llega. */
export const WAVE_CHARGE = 3;
const WAVE_RANGE = 15;
/** Si la lección se atasca, el combate sigue como siempre. */
const LESSON_SECONDS = 45;
/** Lo que tarda un enemigo en soltar el golpe desde que empieza a avisar. */
const WIND_UP = 0.75;
export type EnemyAttack = 'alto' | 'izquierda' | 'derecha';
/** `izquierda`/`derecha`: lado del jugador por el que llega. La guardia alta sirve para todos. */
export function enemySafe(a: EnemyAttack, b: BodyState) {
  if (b.guard === 'high') return true;
  const lane = b.x + b.lean * 0.8;
  if (a === 'alto') return b.crouch > 0.4;
  return a === 'izquierda' ? lane > 0.4 : lane < -0.4;
}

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
  /** Saltos acumulados para la Onda Khame. */
  charge = 0;
  /** Lección de la onda con el primer monstruo: mientras dura no ataca ni cae a puñetazos. */
  lesson = false;
  private lessonLeft = LESSON_SECONDS;
  over = false;
  time = 0;
  events: AdvEvent[] = [];

  private kneeAt = -9;
  private hintAt = -99;
  private invulnerable = 0;
  private bossTimer = 2.2;
  private bossSpan = 2.2;
  enemyAttack: EnemyAttack = 'alto';
  /** Hasta cuándo dura la ventaja por haber esquivado. */
  private counterUntil = -9;
  private enemyTimer = 0;
  private from = 0;
  private endTimer = 0;
  private rand: () => number;

  constructor(readonly world: World, readonly gear: Gear, private legs = true, rand: () => number = Math.random, private teach = false) {
    this.rand = rand;
    this.entities = buildLevel(world);
    this.hearts = gear.hearts;
    this.bossHp = world.boss.hp;
  }

  get stars() {
    return this.phase !== 'won' ? 0 : this.crashes <= 1 ? 3 : this.crashes <= 4 ? 2 : 1;
  }

  /** 0 = tranquilo; de 0 a 1 = el enemigo de delante coge impulso. */
  get enemyWind() {
    return this.blocker?.kind === 'enemy' ? clamp(1 - this.enemyTimer / WIND_UP) : 0;
  }
  get countering() {
    return this.time < this.counterUntil;
  }

  drain() {
    const e = this.events;
    this.events = [];
    return e;
  }

  move(m: Move) {
    if (this.over || this.endTimer) return;
    if (m.k === 'knee' || m.k === 'kick') this.kneeAt = this.time;
    if (m.k === 'jack') {
      if (this.charge < WAVE_CHARGE) this.events.push({ e: 'charge', n: ++this.charge });
      return;
    }
    const blow = blowOf(m);
    if (!blow || (m.k !== 'punch' && m.k !== 'kick' && m.k !== 'wave')) return;
    const wave = m.k === 'wave';
    if (wave) {
      if (this.charge < WAVE_CHARGE) {
        // Siempre avisa de que falta cargarla (sin repetirse): si no, parece que el gesto no funciona.
        if (this.charge || this.lesson || this.time - this.hintAt > 6) {
          this.hintAt = this.time;
          this.events.push({ e: 'noCharge' });
        }
        return;
      }
      this.charge = 0;
    }
    const counter = this.countering;
    const dmg = (0.6 + m.power * 0.7) * this.gear.damage * BLOW_DAMAGE[blow] * (counter ? 1.6 : 1);
    if (this.phase === 'run') {
      const t = this.blocker ?? this.entities.find((e) => e.state === 'on' && (e.kind === 'crate' || e.kind === 'enemy' || e.kind === 'chest') && e.d - this.d < (wave ? WAVE_RANGE : REACH + 0.6) && e.d > this.d - 0.5);
      if (wave) this.events.push({ e: 'wave', at: t?.d ?? this.d + WAVE_RANGE });
      if (!t) return;
      // Las cajas y cofres cuentan golpes: una patada vale por dos.
      t.hp -= t.kind === 'enemy' ? dmg : wave ? 9 : isKick(blow) ? 2 : 1;
      if (this.lesson && t === this.blocker) {
        if (wave) this.endLesson();
        else t.hp = Math.max(t.hp, 0.5);
      }
      // Los golpes fuertes le cortan el ataque; los flojos solo se lo retrasan.
      this.enemyTimer = Math.max(this.enemyTimer, BLOW_DAMAGE[blow] >= 1.35 ? 1.5 : WIND_UP + 0.05);
      this.counterUntil = -9;
      if (t.hp > 0) {
        this.events.push({ e: 'strike', ent: t, blow, counter });
        return;
      }
      t.state = 'done';
      this.blocker = null;
      this.cleared++;
      const loot = t.kind === 'chest' ? 15 : t.kind === 'enemy' ? 4 : 3;
      this.coins += loot;
      this.score += loot * 25;
      this.events.push({ e: 'smash', ent: t, blow });
      return;
    }
    if (this.phase !== 'boss') return;
    // Solo encaja daño completo cuando está abierto; fuera de ahí se cubre.
    const open = this.bossState === 'open';
    // La onda atraviesa la defensa: vale la pena cargarla mientras se cubre.
    const d = dmg * (wave ? (open ? 2.2 : 1.2) : open ? 3.2 : 0.7);
    if (wave) this.events.push({ e: 'wave', at: this.world.length + 2.4 });
    this.bossHp = Math.max(0, this.bossHp - d);
    this.score += Math.round(d * 20);
    this.events.push(open || wave ? { e: 'bossHit', damage: d, blow } : { e: 'bossMiss' });
    if (this.bossHp <= 0) {
      this.phase = 'won';
      this.coins += 25;
      this.score += 1500 + this.hearts * 200;
      this.endTimer = 3.2;
      this.events.push({ e: 'bossDown' });
    }
  }

  private endLesson() {
    this.lesson = this.teach = false;
    this.enemyTimer = 2.4;
    this.events.push({ e: 'learned' });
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

    // Parado se avanza solo, a paso tranquilo; corriendo en el sitio, más rápido. Sin piernas a la vista, a ritmo de marcha.
    const want = (this.legs ? Math.max(STROLL, body.run) : 0.5) * MAX_SPEED * this.gear.speed;
    this.speed += (want - this.speed) * (1 - Math.exp(-dt / 0.35));
    if (this.blocker) {
      this.speed = 0;
      if (this.lesson && (this.lessonLeft -= dt) <= 0) this.lesson = this.teach = false;
      if (this.blocker.kind === 'enemy' && !this.lesson && (this.enemyTimer -= dt) <= 0) {
        this.enemyTimer = 2.2;
        if (enemySafe(this.enemyAttack, body)) {
          this.counterUntil = this.time + 1.5;
          this.score += 60;
          this.events.push({ e: 'enemyMiss', ent: this.blocker });
        } else this.hurt();
        this.enemyAttack = (['alto', 'izquierda', 'derecha'] as const)[Math.floor(this.rand() * 3)];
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
          this.lesson = this.teach && e.kind === 'enemy';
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
