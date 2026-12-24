export const HAIRS = ['calvo', 'corto', 'cresta', 'melena', 'moño', 'rizado', 'gorra'] as const;
export type Hair = (typeof HAIRS)[number];
export const FACES = ['sonrisa', 'serio', 'fiero'] as const;
export const EXTRAS = ['ninguno', 'gafas', 'bigote', 'barba', 'cinta'] as const;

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
}

export const SKINS = ['#ffdcbf', '#f2b98c', '#d9935f', '#a9673c', '#74432a', '#4b2c20'];
export const HAIR_COLORS = ['#1d1a1f', '#4a2c1c', '#8a5228', '#e0b04c', '#c8452c', '#d9d9de', '#2f7f86', '#d6518f'];
export const CLOTHES = ['#e5383b', '#1f5fd6', '#ffc531', '#17a398', '#f4ebdd', '#24262d', '#f27f3d', '#7ab648'];

export const DEFAULT_LOOK: Look = {
  skin: SKINS[1], hair: 'corto', hairColor: HAIR_COLORS[1], face: 'sonrisa', extra: 'ninguno',
  shirt: CLOTHES[1], shorts: CLOTHES[5], gloves: CLOTHES[0], eyes: '#2a1c16', build: 1, height: 1,
};
