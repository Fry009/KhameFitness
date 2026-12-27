import type { CalMessage } from '../net/protocol';
import type { LinkStatus } from '../net/socket';
import { Store } from '../engine/store';
import type { Rewards } from '../fitness/progress';
import type { ModeId, WorkoutRecord } from '../fitness/types';
import type { ExerciseId, Focus } from '../modes/gym/routine';
import type { Level } from '../modes/rhythm/chart';
import type { SwordStyle } from '../modes/sword/blade';

export type PlaySpec =
  /** Con `tournament`, torneo sin fin: rivales seguidos hasta perder (foe, rounds y difficulty no cuentan). */
  | { mode: 'boxing'; foe: string; championship?: string; rounds: number; difficulty: number; tournament?: boolean }
  | { mode: 'rhythm'; song: string; level: Level; speed: number }
  | { mode: 'gym'; kind: 'routine'; minutes: number; focus: Focus; custom?: ExerciseId[] }
  | { mode: 'gym'; kind: 'free'; exercise: ExerciseId }
  | { mode: 'gym'; kind: 'warmup' | 'cooldown'; then?: PlaySpec }
  | { mode: 'adventure'; world: string }
  | { mode: 'sword'; stage: string; style: SwordStyle };

export type ProgressTab = 'resumen' | 'historial' | 'logros';

export type Screen =
  | { id: 'pair' } | { id: 'tutorial' } | { id: 'home' } | { id: 'boxing' } | { id: 'rhythm' } | { id: 'gym' } | { id: 'adventure' } | { id: 'sword' }
  | { id: 'profile' } | { id: 'avatar' } | { id: 'progress'; tab?: ProgressTab } | { id: 'settings'; back?: 'home' }
  | { id: 'ready'; spec: PlaySpec; title: string }
  | { id: 'play'; spec: PlaySpec; key: number }
  | { id: 'results'; record: WorkoutRecord; rewards: Rewards; spec: PlaySpec; lines: [string, string][]; headline: string };

interface AppState {
  screen: Screen;
  link: LinkStatus;
  room: string;
  phone: boolean;
  latency: number;
  /** Estado de calibración que informa el móvil. */
  cal: CalMessage | null;
  /** El jugador está en el encuadre. */
  tracking: boolean;
  keyboard: boolean;
  /** Esta pantalla la sirve el propio móvil. `null` hasta que el servidor lo dice. */
  direct: boolean | null;
}

export const app = new Store<AppState>({
  screen: { id: 'pair' }, link: 'connecting', room: '', phone: false, latency: 0,
  cal: null, tracking: false, keyboard: false, direct: null,
});

export const go = (screen: Screen) => app.set({ screen });

let plays = 0;
export const start = (spec: PlaySpec) => go({ id: 'play', spec, key: ++plays });

export const MODE_NAMES: Record<ModeId, string> = {
  boxing: 'Boxeo VS', rhythm: 'Boxeo rítmico', gym: 'Gimnasio', adventure: 'Aventura Fitness', sword: 'Fruta al vuelo',
};
