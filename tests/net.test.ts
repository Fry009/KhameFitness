import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createRelay } from '../server/relay.mjs';
import { decodePose, encodePose, isNewer, POSE_BYTES } from '../src/net/protocol';
import { neutralBody } from '../src/pose/types';

let server: http.Server;
let relay: ReturnType<typeof createRelay>;
let url: string;
beforeEach(async () => {
  server = http.createServer();
  relay = createRelay([server]);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/ws`;
});
afterEach(() => {
  relay.close();
  server.close();
});

class Peer {
  ws: WebSocket;
  private inbox: unknown[] = [];
  private wake: (() => void) | null = null;
  constructor(hello: object, headers = {}) {
    this.ws = new WebSocket(url, { headers });
    this.ws.on('open', () => this.ws.send(JSON.stringify({ t: 'hello', ...hello })));
    this.ws.on('message', (d, bin) => {
      this.inbox.push(bin ? d : JSON.parse(d.toString()));
      this.wake?.();
    });
    this.ws.on('error', () => {});
  }
  async next(): Promise<any> {
    while (!this.inbox.length) await new Promise<void>((r) => (this.wake = r));
    return this.inbox.shift();
  }
  closed = () => new Promise<number>((r) => this.ws.on('close', r));
}

it('la pose sobrevive al viaje en 282 bytes', () => {
  const points = Float32Array.from({ length: 132 }, (_, i) => Math.sin(i) * 0.9);
  const body = { ...neutralBody(), x: -1.2, crouch: 0.7, cadence: 3.3, guard: 'low' as const };
  const buf = encodePose(points, body, 70000);
  expect(buf.byteLength).toBe(POSE_BYTES);
  expect(POSE_BYTES).toBe(282);
  const d = decodePose(buf)!;
  d.points.forEach((v, i) => expect(v).toBeCloseTo(points[i], 3));
  expect(d.body.guard).toBe('low');
  expect(d.body.x).toBeCloseTo(-1.2, 3);
  expect(isNewer(3, 65530)).toBe(true);
  expect(isNewer(10, 11)).toBe(false);
  expect(decodePose(new ArrayBuffer(5))).toBeNull();
});

it('empareja TV y móvil, reenvía y permite reconectar', async () => {
  const tv = new Peer({ role: 'tv', key: 'k1' });
  const { room } = await tv.next();
  expect(room).toMatch(/^[A-Z2-9]{5}$/);
  const phone = new Peer({ role: 'phone', room: room.toLowerCase() });
  expect(await phone.next()).toEqual({ t: 'joined', room, peer: true });
  expect(await tv.next()).toEqual({ t: 'peer', on: true });
  phone.ws.send(new Uint8Array([1, 2, 3]));
  expect([...(await tv.next())]).toEqual([1, 2, 3]);
  tv.ws.terminate();
  expect(await phone.next()).toEqual({ t: 'peer', on: false });
  const again = new Peer({ role: 'tv', key: 'k1', room });
  expect(await again.next()).toEqual({ t: 'joined', room, peer: true });
  const thief = new Peer({ role: 'tv', key: 'otra', room });
  expect((await thief.next()).room).not.toBe(room);
});

it('la app entra sin código en la última pantalla, solo si el servidor es local', async () => {
  const tv = new Peer({ role: 'tv', key: 'k1' });
  await tv.next();
  const blocked = new Peer({ role: 'phone', room: 'LOCAL' });
  expect(await blocked.next()).toEqual({ t: 'error', code: 'no-room' });
  relay.close();
  relay = createRelay([server.removeAllListeners('upgrade')], { local: true });
  const old = new Peer({ role: 'tv', key: 'a' });
  await old.next();
  const last = new Peer({ role: 'tv', key: 'b' });
  const { room } = await last.next();
  const phone = new Peer({ role: 'phone', room: 'LOCAL' });
  expect(await phone.next()).toEqual({ t: 'joined', room, peer: true });
});

it('rechaza salas inexistentes y webs ajenas', async () => {
  const p = new Peer({ role: 'phone', room: 'ZZZZZ' });
  expect(await p.next()).toEqual({ t: 'error', code: 'no-room' });
  const evil = new Peer({ role: 'phone' }, { origin: 'https://malo.example' });
  expect(await evil.closed()).toBe(1006);
});
