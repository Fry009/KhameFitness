import { seeded } from '../../audio/songs';
import type { Intensity } from '../../fitness/types';
import type { Hand, PunchType } from '../../pose/types';

export type ExerciseId =
  | 'saco' | 'combos' | 'pera' | 'dianas' | 'sentadillas' | 'rodillas' | 'marcha' | 'carrera' | 'brazos' | 'esquivas'
  | 'respirar' | 'estirar';
export type Focus = 'mixto' | 'boxeo' | 'cardio' | 'piernas' | 'fitboxing';

export interface Exercise {
  id: ExerciseId;
  name: string;
  cue: string;
  unit: string;
  /** Repeticiones por segundo a intensidad media. */
  pace: number;
  station: 'saco' | 'pera' | 'dianas' | 'suelo';
}

export const EXERCISES: Record<ExerciseId, Exercise> = {
  saco: { id: 'saco', name: 'Saco libre', cue: 'Golpea el saco sin bajar la otra mano', unit: 'golpes', pace: 1.1, station: 'saco' },
  combos: { id: 'combos', name: 'Combinaciones', cue: 'Sigue la secuencia que canta el entrenador', unit: 'golpes', pace: 0.9, station: 'saco' },
  pera: { id: 'pera', name: 'Pera de velocidad', cue: 'Golpes cortos y seguidos', unit: 'golpes', pace: 2, station: 'pera' },
  dianas: { id: 'dianas', name: 'Objetivos móviles', cue: 'Rojo con la izquierda, azul con la derecha', unit: 'dianas', pace: 0.6, station: 'dianas' },
  sentadillas: { id: 'sentadillas', name: 'Sentadillas', cue: 'Cadera atrás, espalda recta y talones en el suelo', unit: 'reps', pace: 0.36, station: 'suelo' },
  rodillas: { id: 'rodillas', name: 'Rodillas arriba', cue: 'Sube la rodilla a la altura de la cadera', unit: 'reps', pace: 0.9, station: 'suelo' },
  marcha: { id: 'marcha', name: 'Marcha', cue: 'Marcha en el sitio moviendo los brazos', unit: 'pasos', pace: 1.7, station: 'suelo' },
  carrera: { id: 'carrera', name: 'Carrera en el sitio', cue: 'Corre con pasos cortos y ligeros', unit: 'pasos', pace: 2.5, station: 'suelo' },
  brazos: { id: 'brazos', name: 'Brazos arriba', cue: 'Sube las dos manos por encima de la cabeza', unit: 'reps', pace: 0.5, station: 'suelo' },
  esquivas: { id: 'esquivas', name: 'Esquivas laterales', cue: 'Desplázate a un lado y vuelve al centro', unit: 'reps', pace: 0.55, station: 'suelo' },
  respirar: { id: 'respirar', name: 'Respiración', cue: 'Inspira subiendo los brazos, suelta al bajarlos', unit: '', pace: 0, station: 'suelo' },
  estirar: { id: 'estirar', name: 'Estiramiento lateral', cue: 'Inclínate despacio a cada lado', unit: '', pace: 0, station: 'suelo' },
};

export interface Block {
  kind: 'work' | 'rest'; exercise: ExerciseId; seconds: number; stage: 'calentamiento' | 'principal' | 'calma';
  /** En la clase de fitboxing: ronda de este bloque y cuántas hay. */
  round?: number; rounds?: number;
}

const POOLS: Record<Focus, ExerciseId[]> = {
  mixto: ['combos', 'sentadillas', 'saco', 'rodillas', 'pera', 'esquivas', 'dianas', 'carrera'],
  boxeo: ['combos', 'saco', 'dianas', 'pera', 'esquivas', 'saco'],
  cardio: ['carrera', 'pera', 'rodillas', 'brazos', 'saco', 'marcha'],
  piernas: ['sentadillas', 'rodillas', 'marcha', 'sentadillas', 'esquivas', 'carrera'],
  fitboxing: ['combos', 'rodillas', 'combos', 'sentadillas'],
};
const WORK: Record<Intensity, number> = { suave: 35, media: 45, alta: 50 };

/** Rutina que dura exactamente los minutos pedidos, con calentamiento y vuelta a la calma. */
export function buildRoutine(minutes: number, focus: Focus, intensity: Intensity, rest: number, custom?: ExerciseId[]): Block[] {
  if (focus === 'fitboxing' && !custom?.length) return buildFitboxing(minutes, intensity);
  const total = minutes * 60;
  const warm = Math.round(total * 0.14);
  const cool = Math.round(total * 0.1);
  const blocks: Block[] = [];
  const split = (ids: ExerciseId[], secs: number, stage: Block['stage']) => {
    const each = Math.floor(secs / ids.length);
    ids.forEach((exercise, i) =>
      blocks.push({ kind: 'work', exercise, stage, seconds: i === ids.length - 1 ? secs - each * (ids.length - 1) : each }));
  };
  split(['marcha', 'brazos'], warm, 'calentamiento');
  const pool = custom?.length ? custom : POOLS[focus];
  let left = total - warm - cool;
  const work = WORK[intensity];
  for (let i = 0; left > 0; i++) {
    const next = pool[(i + 1) % pool.length];
    let w = Math.min(work, left);
    if (left - w - rest < 20) w = left; // no dejar un último bloque ridículo
    blocks.push({ kind: 'work', exercise: pool[i % pool.length], seconds: w, stage: 'principal' });
    left -= w;
    if (left > 0 && rest > 0) {
      blocks.push({ kind: 'rest', exercise: next, seconds: rest, stage: 'principal' });
      left -= rest;
    }
  }
  split(['estirar', 'respirar'], cool, 'calma');
  return blocks;
}

export const warmupBlocks = (): Block[] => [
  { kind: 'work', exercise: 'marcha', seconds: 30, stage: 'calentamiento' },
  { kind: 'work', exercise: 'brazos', seconds: 25, stage: 'calentamiento' },
  { kind: 'work', exercise: 'esquivas', seconds: 25, stage: 'calentamiento' },
];
export const cooldownBlocks = (): Block[] => [
  { kind: 'work', exercise: 'marcha', seconds: 20, stage: 'calma' },
  { kind: 'work', exercise: 'estirar', seconds: 30, stage: 'calma' },
  { kind: 'work', exercise: 'respirar', seconds: 30, stage: 'calma' },
];

export interface ComboStep { hand: Hand; type: PunchType; label: string }
/** Las combinaciones se cantan por mano adelantada/atrasada y se traducen según la guardia. */
const COMBOS: ['F' | 'B', PunchType][][] = [
  [['F', 'jab'], ['B', 'cross']],
  [['F', 'jab'], ['F', 'jab'], ['B', 'cross']],
  [['F', 'jab'], ['B', 'cross'], ['F', 'hook']],
  [['B', 'cross'], ['F', 'hook'], ['B', 'cross']],
  [['F', 'jab'], ['B', 'uppercut'], ['F', 'hook']],
  [['F', 'jab'], ['B', 'cross'], ['F', 'uppercut'], ['B', 'cross']],
];
const LABEL: Record<PunchType, string> = { jab: 'Jab', cross: 'Directo', hook: 'Gancho', uppercut: 'Uppercut' };
export const comboSteps = (i: number, stance: 'orthodox' | 'southpaw'): ComboStep[] =>
  COMBOS[i % COMBOS.length].map(([side, type]) => ({
    type, label: LABEL[type], hand: (side === 'F') === (stance === 'orthodox') ? 'L' : 'R',
  }));
export const comboCount = COMBOS.length;
export const targetRand = seeded(77);

const CARDIO: ExerciseId[] = ['rodillas', 'sentadillas', 'esquivas', 'carrera'];
const ROUND_COMBOS: Record<Intensity, number> = { suave: 40, media: 50, alta: 55 };

/**
 * Clase de fitboxing: calentamiento, rondas de combinaciones al ritmo de la música con un arreón de cardio
 * entre medias, y vuelta a la calma. Dura exactamente los minutos pedidos.
 */
export function buildFitboxing(minutes: number, intensity: Intensity): Block[] {
  const total = minutes * 60;
  const warm = Math.round(total * 0.12);
  const cool = Math.round(total * 0.08);
  const blocks: Block[] = [];
  const split = (ids: ExerciseId[], secs: number, stage: Block['stage']) => {
    const each = Math.floor(secs / ids.length);
    ids.forEach((exercise, i) => blocks.push({ kind: 'work', exercise, stage, seconds: i === ids.length - 1 ? secs - each * (ids.length - 1) : each }));
  };
  split(['marcha', 'brazos'], warm, 'calentamiento');
  const main = total - warm - cool;
  const cardio = 20, rest = 12;
  const per = ROUND_COMBOS[intensity] + cardio + rest;
  const rounds = Math.max(2, Math.floor((main + rest) / per));
  // Lo que sobra se reparte entre las combinaciones: es el corazón de la clase.
  const combos = Math.floor((main - rounds * cardio - (rounds - 1) * rest) / rounds);
  let used = 0;
  for (let r = 1; r <= rounds; r++) {
    const last = r === rounds;
    const c = last ? main - used - cardio : combos;
    blocks.push({ kind: 'work', exercise: 'combos', stage: 'principal', seconds: c, round: r, rounds });
    blocks.push({ kind: 'work', exercise: CARDIO[(r - 1) % CARDIO.length], stage: 'principal', seconds: cardio, round: r, rounds });
    used += c + cardio;
    if (!last) {
      blocks.push({ kind: 'rest', exercise: 'combos', stage: 'principal', seconds: rest, round: r + 1, rounds });
      used += rest;
    }
  }
  split(['estirar', 'respirar'], cool, 'calma');
  return blocks;
}
