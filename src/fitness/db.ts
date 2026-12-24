import { Store } from '../engine/store';
import { applyWorkout, checkAchievements, defaultProfile, type Rewards } from './progress';
import type { Profile, Settings, WorkoutRecord } from './types';

const DB = 'khamebox';
let handle: Promise<IDBDatabase> | null = null;

function open() {
  handle ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('profile');
      r.result.createObjectStore('workouts', { keyPath: 'id', autoIncrement: true });
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return handle;
}

async function run<T>(store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const r = f(tx.objectStore(store));
    tx.oncomplete = () => resolve(r.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

interface Save { ready: boolean; persistent: boolean; profile: Profile; history: WorkoutRecord[] }
/** Todo se guarda en el navegador de la TV; nada sale de casa. */
export const save = new Store<Save>({ ready: false, persistent: true, profile: defaultProfile(), history: [] });

export async function loadSave() {
  try {
    const [stored, history] = await Promise.all([
      run<Partial<Profile> | undefined>('profile', 'readonly', (s) => s.get('me')),
      run<WorkoutRecord[]>('workouts', 'readonly', (s) => s.getAll()),
    ]);
    const base = defaultProfile();
    const profile: Profile = {
      ...base, ...stored,
      settings: { ...base.settings, ...stored?.settings },
      look: { ...base.look, ...stored?.look },
      goals: { ...base.goals, ...stored?.goals },
      totals: { ...base.totals, ...stored?.totals },
    };
    save.set({ ready: true, profile, history });
  } catch {
    // Navegación privada o TV sin IndexedDB: se juega igual, pero avisando de que no se guarda.
    save.set({ ready: true, persistent: false });
  }
}

export function updateProfile(patch: Partial<Profile>) {
  const { profile } = checkAchievements({ ...save.get().profile, ...patch });
  save.set({ profile });
  if (save.get().persistent) {
    run('profile', 'readwrite', (s) => s.put(profile, 'me')).catch(() => save.set({ persistent: false }));
  }
}

export const updateSettings = (patch: Partial<Settings>) =>
  updateProfile({ settings: { ...save.get().profile.settings, ...patch } });

export function recordWorkout(r: WorkoutRecord): Rewards {
  const history = [...save.get().history, r];
  const { profile, rewards } = applyWorkout(save.get().profile, r, history);
  save.set({ history });
  updateProfile(profile);
  if (save.get().persistent) {
    run('workouts', 'readwrite', (s) => s.add(r)).catch(() => save.set({ persistent: false }));
  }
  return rewards;
}

export async function eraseAll() {
  save.set({ profile: defaultProfile(), history: [] });
  if (!save.get().persistent) return;
  await run('profile', 'readwrite', (s) => s.clear());
  await run('workouts', 'readwrite', (s) => s.clear());
}
