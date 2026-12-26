import type { NavAction } from '../net/protocol';
import { Bones } from '../pose/bones';
import { Legs } from '../pose/legs';
import { neutralBody, type BodyState, type Move } from '../pose/types';
import { BodyAnimator } from '../pose/simulator';
import { Predictor } from './predict';

type MoveHandler = (m: Move) => void;
type NavHandler = (a: NavAction) => void;

/** Brazos de una guardia bien puesta, respecto a su hombro. */
const GUARDS = (['high', 'low'] as const).map((guard) => {
  const a = new BodyAnimator();
  a.target.guard = guard;
  for (let i = 0; i < 40; i++) a.update(0.03);
  return a.world.slice();
});
const ARM_POINTS = [13, 14, 15, 16, 17, 18, 19, 20, 21, 22];

/**
 * Entrada única del juego. Da igual si los movimientos vienen del móvil o del teclado:
 * los modos solo leen `body`, `world` y los eventos de movimiento.
 */
class InputBus {
  source: 'none' | 'phone' | 'keyboard' = 'none';
  private shown = { body: neutralBody(), world: new BodyAnimator().world, at: 0 };
  private predictor = new Predictor();
  private bones = new Bones();
  private feet = new Legs();
  private ahead = new Float32Array(33 * 4);
  private guarding = [0, 0];
  private settledAt = 0;
  /** Hasta cuándo va suelto cada brazo porque está golpeando. */
  private loose = [0, 0];
  lastPoseAt = 0;
  /** Brazos libres, sin colocarlos en guardia: para la espada. */
  free = false;
  /** true cuando el móvil ve al jugador. */
  tracking = false;
  legs = true;
  private moves = new Set<MoveHandler>();
  private navs: NavHandler[] = [];

  onMove(h: MoveHandler) {
    this.moves.add(h);
    return () => {
      this.moves.delete(h);
    };
  }

  /** El último en suscribirse manda: una pausa captura la navegación del juego de debajo. */
  onNav(h: NavHandler) {
    this.navs.push(h);
    return () => {
      this.navs = this.navs.filter((x) => x !== h);
    };
  }

  emit(m: Move) {
    if (m.k === 'punch') this.loose[m.hand === 'L' ? 0 : 1] = performance.now() + 350;
    else if (m.k === 'wave') this.loose.fill(performance.now() + 500);
    [...this.moves].forEach((h) => h(m));
  }

  nav(a: NavAction) {
    this.navs[this.navs.length - 1]?.(a);
  }

  setPose(source: 'phone' | 'keyboard', world: Float32Array, body: BodyState) {
    const now = performance.now();
    if (source === 'phone') this.bones.learn(world, Math.min(0.2, (now - this.lastPoseAt) / 1000));
    this.source = source;
    this.lastPoseAt = now;
    this.shown = { body, world, at: 0 };
    if (source === 'phone') this.predictor.push(world, body, this.lastPoseAt);
  }

  /** Postura para este instante. La del móvil llega con retraso y a saltos: se continúa el movimiento. */
  private now() {
    const t = performance.now();
    if (this.source === 'phone' && t - this.lastPoseAt < 1200 && t - this.shown.at > 2) {
      const body = this.predictor.state(t);
      const world = this.bones.fix(this.predictor.world(t, this.ahead));
      const dt = Math.min(0.1, (t - this.settledAt) / 1000);
      this.feet.fix(world, body, this.legs, dt);
      if (!this.free) this.settle(world, body, dt);
      this.settledAt = t;
      this.shown = { at: t, world, body };
    }
    return this.shown;
  }
  /** En guardia, los guantes van a su sitio: la cámara mide mal los brazos plegados y se veían bailar. */
  private settle(world: Float32Array, body: BodyState, dt: number) {
    // Cuánto se ha ido cada guante de su sitio: el que sale a golpear se suelta sin esperar a saber qué golpe es.
    const held = [0, 1].map((o) => {
      if (performance.now() < this.loose[o]) return 0;
      const pose = GUARDS[body.guard === 'low' ? 1 : 0];
      const off = (c: number) => world[(15 + o) * 4 + c] - world[(11 + o) * 4 + c] - pose[(15 + o) * 4 + c] + pose[(11 + o) * 4 + c];
      return 1 - Math.max(0, Math.min(1, (Math.hypot(off(0), off(1), off(2) * 0.5) - 0.16) / 0.14));
    });
    GUARDS.forEach((pose, g) => {
      const on = body.guard === (g ? 'low' : 'high') ? 1 : 0;
      // Al soltar el golpe el brazo tiene que salir ya.
      const k = (this.guarding[g] += (on - this.guarding[g]) * (1 - Math.exp(-dt / (on ? 0.07 : 0.03)))) * 0.6;
      if (k < 0.01) return;
      for (const i of ARM_POINTS) {
        const s = 11 + ((i + 1) % 2);
        const pull = k * held[s - 11];
        for (let c = 0; c < 3; c++) {
          const good = world[s * 4 + c] + pose[i * 4 + c] - pose[s * 4 + c];
          world[i * 4 + c] += (good - world[i * 4 + c]) * pull;
        }
      }
    });
  }
  get body() { return this.now().body; }
  get world() { return this.now().world; }

  neutral() {
    this.shown = { ...this.shown, body: neutralBody() };
  }
}

export const input = new InputBus();
