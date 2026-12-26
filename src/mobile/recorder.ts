import type { Calibration } from '../pose/calibration';
import type { BodyState, Move, PoseFrame } from '../pose/types';

/**
 * Solo en builds de prueba (`VITE_REC=1`): escribe en el registro cada postura que ve la cámara, para reproducir
 * en el PC lo que hace un jugador de verdad. Nunca sale del aparato: va al registro de Android.
 */
export const recording = import.meta.env.VITE_REC === '1';

const b64 = (a: Float32Array) => {
  const q = new Int16Array(a.length);
  for (let i = 0; i < a.length; i++) q[i] = Math.max(-32767, Math.min(32767, Math.round(a[i] * 10000)));
  let s = '';
  const bytes = new Uint8Array(q.buffer);
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
};

export function recordCal(cal: Calibration) {
  if (recording) console.info(`KBREC cal ${JSON.stringify(cal)}`);
}

export function recordFrame(f: PoseFrame, body: BodyState, moves: Move[]) {
  if (!recording) return;
  const m = moves.length ? ` ${JSON.stringify(moves)}` : '';
  console.info(`KBREC f ${Math.round(f.t)} ${f.aspect.toFixed(4)} ${body.run.toFixed(2)} ${b64(f.world)} ${b64(f.image)}${m}`);
}
