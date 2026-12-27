import type { Look } from '../characters/looks';
import type { PunchType } from '../pose/types';

export type ModeId = 'boxing' | 'rhythm' | 'gym' | 'adventure' | 'sword';
export type Intensity = 'suave' | 'media' | 'alta';

export interface Counters {
  punches: Record<PunchType, number>;
  kicks: number;
  squats: number;
  dodges: number;
  knees: number;
  steps: number;
  armRaises: number;
  activeSeconds: number;
  calories: number;
  topSpeed: number;
}

export interface WorkoutRecord extends Counters {
  id?: number;
  at: number;
  mode: ModeId;
  title: string;
  /** Duración total, descansos incluidos. */
  seconds: number;
  score: number;
  won: boolean;
  xp: number;
  coins: number;
}

export interface Settings {
  intensity: Intensity;
  weightKg: number;
  stance: 'orthodox' | 'southpaw';
  sensitivity: number;
  music: number;
  sfx: number;
  voice: boolean;
  /** Efectos luminosos (destellos, brillo de impactos). */
  lights: boolean;
  shake: boolean;
  /** Cámara del boxeo: dentro del personaje o por encima del hombro. */
  view: 'first' | 'third';
  /** Con patadas o solo puños. */
  kicks: boolean;
  quality: 'auto' | 'baja' | 'alta';
  restSeconds: number;
  roundSeconds: number;
  warmup: boolean;
  cooldown: boolean;
  /** Retardo total TV + cámara, para el modo rítmico. */
  delayMs: number;
}

export interface Goals {
  dailyMinutes: number;
  dailyPunches: number;
  weeklySessions: number;
}

export interface Profile {
  name: string;
  look: Look;
  xp: number;
  coins: number;
  settings: Settings;
  goals: Goals;
  /** Ids de rivales vencidos en campeonato. */
  beaten: string[];
  belts: string[];
  /** Nivel de aventura -> estrellas. */
  stars: Record<string, number>;
  /** canción:dificultad -> puntuación. */
  songs: Record<string, number>;
  owned: string[];
  equipped: { gloves?: string; boots?: string; charm?: string };
  achievements: string[];
  /** Lecciones ya superadas. */
  learned: string[];
  records: Record<string, number>;
  /** Totales de por vida. */
  totals: Counters & { sessions: number; seconds: number };
  bestStreak: number;
  /** Sesiones terminadas por modo y por tipo (`boxing`, `fitboxing`, `kickboxing-won`…). */
  played: Record<string, number>;
}

export const emptyCounters = (): Counters => ({
  punches: { jab: 0, cross: 0, hook: 0, uppercut: 0 },
  kicks: 0, squats: 0, dodges: 0, knees: 0, steps: 0, armRaises: 0, activeSeconds: 0, calories: 0, topSpeed: 0,
});

export const totalPunches = (c: Counters) => c.punches.jab + c.punches.cross + c.punches.hook + c.punches.uppercut;
