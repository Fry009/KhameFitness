import { useEffect, useState } from 'react';
import { announceFocus } from './connection';

/** Nombre corto de un botón: su etiqueta o la primera línea de su texto. */
const labelOf = (el: HTMLElement) => el.getAttribute('aria-label') || (el.querySelector('strong')?.textContent ?? el.innerText).split('\n')[0].trim();

/** Qué hace un botón: su pista, o el texto pequeño que lleva debajo del nombre. */
function hintOf(el: HTMLElement) {
  if (el.dataset.hint) return el.dataset.hint;
  const small = el.querySelector('small, span:not(:first-child)')?.textContent?.trim();
  if (small) return small;
  if (/^volver$/i.test(labelOf(el))) return 'Vuelve a la pantalla anterior';
  return '';
}

/**
 * Debajo del menú, qué hace lo seleccionado; y lo mismo al móvil, que hace de mando.
 * Con el mando a distancia no hay ratón que pase por encima: hace falta decirlo.
 */
export function FocusHint() {
  const [hint, setHint] = useState('');
  useEffect(() => {
    const on = (e: FocusEvent) => {
      const el = e.target as HTMLElement;
      // En plena partida solo cuenta el menú de pausa.
      if (!(el instanceof HTMLButtonElement) || (el.closest('.hud') && !el.closest('.modal'))) return;
      const h = el.dataset.hint ?? '';
      setHint(h);
      announceFocus(labelOf(el), hintOf(el) || undefined);
    };
    document.addEventListener('focusin', on);
    return () => document.removeEventListener('focusin', on);
  }, []);
  return hint ? <p className="focus-hint" role="status">{hint}</p> : null;
}
