import type { CalibrationStatus } from '../pose/calibration';
import type { BodyState, Move } from '../pose/types';

/** Mensajes de control en JSON. Las poses viajan aparte, en binario. */
export type WireMessage =
  | { t: 'joined'; room: string; peer: boolean }
  | { t: 'peer'; on: boolean }
  | { t: 'error'; code: 'no-room' }
  | { t: 'move'; m: Move }
  | { t: 'nav'; a: NavAction }
  | CalMessage
  | { t: 'track'; on: boolean }
  | { t: 'cmd'; a: 'recalibrate' }
  | { t: 'cfg'; stance: 'orthodox' | 'southpaw'; sensitivity: number }
  | { t: 'screen'; title: string }
  /** Lo que está seleccionado en la tele y qué hace, para navegar desde el móvil. */
  | { t: 'focus'; label: string; hint?: string }
  /** Juegos disponibles, para elegirlos desde el móvil, y la elección de vuelta. */
  | { t: 'catalog'; modes: CatalogMode[] }
  | { t: 'choose'; mode: string; item: string; opts?: Record<string, string> }
  /** Acuerdo de la emisión en directo entre el móvil y la tele. */
  | { t: 'rtc'; d: RtcData }
  | { t: 'ping'; at: number; rtt: number }
  | { t: 'pong'; at: number };

export interface RtcData { sdp?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit }
export interface CatalogItem { id: string; name: string; note?: string; off?: boolean; /** Estrellas ganadas (0-3), si el modo las da. */ stars?: number; /** Récord de puntos. */ record?: number; /** Ya superado. */ done?: boolean; /** Lo siguiente que toca. */ next?: boolean }
export interface CatalogMode { id: string; name: string; text?: string; items: CatalogItem[]; options?: CatalogOption[] }
export interface CatalogOption { id: string; name: string; value: string; values: { v: string; name: string }[] }

export type NavAction = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'pause';

/** Encuadre y calibración vistos por el móvil, para guiar al jugador desde la TV. */
export interface CalMessage {
  t: 'cal';
  status: CalibrationStatus | 'no-camera' | 'loading';
  progress: number;
  done: boolean;
  legs: boolean;
  aspect: number;
  /** Silueta en la imagen, en milésimas: x,y de cada punto de CAL_POINTS. */
  pts: number[];
  /** Grados que está torcido e inclinado el móvil (se corrigen solos). */
  roll: number;
  pitch: number;
  fps: number;
  /** Luz media 0..1. */
  light: number;
}
/** nariz, hombros, codos, muñecas, caderas, rodillas, tobillos */
export const CAL_POINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

const POINTS = 33;
const BODY_FIELDS = 7;
const HEADER = 4;
export const POSE_BYTES = HEADER + (POINTS * 4 + BODY_FIELDS) * 2;

const clampI16 = (v: number) => Math.max(-32767, Math.min(32767, Math.round(v)));

/** 33 puntos en metros (x, y, z, visibilidad) + estado corporal: 282 bytes por fotograma. */
export function encodePose(points: Float32Array, body: BodyState, seq: number): ArrayBuffer {
  const buf = new ArrayBuffer(POSE_BYTES);
  const view = new DataView(buf);
  view.setUint8(0, 1);
  view.setUint8(1, body.guard === 'high' ? 2 : body.guard === 'low' ? 1 : 0);
  view.setUint16(2, seq & 0xffff, true);
  let o = HEADER;
  for (let i = 0; i < POINTS * 4; i++, o += 2) view.setInt16(o, clampI16(points[i] * 10000), true);
  for (const v of [body.x, body.lean, body.crouch, body.run, body.cadence, body.twist, body.armsUp]) {
    view.setInt16(o, clampI16(v * 4000), true);
    o += 2;
  }
  return buf;
}

export function decodePose(buf: ArrayBuffer): { points: Float32Array; body: BodyState; seq: number } | null {
  if (buf.byteLength !== POSE_BYTES) return null;
  const view = new DataView(buf);
  if (view.getUint8(0) !== 1) return null;
  const points = new Float32Array(POINTS * 4);
  let o = HEADER;
  for (let i = 0; i < points.length; i++, o += 2) points[i] = view.getInt16(o, true) / 10000;
  const f: number[] = [];
  for (let i = 0; i < BODY_FIELDS; i++, o += 2) f.push(view.getInt16(o, true) / 4000);
  const g = view.getUint8(1);
  return {
    points,
    seq: view.getUint16(2, true),
    body: {
      x: f[0],
      lean: f[1],
      crouch: f[2],
      run: f[3],
      cadence: f[4],
      twist: f[5],
      armsUp: f[6],
      guard: g === 2 ? 'high' : g === 1 ? 'low' : 'none',
    },
  };
}

/** La secuencia da la vuelta en 65536; descarta fotogramas atrasados o repetidos. */
export const isNewer = (seq: number, last: number) => last < 0 || ((seq - last) & 0xffff) < 0x8000 && seq !== last;
