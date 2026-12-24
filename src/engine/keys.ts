import type { NavAction } from '../net/protocol';

/** Teclas de navegación de teclados y mandos de tele. */
export const NAV: Record<string, NavAction> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  Enter: 'ok', NumpadEnter: 'ok', Escape: 'back', Backspace: 'back', KeyP: 'pause',
  GoBack: 'back', BrowserBack: 'back', // mandos de Android TV
};
export const TV_BACK_CODES = new Set([10009, 461]); // Tizen y webOS
