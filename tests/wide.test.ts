import { expect, it } from 'vitest';
import { FrameParser } from '../src/mobile/frames';

const packet = (turn: number, ...jpeg: number[]) => {
  const b = new Uint8Array(8 + jpeg.length);
  new DataView(b.buffer).setUint32(0, jpeg.length);
  new DataView(b.buffer).setUint32(4, turn);
  b.set(jpeg, 8);
  return b;
};

it('recompone fotogramas partidos en cualquier punto', () => {
  const p = new FrameParser();
  const seen: number[][] = [];
  for (const byte of [...packet(90, 1, 2, 3), ...packet(0, 9)]) {
    const f = p.push(Uint8Array.of(byte));
    if (f) seen.push([f.turn, ...f.jpeg]);
  }
  expect(seen).toEqual([[90, 1, 2, 3], [0, 9]]);
});

it('si llegan varios juntos se queda con el último y guarda el resto', () => {
  const p = new FrameParser();
  const next = packet(270, 7, 8);
  const f = p.push(Uint8Array.of(...packet(90, 1), ...packet(90, 2), ...next.slice(0, 5)));
  expect([...f!.jpeg]).toEqual([2]);
  expect([...p.push(next.slice(5))!.jpeg]).toEqual([7, 8]);
});
