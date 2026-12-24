import { BARS_PER_SECTION, seeded, songSeconds, type Song } from '../../audio/songs';
import type { Hand } from '../../pose/types';

export type Level = 'facil' | 'normal' | 'dificil';
export type NoteShape = 'recto' | 'gancho' | 'uppercut';
export interface Note { t: number; hand: Hand; shape: NoteShape; x: number; y: number }
export type ObstacleKind = 'agachar' | 'izquierda' | 'derecha';
/** `kind` es lo que tiene que hacer el jugador. */
export interface Obstacle { t: number; dur: number; kind: ObstacleKind }
export interface Chart { notes: Note[]; obstacles: Obstacle[]; duration: number }

export const LEVELS: Record<Level, { name: string; density: number; window: number; approach: number; shapes: number }> = {
  facil: { name: 'Fácil', density: 0.55, window: 0.3, approach: 2.4, shapes: 0 },
  normal: { name: 'Normal', density: 0.85, window: 0.24, approach: 2, shapes: 0.25 },
  dificil: { name: 'Difícil', density: 1.25, window: 0.18, approach: 1.6, shapes: 0.45 },
};

/** Coreografía determinista a partir de la partitura: siempre es la misma para cada canción y nivel. */
export function buildChart(song: Song, level: Level): Chart {
  const cfg = LEVELS[level];
  const rand = seeded(song.seed * 101 + level.length * 7);
  const beat = 60 / song.bpm;
  const notes: Note[] = [];
  const obstacles: Obstacle[] = [];
  let hand: Hand = 'R';
  // Con música rápida se pega cada dos tiempos: ningún patrón exige más de ~2.6 golpes por segundo.
  const base = song.bpm > 130 ? 2 : 1;

  const add = (t: number, h: Hand) => {
    const r = rand();
    const shape: NoteShape = r < cfg.shapes * 0.6 ? 'gancho' : r < cfg.shapes ? 'uppercut' : 'recto';
    const side = h === 'L' ? -1 : 1;
    notes.push({ t, hand: h, shape, x: side * (0.22 + rand() * 0.22), y: shape === 'uppercut' ? 1.25 : 1.35 + rand() * 0.3 });
    hand = h;
  };

  song.sections.forEach((energy, section) => {
    for (let bar = 0; bar < BARS_PER_SECTION; bar++) {
      const start = (section * BARS_PER_SECTION + bar) * 4 * beat;
      if (section === 0 && bar < 2) continue; // respiro inicial
      const obstacleBar = energy > 0 && bar === BARS_PER_SECTION - 1 && rand() < (level === 'facil' ? 0.6 : 0.85);
      const beats = obstacleBar ? 2 : 4;
      for (let b = 0; b < beats; b += base) {
        const chance = (0.35 + energy * 0.22) * cfg.density;
        const next: Hand = rand() < 0.8 ? (hand === 'L' ? 'R' : 'L') : hand;
        if (b === 0 || rand() < chance) add(start + b * beat, next);
        // Contratiempos solo en secciones intensas.
        if (base === 1 && energy >= 2 && rand() < (chance - 0.55) * 0.9) add(start + (b + 0.5) * beat, hand === 'L' ? 'R' : 'L');
      }
      if (obstacleBar) {
        const r = rand();
        const kind: ObstacleKind = r < 0.45 ? 'agachar' : r < 0.72 ? 'izquierda' : 'derecha';
        obstacles.push({ t: start + 2.5 * beat, dur: Math.min(beat, 0.7), kind });
      }
    }
  });
  return { notes, obstacles, duration: songSeconds(song) };
}
