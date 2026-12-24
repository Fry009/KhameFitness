import type { NavAction } from '../net/protocol';
import { neutralBody, type BodyState, type Move } from '../pose/types';
import { BodyAnimator } from '../pose/simulator';
import { Predictor } from './predict';

type MoveHandler = (m: Move) => void;
type NavHandler = (a: NavAction) => void;

/**
 * Entrada única del juego. Da igual si los movimientos vienen del móvil o del teclado:
 * los modos solo leen `body`, `world` y los eventos de movimiento.
 */
class InputBus {
  source: 'none' | 'phone' | 'keyboard' = 'none';
  private shown = { body: neutralBody(), world: new BodyAnimator().world, at: 0 };
  private predictor = new Predictor();
  private ahead = new Float32Array(33 * 4);
  lastPoseAt = 0;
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
    [...this.moves].forEach((h) => h(m));
  }

  nav(a: NavAction) {
    this.navs[this.navs.length - 1]?.(a);
  }

  setPose(source: 'phone' | 'keyboard', world: Float32Array, body: BodyState) {
    this.source = source;
    this.lastPoseAt = performance.now();
    this.shown = { body, world, at: 0 };
    if (source === 'phone') this.predictor.push(world, body, this.lastPoseAt);
  }

  /** Postura para este instante. La del móvil llega con retraso y a saltos: se continúa el movimiento. */
  private now() {
    const t = performance.now();
    if (this.source === 'phone' && t - this.lastPoseAt < 1200 && t - this.shown.at > 2) {
      this.shown = { at: t, world: this.predictor.world(t, this.ahead), body: this.predictor.state(t) };
    }
    return this.shown;
  }
  get body() { return this.now().body; }
  get world() { return this.now().world; }

  neutral() {
    this.shown = { ...this.shown, body: neutralBody() };
  }
}

export const input = new InputBus();
