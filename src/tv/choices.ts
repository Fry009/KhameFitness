import { SONGS } from '../audio/songs';
import { save, updateSettings } from '../fitness/db';
import { WORLDS } from '../modes/adventure/worlds';
import { CHAMPIONSHIPS, opponent, OPPONENTS } from '../modes/boxing/opponents';
import type { Focus } from '../modes/gym/routine';
import { LEVELS, type Level } from '../modes/rhythm/chart';
import type { CatalogMode, CatalogOption } from '../net/protocol';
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
  const next = nextFight();
  const foes = [
    ...(next ? [{ id: 'carrera', name: `Campeonato: ${opponent(next.f).name}`, note: `${next.c.belt} · dificultad y asaltos del campeonato` }] : []),
    ...OPPONENTS.map((o) => ({ id: o.id, name: o.name, note: o.nick })),
  ];
  const fight = [
    option('view', 'Cámara', save.get().profile.settings.view, [['first', 'Primera persona'], ['third', 'Tercera persona']]),
    option('difficulty', 'Dificultad', '1', [['0.8', 'Fácil'], ['1', 'Normal'], ['1.25', 'Difícil']]),
    option('rounds', 'Asaltos', '3', [['1', '1'], ['2', '2'], ['3', '3'], ['5', '5']]),
  ];
  return [
    { id: 'boxing', name: 'Boxeo', items: foes, options: fight },
    { id: 'kick', name: 'Kickboxing', items: foes, options: fight },
    { id: 'rhythm', name: 'Boxeo rítmico', items: SONGS.map((s) => ({ id: s.id, name: s.name, note: `${s.bpm} BPM` })), options: [
      option('level', 'Dificultad', 'facil', (Object.keys(LEVELS) as Level[]).map((l) => [l, LEVELS[l].name])),
      option('speed', 'Velocidad', '1', [['0.75', 'Lenta'], ['1', 'Normal'], ['1.35', 'Rápida']]),
    ] },
    { id: 'gym', name: 'Gimnasio', items: [
      ...[5, 10, 15, 20, 30].map((m) => ({ id: String(m), name: `Rutina de ${m} minutos` })),
      { id: 'saco', name: 'Saco libre' }, { id: 'pera', name: 'Pera' }, { id: 'dianas', name: 'Dianas' },
    ], options: [option('focus', 'Tipo de rutina', 'mixto', [['mixto', 'Completo'], ['boxeo', 'Boxeo'], ['cardio', 'Cardio'], ['piernas', 'Piernas']])] },
    { id: 'adventure', name: 'Aventura', items: WORLDS.map((w, i) => ({ id: w.id, name: w.name, note: worldOpen(i) ? w.tagline : `Supera ${WORLDS[i - 1].name}`, off: !worldOpen(i) })) },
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
      const next = item === 'carrera' ? nextFight() : undefined;
      return next ? { mode: 'boxing', foe: next.f, championship: next.c.id, rounds: next.c.rounds, difficulty: 1 } : { mode: 'boxing', foe: item, rounds: Number(opt('rounds')), difficulty: Number(opt('difficulty')) };
    }
    case 'rhythm': return { mode: 'rhythm', song: item, level: opt('level') as Level, speed: Number(opt('speed')) };
    case 'gym': return Number(item) ? { mode: 'gym', kind: 'routine', minutes: Number(item), focus: opt('focus') as Focus } : { mode: 'gym', kind: 'free', exercise: item as 'saco' | 'pera' | 'dianas' };
    case 'adventure': return { mode: 'adventure', world: item };
  }
  return null;
}
