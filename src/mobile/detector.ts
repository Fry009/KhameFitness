import type { PoseFrame } from '../pose/types';
import { openWide, type Facing } from './wide';

/** Abre la cámara; en vertical el navegador entrega ya la imagen girada. */
export async function openCamera(facing: Facing) {
  if (facing === 'wide') return openWide();
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('insecure');
  const open = () => navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
  });
  return open().catch(async (e: Error) => {
    if (e.name !== 'NotReadableError') throw e;
    // Al cambiar de lente, la anterior tarda un momento en quedar libre.
    await new Promise((r) => setTimeout(r, 800));
    return open();
  });
}

type Detect = (video: HTMLVideoElement, now: number, aspect: number) => Promise<PoseFrame | null>;

/** En un hilo aparte: así la detección no frena al juego cuando se dibuja en este mismo móvil. */
function inWorker(): Promise<Detect> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./detector.worker.ts', import.meta.url));
    let started = false;
    let wait: { ok: (f: PoseFrame | null) => void; ko: (e: Error) => void } | null = null;
    const fail = (why: string) => {
      const e = new Error(why);
      worker.terminate();
      reject(e);
      wait?.ko(e);
      if (started) ready = null; // se cayó a mitad: el siguiente intento empieza de cero
    };
    worker.onerror = (e) => fail(e.message || 'worker');
    worker.onmessage = ({ data }) => {
      if (data.fail) return fail(data.fail);
      if (data.ready) {
        started = true;
        return resolve(async (video, now, aspect) => {
          const image = await createImageBitmap(video);
          return new Promise((ok, ko) => {
            wait = { ok, ko };
            worker.postMessage({ image, now, aspect }, [image]);
          });
        });
      }
      wait?.ok(data.frame);
      wait = null;
    };
  });
}

/** Navegadores que no dejan usar la GPU o cargar el detector en otro hilo. */
async function here(): Promise<Detect> {
  const engine = await (await import('./engine')).Engine.create();
  return async (video, now, aspect) => engine.detect(video, now, aspect);
}

let ready: Promise<Detect> | null = null;
/** MediaPipe se ejecuta entero en el móvil: ninguna imagen sale de aquí. */
export function loadDetector() {
  if (ready) return ready;
  const p = (ready = inWorker().catch((e) => {
    console.warn('Detector en el hilo principal:', e);
    return here();
  }));
  p.catch(() => { ready = null; });
  return p;
}
