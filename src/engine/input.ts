import type { NavAction } from '../net/protocol';
import { neutralBody, type BodyState, type Move } from '../pose/types';
import { BodyAnimator } from '../pose/simulator';

type MoveHandler = (m: Move) => void;
type NavHandler = (a: NavAction) => void;

/**
 * Entrada única del juego. Da igual si los movimientos vienen del móvil o del teclado:
 * los modos solo leen `body`, `world` y los eventos de movimiento.
 */
class InputBus {
  source: 'none' | 'phone' | 'keyboard' = 'none';
  body: BodyState = neutralBody();
  world: Float32Array = new BodyAnimator().world;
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
    this.world = world;
    this.body = body;
    this.lastPoseAt = performance.now();
  }

  neutral() {
    this.body = neutralBody();
  }
}

export const input = new InputBus();
