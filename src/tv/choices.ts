import { SONGS } from '../audio/songs';
import { save, updateSettings } from '../fitness/db';
import { WORLDS } from '../modes/adventure/worlds';
import { CHAMPIONSHIPS, opponent, OPPONENTS } from '../modes/boxing/opponents';
import type { CatalogMode } from '../net/protocol';
import type { PlaySpec } from './app';

const nextFight = () => {
  const { beaten } = save.get().profile;
  return CHAMPIONSHIPS.flatMap((c) => c.foes.map((f) => ({ c, f }))).find((x) => !beaten.includes(x.f));
};
const worldOpen = (i: number) => i === 0 || save.get().profile.stars[WORLDS[i - 1].id] !== undefined;

/** Todo lo que se puede elegir desde el móvil, según el progreso guardado en esta pantalla. */
export function catalog(): CatalogMode[] {
  const next = nextFight();
  const foes = [
    ...(next ? [{ id: 'carrera', name: `Campeonato: ${opponent(next.f).name}`, note: next.c.belt }] : []),
    ...OPPONENTS.map((o) => ({ id: o.id, name: o.name, note: o.nick })),
  ];
  return [
    { id: 'boxing', name: 'Boxeo', items: foes },
    { id: 'kick', name: 'Kickboxing', items: foes },
    { id: 'rhythm', name: 'Boxeo rítmico', items: SONGS.map((s) => ({ id: s.id, name: s.name, note: `${s.bpm} BPM` })) },
    { id: 'gym', name: 'Gimnasio', items: [
      ...[5, 10, 15, 20, 30].map((m) => ({ id: String(m), name: `Rutina de ${m} minutos` })),
      { id: 'saco', name: 'Saco libre' }, { id: 'dianas', name: 'Dianas' },
    ] },
    { id: 'adventure', name: 'Aventura', items: WORLDS.map((w, i) => ({ id: w.id, name: w.name, note: worldOpen(i) ? w.tagline : `Supera ${WORLDS[i - 1].name}`, off: !worldOpen(i) })) },
  ];
}

/** Traduce lo elegido en el móvil; null si no existe o está bloqueado. */
export function specFor(mode: string, item: string): PlaySpec | null {
  const chosen = catalog().find((m) => m.id === mode)?.items.find((i) => i.id === item);
  if (!chosen || chosen.off) return null;
  switch (mode) {
    case 'boxing':
    case 'kick': {
      updateSettings({ kicks: mode === 'kick' });
      const next = item === 'carrera' ? nextFight() : undefined;
      return next ? { mode: 'boxing', foe: next.f, championship: next.c.id, rounds: next.c.rounds, difficulty: 1 } : { mode: 'boxing', foe: item, rounds: 3, difficulty: 1 };
    }
    case 'rhythm': return { mode: 'rhythm', song: item, level: 'facil', speed: 1 };
    case 'gym': return Number(item) ? { mode: 'gym', kind: 'routine', minutes: Number(item), focus: 'mixto' } : { mode: 'gym', kind: 'free', exercise: item as 'saco' | 'dianas' };
    case 'adventure': return { mode: 'adventure', world: item };
  }
  return null;
}
