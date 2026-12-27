import { useEffect, useRef, type ButtonHTMLAttributes } from 'react';
import { audio } from '../audio/audio';
import { input } from '../engine/input';
import type { NavAction } from '../net/protocol';

const scope = () => {
  const modals = document.querySelectorAll<HTMLElement>('[data-modal]');
  return modals.length ? modals[modals.length - 1] : document;
};
const focusables = () =>
  [...scope().querySelectorAll<HTMLElement>('[data-nav]')].filter((e) => !(e as HTMLButtonElement).disabled && e.offsetParent !== null);

export function focusFirst() {
  const list = focusables();
  (list.find((e) => e.dataset.nav === 'first') ?? list[0])?.focus({ preventScroll: true });
}

/** Navegación espacial: salta al elemento más cercano en la dirección pedida. */
function moveFocus(dir: 'up' | 'down' | 'left' | 'right') {
  const list = focusables();
  const from = document.activeElement as HTMLElement | null;
  if (!from || !list.includes(from)) return focusFirst();
  const a = from.getBoundingClientRect();
  const horizontal = dir === 'left' || dir === 'right';
  const sign = dir === 'right' || dir === 'down' ? 1 : -1;
  let best: HTMLElement | null = null;
  let score = Infinity;
  for (const e of list) {
    if (e === from) continue;
    const b = e.getBoundingClientRect();
    const dx = b.left + b.width / 2 - a.left - a.width / 2;
    const dy = b.top + b.height / 2 - a.top - a.height / 2;
    const along = (horizontal ? dx : dy) * sign;
    if (along < 4) continue;
    // Los bordes que se solapan en el otro eje cuentan como alineados.
    const off = horizontal
      ? Math.max(0, Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom))
      : Math.max(0, Math.max(a.left, b.left) - Math.min(a.right, b.right));
    const s = along + off * 4 + Math.abs(horizontal ? dy : dx) * 0.3;
    if (s < score) {
      score = s;
      best = e;
    }
  }
  if (!best) return;
  best.focus({ preventScroll: true });
  best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  audio.fx('move');
}

/** Conecta mando, teclado y gestos con los menús. `gestures`: golpear = aceptar, moverse = elegir. */
export function useMenu(onBack?: () => void, { gestures = true, key = '' as unknown } = {}) {
  const back = useRef(onBack);
  back.current = onBack;
  useEffect(() => {
    focusFirst();
    let quiet = performance.now() + 1300; // que el último golpe del combate no pulse un botón
    const act = (a: NavAction) => {
      audio.unlock();
      if (a === 'ok') {
        const el = document.activeElement as HTMLElement | null;
        if (el?.dataset.nav !== undefined) {
          audio.fx('ok');
          el.click();
        } else focusFirst();
      } else if (a === 'back') back.current?.();
      else if (a !== 'pause') moveFocus(a);
    };
    const offNav = input.onNav(act);
    const offMove = input.onMove((m) => {
      const now = performance.now();
      if (!gestures || input.source !== 'phone' || now < quiet) return;
      const a: NavAction | null =
        m.k === 'punch' && m.power > 0.3 ? 'ok'
        : m.k === 'dodge' ? (m.dir < 0 ? 'left' : 'right')
        : m.k === 'squat' ? 'down'
        : m.k === 'knee' ? 'up'
        : m.k === 'armsUp' ? 'back' : null;
      if (!a) return;
      quiet = now + 650;
      act(a);
    });
    return () => {
      offNav();
      offMove();
    };
  }, [gestures, key]);
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { first?: boolean; /** Qué hace: se lee abajo y en el móvil al seleccionarlo. */ hint?: string };
export function Btn({ first, hint, className = '', ...rest }: BtnProps) {
  return <button type="button" data-nav={first ? 'first' : ''} data-hint={hint} className={`btn ${className}`} {...rest} />;
}

/** Selector de valor manejable con mando: OK pasa a la siguiente opción. */
export function Choice<T extends string | number | boolean>({ label, hint, value, options, onChange, first }: {
  label: string; hint?: string; value: T; options: { v: T; name: string }[]; onChange: (v: T) => void; first?: boolean;
}) {
  const i = Math.max(0, options.findIndex((o) => o.v === value));
  return (
    <button type="button" data-nav={first ? 'first' : ''} data-hint={hint} className="choice" onClick={() => onChange(options[(i + 1) % options.length].v)}>
      <span>{label}{hint && <small>{hint}</small>}</span>
      <b>{options[i].name}</b>
    </button>
  );
}
