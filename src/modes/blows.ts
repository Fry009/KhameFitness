import type { KickType, Move, PunchType } from '../pose/types';

/** Cualquier golpe del jugador, con la mano o con el pie. */
export type Strike = PunchType | KickType;
/** En la aventura, además, la Onda Khame. */
export type Blow = Strike | 'wave';
export const BLOW_NAMES: Record<Blow, string> = {
  jab: 'Jab', cross: 'Directo', hook: 'Gancho', uppercut: 'Uppercut', front: 'Patada frontal', round: 'Patada circular', wave: 'Onda Khame',
};
export const isKick = (t: Blow): t is KickType => t === 'front' || t === 'round';
/** El golpe que lleva un movimiento, si lo es. */
export const blowOf = (m: Move): Blow | null => (m.k === 'punch' || m.k === 'kick' ? m.type : m.k === 'wave' ? 'wave' : null);
