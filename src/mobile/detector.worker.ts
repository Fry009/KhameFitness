import { Engine, toFrame } from './engine';
import type { PoseFrame } from '../pose/types';

const scope = self as unknown as { onmessage: (e: MessageEvent) => void; postMessage(m: unknown, move?: Transferable[]): void };
type Detect = (image: ImageBitmap, now: number, aspect: number) => Promise<PoseFrame | null>;

const POINTS = 33;
/** El modelo trabaja a 256: más es copiar de balde (copiar la imagen desde la gráfica es lo que más tarda). */
const SIDE = 256;
/** La app de Android detecta por su cuenta en /pose, mucho más deprisa y sin gastar gráfica. */
async function inApp(): Promise<Detect | null> {
  const ask = (body: BodyInit, w: number, h: number) => fetch('/pose', { method: 'POST', body, headers: { 'x-width': `${w}`, 'x-height': `${h}` } });
  const isPose = (r: Response) => r.ok && r.headers.get('content-type') === 'application/x-pose';
  try {
    if (typeof OffscreenCanvas === 'undefined' || !isPose(await ask('', 0, 0))) return null;
  } catch {
    return null;
  }
  const canvas = new OffscreenCanvas(1, 1);
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  const points = (f: Float32Array, from: number) =>
    Array.from({ length: POINTS }, (_, i) => ({ x: f[from + i * 4], y: f[from + i * 4 + 1], z: f[from + i * 4 + 2], visibility: f[from + i * 4 + 3] }));
  /** Milisegundos de cada etapa: esperar la imagen, copiarla y detectar. Sale en el registro cada 40 lecturas. */
  const spent: number[][] = [];
  let before = 0;
  return async (image, now, aspect) => {
    const from = performance.now();
    const k = Math.min(1, SIDE / Math.max(image.width, image.height));
    const w = Math.round(image.width * k);
    const h = Math.round(image.height * k);
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    c.drawImage(image, 0, 0, w, h);
    const pixels = c.getImageData(0, 0, w, h).data;
    const copied = performance.now();
    const r = await ask(pixels, w, h);
    if (!isPose(r)) throw new Error('detector');
    const f = new Float32Array(await r.arrayBuffer());
    const end = performance.now();
    // `now` viene del reloj de la página, que arrancó antes que este hilo.
    spent.push([from + performance.timeOrigin - now, copied - from, end - copied, end - before]);
    before = end;
    if (spent.length === 40) {
      const mid = [0, 1, 2, 3].map((i) => Math.round(spent.map((s) => s[i]).sort((a, b) => a - b)[20]));
      console.info(`etapas: llegar ${mid[0]}, copiar ${mid[1]}, detectar ${mid[2]}, cada ${mid[3]} ms`);
      spent.length = 0;
    }
    return f.length ? toFrame({ worldLandmarks: [points(f, 0)], landmarks: [points(f, POINTS * 4)] }, now, aspect) : null;
  };
}

async function start() {
  const fast = await inApp();
  const detect: Detect = fast ?? (await Engine.create().then((e): Detect => async (image, now, aspect) => e.detect(image, now, aspect)));
  scope.onmessage = async ({ data: { id, image, now, aspect } }) => {
    let frame = null;
    try {
      frame = await detect(image, now, aspect);
    } catch {
      frame = null; // un fotograma corrupto no debe parar la partida
    }
    image.close();
    scope.postMessage({ id, frame });
  };
  scope.postMessage({ ready: true, lanes: fast ? 2 : 1 });
}
start().catch((e) => scope.postMessage({ fail: String(e) }));
