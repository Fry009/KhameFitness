import { useEffect, type ReactNode } from 'react';
import { Store } from '../engine/store';

/** Un único lienzo 3D para todo el juego: cada pantalla coloca aquí su escena. */
export const stage = new Store<{ node: ReactNode; name: string }>({ node: null, name: '' });
export function useScene(name: string, node: ReactNode, deps: unknown[] = []) {
  useEffect(() => {
    stage.set({ node, name });
  }, deps);
}

export type Tone = 'good' | 'great' | 'bad' | 'info';
interface Pop { id: number; text: string; tone: Tone }
export const pops = new Store<{ list: Pop[] }>({ list: [] });
let popId = 0;
/** Aviso breve y grande en el centro de la acción. */
export function pop(text: string, tone: Tone = 'info', ms = 850) {
  const id = ++popId;
  // Todos salen en el mismo sitio: el nuevo sustituye al anterior para que no se pisen.
  pops.set({ list: [{ id, text, tone }] });
  window.setTimeout(() => pops.set({ list: pops.get().list.filter((p) => p.id !== id) }), ms);
}
