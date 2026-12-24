// Relé de salas: une una TV con un móvil y reenvía mensajes tal cual.
// Por aquí solo pasan coordenadas y eventos; nunca vídeo ni imágenes.
import { randomInt } from 'node:crypto';
import { WebSocketServer } from 'ws';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I/L
const CODE_LENGTH = 5;
const MAX_PAYLOAD = 8 * 1024;
const MAX_MESSAGES_PER_SECOND = 240;
const ROOM_GRACE_MS = 60_000;

export const newCode = () =>
  Array.from({ length: CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

const send = (ws, msg) => ws && ws.readyState === 1 && ws.send(JSON.stringify(msg));

function sameOrigin(req) {
  const { origin, host } = req.headers;
  if (!origin) return true; // clientes que no son navegador (pruebas)
  try {
    return new URL(origin).host === (req.headers['x-forwarded-host'] ?? host);
  } catch {
    return false;
  }
}

/**
 * Crea el relé y lo engancha a uno o varios servidores HTTP(S).
 * `local`: la app del móvil entra sin código en la última pantalla abierta. Solo para la red de casa.
 */
export function createRelay(servers, { exclusive = true, local = false } = {}) {
  /** @type {Map<string, {key: string, tv: any, phone: any, timer?: NodeJS.Timeout}>} */
  const rooms = new Map();
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD });

  for (const server of servers) {
    server.on('upgrade', (req, socket, head) => {
      if (new URL(req.url, 'http://x').pathname !== '/ws') {
        if (exclusive) socket.destroy(); // en desarrollo lo atiende el HMR de Vite
        return;
      }
      if (!sameOrigin(req)) return socket.destroy();
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws));
    });
  }

  function joinTv(ws, msg) {
    const key = String(msg.key ?? '');
    let code = String(msg.room ?? '').toUpperCase();
    const existing = rooms.get(code);
    const reusable = /^[A-Z2-9]{5}$/.test(code) && key && (!existing || existing.key === key);
    if (!reusable) {
      do code = newCode();
      while (rooms.has(code));
    }
    const room = rooms.get(code) ?? { key, tv: null, phone: null };
    clearTimeout(room.timer);
    if (room.tv && room.tv !== ws) room.tv.close(4001, 'replaced');
    room.tv = ws;
    rooms.delete(code); // la última pantalla abierta queda al final
    rooms.set(code, room);
    ws.room = code;
    ws.role = 'tv';
    send(ws, { t: 'joined', room: code, peer: !!room.phone });
    send(room.phone, { t: 'peer', on: true });
  }

  function joinPhone(ws, msg) {
    let code = String(msg.room ?? '').toUpperCase();
    if (local && code === 'LOCAL') {
      const open = [...rooms].reverse();
      code = (open.find(([, r]) => r.tv) ?? open[0])?.[0] ?? code;
    }
    const room = rooms.get(code);
    if (!room) return send(ws, { t: 'error', code: 'no-room' });
    if (room.phone && room.phone !== ws) room.phone.close(4001, 'replaced');
    room.phone = ws;
    ws.room = code;
    ws.role = 'phone';
    send(ws, { t: 'joined', room: code, peer: !!room.tv });
    send(room.tv, { t: 'peer', on: true });
  }

  wss.on('connection', (ws) => {
    let windowStart = Date.now();
    let count = 0;
    ws.alive = true;
    ws.on('pong', () => (ws.alive = true));
    ws.on('error', () => ws.terminate());
    ws.on('message', (data, isBinary) => {
      const now = Date.now();
      if (now - windowStart > 1000) {
        windowStart = now;
        count = 0;
      }
      if (++count > MAX_MESSAGES_PER_SECOND) return;

      if (!ws.role) {
        if (isBinary) return;
        let msg;
        try {
          msg = JSON.parse(data.toString());
        } catch {
          return ws.close(4000, 'bad-json');
        }
        if (msg?.t !== 'hello') return;
        return msg.role === 'tv' ? joinTv(ws, msg) : joinPhone(ws, msg);
      }
      const room = rooms.get(ws.room);
      const peer = ws.role === 'tv' ? room?.phone : room?.tv;
      if (peer?.readyState === 1) peer.send(data, { binary: isBinary });
    });
    ws.on('close', () => {
      const room = rooms.get(ws.room);
      if (!room || room[ws.role] !== ws) return;
      room[ws.role] = null;
      send(ws.role === 'tv' ? room.phone : room.tv, { t: 'peer', on: false });
      // Se conserva la sala un rato para que un corte de WiFi no obligue a escanear de nuevo.
      if (!room.tv) {
        room.timer = setTimeout(() => {
          room.phone?.close(4002, 'room-closed');
          rooms.delete(ws.room);
        }, ROOM_GRACE_MS);
        room.timer.unref?.();
      }
    });
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) {
        ws.terminate();
        continue;
      }
      ws.alive = false;
      ws.ping();
    }
  }, 10_000);
  heartbeat.unref();

  return {
    rooms,
    close() {
      clearInterval(heartbeat);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
    },
  };
}
