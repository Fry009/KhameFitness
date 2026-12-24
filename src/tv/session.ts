import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { audio } from '../audio/audio';
import { input } from '../engine/input';
import { Store, useStore } from '../engine/store';
import { recordWorkout, save, updateProfile } from '../fitness/db';
import { FitnessTracker } from '../fitness/tracker';
import type { ModeId, Profile } from '../fitness/types';
import type { Move } from '../pose/types';
import { app, go, start, type PlaySpec } from './app';

/** Pausa compartida entre el bucle 3D y los menús. */
export const pause = new Store<{ on: boolean; reason: 'user' | 'lost' }>({ on: false, reason: 'user' });
export const usePaused = () => useStore(pause, (s) => s.on);

export interface Finish {
  title: string;
  headline: string;
  score: number;
  won: boolean;
  coins?: number;
  lines: [string, string][];
  /** Cambios de progreso propios del modo. */
  progress?: (p: Profile) => Partial<Profile>;
}

export interface Session {
  tracker: FitnessTracker;
  finish: (f: Finish) => void;
}

/** Sesión en marcha: mide el ejercicio, gestiona la pausa y guarda el resultado al acabar. */
export function useSession(mode: ModeId, spec: PlaySpec): Session {
  const [tracker] = useState(() => {
    const { settings } = save.get().profile;
    return new FitnessTracker(settings.weightKg, settings.intensity);
  });
  const done = useRef(false);
  useEffect(() => {
    pause.set({ on: false });
    return input.onMove((m) => !pause.get().on && tracker.move(m));
  }, [tracker]);
  return useMemo(() => ({
    tracker,
    finish(f) {
      if (done.current) return;
      done.current = true;
      if (f.progress) updateProfile(f.progress(save.get().profile));
      const record = tracker.finish(mode, f.title, f.score, f.won, f.coins);
      const rewards = recordWorkout(record);
      const show = () => go({ id: 'results', record, rewards, spec, lines: f.lines, headline: f.headline });
      if (spec.mode === 'gym' && spec.kind === 'warmup' && spec.then) return start(spec.then);
      audio.fx(f.won ? 'win' : 'lose');
      show();
    },
  }), [tracker, mode, spec]);
}

/** Bucle de juego: solo avanza sin pausa y con el paso de tiempo acotado. */
export function useGameLoop(session: Session, step: (dt: number) => void) {
  const ref = useRef(step);
  ref.current = step;
  useFrame((_, raw) => {
    if (pause.get().on) return;
    const dt = Math.min(raw, 0.1);
    session.tracker.update(dt, input.body);
    ref.current(dt);
  });
}

export function useMoves(handler: (m: Move) => void) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => input.onMove((m) => !pause.get().on && ref.current(m)), []);
}

export function setPaused(on: boolean, reason: 'user' | 'lost' = 'user') {
  if (pause.get().on === on) return;
  pause.set({ on, reason });
  if (on) audio.pause();
  else audio.resume();
}

/** Lanza un modo, pasando antes por el calentamiento si está activado. */
export function launch(spec: PlaySpec) {
  const { warmup } = save.get().profile.settings;
  start(warmup && spec.mode !== 'gym' ? { mode: 'gym', kind: 'warmup', then: spec } : spec);
}

export const canPlay = () => app.get().keyboard || app.get().phone;
