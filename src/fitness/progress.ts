import { DEFAULT_LOOK } from '../characters/looks';
import { emptyCounters, totalPunches, type Counters, type Profile, type WorkoutRecord } from './types';

export const defaultProfile = (): Profile => ({
  name: 'Campeón',
  look: { ...DEFAULT_LOOK },
  xp: 0,
  coins: 0,
  settings: {
    intensity: 'media', weightKg: 70, stance: 'orthodox', sensitivity: 1, music: 0.6, sfx: 0.8, voice: true,
    lights: true, shake: true, quality: 'auto', restSeconds: 20, roundSeconds: 90, warmup: false, cooldown: false, delayMs: 90,
    view: 'third', kicks: true,
  },
  goals: { dailyMinutes: 15, dailyPunches: 200, weeklySessions: 4 },
  beaten: [], belts: [], stars: {}, songs: {}, owned: [], equipped: {}, achievements: [], learned: [], records: {},
  totals: { ...emptyCounters(), sessions: 0, seconds: 0 },
  bestStreak: 0,
});

export const xpForLevel = (level: number) => Math.round(120 * (level - 1) ** 1.45);
export function levelOf(xp: number) {
  let level = 1;
  while (xp >= xpForLevel(level + 1)) level++;
  const from = xpForLevel(level);
  return { level, progress: (xp - from) / (xpForLevel(level + 1) - from), next: xpForLevel(level + 1) - xp };
}

export const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export function weekStart(t: number) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // la semana empieza en lunes
  return d.getTime();
}

export function streak(history: { at: number }[], now = Date.now()) {
  const days = new Set(history.map((h) => dayKey(h.at)));
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  if (!days.has(dayKey(+d))) d.setDate(d.getDate() - 1); // hoy aún se está a tiempo
  let n = 0;
  while (days.has(dayKey(+d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function goalProgress(p: Profile, history: WorkoutRecord[], now = Date.now()) {
  const today = history.filter((h) => dayKey(h.at) === dayKey(now));
  const week = history.filter((h) => h.at >= weekStart(now));
  const sum = (l: WorkoutRecord[], f: (h: WorkoutRecord) => number) => l.reduce((s, h) => s + f(h), 0);
  return [
    { id: 'minutos', label: 'Minutos activos hoy', value: Math.floor(sum(today, (h) => h.activeSeconds) / 60), goal: p.goals.dailyMinutes },
    { id: 'golpes', label: 'Golpes hoy', value: sum(today, totalPunches), goal: p.goals.dailyPunches },
    { id: 'sesiones', label: 'Sesiones esta semana', value: week.length, goal: p.goals.weeklySessions },
  ];
}

export interface Achievement { id: string; name: string; text: string; test: (p: Profile) => boolean }
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'primera', name: 'Primer asalto', text: 'Completa tu primera sesión', test: (p) => p.totals.sessions >= 1 },
  { id: 'cien', name: 'Cien golpes', text: 'Lanza 100 golpes en total', test: (p) => totalPunches(p.totals) >= 100 },
  { id: 'mil', name: 'Puños de acero', text: 'Lanza 1.000 golpes en total', test: (p) => totalPunches(p.totals) >= 1000 },
  { id: 'diezmil', name: 'Leyenda del saco', text: 'Lanza 10.000 golpes en total', test: (p) => totalPunches(p.totals) >= 10000 },
  { id: 'piernas', name: 'Piernas de roble', text: 'Haz 100 sentadillas', test: (p) => p.totals.squats >= 100 },
  { id: 'patadas', name: 'Pierna de hierro', text: 'Da 200 patadas', test: (p) => p.totals.kicks >= 200 },
  { id: 'fantasma', name: 'Intocable', text: 'Esquiva 200 veces', test: (p) => p.totals.dodges >= 200 },
  { id: 'pasos', name: 'Trotamundos', text: 'Da 5.000 pasos', test: (p) => p.totals.steps >= 5000 },
  { id: 'hora', name: 'Hora de gloria', text: 'Suma 60 minutos activos', test: (p) => p.totals.activeSeconds >= 3600 },
  { id: 'kcal', name: 'Horno encendido', text: 'Quema 1.000 kcal estimadas', test: (p) => p.totals.calories >= 1000 },
  { id: 'racha3', name: 'Constancia', text: 'Entrena 3 días seguidos', test: (p) => p.bestStreak >= 3 },
  { id: 'racha7', name: 'Semana perfecta', text: 'Entrena 7 días seguidos', test: (p) => p.bestStreak >= 7 },
  { id: 'cinturon', name: 'Con cinturón', text: 'Gana un campeonato', test: (p) => p.belts.length >= 1 },
  { id: 'mundial', name: 'Campeonato unificado', text: 'Gana los tres cinturones', test: (p) => p.belts.length >= 3 },
  { id: 'aventura', name: 'Fin del viaje', text: 'Completa los seis mundos', test: (p) => Object.keys(p.stars).length >= 6 },
];

const addCounters = <T extends Counters>(a: T, b: Counters): T => ({
  ...a,
  punches: {
    jab: a.punches.jab + b.punches.jab, cross: a.punches.cross + b.punches.cross,
    hook: a.punches.hook + b.punches.hook, uppercut: a.punches.uppercut + b.punches.uppercut,
  },
  kicks: a.kicks + (b.kicks ?? 0), squats: a.squats + b.squats, dodges: a.dodges + b.dodges, knees: a.knees + b.knees, steps: a.steps + b.steps,
  armRaises: a.armRaises + b.armRaises, activeSeconds: a.activeSeconds + b.activeSeconds,
  calories: a.calories + b.calories, topSpeed: Math.max(a.topSpeed, b.topSpeed),
});

export interface Rewards { levelUp: number | null; achievements: Achievement[]; records: string[]; goalsMet: string[] }

const RECORDS: [string, string, (r: WorkoutRecord) => number][] = [
  ['golpes', 'Más golpes en una sesión', totalPunches],
  ['calorias', 'Más calorías en una sesión', (r) => Math.round(r.calories)],
  ['activo', 'Más tiempo activo', (r) => Math.round(r.activeSeconds)],
  ['velocidad', 'Golpe más rápido', (r) => Math.round(r.topSpeed * 10) / 10],
  ['sentadillas', 'Más sentadillas en una sesión', (r) => r.squats],
];
export const RECORD_LABELS = RECORDS.map(([id, label]) => ({ id, label }));

/** Aplica una sesión al perfil. `history` ya incluye la sesión nueva. */
export function applyWorkout(p: Profile, r: WorkoutRecord, history: WorkoutRecord[]): { profile: Profile; rewards: Rewards } {
  const before = goalProgress(p, history.filter((h) => h !== r), r.at);
  const records = { ...p.records };
  const broken: string[] = [];
  for (const [id, label, f] of RECORDS) {
    const v = f(r);
    if (v > (records[id] ?? 0)) {
      if (records[id]) broken.push(label);
      records[id] = v;
    }
  }
  const next: Profile = {
    ...p, records, xp: p.xp + r.xp, coins: p.coins + r.coins,
    totals: { ...addCounters(p.totals, r), sessions: p.totals.sessions + 1, seconds: p.totals.seconds + r.seconds },
    bestStreak: Math.max(p.bestStreak, streak(history, r.at)),
  };
  const goalsMet = goalProgress(p, history, r.at)
    .filter((g, i) => g.value >= g.goal && before[i].value < before[i].goal)
    .map((g) => g.label);
  next.xp += goalsMet.length * 50;
  next.coins += goalsMet.length * 15;
  const { profile, unlocked } = checkAchievements(next);
  const lv = levelOf(profile.xp).level;
  return {
    profile,
    rewards: { levelUp: lv > levelOf(p.xp).level ? lv : null, achievements: unlocked, records: broken, goalsMet },
  };
}

export function checkAchievements(p: Profile) {
  const unlocked = ACHIEVEMENTS.filter((a) => !p.achievements.includes(a.id) && a.test(p));
  return {
    unlocked,
    profile: unlocked.length
      ? { ...p, achievements: [...p.achievements, ...unlocked.map((a) => a.id)], coins: p.coins + unlocked.length * 20 }
      : p,
  };
}

export interface Item { id: string; slot: 'gloves' | 'boots' | 'charm'; name: string; text: string; price: number }
/** Equipamiento de aventura. */
export const ITEMS: Item[] = [
  { id: 'g-hierro', slot: 'gloves', name: 'Guantes de hierro', text: '+25 % de daño', price: 120 },
  { id: 'g-cometa', slot: 'gloves', name: 'Guantes cometa', text: '+50 % de daño', price: 380 },
  { id: 'b-pluma', slot: 'boots', name: 'Botas pluma', text: '+15 % de velocidad', price: 150 },
  { id: 'b-trueno', slot: 'boots', name: 'Botas trueno', text: '+30 % de velocidad', price: 420 },
  { id: 'c-corazon', slot: 'charm', name: 'Amuleto corazón', text: '+1 corazón', price: 180 },
  { id: 'c-iman', slot: 'charm', name: 'Amuleto imán', text: 'Atrae monedas de otros carriles', price: 260 },
];
