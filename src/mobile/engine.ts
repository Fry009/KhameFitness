import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import type { PoseFrame } from '../pose/types';

type Delegate = 'GPU' | 'CPU';
const loaded: Partial<Record<Delegate, Promise<PoseLandmarker>>> = {};

/** MediaPipe se ejecuta entero en el móvil: ninguna imagen sale de aquí. */
function loadDetector(delegate: Delegate) {
  const known = loaded[delegate];
  if (known) return known;
  const p = import('@mediapipe/tasks-vision').then(({ PoseLandmarker }) =>
    PoseLandmarker.createFromOptions(
      { wasmLoaderPath: '/wasm/vision_wasm_internal.js', wasmBinaryPath: '/wasm/vision_wasm_internal.wasm' },
      {
        baseOptions: { modelAssetPath: '/pose/pose_landmarker_lite.task', delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.55,
        minPosePresenceConfidence: 0.55,
        minTrackingConfidence: 0.5,
      },
    ));
  loaded[delegate] = p;
  p.catch(() => delete loaded[delegate]);
  return p;
}

const SLOW_MS = 75;
/**
 * Empieza con la GPU y, si va lenta, prueba la CPU y se queda con la más rápida:
 * en móviles de gama media cualquiera de las dos puede ganar.
 */
export class Engine {
  private times: number[] = [];
  private gpuMs = 0;
  private settled = false;
  private constructor(private engine: PoseLandmarker, public delegate: Delegate) {}

  static async create() {
    try {
      return new Engine(await loadDetector('GPU'), 'GPU');
    } catch {
      return new Engine(await loadDetector('CPU'), 'CPU');
    }
  }

  detect(image: ImageBitmap | HTMLVideoElement, now: number, aspect: number) {
    const from = performance.now();
    const result = this.engine.detectForVideo(image, now);
    if (!this.settled) this.judge(performance.now() - from);
    return toFrame(result, now, aspect);
  }

  private judge(ms: number) {
    this.times.push(ms);
    if (this.times.length < 8) return;
    // Los primeros fotogramas incluyen compilar el modelo: no cuentan.
    const typical = this.times.slice(3).sort((a, b) => a - b)[2];
    this.times = [];
    if (this.delegate === 'GPU' && !this.gpuMs && typical > SLOW_MS) {
      this.gpuMs = typical;
      void this.swap('CPU');
    } else {
      this.settled = true;
      if (this.gpuMs && typical > this.gpuMs) void this.swap('GPU');
    }
  }

  private async swap(to: Delegate) {
    try {
      this.engine = await loadDetector(to);
      this.delegate = to;
      this.times = [];
    } catch {
      this.settled = true; // se queda con la que ya funcionaba
    }
  }
}

interface Point { x: number; y: number; z: number; visibility?: number }
export function toFrame(result: { worldLandmarks: Point[][]; landmarks: Point[][] }, t: number, aspect: number): PoseFrame | null {
  const world = result.worldLandmarks[0];
  const image = result.landmarks[0];
  if (!world || !image) return null;
  const pack = (list: Point[]) => {
    const out = new Float32Array(33 * 4);
    list.forEach((p, i) => {
      // La visibilidad fiable es la de la imagen; un punto fuera del encuadre es inventado.
      const q = image[i];
      const inside = q.x > -0.02 && q.x < 1.02 && q.y > -0.02 && q.y < 1.02;
      out.set([p.x, p.y, p.z, inside ? q.visibility ?? 1 : 0], i * 4);
    });
    return out;
  };
  return { t, aspect, world: pack(world), image: pack(image) };
}
