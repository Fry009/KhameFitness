import type { BodyState, Move } from '../pose/types';
import { emptyCounters, type Counters, type Intensity, type ModeId, type WorkoutRecord } from './types';

/** Esfuerzo aproximado de cada gesto, en "unidades de trabajo". */
const EFFORT: Partial<Record<Move['k'], number>> = { punch: 1, kick: 2.2, dodge: 1.3, squat: 3.4, knee: 1.5, step: 0.62, armsUp: 1.3, jack: 2.4, wave: 2 };
const INTENSITY_FACTOR: Record<Intensity, number> = { suave: 0.9, media: 1, alta: 1.1 };
const WINDOW = 10;

/**
 * Mide una sesión. Las calorías salen de MET × peso × horas, con el MET deducido del ritmo real de
 * movimiento: de 1.5 (de pie) a 11 (boxeo muy intenso). Es una estimación, no una medida médica.
 */
export class FitnessTracker {
  counters: Counters = emptyCounters();
  seconds = 0;
  met = 1.5;
  private work: { t: number; e: number }[] = [];
  private lastMove = -99;

  constructor(private weightKg: number, private intensity: Intensity) {}

  move(m: Move) {
    const c = this.counters;
    let e = EFFORT[m.k] ?? 0;
    switch (m.k) {
      case 'punch':
        c.punches[m.type]++;
        c.topSpeed = Math.max(c.topSpeed, m.speed);
        e *= 0.6 + m.power * 0.8;
        break;
      case 'kick': c.kicks++; e *= 0.6 + m.power * 0.8; break;
      case 'dodge': c.dodges++; break;
      case 'squat': c.squats++; break;
      case 'knee': c.knees++; break;
      case 'step': c.steps++; break;
      case 'armsUp': c.armRaises++; break;
    }
    if (e > 0) {
      this.work.push({ t: this.seconds, e });
      this.lastMove = this.seconds;
    }
  }

  update(dt: number, body: BodyState) {
    this.seconds += dt;
    while (this.work.length && this.seconds - this.work[0].t > WINDOW) this.work.shift();
    const rate = this.work.reduce((s, w) => s + w.e, 0) / Math.min(WINDOW, Math.max(3, this.seconds));
    const hold = body.crouch > 0.5 ? 1.2 : 0;
    this.met = Math.min(11, 1.5 + rate * 3.4 * INTENSITY_FACTOR[this.intensity] + hold);
    this.counters.calories += (this.met * this.weightKg * dt) / 3600;
    if (this.seconds - this.lastMove < 4) this.counters.activeSeconds += dt;
  }

  finish(mode: ModeId, title: string, score: number, won: boolean, bonusCoins = 0): WorkoutRecord {
    const c = this.counters;
    const minutes = c.activeSeconds / 60;
    const bonus = won ? Math.min(1, minutes) : 0; // terminar sin moverse no da premio
    return {
      ...c, at: Date.now(), mode, title, seconds: this.seconds, score: Math.round(score), won,
      xp: Math.round(minutes * 40 + c.calories * 4 + bonus * 60),
      coins: Math.round(minutes * 8 + bonus * 25 + bonusCoins),
    };
  }
}
