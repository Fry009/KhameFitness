// Música original generada por código: cada canción es una pequeña partitura.
export type SongStyle = 'synthwave' | 'house' | 'drumbass' | 'latin' | 'ambient' | 'sport';

export interface Song {
  id: string;
  name: string;
  bpm: number;
  style: SongStyle;
  /** Nota MIDI de la tónica. */
  root: number;
  /** Escala menor si no se dice nada. */
  major?: boolean;
  /** Más pegada: bombo a cada tiempo y bajo con cuerpo. */
  drive?: boolean;
  /** Melodía escrita, un compás por línea: grado de la escala, «.» silencio y «-» alarga. Sin ella se genera. */
  theme?: string[];
  /** Progresión en grados de la escala, un acorde por compás. */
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
  { id: 'domingo', name: 'Domingo de Deporte', bpm: 116, style: 'sport', major: true, root: 53, chords: [0, 3, 1, 4], sections: [0, 1, 2, 2, 3, 3, 1, 2, 3, 3, 2, 0], seed: 61, theme: [
    '2 - . 4 . 2 . 0 . . 2 . 4 . . .',
    '5 - . 3 . 5 . 7 - - - . . . 5 4',
    '3 - . 5 . 3 . 1 . . 3 . 5 . . .',
    '4 - . 6 . 4 . 3 . 1 . . . . . .',
    '4 - . 7 . 4 . 2 . . 4 . 7 . . .',
    '7 - . 5 . 7 . 9 - - - . . . 7 .',
    '8 . 7 . 5 . 3 . 5 . 3 . 1 . . .',
    '1 . 3 . 4 . 6 . 4 - - - . . . .',
  ] },
  { id: 'partido', name: 'Punto de Partido', bpm: 128, style: 'sport', drive: true, major: true, root: 48, chords: [0, 5, 3, 4], sections: [0, 1, 2, 3, 1, 2, 3, 3, 2, 1, 3, 3, 0], seed: 71, theme: [
    '0 . . 0 . . 2 . 4 . 2 . 4 . . .',
    '5 . . 5 . . 4 . 2 . 0 . 2 . . .',
    '3 . . 3 . . 5 . 7 . 5 . 3 . . .',
    '4 . 4 . 6 . . 4 . . 1 . 3 . . .',
    '7 . . 7 . . 4 . 2 . 4 . 7 . . .',
    '9 . . 7 . . 5 . 7 - - - . . . .',
    '5 . 5 . 7 . . 5 . . 3 . 5 . . .',
    '6 - . 4 - . 3 - . 1 . . 4 . . .',
  ] },
];

export const BACKGROUND: Record<'menu' | 'fight' | 'gym' | 'adventure' | 'calm' | 'sword', Song> = {
  menu: { id: 'menu', name: '', bpm: 104, style: 'sport', major: true, root: 48, chords: [0, 5, 1, 4, 0, 5, 3, 4], sections: [1, 1, 2, 2], seed: 5, theme: [
    '4 . . 2 . . 4 . 5 - 4 . 2 . . .',
    '2 . . 0 . . 2 . 4 - - - . . 2 4',
    '5 . . 3 . . 5 . 7 - 5 . 3 . . .',
    '4 . 3 . 1 . 3 . 4 - - - . . . .',
    '4 . . 2 . . 4 . 7 - 4 . 2 . . .',
    '5 . . 4 . . 2 . 0 - - - . . 0 2',
    '3 . 5 . 7 . 5 . 3 . 5 . 4 . 3 .',
    '1 . . 3 . . 4 . 1 - - - . . . .',
  ] },
  fight: { id: 'fight', name: '', bpm: 118, style: 'sport', drive: true, root: 45, chords: [0, 0, 5, 6], sections: [2, 2, 3, 3, 1, 2], seed: 7, theme: [
    '0 . . 0 . 2 . . 4 . 3 . 2 . 0 .',
    '0 . . 0 . 2 . . 4 - - . 6 . 4 .',
    '5 . . 5 . 4 . . 2 . 0 . 2 . . .',
    '6 . . 6 . 5 . . 3 . 1 . 3 . 4 .',
    '7 . . 7 . 6 . . 4 . 2 . 4 . . .',
    '7 . . 9 . 7 . . 4 - - . 2 . 4 .',
    '5 . 7 . 9 . . 7 . . 5 . 7 . . .',
    '6 . 8 . 10 . . 8 . . 6 - - - . .',
  ] },
  gym: { id: 'gym', name: '', bpm: 126, style: 'sport', major: true, root: 50, chords: [0, 4, 5, 3], sections: [1, 1, 2, 2, 3, 3, 2, 2], seed: 9, theme: [
    '0 . 2 . 4 . . 4 . . 5 . 4 . 2 .',
    '1 . 1 . 4 . . 3 . . 1 . -1 . . .',
    '0 . 2 . 5 . . 5 . . 7 . 5 . 4 .',
    '3 . . 5 . . 7 - - - . . 5 . 4 .',
    '2 . 4 . 7 . . 7 . . 8 . 7 . 4 .',
    '6 . . 4 . . 1 . 4 - - - . . . .',
    '5 . 4 . 2 . . 0 . . 2 . 4 . 5 .',
    '3 . 3 . 5 . . 7 . . 5 - - - . .',
  ] },
  adventure: { id: 'adventure', name: '', bpm: 120, style: 'sport', major: true, root: 48, chords: [0, 4, 5, 3, 3, 0, 1, 4], sections: [1, 1, 2, 2, 3, 3], seed: 13, theme: [
    '0 - . 4 - . 2 . 4 . 5 . 4 . . .',
    '6 - . 4 - . 3 . 1 - - - . . . .',
    '5 - . 7 - . 5 . 4 . 2 . 0 . . .',
    '3 - . 5 - . 7 . 5 - - - . . 4 5',
    '7 - . 5 - . 3 . 5 . 7 . 5 . . .',
    '4 - . 7 - . 4 . 2 - - - . . . .',
    '3 . 1 . 3 . 5 . 8 . 7 . 5 . 3 .',
    '4 . . 6 . . 8 . 4 - - - . . . .',
  ] },
  sword: { id: 'sword', name: '', bpm: 118, style: 'sport', major: true, root: 50, chords: [0, 3, 4, 3], sections: [1, 1, 2, 2, 3, 3], seed: 29, theme: [
    '4 . 4 . 2 . . 4 . . 5 . 4 . 2 .',
    '5 . 5 . 3 . . 5 . . 7 . 5 . 3 .',
    '6 . 6 . 4 . . 6 . . 8 . 6 . 4 .',
    '5 . 3 . 5 . 7 - - - . . . . . .',
    '7 . 7 . 4 . . 7 . . 9 . 7 . 4 .',
    '7 . 5 . 3 . . 5 . . 7 . 8 . 9 .',
    '8 . 6 . 4 . . 6 . . 4 . 3 . 1 .',
    '3 . . 5 . . 7 . 5 - - - . . . .',
  ] },
  calm: { id: 'calm', name: '', bpm: 72, style: 'ambient', root: 45, chords: [0, 5, 2, 6], sections: [0], seed: 17 },
};

export const BARS_PER_SECTION = 4;
export const songSeconds = (s: Song) => (s.sections.length * BARS_PER_SECTION * 4 * 60) / s.bpm;

const MINOR = [0, 2, 3, 5, 7, 8, 10];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
/** Cada compás del tema en notas con su duración, en semicorcheas. */
export const parseTheme = (theme: string[]) => theme.map((bar) => {
  const cells = bar.split(' ');
  return cells.map((c, s) => {
    if (c === '.' || c === '-') return null;
    let len = 1;
    while (cells[s + len] === '-') len++;
    return { d: Number(c), len };
  });
});
export const degree = (root: number, d: number, major = false) => root + (major ? MAJOR : MINOR)[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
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
