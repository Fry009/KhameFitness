import { DEFAULT_LOOK, migrateLook } from '../characters/looks';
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
  played: {},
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

export interface Achievement {
  id: string; name: string; text: string; test: (p: Profile) => boolean;
  /** Cuánto falta: [hecho, meta]. Para la barra de los logros aún cerrados. */
  progress?: (p: Profile) => [number, number];
}

const SWORD = 'espada-';
/** Estrellas de Fruta al vuelo (`espada-<escenario>`). */
export const swordStars = (p: Profile) => Object.entries(p.stars).filter(([k]) => k.startsWith(SWORD));
/** Mundos de la aventura: las estrellas que no son de la espada. */
export const adventureWorlds = (p: Profile) => Object.keys(p.stars).filter((k) => !k.startsWith(SWORD)).length;
/** Canciones distintas con puntuación (las sendas de la espada guardan la suya como `espada:<senda>`). */
export const songsPlayed = (p: Profile) => new Set(Object.keys(p.songs).filter((k) => !k.startsWith('espada:')).map((k) => k.split(':')[0])).size;
/** Mejor torneo, con o sin patadas: rivales ganados seguidos. */
export const tourneyBest = (p: Profile) => Math.max(p.records['torneo'] ?? 0, p.records['torneo-kick'] ?? 0);
const played = (p: Profile, k: string) => p.played?.[k] ?? 0;

/** Logro de «llega a N»: con su barra de progreso. */
const reach = (id: string, name: string, text: string, value: (p: Profile) => number, goal: number): Achievement =>
  ({ id, name, text, test: (p) => value(p) >= goal, progress: (p) => [Math.min(goal, Math.floor(value(p))), goal] });

export const ACHIEVEMENTS: Achievement[] = [
  reach('primera', 'Primer asalto', 'Completa tu primera sesión', (p) => p.totals.sessions, 1),
  reach('cien', 'Cien golpes', 'Lanza 100 golpes en total', (p) => totalPunches(p.totals), 100),
  reach('mil', 'Puños de acero', 'Lanza 1.000 golpes en total', (p) => totalPunches(p.totals), 1000),
  reach('diezmil', 'Leyenda del saco', 'Lanza 10.000 golpes en total', (p) => totalPunches(p.totals), 10000),
  reach('piernas', 'Piernas de roble', 'Haz 100 sentadillas', (p) => p.totals.squats, 100),
  reach('patadas', 'Pierna de hierro', 'Da 200 patadas', (p) => p.totals.kicks, 200),
  reach('fantasma', 'Intocable', 'Esquiva 200 veces', (p) => p.totals.dodges, 200),
  reach('pasos', 'Trotamundos', 'Da 5.000 pasos', (p) => p.totals.steps, 5000),
  reach('hora', 'Hora de gloria', 'Suma 60 minutos activos', (p) => p.totals.activeSeconds / 60, 60),
  reach('kcal', 'Horno encendido', 'Quema 1.000 kcal estimadas', (p) => p.totals.calories, 1000),
  reach('racha3', 'Constancia', 'Entrena 3 días seguidos', (p) => p.bestStreak, 3),
  reach('racha7', 'Semana perfecta', 'Entrena 7 días seguidos', (p) => p.bestStreak, 7),
  reach('cinturon', 'Con cinturón', 'Gana un campeonato', (p) => p.belts.length, 1),
  reach('mundial', 'Campeonato unificado', 'Gana los tres cinturones', (p) => p.belts.length, 3),
  reach('aventura', 'Fin del viaje', 'Completa los seis mundos', adventureWorlds, 6),
  // Torneo: rivales seguidos sin perder.
  reach('torneo3', 'Superviviente', 'Gana 3 combates seguidos en el torneo', tourneyBest, 3),
  reach('torneo6', 'Imparable', 'Gana 6 combates seguidos en el torneo', tourneyBest, 6),
  reach('torneo9', 'Rey del torneo', 'Gana 9 combates seguidos en el torneo', tourneyBest, 9),
  // Kickboxing.
  reach('kickboxing', 'Kickboxer', 'Gana un combate de kickboxing', (p) => Math.max(played(p, 'kickboxing-won'), Math.min(1, p.records['torneo-kick'] ?? 0)), 1),
  // Boxeo rítmico.
  reach('ritmo', 'Al compás', 'Termina una canción del boxeo rítmico', (p) => Math.max(played(p, 'rhythm'), songsPlayed(p)), 1),
  reach('ritmo5', 'Lista de éxitos', 'Puntúa en 5 canciones distintas', songsPlayed, 5),
  { id: 'ritmodificil', name: 'Sin red', text: 'Supera una canción en Difícil', test: (p) => Object.keys(p.songs).some((k) => k.endsWith(':dificil')) },
  // Clase de fitboxing.
  reach('fitboxing', 'Clase completa', 'Termina una clase de fitboxing', (p) => played(p, 'fitboxing'), 1),
  reach('fitboxing5', 'Alumno fiel', 'Termina 5 clases de fitboxing', (p) => played(p, 'fitboxing'), 5),
  // Fruta al vuelo.
  reach('bambu', 'Primer corte', 'Supera un escenario de Fruta al vuelo', (p) => swordStars(p).filter(([, v]) => v > 0).length, 1),
  { id: 'tormenta', name: 'Ojo de la tormenta', text: 'Supera la Tormenta tropical', test: (p) => (p.stars[`${SWORD}tormenta`] ?? 0) > 0 },
  reach('bambu9', 'Maestro frutero', 'Consigue las tres estrellas en los tres escenarios', (p) => swordStars(p).reduce((s, [, v]) => s + Math.min(3, v), 0), 9),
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
  const counts = { ...p.played };
  for (const tag of tagsOf(r, p)) counts[tag] = (counts[tag] ?? 0) + 1;
  const next: Profile = {
    ...p, records, xp: p.xp + r.xp, coins: p.coins + r.coins, played: counts,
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

/** Lo que cuenta una sesión en `profile.played`: su modo, su tipo y si se ganó. */
export function tagsOf(r: WorkoutRecord, p: Profile): string[] {
  const tags: string[] = [r.mode];
  if (r.mode === 'gym' && /fitboxing/i.test(r.title)) tags.push('fitboxing');
  // Las patadas solo valen en el boxeo con el estilo kickboxing.
  if (r.mode === 'boxing' && p.settings.kicks) tags.push('kickboxing');
  return [...tags, ...(r.won ? tags.map((t) => `${t}-won`) : [])];
}

/** Perfil guardado por cualquier versión anterior a uno completo. `history` rellena lo que antes no se contaba. */
export function migrateProfile(stored: Partial<Profile> | undefined | null, history: WorkoutRecord[] = []): Profile {
  const base = defaultProfile();
  const s = stored ?? {};
  let playedCounts = s.played;
  if (!playedCounts) {
    // Antes no se contaban las sesiones por modo: se sacan del historial.
    playedCounts = {};
    for (const r of history) {
      const tags = [r.mode, ...(r.mode === 'gym' && /fitboxing/i.test(r.title) ? ['fitboxing'] : [])];
      for (const t of [...tags, ...(r.won ? tags.map((x) => `${x}-won`) : [])]) playedCounts[t] = (playedCounts[t] ?? 0) + 1;
    }
  }
  const profile: Profile = {
    ...base, ...s,
    settings: { ...base.settings, ...s.settings },
    look: migrateLook(s.look),
    goals: { ...base.goals, ...s.goals },
    totals: { ...base.totals, ...s.totals, punches: { ...base.totals.punches, ...s.totals?.punches } },
    played: playedCounts,
  };
  for (const k of ['beaten', 'belts', 'owned', 'achievements', 'learned'] as const) if (!Array.isArray(profile[k])) profile[k] = [];
  for (const k of ['stars', 'songs', 'records'] as const) if (!profile[k] || typeof profile[k] !== 'object') profile[k] = {};
  return profile;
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
