import type { NavAction } from '../net/protocol';
import { BodyAnimator } from '../pose/simulator';
import { neutralBody, type Hand, type KickType, type PunchType } from '../pose/types';
import { input } from './input';

const PUNCHES: Record<string, [Hand, PunchType]> = {
  KeyJ: ['L', 'jab'], KeyK: ['R', 'cross'],
  KeyU: ['L', 'hook'], KeyI: ['R', 'hook'],
  KeyN: ['L', 'uppercut'], KeyM: ['R', 'uppercut'],
};
const KICKS: Record<string, [Hand, KickType]> = { KeyZ: ['L', 'front'], KeyX: ['R', 'front'], KeyF: ['L', 'round'], KeyG: ['R', 'round'] };
const NAV: Record<string, NavAction> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  Enter: 'ok', NumpadEnter: 'ok', Escape: 'back', Backspace: 'back', KeyP: 'pause',
  GoBack: 'back', BrowserBack: 'back', // mandos de Android TV
};
const TV_BACK_CODES = new Set([10009, 461]); // Tizen y webOS

export const KEY_HELP: [string, string][] = [
  ['J / K', 'Jab izquierdo / directo derecho'],
  ['U / I', 'Gancho izquierdo / derecho'],
  ['N / M', 'Uppercut izquierdo / derecho'],
  ['Z / X', 'Patada frontal izquierda / derecha'],
  ['F / G', 'Patada circular izquierda / derecha'],
  ['T · Y', 'Salto de payaso · Onda Khame'],
  ['C', 'Cambiar de cámara en el boxeo'],
  ['Espacio / H', 'Guardia alta / baja'],
  ['A / D', 'Desplazarse a los lados'],
  ['S', 'Agacharse (sentadilla)'],
  ['W · Mayús', 'Marcha · carrera'],
  ['Q / E', 'Rodilla izquierda / derecha'],
  ['R', 'Brazos arriba'],
  ['P · Esc', 'Pausa · volver'],
];

/** Modo de pruebas: el teclado mueve un cuerpo simulado que entra al juego como una pose más. */
export function startKeyboard(): () => void {
  const held = new Set<string>();
  const anim = new BodyAnimator(0.07);
  const body = neutralBody();
  let active = false;
  let last = performance.now();
  let raf = 0;
  let wasDodging = 0;
  let squatStart = 0;
  let lastPhase = 0;

  const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement;

  const down = (e: KeyboardEvent) => {
    const nav = NAV[e.code] ?? NAV[e.key] ?? (TV_BACK_CODES.has(e.keyCode) ? 'back' : undefined);
    if (typing(e) && !(nav === 'up' || nav === 'down' || nav === 'ok' || e.code === 'Escape')) return;
    if (nav) {
      e.preventDefault();
      if (!e.repeat || nav === 'up' || nav === 'down') input.nav(nav);
      return;
    }
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    held.add(e.code);
    const punch = PUNCHES[e.code];
    const kick = KICKS[e.code];
    const game = punch || kick || ['KeyA', 'KeyD', 'KeyS', 'KeyW', 'KeyQ', 'KeyE', 'KeyR', 'KeyH', 'KeyT', 'KeyY', 'Space'].includes(e.code);
    if (!game) return;
    if (e.code === 'Space') e.preventDefault();
    active = true;
    if (punch) {
      anim.punch(...punch);
      const power = 0.55 + Math.random() * 0.3;
      window.setTimeout(
        () => input.emit({ k: 'punch', hand: punch[0], type: punch[1], speed: 3 + power * 3, power, reach: 0.95 }),
        90,
      );
    }
    if (kick) {
      if (anim.state.kickL || anim.state.kickR) return;
      anim.kick(...kick);
      const power = 0.55 + Math.random() * 0.3;
      window.setTimeout(() => input.emit({ k: 'kick', side: kick[0], type: kick[1], speed: 4 + power * 3, power }), 160);
    }
    if (e.code === 'KeyQ' || e.code === 'KeyE') {
      const side = e.code === 'KeyQ' ? 'L' : 'R';
      anim.knee(side);
      input.emit({ k: 'knee', side });
      input.emit({ k: 'step', side });
    }
    if (e.code === 'KeyR') input.emit({ k: 'armsUp' });
    if (e.code === 'KeyT') {
      anim.jack();
      window.setTimeout(() => input.emit({ k: 'jack' }), 380);
    }
    if (e.code === 'KeyY' && anim.state.wave === null) {
      anim.wave();
      window.setTimeout(() => input.emit({ k: 'wave', power: 0.8 }), 600);
    }
  };
  const up = (e: KeyboardEvent) => held.delete(e.code);
  const blur = () => held.clear();

  const loop = () => {
    raf = requestAnimationFrame(loop);
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    // Si hay un móvil enviando poses, el teclado no interfiere.
    if (!active || (input.source === 'phone' && now - input.lastPoseAt < 1000)) return;
    const g = anim.target;
    const dir = (held.has('KeyD') ? 1 : 0) - (held.has('KeyA') ? 1 : 0);
    g.x = dir * 0.45;
    g.lean = dir * 0.3;
    g.crouch = held.has('KeyS') ? 1 : 0;
    g.run = held.has('KeyW') ? (held.has('ShiftLeft') || held.has('ShiftRight') ? 1 : 0.5) : 0;
    g.armsUp = held.has('KeyR') ? 1 : 0;
    g.guard = held.has('KeyH') ? 'low' : 'high';
    const world = anim.update(dt).slice();
    const s = anim.state;
    body.x = s.x / 0.45;
    body.lean = s.lean;
    body.crouch = s.crouch;
    body.run += (g.run - body.run) * Math.min(1, dt * 5);
    body.cadence = g.run ? 1.2 + g.run * 2.2 : 0;
    body.twist = s.twist;
    body.armsUp = s.armsUp > 0.7 ? 1 : 0;
    body.guard = held.has('Space') ? 'high' : held.has('KeyH') ? 'low' : 'none';
    if (dir && !wasDodging) input.emit({ k: 'dodge', dir: dir as 1 | -1 });
    wasDodging = dir;
    if (s.crouch > 0.6 && !squatStart) squatStart = now;
    if (s.crouch < 0.25 && squatStart) {
      if (now - squatStart > 250) input.emit({ k: 'squat', depth: 1 });
      squatStart = 0;
    }
    const half = Math.floor(anim.phase / Math.PI);
    if (g.run && half !== lastPhase) input.emit({ k: 'step', side: half % 2 ? 'R' : 'L' });
    lastPhase = half;
    input.setPose('keyboard', world, body);
  };
  raf = requestAnimationFrame(loop);
  addEventListener('keydown', down);
  addEventListener('keyup', up);
  addEventListener('blur', blur);
  return () => {
    cancelAnimationFrame(raf);
    removeEventListener('keydown', down);
    removeEventListener('keyup', up);
    removeEventListener('blur', blur);
  };
}
