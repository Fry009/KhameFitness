import { useEffect, useReducer, useSyncExternalStore } from 'react';

/** Estado observable mínimo, compartido entre React y los bucles de juego. */
export class Store<T extends object> {
  private listeners = new Set<() => void>();
  constructor(private state: T) {}
  get = () => this.state;
  set = (patch: Partial<T>) => {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  };
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };
}

export const useStore = <T extends object, S>(store: Store<T>, pick: (s: T) => S): S =>
  useSyncExternalStore(store.subscribe, () => pick(store.get()));

/** Refresca un HUD a baja frecuencia: la simulación va a 60 fps, el DOM no lo necesita. */
export function useTick(hz = 12) {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const id = window.setInterval(tick, 1000 / hz);
    return () => clearInterval(id);
  }, [hz]);
}
