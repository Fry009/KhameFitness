import { useState } from 'react';
import { SONGS, songSeconds } from '../../audio/songs';
import { useStore } from '../../engine/store';
import { save, updateProfile, updateSettings } from '../../fitness/db';
import { ITEMS } from '../../fitness/progress';
import { WORLDS } from '../../modes/adventure/worlds';
import { CHAMPIONSHIPS, opponent, OPPONENTS } from '../../modes/boxing/opponents';
import { tourneyKey } from '../../modes/boxing/tournament';
import { EXERCISES, type ExerciseId, type Focus } from '../../modes/gym/routine';
import { LEVELS, type Level } from '../../modes/rhythm/chart';
import type { SwordStyle } from '../../modes/sword/blade';
import { STAGES, SWORD_STYLES } from '../../modes/sword/run';
import { app, go } from '../app';
import { useMenuScene } from '../MenuScene';
import { Btn, Choice, useMenu } from '../nav';
import { launch } from '../session';
import { TopBar } from './Home';
import { VIEWS } from './Profile';

const home = () => go({ id: 'home' });
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** Torneo sin fin: los rivales, asaltos y dificultad los pone el propio torneo. */
export const TOURNEY_SPEC = { mode: 'boxing', foe: 'paco', rounds: 1, difficulty: 1, tournament: true } as const;

const STYLES = [{ v: true, name: 'Kickboxing' }, { v: false, name: 'Boxeo' }];

export function BoxingMenu() {
  const { beaten, belts, settings } = useStore(save, (s) => s.profile);
  const tourney = useStore(save, (s) => s.profile.records[tourneyKey(s.profile.settings.kicks)] ?? 0);
  const [free, setFree] = useState(false);
  const [foe, setFoe] = useState('paco');
  const [difficulty, setDifficulty] = useState(1);
  const [rounds, setRounds] = useState(3);
  // Siguiente rival de la carrera: el primero sin vencer.
  const career = CHAMPIONSHIPS.flatMap((c) => c.foes.map((f) => ({ c, f })));
  const next = career.find((x) => !beaten.includes(x.f));
  const shown = opponent(free ? foe : next?.f ?? 'khame');
  useMenuScene({ look: shown.look });
  useMenu(free ? () => setFree(false) : home, { key: free });
  return (
    <main className="screen boxing">
      <TopBar title={settings.kicks ? 'Kickboxing VS' : 'Boxeo VS'} />
      <section className="vs">
        <h2>{shown.name}</h2>
        <p className="nick">{shown.nick}</p>
        <p>{shown.tale}</p>
      </section>
      {!free ? (
        <>
          <section className="belts">
            {CHAMPIONSHIPS.map((c) => (
              <article key={c.id} className={belts.includes(c.id) ? 'won' : next?.c === c ? 'now' : ''}>
                <h3>{c.name}</h3>
                <ol>{c.foes.map((f) => <li key={f} className={beaten.includes(f) ? 'done' : next?.f === f ? 'next' : ''}>{opponent(f).name}</li>)}</ol>
                <p style={{ color: c.color }}>{belts.includes(c.id) ? `${c.belt} ganado` : c.belt}</p>
              </article>
            ))}
          </section>
          <nav className="row">
            {next && <Btn first className="main" hint="Tu siguiente combate del campeonato: gánalo para avanzar" onClick={() => launch({ mode: 'boxing', foe: next.f, championship: next.c.id, rounds: next.c.rounds, difficulty: 1 })}>Pelear por el {next.c.belt}</Btn>}
            <Btn first={!next} hint="Elige rival, dificultad y asaltos" onClick={() => setFree(true)}>Combate libre</Btn>
            <Btn hint="Rivales seguidos, cada vez más duros, hasta que caigas" onClick={() => launch(TOURNEY_SPEC)}>Torneo sin fin{tourney ? ` · récord ${tourney}` : ''}</Btn>
            <Btn onClick={home}>Volver</Btn>
          </nav>
          <section className="panel fight-opts">
            <Choice label="Cámara" value={settings.view} onChange={(view) => updateSettings({ view })} options={VIEWS} />
            <Choice label="Estilo" value={settings.kicks} onChange={(kicks) => updateSettings({ kicks })} options={STYLES} />
          </section>
        </>
      ) : (
        <section className="panel">
          <Choice first label="Rival" value={foe} onChange={setFoe} options={OPPONENTS.map((o) => ({ v: o.id, name: o.name }))} />
          <Choice label="Dificultad" value={difficulty} onChange={setDifficulty} options={[{ v: 0.8, name: 'Fácil' }, { v: 1, name: 'Normal' }, { v: 1.25, name: 'Difícil' }]} />
          <Choice label="Cámara" value={settings.view} onChange={(view) => updateSettings({ view })} options={VIEWS} />
          <Choice label="Estilo" value={settings.kicks} onChange={(kicks) => updateSettings({ kicks })} options={STYLES} />
          <Choice label="Asaltos" value={rounds} onChange={setRounds} options={[1, 2, 3, 5].map((v) => ({ v, name: String(v) }))} />
          <nav className="row"><Btn className="main" hint="Empieza el combate con lo elegido" onClick={() => launch({ mode: 'boxing', foe, rounds, difficulty })}>¡A pelear!</Btn><Btn onClick={() => setFree(false)}>Volver</Btn></nav>
        </section>
      )}
    </main>
  );
}

export function RhythmMenu() {
  const best = useStore(save, (s) => s.profile.songs);
  const [level, setLevel] = useState<Level>('facil');
  const [speed, setSpeed] = useState(1);
  useMenuScene();
  useMenu(home);
  return (
    <main className="screen rhythm">
      <TopBar title="Boxeo rítmico" />
      <section className="songs">
        {SONGS.map((s, i) => (
          <button key={s.id} type="button" data-nav={i ? '' : 'first'} className="song" onClick={() => launch({ mode: 'rhythm', song: s.id, level, speed })}>
            <strong>{s.name}</strong><span>{s.bpm} BPM · {mmss(songSeconds(s))}</span>
            <b>{best[`${s.id}:${level}`]?.toLocaleString('es') ?? 'Sin récord'}</b>
          </button>
        ))}
      </section>
      <section className="panel">
        <Choice label="Dificultad" value={level} onChange={setLevel} options={(Object.keys(LEVELS) as Level[]).map((v) => ({ v, name: LEVELS[v].name }))} />
        <Choice label="Velocidad de los objetivos" value={speed} onChange={setSpeed} options={[{ v: 0.75, name: 'Lenta' }, { v: 1, name: 'Normal' }, { v: 1.35, name: 'Rápida' }]} />
      </section>
      <nav className="row"><Btn onClick={home}>Volver</Btn></nav>
    </main>
  );
}

const FOCUS: { v: Focus; name: string }[] = [{ v: 'mixto', name: 'Completo' }, { v: 'boxeo', name: 'Boxeo' }, { v: 'cardio', name: 'Cardio' }, { v: 'piernas', name: 'Piernas' }, { v: 'agilidad', name: 'Agilidad' }, { v: 'fitboxing', name: 'Clase de fitboxing' }];
const PICKS: ExerciseId[] = ['saco', 'combos', 'pera', 'dianas', 'patadas', 'bajapega', 'conos', 'barra', 'reflejos', 'esquivas', 'sentadillas', 'rodillas', 'saltos', 'carrera', 'brazos'];

export function GymMenu() {
  const [minutes, setMinutes] = useState(10);
  const [focus, setFocus] = useState<Focus | 'propia'>('mixto');
  const [custom, setCustom] = useState<ExerciseId[]>(['combos', 'sentadillas', 'saco']);
  useMenuScene();
  useMenu(home);
  const own = focus === 'propia';
  return (
    <main className="screen gym">
      <TopBar title="Gimnasio" />
      <section className="panel">
        <h2>Entrenamiento guiado</h2>
        <Choice first label="Duración" value={minutes} onChange={setMinutes} options={[5, 10, 15, 20, 30].map((v) => ({ v, name: `${v} min` }))} />
        <Choice label="Tipo" value={focus} onChange={setFocus} options={[...FOCUS, { v: 'propia' as const, name: 'Tu rutina' }]} />
        {own && (
          <div className="picks">
            {PICKS.map((e) => {
              const on = custom.includes(e);
              return <button key={e} type="button" data-nav="" aria-pressed={on} className={on ? 'pick on' : 'pick'} onClick={() => setCustom(on ? custom.filter((x) => x !== e) : [...custom, e])}>{EXERCISES[e].name}</button>;
            })}
          </div>
        )}
        <Btn className="main" hint="Empieza la rutina con lo elegido arriba" disabled={own && !custom.length}
          onClick={() => launch({ mode: 'gym', kind: 'routine', minutes, focus: own ? 'mixto' : focus, custom: own ? custom : undefined })}>{focus === 'fitboxing' ? `Empezar la clase de ${minutes} minutos` : `Empezar ${minutes} minutos`}</Btn>
      </section>
      {!own && <section className="panel free">
        <h2>Práctica libre</h2>
        {(['saco', 'pera', 'dianas', 'conos', 'barra', 'reflejos'] as ExerciseId[]).map((e) => <Btn key={e} hint={EXERCISES[e].cue} onClick={() => launch({ mode: 'gym', kind: 'free', exercise: e })}>{EXERCISES[e].name}</Btn>)}
      </section>}
      <nav className="row"><Btn onClick={home}>Volver</Btn></nav>
    </main>
  );
}

export function AdventureMenu() {
  const p = useStore(save, (s) => s.profile);
  const { cal, phone } = useStore(app, (s) => s);
  const [shop, setShop] = useState(false);
  useMenuScene();
  useMenu(shop ? () => setShop(false) : home, { key: shop });
  const buy = (id: string) => {
    const it = ITEMS.find((x) => x.id === id)!;
    const owned = p.owned.includes(id);
    if (!owned && p.coins < it.price) return;
    updateProfile({
      coins: owned ? p.coins : p.coins - it.price,
      owned: owned ? p.owned : [...p.owned, id],
      equipped: { ...p.equipped, [it.slot]: p.equipped[it.slot] === id ? undefined : id },
    });
  };
  return (
    <main className="screen adventure">
      <TopBar title={shop ? 'Equipamiento' : 'Aventura Fitness'} />
      {!shop ? (
        <section className="worlds">
          {WORLDS.map((w, i) => {
            const open = i === 0 || p.stars[WORLDS[i - 1].id] !== undefined;
            const st = p.stars[w.id] ?? 0;
            return (
              <button key={w.id} type="button" data-nav={open && !st ? 'first' : ''} disabled={!open} className="world"
                style={{ background: `${w.colors.mid} url(/worlds/${w.id}.webp) top / 100% auto no-repeat` }} onClick={() => launch({ mode: 'adventure', world: w.id })}>
                <span className="world-txt"><strong>{w.name}</strong><span>{open ? w.tagline : `Supera ${WORLDS[i - 1].name}`}</span>
                  {st > 0 && <b aria-label={`${st} estrellas de 3`}>{'★'.repeat(st)}{'☆'.repeat(3 - st)}</b>}</span>
              </button>
            );
          })}
        </section>
      ) : (
        <section className="worlds shop">
          {ITEMS.map((it, i) => {
            const owned = p.owned.includes(it.id);
            const on = p.equipped[it.slot] === it.id;
            return (
              <button key={it.id} type="button" data-nav={i ? '' : 'first'} className={on ? 'item on' : 'item'} aria-disabled={!owned && p.coins < it.price} onClick={() => buy(it.id)}>
                <strong>{it.name}</strong><span>{it.text}</span><b>{on ? 'Puesto' : owned ? 'Ponérselo' : `${it.price} monedas`}</b>
              </button>
            );
          })}
        </section>
      )}
      {phone && cal?.done && !cal.legs && <p className="alert">El móvil no te ve las piernas: avanzarás solo y sin saltar troncos.</p>}
      <nav className="row">
        <Btn hint={shop ? 'Vuelve a la lista de mundos' : 'Compra guantes, botas y amuletos con tus monedas'} onClick={() => setShop(!shop)}>{shop ? 'Ver mundos' : 'Equipamiento'}</Btn>
        <Btn onClick={home}>Volver</Btn>
      </nav>
    </main>
  );
}

/** Estrellas de cada escenario de la espada, guardadas junto a las de los mundos. */
export const swordKey = (stage: string) => `espada-${stage}`;
export const stageOpen = (stars: Record<string, number>, i: number) => i === 0 || (stars[swordKey(STAGES[i - 1].id)] ?? 0) > 0;

export function SwordMenu() {
  const p = useStore(save, (s) => s.profile);
  const [style, setStyle] = useState<SwordStyle>('two');
  useMenuScene();
  useMenu(home);
  return (
    <main className="screen sword">
      <TopBar title="Fruta al vuelo" />
      <section className="worlds">
        {STAGES.map((st, i) => {
          const open = stageOpen(p.stars, i);
          const stars = p.stars[swordKey(st.id)] ?? 0;
          const best = p.songs[`espada:${st.id}`];
          return (
            <button key={st.id} type="button" data-nav={open && !stars ? 'first' : ''} disabled={!open} className={`world senda ${st.id}`}
              onClick={() => launch({ mode: 'sword', stage: st.id, style })}>
              <span className="world-txt"><strong>{st.name}</strong><span>{open ? st.text : `Supera ${STAGES[i - 1].name}`}</span>
                {stars > 0 && <b aria-label={`${stars} estrellas de 3`}>{'★'.repeat(stars)}{'☆'.repeat(3 - stars)}</b>}
                {best ? <small>Récord {best.toLocaleString('es')}</small> : null}</span>
            </button>
          );
        })}
      </section>
      <section className="panel">
        <Choice label="Espada" hint={SWORD_STYLES.find((x) => x.v === style)!.text} value={style} onChange={setStyle} options={SWORD_STYLES.map((x) => ({ v: x.v, name: x.name }))} />
        <p className="note">Vale la mano vacía o algo ligero: un paraguas cerrado, un tubo de cartón o un churro de piscina. Deja espacio libre alrededor y lejos de la tele.</p>
      </section>
      <nav className="row"><Btn onClick={home}>Volver</Btn></nav>
    </main>
  );
}
