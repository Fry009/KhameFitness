import type { Intensity } from '../../fitness/types';
import { BarPass, nextCone, nextReflex, orderDone, zoneOf, type Order } from './orders';
import { neutralBody, type BodyState, type FormHint, type Hand, type Move, type PunchMove } from '../../pose/types';
import { comboCount, comboSteps, EXERCISES, type Block, type ComboStep } from './routine';

export type GymEvent =
  | { e: 'block'; block: Block } | { e: 'rep'; n: number } | { e: 'impact'; hand: Hand; power: number }
  | { e: 'combo' } | { e: 'comboStep' } | { e: 'beat' } | { e: 'form'; hint: FormHint } | { e: 'tick'; n: number } | { e: 'cheer'; text: string } | { e: 'over' }
  /** Orden nueva, orden a la que no se llega, roce con la barra y objetivo del ejercicio cumplido. */
  | { e: 'order'; order: Order } | { e: 'late' } | { e: 'touch' } | { e: 'goal' };

export const FORM_TEXT: Record<FormHint, string> = {
  'squat-bend': 'Baja la cadera, no solo la espalda',
  'squat-shallow': 'Baja un poco más en la sentadilla',
  'guard-drop': 'No bajes la otra mano: protege la cara',
  'short-punch': 'Estira el brazo del todo al golpear',
};
const PACE: Record<Intensity, number> = { suave: 0.75, media: 1, alta: 1.25 };
const CHEERS = ['¡Muy bien, sigue así!', '¡Ese es el ritmo!', '¡Aguanta, ya casi!', '¡Qué energía!', '¡Buen trabajo!'];

export interface Target { hand: Hand; x: number; y: number; life: number; span: number }

export class GymSession {
  index = 0;
  left: number;
  elapsed = 0;
  reps = 0;
  totalReps = 0;
  score = 0;
  combo: ComboStep[] = [];
  comboAt = 0;
  combosDone = 0;
  target: Target | null = null;
  misses = 0;
  order: Order | null = null;
  /** Aciertos seguidos en reflejos y pasadas limpias bajo la barra. */
  streak = 0;
  goals = 0;
  bar = new BarPass();
  /** «Baja y pega»: 0 toca sentadilla; 1 y 2, golpes. */
  stage = 0;
  private body = neutralBody();
  private orders = 0;
  over = false;
  events: GymEvent[] = [];
  private comboIndex = 0;
  private cheerAt = 14;
  private lastTick = 0;
  private rand: () => number;

  /** `free`: saco, pera u objetivos sin límite de tiempo. */
  constructor(
    readonly blocks: Block[],
    private intensity: Intensity,
    private stance: 'orthodox' | 'southpaw',
    readonly free = false,
    rand: () => number = Math.random,
  ) {
    this.rand = rand;
    this.left = blocks[0].seconds;
    this.enter();
  }

  get block() {
    return this.blocks[this.index];
  }
  get exercise() {
    return EXERCISES[this.block.exercise];
  }
  get goal() {
    return this.free ? 0 : Math.round(this.exercise.pace * PACE[this.intensity] * this.block.seconds);
  }
  get total() {
    return this.blocks.reduce((s, b) => s + b.seconds, 0);
  }

  drain() {
    const e = this.events;
    this.events = [];
    return e;
  }

  private enter() {
    this.reps = 0;
    this.target = null;
    this.lastTick = 0;
    this.cheerAt = 14;
    this.order = null;
    this.orders = this.streak = this.stage = 0;
    this.bar = new BarPass();
    if (this.block.kind === 'work' && this.block.exercise === 'combos') this.nextCombo();
    this.events.push({ e: 'block', block: this.block });
  }

  private nextCombo() {
    // En la clase, cada ronda añade combinaciones más largas.
    const open = this.block.round ? Math.min(comboCount, 1 + this.block.round * 2) : comboCount;
    this.combo = comboSteps(this.comboIndex++ % open, this.stance);
    this.comboAt = 0;
  }

  skip() {
    if (!this.over) this.left = 0;
  }

  private rep(points = 10) {
    this.reps++;
    this.totalReps++;
    this.score += points;
    this.events.push({ e: 'rep', n: this.reps });
    if (this.goal > 0 && this.reps === this.goal) {
      this.goals++;
      this.score += 50;
      this.events.push({ e: 'goal' });
    }
  }

  move(m: Move, body: BodyState) {
    if (this.over) return;
    if (m.k === 'form') {
      this.events.push({ e: 'form', hint: m.hint });
      return;
    }
    if (this.block.kind === 'rest') return;
    const ex = this.block.exercise;
    if (ex === 'bajapega') return this.squatPunch(m);
    if (ex === 'reflejos') {
      const kind = this.order?.kind;
      if ((kind === 'golpe' && m.k === 'punch') || (kind === 'brazos' && m.k === 'armsUp') || (kind === 'agachar' && m.k === 'squat')) this.obey(body);
      return;
    }
    if (m.k === 'punch') this.punch(m);
    else if (ex === 'patadas' && m.k === 'kick') {
      this.events.push({ e: 'impact', hand: m.side, power: Math.max(0.6, m.power) });
      this.rep(15 + Math.round(m.power * 10));
    }
    else if (
      (ex === 'sentadillas' && m.k === 'squat') || (ex === 'rodillas' && m.k === 'knee') ||
      ((ex === 'marcha' || ex === 'carrera') && m.k === 'step') || (ex === 'brazos' && m.k === 'armsUp') ||
      (ex === 'esquivas' && m.k === 'dodge') || (ex === 'saltos' && m.k === 'jack')
    ) this.rep(ex === 'sentadillas' ? 25 : 10);
  }

  private squatPunch(m: Move) {
    if (m.k === 'squat') this.stage = 1;
    else if (m.k !== 'punch') return;
    else {
      this.events.push({ e: 'impact', hand: m.hand, power: m.power });
      if (!this.stage || ++this.stage < 3) return;
      this.stage = 0;
      this.rep(35);
    }
  }

  /** Orden cumplida: cuanto antes, más puntos. */
  private obey(body: BodyState) {
    const o = this.order!;
    this.streak++;
    this.rep(o.span === Infinity ? (o.low ? 20 : 12) : 10 + Math.round(15 * (o.life / o.span)) + Math.min(10, this.streak));
    this.order = null;
    this.ask(body);
  }

  private ask(body: BodyState) {
    if (this.over || this.block.kind !== 'work') return;
    const ex = this.block.exercise;
    if (ex === 'conos') this.order = nextCone(zoneOf(body.x), this.orders++, this.rand);
    else if (ex === 'reflejos') {
      // Se empieza con calma y, con la racha, hay menos tiempo.
      const span = (3.1 - Math.min(1, this.streak * 0.08)) / PACE[this.intensity];
      this.order = nextReflex(this.lastOrder, body, span, this.rand);
    } else return;
    this.lastOrder = this.order;
    this.events.push({ e: 'order', order: this.order });
  }
  private lastOrder: Order | null = null;

  private floor(dt: number, body: BodyState) {
    const ex = this.block.exercise;
    if (ex === 'barra') {
      const r = this.bar.update(body);
      if (r === 'pasa') {
        this.streak++;
        this.rep(20 + Math.min(10, this.streak * 2));
      } else if (r === 'toca') {
        this.streak = 0;
        this.misses++;
        this.events.push({ e: 'touch' });
      }
      return;
    }
    if (ex !== 'conos' && ex !== 'reflejos') return;
    if (!this.order) return this.ask(body);
    if (orderDone(this.order, body)) return this.obey(body);
    this.order.life -= dt;
    if (this.order.life > 0) return;
    this.streak = 0;
    this.misses++;
    this.events.push({ e: 'late' });
    this.ask(body);
  }

  private punch(p: PunchMove) {
    const ex = this.block.exercise;
    if (ex === 'dianas') {
      if (this.target && this.target.hand === p.hand) {
        this.events.push({ e: 'impact', hand: p.hand, power: p.power });
        this.rep(15 + Math.round(20 * (this.target.life / this.target.span)));
        this.target = null;
      }
      return;
    }
    if (ex !== 'saco' && ex !== 'pera' && ex !== 'combos') return;
    this.events.push({ e: 'impact', hand: p.hand, power: p.power });
    if (ex !== 'combos') return this.rep(5 + Math.round(p.power * 10));
    const want = this.combo[this.comboAt];
    if (p.hand !== want.hand) {
      // Un roce flojo con la otra mano no tira la combinación: solo un golpe de verdad con la mano equivocada.
      if (p.power >= 0.4) this.comboAt = 0;
      return;
    }
    this.rep(p.type === want.type ? 14 : 8);
    this.comboAt++;
    this.events.push({ e: 'comboStep' });
    if (this.comboAt >= this.combo.length) {
      this.combosDone++;
      this.score += 40;
      this.events.push({ e: 'combo' });
      this.nextCombo();
    }
  }

  /** Golpe de la combinación dado a tiempo con la música. */
  onBeat() {
    if (this.block.kind !== 'work' || this.block.exercise !== 'combos') return;
    this.score += 6;
    this.events.push({ e: 'beat' });
  }

  update(dt: number, body: BodyState = this.body) {
    if (this.over) return;
    this.elapsed += dt;
    if (this.block.kind === 'work') this.floor(dt, body);
    if (this.block.exercise === 'dianas' && this.block.kind === 'work') {
      if (!this.target) {
        const hand: Hand = this.rand() < 0.5 ? 'L' : 'R';
        const span = 1.9 / PACE[this.intensity];
        this.target = { hand, x: (hand === 'L' ? -1 : 1) * (0.1 + this.rand() * 0.4), y: 1.2 + this.rand() * 0.5, life: span, span };
      } else if ((this.target.life -= dt) <= 0) {
        this.target = null;
        this.misses++;
      }
    }
    if (this.free) return;
    this.left -= dt;
    const n = Math.ceil(this.left);
    if (n <= 3 && n > 0 && n !== this.lastTick) {
      this.lastTick = n;
      this.events.push({ e: 'tick', n });
    }
    const done = this.block.seconds - this.left;
    if (this.block.kind === 'work' && this.block.stage !== 'calma' && done > this.cheerAt) {
      this.cheerAt += 16;
      this.events.push({ e: 'cheer', text: CHEERS[Math.floor(this.rand() * CHEERS.length)] });
    }
    if (this.left > 0) return;
    if (this.index + 1 >= this.blocks.length) {
      this.over = true;
      this.events.push({ e: 'over' });
      return;
    }
    this.index++;
    this.left += this.block.seconds;
    this.enter();
  }
}
