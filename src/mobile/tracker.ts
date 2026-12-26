import { recordCal, recordFrame } from './recorder';
import { CAL_POINTS, encodePose, type CalMessage, type WireMessage } from '../net/protocol';
import type { Sender } from '../net/socket';
import { Calibrator } from '../pose/calibration';
import { Recognizer, type RecognizerConfig } from '../pose/recognizer';
import { BodyAnimator } from '../pose/simulator';
import { projectToImage } from '../pose/synth';
import { neutralBody, type Move, type PoseFrame } from '../pose/types';
import { Store } from '../engine/store';
import { loadDetector, openCamera } from './detector';
import type { Facing } from './wide';

/** El detector no se pudo descargar: es un fallo de conexión, no de la cámara. */
class OfflineError extends Error {}

export interface TrackerState {
  camera: 'off' | 'starting' | 'on' | 'denied' | 'missing' | 'insecure' | 'failed' | 'offline';
  facing: Facing;
  cal: CalMessage;
  lastMove: Move | null;
}

const emptyCal = (): CalMessage => ({
  t: 'cal', status: 'no-camera', progress: 0, done: false, legs: true, aspect: 0.75, pts: [], roll: 0, pitch: 0, fps: 0, light: 0.5,
});
const LOST_MS = 1500;

/** Une cámara, detector, calibración y reconocedor, y envía el resultado a la TV. */
export class Tracker {
  state = new Store<TrackerState>({ camera: 'off', facing: 'user', cal: emptyCal(), lastMove: null });
  frame: PoseFrame | null = null;
  link: Sender | null = null;
  private calibrator = new Calibrator();
  private recognizer: Recognizer | null = null;
  private config: RecognizerConfig = { stance: 'orthodox', sensitivity: 1 };
  private stream: MediaStream | null = null;
  private run = 0;
  private seq = 0;
  private seenAt = 0;
  private tracking = false;
  private sentCal = 0;
  private times: number[] = [];
  private aspect = 0;
  private light = 0.5;

  constructor(private video: () => HTMLVideoElement | null) {}

  onMessage(m: WireMessage) {
    if (m.t === 'cfg') {
      this.config = { stance: m.stance, sensitivity: m.sensitivity };
      if (this.recognizer) this.recognizer.config = this.config;
    } else if (m.t === 'cmd') this.recalibrate();
    else if (m.t === 'peer' && m.on) this.announce();
  }

  /** La TV puede llegar después o reiniciarse: hay que volver a contarle el estado. */
  announce() {
    this.link?.send(this.state.get().cal);
    this.link?.send({ t: 'track', on: this.tracking });
  }

  recalibrate() {
    this.recognizer = null;
    this.calibrator.reset();
    this.setCal({ done: false, progress: 0, status: this.state.get().camera === 'on' ? 'searching' : 'no-camera' });
  }

  private setCal(patch: Partial<CalMessage>, force = true) {
    const cal = { ...this.state.get().cal, ...patch };
    this.state.set({ cal });
    const now = performance.now();
    if (force || now - this.sentCal > 110) {
      this.sentCal = now;
      this.link?.send(cal);
    }
  }

  async start(facing = this.state.get().facing) {
    this.stop();
    const run = ++this.run;
    this.state.set({ camera: 'starting', facing });
    this.setCal({ status: 'loading', done: false });
    try {
      const opening = openCamera(facing).then((s) => {
        // Se guarda en cuanto se abre: si el detector falla, stop() también tiene que soltar la cámara.
        if (run === this.run) this.stream = s;
        else s.getTracks().forEach((t) => t.stop());
        return s;
      });
      const [stream, detect] = await Promise.all([
        opening,
        loadDetector().catch((cause) => { throw new OfflineError('detector', { cause }); }),
      ]);
      const video = this.video();
      if (run !== this.run || !video) return stream.getTracks().forEach((t) => t.stop());
      const openedAt = performance.now();
      stream.getVideoTracks()[0].onended = () => {
        if (run !== this.run) return;
        // La app suelta el gran angular al salir de ella: al volver se abre otra vez.
        if ((facing === 'wide' || facing === 'wideFront') && performance.now() - openedAt > 3000) this.resume(run);
        else this.state.set({ camera: 'failed' });
      };
      video.srcObject = stream;
      await video.play();
      this.state.set({ camera: 'on' });
      this.recalibrate();
      let last = -1;
      let busy = 0;
      let latest = 0;
      let broken = 0;
      const probe = document.createElement('canvas');
      probe.width = probe.height = 12;
      let probed = 0;
      const tick = () => {
        if (run !== this.run) return;
        requestAnimationFrame(tick);
        look();
      };
      const look = () => {
        if (run !== this.run || busy >= (detect.lanes ?? 1) || video.readyState < 2 || video.currentTime === last || document.hidden) return;
        last = video.currentTime;
        const now = performance.now();
        const aspect = video.videoWidth / video.videoHeight;
        busy++;
        detect(video, now, aspect).then((frame) => {
          if (run !== this.run || now < latest) return; // llegó otra más nueva antes
          latest = now;
          this.process(frame, now, aspect);
        }).catch((e) => {
          // Un fotograma corrupto no para la partida; si se cayó el detector entero, se vuelve a abrir.
          console.warn(e);
          if (run === this.run && ++broken > 20) void this.start();
        }).finally(() => {
          busy--;
          look(); // sin esperar al siguiente repintado
        });
        if (now - probed > 1500) {
          probed = now;
          const c = probe.getContext('2d', { willReadFrequently: true })!;
          c.drawImage(video, 0, 0, 12, 12);
          const d = c.getImageData(0, 0, 12, 12).data;
          let sum = 0;
          for (let i = 0; i < d.length; i += 4) sum += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
          this.light = sum / 144 / 255;
        }
      };
      tick();
    } catch (e) {
      if (run !== this.run) return;
      const name = (e as Error).name;
      const camera = e instanceof OfflineError ? 'offline' : (e as Error).message === 'insecure' ? 'insecure'
        : name === 'NotAllowedError' ? 'denied' : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'missing' : 'failed';
      console.error(e, (e as Error).cause ?? '');
      this.stop();
      this.state.set({ camera });
      this.setCal({ status: 'no-camera' });
    }
  }

  private resume(run: number) {
    this.state.set({ camera: 'starting' });
    const go = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', go);
      if (run === this.run) void this.start();
    };
    document.addEventListener('visibilitychange', go);
    window.setTimeout(go, 400);
  }

  stop() {
    this.run++;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.frame = null;
  }

  /** Jugador simulado que recorre todo el camino real menos la cámara (/movil?sim=1). */
  simulate(anim: BodyAnimator, aspect = 0.75) {
    this.stop();
    const run = ++this.run;
    this.state.set({ camera: 'on' });
    this.recalibrate();
    let last = performance.now();
    const id = window.setInterval(() => {
      if (run !== this.run) return clearInterval(id);
      const now = performance.now();
      const world = anim.update(Math.min(0.1, (now - last) / 1000)).slice();
      last = now;
      this.process({ t: now, aspect, world, image: projectToImage(world, anim.state, aspect) }, now, aspect);
    }, 33);
  }

  private process(frame: PoseFrame | null, now: number, aspect: number) {
    this.frame = frame;
    this.times.push(now);
    while (now - this.times[0] > 2000) this.times.shift();
    const fps = Math.round(((this.times.length - 1) * 1000) / Math.max(1, now - this.times[0]));

    // Girar el móvil cambia el encuadre entero: la calibración anterior ya no vale.
    if (this.aspect && Math.abs(aspect - this.aspect) > 0.05) this.recalibrate();
    this.aspect = aspect;

    const visible = !!frame && frame.image[11 * 4 + 3] > 0.5 && frame.image[12 * 4 + 3] > 0.5;
    if (visible) this.seenAt = now;
    const tracking = !!this.recognizer && now - this.seenAt < LOST_MS;
    if (tracking !== this.tracking) {
      this.tracking = tracking;
      this.link?.send({ t: 'track', on: tracking });
    }

    if (!this.recognizer) {
      const r = this.calibrator.update(frame);
      const pts: number[] = [];
      if (frame) for (const i of CAL_POINTS) pts.push(Math.round(frame.image[i * 4] * 1000), Math.round(frame.image[i * 4 + 1] * 1000));
      const deg = (v: number) => Math.round((v * 180) / Math.PI);
      const patch = { status: r.status, progress: r.progress, pts, aspect, fps, light: Math.round(this.light * 100) / 100 };
      if (r.result) {
        this.recognizer = new Recognizer(r.result);
        recordCal(r.result);
        this.recognizer.config = this.config;
        this.setCal({ ...patch, done: true, legs: r.result.legs, roll: deg(r.result.roll), pitch: deg(r.result.pitch) });
      } else this.setCal(patch, r.status !== this.state.get().cal.status);
      if (frame) this.link?.sendPose(encodePose(frame.world, neutralBody(), this.seq++));
      return;
    }
    if (!frame) return;
    const moves = this.recognizer.update(frame);
    recordFrame(frame, this.recognizer.body, moves);
    for (const m of moves) {
      this.link?.send({ t: 'move', m });
      if (m.k !== 'step') this.state.set({ lastMove: m });
    }
    this.link?.sendPose(encodePose(this.recognizer.world, this.recognizer.body, this.seq++));
  }
}
