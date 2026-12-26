// Música original generada por código: cada canción es una pequeña partitura.
export type SongStyle = 'synthwave' | 'house' | 'drumbass' | 'latin' | 'ambient';

export interface Song {
  id: string;
  name: string;
  bpm: number;
  style: SongStyle;
  /** Nota MIDI de la tónica. */
  root: number;
  /** Progresión en grados de la escala menor, un acorde por compás. */
  chords: number[];
  /** Energía por sección de 4 compases, 0..3. */
  sections: number[];
  seed: number;
}

export const SONGS: Song[] = [
  { id: 'neon', name: 'Barrio Neón', bpm: 108, style: 'synthwave', root: 45, chords: [0, 5, 2, 6], sections: [0, 1, 2, 2, 1, 3, 3, 1, 2, 3, 3, 0], seed: 11 },
  { id: 'cuerda', name: 'Contra las Cuerdas', bpm: 122, style: 'house', root: 43, chords: [0, 0, 3, 4], sections: [0, 1, 2, 1, 2, 3, 1, 2, 3, 3, 2, 3, 0], seed: 23 },
  { id: 'fuego', name: 'Guantes de Fuego', bpm: 100, style: 'latin', root: 47, chords: [0, 6, 5, 4], sections: [0, 1, 2, 2, 3, 1, 2, 3, 3, 2, 0], seed: 37 },
  { id: 'orbita', name: 'Órbita KO', bpm: 140, style: 'drumbass', root: 41, chords: [0, 3, 5, 4], sections: [0, 1, 2, 3, 1, 2, 3, 3, 2, 1, 3, 3, 3, 0], seed: 53 },
];

export const BACKGROUND: Record<'menu' | 'fight' | 'gym' | 'adventure' | 'calm' | 'sword', Song> = {
  menu: { id: 'menu', name: '', bpm: 96, style: 'latin', root: 45, chords: [0, 5, 3, 4], sections: [1], seed: 5 },
  fight: { id: 'fight', name: '', bpm: 116, style: 'house', root: 40, chords: [0, 0, 5, 6], sections: [1, 2, 2, 2], seed: 7 },
  gym: { id: 'gym', name: '', bpm: 124, style: 'house', root: 45, chords: [0, 3, 5, 4], sections: [1, 2, 1, 2], seed: 9 },
  adventure: { id: 'adventure', name: '', bpm: 118, style: 'synthwave', root: 48, chords: [0, 2, 5, 6], sections: [1, 2, 2, 1], seed: 13 },
  sword: { id: 'sword', name: '', bpm: 112, style: 'synthwave', root: 50, chords: [0, 3, 5, 3], sections: [1, 2, 2, 1, 3, 3], seed: 29 },
  calm: { id: 'calm', name: '', bpm: 72, style: 'ambient', root: 45, chords: [0, 5, 2, 6], sections: [0], seed: 17 },
};

export const BARS_PER_SECTION = 4;
export const songSeconds = (s: Song) => (s.sections.length * BARS_PER_SECTION * 4 * 60) / s.bpm;

const MINOR = [0, 2, 3, 5, 7, 8, 10];
export const degree = (root: number, d: number) => root + MINOR[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
export const midiHz = (n: number) => 440 * 2 ** ((n - 69) / 12);

export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
