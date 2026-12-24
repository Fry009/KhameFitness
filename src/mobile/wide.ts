import { nativeWide } from '../net/native';
import { FrameParser } from './frames';

/** Frontal, trasera o gran angular trasero (0,6×). */
export type Facing = 'user' | 'environment' | 'wide';

const ULTRA = /ultra[ -]?(wide|gran angular)|ultragran|ultra grand|ultraweit/i;
/** Navegadores que sí muestran la lente con su nombre (iPhone, sobre todo). Vacío hasta dar permiso. */
async function listedWide() {
  const all = (await navigator.mediaDevices?.enumerateDevices?.()) ?? [];
  return all.find((d) => d.kind === 'videoinput' && ULTRA.test(d.label)) ?? null;
}

/** Aumento del gran angular (0.6), o null si este aparato no lo ofrece. */
export async function wideZoom(): Promise<number | null> {
  return nativeWide()?.zoom ?? ((await listedWide().catch(() => null)) ? 0.5 : null);
}

export async function openWide(): Promise<MediaStream> {
  const lens = nativeWide();
  if (lens) return nativeStream(lens.key);
  const device = await listedWide();
  if (!device) throw new DOMException('sin gran angular', 'NotFoundError');
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { deviceId: { exact: device.deviceId }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
  });
}

/** Convierte la cámara de la app en un MediaStream normal, ya girado como la pantalla. */
async function nativeStream(key: string): Promise<MediaStream> {
  const abort = new AbortController();
  const res = await fetch('/camera', { headers: { 'x-key': key }, signal: abort.signal, cache: 'no-store' });
  if (!res.ok || !res.body) throw new DOMException('gran angular', res.status === 403 ? 'NotAllowedError' : 'NotReadableError');
  const reader = res.body.getReader();
  const parser = new FrameParser();
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d', { alpha: false })!;
  let next: ReturnType<FrameParser['push']> = null;
  let busy = false;
  const draw = async () => {
    if (busy) return;
    busy = true;
    while (next) {
      const { turn, jpeg } = next;
      next = null;
      try {
        const img = await createImageBitmap(new Blob([jpeg], { type: 'image/jpeg' }));
        const side = turn % 180 !== 0;
        const w = side ? img.height : img.width;
        const h = side ? img.width : img.height;
        if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
        c.setTransform(1, 0, 0, 1, w / 2, h / 2);
        c.rotate((turn * Math.PI) / 180);
        c.drawImage(img, -img.width / 2, -img.height / 2);
        img.close();
      } catch { /* un fotograma dañado no corta la cámara */ }
    }
    busy = false;
  };

  const stream = canvas.captureStream(30);
  const track = stream.getVideoTracks()[0];
  const stop = track.stop.bind(track);
  let stopped = false;
  track.stop = () => {
    stopped = true;
    abort.abort();
    stop();
  };
  void (async () => {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const frame = parser.push(value);
        if (frame) {
          next = frame;
          void draw();
        }
      }
    } catch { /* cortada: se avisa abajo */ }
    if (!stopped) track.dispatchEvent(new Event('ended'));
  })();
  return stream;
}
