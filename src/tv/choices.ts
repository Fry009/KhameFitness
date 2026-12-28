import { SONGS } from '../audio/songs';
import { save, updateSettings } from '../fitness/db';
import { WORLDS } from '../modes/adventure/worlds';
import { CHAMPIONSHIPS, opponent, OPPONENTS } from '../modes/boxing/opponents';
import type { ExerciseId, Focus } from '../modes/gym/routine';
import { LEVELS, type Level } from '../modes/rhythm/chart';
import type { CatalogMode, CatalogOption } from '../net/protocol';
import type { SwordStyle } from '../modes/sword/blade';
import { STAGES, SWORD_STYLES } from '../modes/sword/run';
import { stageOpen, swordKey, TOURNEY_SPEC } from './screens/Modes';
import { tourneyKey } from '../modes/boxing/tournament';
import { MODE_TEXT } from './modeArt';
import type { PlaySpec } from './app';

const nextFight = () => {
  const { beaten } = save.get().profile;
  return CHAMPIONSHIPS.flatMap((c) => c.foes.map((f) => ({ c, f }))).find((x) => !beaten.includes(x.f));
};
const worldOpen = (i: number) => i === 0 || save.get().profile.stars[WORLDS[i - 1].id] !== undefined;

const option = (id: string, name: string, value: string, values: [string, string][]): CatalogOption =>
  ({ id, name, value, values: values.map(([v, n]) => ({ v, name: n })) });

/** Todo lo que se puede elegir desde el móvil, según el progreso guardado en esta pantalla. */
export function catalog(): CatalogMode[] {
  const p = save.get().profile;
  const next = nextFight();
  const fighters = [
    ...(next ? [{ id: 'carrera', name: `Campeonato: ${opponent(next.f).name}`, note: next.c.belt, next: true }] : []),
    ...OPPONENTS.map((o) => ({ id: o.id, name: o.name, note: o.nick, done: p.beaten.includes(o.id) })),
  ];
  // El torneo guarda récord aparte con y sin patadas.
  const tourney = (kicks: boolean) => {
    const best = p.records[tourneyKey(kicks)] ?? 0;
    return { id: 'torneo', name: 'Torneo sin fin', note: best ? `Récord: ${best === 1 ? '1 rival' : `${best} rivales`} seguidos` : 'Un rival tras otro, cada vez más duro, hasta que caigas' };
  };
  // Primero lo que toca: el campeonato y el torneo; luego los rivales sueltos.
  const foes = (kicks: boolean) => [...fighters.slice(0, next ? 1 : 0), tourney(kicks), ...fighters.slice(next ? 1 : 0)];
  const fight = [
    option('view', 'Vista', save.get().profile.settings.view, [['first', 'Primera persona'], ['third', 'Tercera persona']]),
    option('difficulty', 'Dificultad', '1', [['0.8', 'Fácil'], ['1', 'Normal'], ['1.25', 'Difícil']]),
    option('rounds', 'Asaltos', '3', [['1', '1'], ['2', '2'], ['3', '3'], ['5', '5']]),
  ];
  return [
    { id: 'boxing', name: 'Boxeo', text: MODE_TEXT.boxing, items: foes(false), options: fight },
    { id: 'kick', name: 'Kickboxing', text: MODE_TEXT.kick, items: foes(true), options: fight },
    { id: 'rhythm', name: 'Boxeo rítmico', text: MODE_TEXT.rhythm, items: SONGS.map((s) => ({ id: s.id, name: s.name, note: `${s.bpm} BPM`, record: Math.max(0, ...Object.keys(LEVELS).map((l) => p.songs[`${s.id}:${l}`] ?? 0)) || undefined })), options: [
      option('level', 'Dificultad', 'facil', (Object.keys(LEVELS) as Level[]).map((l) => [l, LEVELS[l].name])),
      option('speed', 'Velocidad', '1', [['0.75', 'Lenta'], ['1', 'Normal'], ['1.35', 'Rápida']]),
    ] },
    { id: 'gym', name: 'Gimnasio', text: MODE_TEXT.gym, items: [
      ...[5, 10, 15, 20, 30].map((m) => ({ id: String(m), name: `Rutina de ${m} minutos` })),
      { id: 'saco', name: 'Saco libre' }, { id: 'pera', name: 'Pera' }, { id: 'dianas', name: 'Dianas' },
      { id: 'conos', name: 'De cono en cono' }, { id: 'barra', name: 'Bajo la barra' }, { id: 'reflejos', name: 'Reflejos' },
    ], options: [option('focus', 'Tipo de rutina', 'mixto', [['mixto', 'Completo'], ['boxeo', 'Boxeo'], ['cardio', 'Cardio'], ['piernas', 'Piernas'], ['agilidad', 'Agilidad'], ['fitboxing', 'Clase de fitboxing']])] },
    { id: 'sword', name: 'Fruta al vuelo', text: MODE_TEXT.sword, items: STAGES.map((st, i) => {
      const open = stageOpen(p.stars, i);
      return { id: st.id, name: st.name, note: open ? st.text : `Supera ${STAGES[i - 1].name}`, off: !open, stars: open ? p.stars[swordKey(st.id)] ?? 0 : undefined, record: p.songs[`espada:${st.id}`] };
    }), options: [option('style', 'Espada', 'two', SWORD_STYLES.map((x) => [x.v, x.name]))] },
    { id: 'adventure', name: 'Aventura', text: MODE_TEXT.adventure, items: WORLDS.map((w, i) => ({ id: w.id, name: w.name, note: worldOpen(i) ? w.tagline : `Supera ${WORLDS[i - 1].name}`, off: !worldOpen(i), stars: worldOpen(i) ? p.stars[w.id] ?? 0 : undefined })) },
  ];
}

/** Traduce lo elegido en el móvil; null si no existe o está bloqueado. */
export function specFor(mode: string, item: string, opts: Record<string, string> = {}): PlaySpec | null {
  const from = catalog().find((m) => m.id === mode);
  const chosen = from?.items.find((i) => i.id === item);
  if (!chosen || chosen.off) return null;
  // Solo valen los valores ofrecidos; si falta alguno, el de siempre.
  const opt = (id: string) => {
    const o = from!.options!.find((x) => x.id === id)!;
    return o.values.some((x) => x.v === opts[id]) ? opts[id] : o.value;
  };
  switch (mode) {
    case 'boxing':
    case 'kick': {
      updateSettings({ kicks: mode === 'kick', view: opt('view') as 'first' | 'third' });
      if (item === 'torneo') return TOURNEY_SPEC;
      const next = item === 'carrera' ? nextFight() : undefined;
      return next ? { mode: 'boxing', foe: next.f, championship: next.c.id, rounds: next.c.rounds, difficulty: 1 } : { mode: 'boxing', foe: item, rounds: Number(opt('rounds')), difficulty: Number(opt('difficulty')) };
    }
    case 'rhythm': return { mode: 'rhythm', song: item, level: opt('level') as Level, speed: Number(opt('speed')) };
    case 'gym': return Number(item) ? { mode: 'gym', kind: 'routine', minutes: Number(item), focus: opt('focus') as Focus } : { mode: 'gym', kind: 'free', exercise: item as ExerciseId };
    case 'adventure': return { mode: 'adventure', world: item };
    case 'sword': return { mode: 'sword', stage: item, style: opt('style') as SwordStyle };
  }
  return null;
}
