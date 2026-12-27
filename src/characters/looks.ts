export const HAIRS = ['calvo', 'rapado', 'corto', 'cresta', 'melena', 'coleta', 'moño', 'rizado', 'afro', 'gorra'] as const;
export type Hair = (typeof HAIRS)[number];
export const FACES = ['sonrisa', 'serio', 'fiero'] as const;
export const EXTRAS = ['ninguno', 'gafas', 'bigote', 'barba', 'cinta'] as const;
/** Parte de arriba: camiseta, sin mangas o sudadera con capucha. */
export const TOPS = ['camiseta', 'tirantes', 'sudadera'] as const;
export type Top = (typeof TOPS)[number];

export interface Look {
  skin: string;
  hair: Hair;
  hairColor: string;
  face: (typeof FACES)[number];
  extra: (typeof EXTRAS)[number];
  shirt: string;
  shorts: string;
  gloves: string;
  eyes: string;
  /** Anchura del cuerpo 0.8..1.35 */
  build: number;
  height: number;
  /** Color de detalles: cinta, puños de los guantes, cintura del pantalón, suelas y gorra. */
  accent?: string;
  /** Sin él, camiseta. */
  top?: Top;
}

export const SKINS = ['#ffdcbf', '#f2b98c', '#d9935f', '#a9673c', '#74432a', '#4b2c20'];
export const HAIR_COLORS = ['#1d1a1f', '#4a2c1c', '#8a5228', '#e0b04c', '#c8452c', '#d9d9de', '#2f7f86', '#d6518f'];
export const CLOTHES = ['#e5383b', '#1f5fd6', '#ffc531', '#17a398', '#f4ebdd', '#24262d', '#f27f3d', '#7ab648'];
export const ACCENTS = ['#ffc531', '#f4ebdd', '#e5383b', '#1f5fd6', '#17a398', '#24262d', '#b45cf0', '#ff7ab8'];

export const DEFAULT_LOOK: Required<Look> = {
  skin: SKINS[1], hair: 'corto', hairColor: HAIR_COLORS[1], face: 'sonrisa', extra: 'ninguno',
  shirt: CLOTHES[1], shorts: CLOTHES[5], gloves: CLOTHES[0], eyes: '#2a1c16', build: 1, height: 1,
  accent: ACCENTS[0], top: 'camiseta',
};

const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);
const color = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback);
const num = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === 'number' && v >= lo && v <= hi ? v : fallback);

/** Aspecto guardado (quizá de una versión anterior o a medias) a uno completo y válido. */
export function migrateLook(stored: Partial<Look> | undefined | null): Required<Look> {
  const s = (stored ?? {}) as Record<string, unknown>;
  const d = DEFAULT_LOOK;
  return {
    skin: color(s.skin, d.skin), hair: oneOf(HAIRS, s.hair, d.hair), hairColor: color(s.hairColor, d.hairColor),
    face: oneOf(FACES, s.face, d.face), extra: oneOf(EXTRAS, s.extra, d.extra),
    shirt: color(s.shirt, d.shirt), shorts: color(s.shorts, d.shorts), gloves: color(s.gloves, d.gloves), eyes: color(s.eyes, d.eyes),
    build: num(s.build, 0.8, 1.35, d.build), height: num(s.height, 0.85, 1.15, d.height),
    accent: color(s.accent, d.accent), top: oneOf(TOPS, s.top, d.top),
  };
}
