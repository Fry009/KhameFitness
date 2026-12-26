import type { Intensity } from '../../fitness/types';
import type { BodyState, FormHint, Hand, Move, PunchMove } from '../../pose/types';
import { comboCount, comboSteps, EXERCISES, type Block, type ComboStep } from './routine';

export type GymEvent =
  | { e: 'block'; block: Block } | { e: 'rep'; n: number } | { e: 'impact'; hand: Hand; power: number }
  | { e: 'combo' } | { e: 'comboStep' } | { e: 'beat' } | { e: 'form'; hint: FormHint } | { e: 'tick'; n: number } | { e: 'cheer'; text: string } | { e: 'over' };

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
  }

  move(m: Move, _body: BodyState) {
    if (this.over) return;
    if (m.k === 'form') {
      this.events.push({ e: 'form', hint: m.hint });
      return;
    }
    if (this.block.kind === 'rest') return;
    const ex = this.block.exercise;
    if (m.k === 'punch') this.punch(m);
    else if (
      (ex === 'sentadillas' && m.k === 'squat') || (ex === 'rodillas' && m.k === 'knee') ||
      ((ex === 'marcha' || ex === 'carrera') && m.k === 'step') || (ex === 'brazos' && m.k === 'armsUp') ||
      (ex === 'esquivas' && m.k === 'dodge')
    ) this.rep(ex === 'sentadillas' ? 25 : 10);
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

  update(dt: number) {
    if (this.over) return;
    this.elapsed += dt;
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
