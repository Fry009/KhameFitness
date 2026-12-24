import type { BodyState, Hand, PunchType } from '../../pose/types';
import { LEVELS, type Chart, type Level, type Note, type Obstacle } from './chart';

export type Judge = 'perfecto' | 'bien' | 'fallo';
export type RhythmEvent =
  | { e: 'judge'; judge: Judge; note: Note; index: number }
  | { e: 'obstacle'; ok: boolean; obstacle: Obstacle };

const SHAPE_TYPES: Record<Note['shape'], PunchType[]> = {
  recto: ['jab', 'cross'], gancho: ['hook'], uppercut: ['uppercut'],
};

export class RhythmRun {
  score = 0;
  combo = 0;
  maxCombo = 0;
  energy = 0.7;
  tally: Record<Judge, number> = { perfecto: 0, bien: 0, fallo: 0 };
  dodged = 0;
  crashed = 0;
  state: Uint8Array; // 0 pendiente, 1 acertada, 2 fallada
  private obstacle = 0;
  private exposure = 0;
  private samples = 0;
  events: RhythmEvent[] = [];

  /** `delay`: segundos entre el gesto real y su llegada al juego. */
  constructor(readonly chart: Chart, readonly level: Level, private delay: number) {
    this.state = new Uint8Array(chart.notes.length);
  }

  get multiplier() {
    return this.combo >= 40 ? 8 : this.combo >= 20 ? 4 : this.combo >= 8 ? 2 : 1;
  }
  get accuracy() {
    const n = this.tally.perfecto + this.tally.bien + this.tally.fallo;
    return n ? (this.tally.perfecto + this.tally.bien * 0.6) / n : 0;
  }
  get grade() {
    const a = this.accuracy;
    return a > 0.94 ? 'S' : a > 0.85 ? 'A' : a > 0.7 ? 'B' : a > 0.5 ? 'C' : 'D';
  }

  drain() {
    const e = this.events;
    this.events = [];
    return e;
  }

  punch(hand: Hand, type: PunchType, now: number) {
    const t = now - this.delay;
    const { window } = LEVELS[this.level];
    let best = -1;
    let gap = window;
    for (let i = 0; i < this.chart.notes.length; i++) {
      const n = this.chart.notes[i];
      if (n.t > t + window) break;
      if (this.state[i] || n.hand !== hand) continue;
      const d = Math.abs(n.t - t);
      if (d < gap) {
        gap = d;
        best = i;
      }
    }
    if (best < 0) return;
    const note = this.chart.notes[best];
    this.state[best] = 1;
    // El tipo de golpe da bonificación, no castigo: la cámara puede dudar entre gancho y directo.
    const shaped = SHAPE_TYPES[note.shape].includes(type);
    const judge: Judge = gap < window * 0.45 && shaped ? 'perfecto' : 'bien';
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.tally[judge]++;
    this.score += (judge === 'perfecto' ? 100 : 60) * this.multiplier;
    this.energy = Math.min(1, this.energy + 0.02);
    this.events.push({ e: 'judge', judge, note, index: best });
  }

  update(now: number, body: BodyState) {
    const { window } = LEVELS[this.level];
    const { notes, obstacles } = this.chart;
    for (let i = 0; i < notes.length; i++) {
      if (notes[i].t + window + this.delay > now) break;
      if (this.state[i]) continue;
      this.state[i] = 2;
      this.tally.fallo++;
      this.combo = 0;
      this.energy = Math.max(0, this.energy - 0.03);
      this.events.push({ e: 'judge', judge: 'fallo', note: notes[i], index: i });
    }
    const o = obstacles[this.obstacle];
    if (!o) return;
    const t = now - this.delay;
    if (t >= o.t && t <= o.t + o.dur) {
      this.samples++;
      const shift = body.x + body.lean * 1.2;
      const safe = o.kind === 'agachar' ? body.crouch > 0.4 : o.kind === 'izquierda' ? shift < -0.45 : shift > 0.45;
      if (!safe) this.exposure++;
    } else if (t > o.t + o.dur) {
      // Se tolera entrar un poco tarde o salir un poco antes.
      const ok = this.samples > 0 && this.exposure / this.samples < 0.45;
      if (ok) {
        this.dodged++;
        this.score += 150 * this.multiplier;
      } else {
        this.crashed++;
        this.combo = 0;
        this.energy = Math.max(0, this.energy - 0.1);
      }
      this.events.push({ e: 'obstacle', ok, obstacle: o });
      this.obstacle++;
      this.exposure = this.samples = 0;
    }
  }
}
