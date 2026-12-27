import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, migrateLook } from '../src/characters/looks';
import { ACHIEVEMENTS, adventureWorlds, applyWorkout, checkAchievements, defaultProfile, migrateProfile, tagsOf } from '../src/fitness/progress';
import { emptyCounters, type Profile, type WorkoutRecord } from '../src/fitness/types';

const ids = (p: Profile) => checkAchievements(p).unlocked.map((a) => a.id);
const workout = (o: Partial<WorkoutRecord>): WorkoutRecord => ({
  ...emptyCounters(), at: Date.UTC(2026, 11, 20, 12), mode: 'boxing', title: 'x', seconds: 60, score: 0, won: true, xp: 0, coins: 0, ...o,
});

describe('logros nuevos', () => {
  it('ids únicos', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
  });

  it('torneo: 3, 6 y 9 seguidos, con o sin patadas', () => {
    const p = defaultProfile();
    expect(ids({ ...p, records: { torneo: 2 } })).not.toContain('torneo3');
    expect(ids({ ...p, records: { torneo: 3 } })).toContain('torneo3');
    const six = ids({ ...p, records: { torneo: 1, 'torneo-kick': 6 } });
    expect(six).toEqual(expect.arrayContaining(['torneo3', 'torneo6', 'kickboxing']));
    expect(six).not.toContain('torneo9');
    expect(ids({ ...p, records: { torneo: 9 } })).toContain('torneo9');
  });

  it('Senda del Bambú', () => {
    const p = defaultProfile();
    const one = ids({ ...p, stars: { 'espada-bosque': 1 } });
    expect(one).toContain('bambu');
    expect(one).not.toContain('tormenta');
    expect(ids({ ...p, stars: { 'espada-tormenta': 2 } })).toContain('tormenta');
    expect(ids({ ...p, stars: { 'espada-bosque': 3, 'espada-templo': 3, 'espada-tormenta': 2 } })).not.toContain('bambu9');
    expect(ids({ ...p, stars: { 'espada-bosque': 3, 'espada-templo': 3, 'espada-tormenta': 3 } })).toContain('bambu9');
  });

  it('las sendas no cuentan como mundos de la aventura', () => {
    const p = { ...defaultProfile(), stars: { a: 1, b: 1, c: 1, 'espada-bosque': 1, 'espada-templo': 1, 'espada-tormenta': 1 } };
    expect(adventureWorlds(p)).toBe(3);
    expect(ids(p)).not.toContain('aventura');
  });

  it('boxeo rítmico: canciones distintas, sin contar las de la espada', () => {
    const p = defaultProfile();
    const songs = { 'a:facil': 1, 'a:normal': 1, 'b:facil': 1, 'c:facil': 1, 'd:facil': 1, 'espada:bosque': 1, 'espada:templo': 1 };
    expect(ids({ ...p, songs })).toContain('ritmo');
    expect(ids({ ...p, songs })).not.toContain('ritmo5');
    expect(ids({ ...p, songs: { ...songs, 'e:dificil': 1 } })).toEqual(expect.arrayContaining(['ritmo5', 'ritmodificil']));
  });

  it('fitboxing y kickboxing se cuentan al terminar la sesión', () => {
    let p = defaultProfile();
    const clase = workout({ mode: 'gym', title: 'Clase de fitboxing de 20 min' });
    expect(tagsOf(clase, p)).toEqual(['gym', 'fitboxing', 'gym-won', 'fitboxing-won']);
    const first = applyWorkout(p, clase, [clase]);
    expect(first.rewards.achievements.map((a) => a.id)).toContain('fitboxing');
    p = first.profile;
    expect(p.played.fitboxing).toBe(1);

    const kick = { ...p, settings: { ...p.settings, kicks: true } };
    const fight = workout({ mode: 'boxing', won: true });
    expect(applyWorkout(kick, fight, [clase, fight]).rewards.achievements.map((a) => a.id)).toContain('kickboxing');
    // Perder no da el de kickboxing.
    expect(applyWorkout(kick, { ...fight, won: false }, [clase, fight]).profile.achievements).not.toContain('kickboxing');
  });

  it('los logros con meta enseñan su progreso', () => {
    const a = ACHIEVEMENTS.find((x) => x.id === 'torneo6')!;
    expect(a.progress?.({ ...defaultProfile(), records: { torneo: 4 } })).toEqual([4, 6]);
    expect(a.progress?.({ ...defaultProfile(), records: { torneo: 40 } })).toEqual([6, 6]);
  });
});

describe('perfiles antiguos', () => {
  it('un perfil de la 1.0 carga con todo lo nuevo', () => {
    const old = {
      name: 'Fran', xp: 500, coins: 30,
      look: { skin: '#a9673c', hair: 'cresta', hairColor: '#c8452c', face: 'fiero', extra: 'cinta', shirt: '#e5383b', shorts: '#24262d', gloves: '#1f5fd6', eyes: '#2a1c16', build: 1.2, height: 1 },
      settings: { music: 0.2, sfx: 1 },
      totals: { ...emptyCounters(), sessions: 3, seconds: 600 },
      stars: { bosque: 2 }, achievements: ['primera'],
    } as unknown as Partial<Profile>;
    const history = [workout({ mode: 'gym', title: 'Clase de fitboxing de 10 min' }), workout({ mode: 'rhythm', won: false })];
    const p = migrateProfile(old, history);
    expect(p.name).toBe('Fran');
    expect(p.look.hair).toBe('cresta');
    expect(p.look.accent).toBe(DEFAULT_LOOK.accent);
    expect(p.look.top).toBe('camiseta');
    expect(p.settings.music).toBe(0.2);
    expect(p.settings.quality).toBe('auto');
    expect(p.settings.kicks).toBe(true);
    expect(p.played).toEqual({ gym: 1, fitboxing: 1, 'gym-won': 1, 'fitboxing-won': 1, rhythm: 1 });
    expect(p.records).toEqual({});
    expect(p.achievements).toEqual(['primera']);
    expect(ids(p)).toEqual(expect.arrayContaining(['fitboxing', 'ritmo']));
  });

  it('sin nada guardado sale el perfil de serie', () => {
    expect(migrateProfile(undefined)).toEqual(defaultProfile());
  });

  it('aspecto con valores raros vuelve a los de serie', () => {
    const look = migrateLook({ hair: 'peluca' as never, skin: 'rojo', build: 9, top: 'traje' as never });
    expect(look.hair).toBe(DEFAULT_LOOK.hair);
    expect(look.skin).toBe(DEFAULT_LOOK.skin);
    expect(look.build).toBe(1);
    expect(look.top).toBe('camiseta');
  });
});
