import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { SONGS } from '../audio/songs';
import { input } from '../engine/input';
import { useStore, useTick } from '../engine/store';
import { save, updateSettings } from '../fitness/db';
import { totalPunches } from '../fitness/types';
import { AdventureScene } from '../modes/adventure/AdventureScene';
import { AdventureRun, gearOf, WAVE_CHARGE } from '../modes/adventure/run';
import { WORLDS } from '../modes/adventure/worlds';
import { BoxingScene } from '../modes/boxing/BoxingScene';
import { attackKind, attackSide, Match } from '../modes/boxing/match';
import { CHAMPIONSHIPS, opponent } from '../modes/boxing/opponents';
import { Tournament, tourneyKey } from '../modes/boxing/tournament';
import { GymScene } from '../modes/gym/GymScene';
import { buildRoutine, cooldownBlocks, EXERCISES, warmupBlocks, withoutLegs, type Block } from '../modes/gym/routine';
import { GymSession } from '../modes/gym/session';
import { buildChart, LEVELS } from '../modes/rhythm/chart';
import { RhythmScene } from '../modes/rhythm/RhythmScene';
import { RhythmRun } from '../modes/rhythm/run';
import { audio } from '../audio/audio';
import { Blades } from '../modes/sword/blade';
import { LIVES, STAGES, SwordRun, SWORD_STYLES } from '../modes/sword/run';
import { SwordScene } from '../modes/sword/SwordScene';
import { swordKey } from './screens/Modes';
import { app, go, type PlaySpec } from './app';
import { announceScreen, recalibrate } from './connection';
import { Btn, useMenu } from './nav';
import { pause, setPaused, usePaused, useSession, type Session } from './session';
import { useScene } from './stage';

type Of<M extends PlaySpec['mode']> = Extract<PlaySpec, { mode: M }>;
const clock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

export function Play({ spec }: { spec: PlaySpec }) {
  const paused = usePaused();
  const phone = useStore(app, (s) => s.phone);
  const tracking = useStore(app, (s) => s.tracking);
  // Antes que los efectos de cada modo, para que estos puedan quedarse con el mando (OK en el gimnasio).
  useLayoutEffect(() => input.onNav((a) => (a === 'back' || a === 'pause') && setPaused(true)), []);
  useEffect(() => () => {
    if (pause.get().on) audio.stop();
    pause.set({ on: false });
  }, []);
  // Si el jugador sale del encuadre, el juego espera; vuelve solo cuando reaparece.
  useEffect(() => {
    if (input.source !== 'phone') return;
    if (phone && tracking) {
      if (pause.get().reason === 'lost') setPaused(false);
      return;
    }
    const t = window.setTimeout(() => setPaused(true, 'lost'), 1500);
    return () => clearTimeout(t);
  }, [phone, tracking]);
  useEffect(() => {
    const hide = () => document.hidden && setPaused(true);
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);
  return (
    <main className={`hud ${spec.mode}`}>
      {spec.mode === 'boxing' && (spec.tournament ? <TournamentGame spec={spec} /> : <Boxing spec={spec} />)}
      {spec.mode === 'rhythm' && <Rhythm spec={spec} />}
      {spec.mode === 'gym' && <Gym spec={spec} />}
      {spec.mode === 'adventure' && <Adventure spec={spec} />}
      {spec.mode === 'sword' && <SwordGame spec={spec} />}
      {!paused && <button type="button" className="touch-pause" aria-label="Pausa" onClick={() => setPaused(true)} />}
      {paused && <PauseMenu boxing={spec.mode === 'boxing'} exit={() => go({ id: spec.mode })} />}
    </main>
  );
}

function PauseMenu({ exit, boxing }: { exit: () => void; boxing: boolean }) {
  const view = useStore(save, (s) => s.profile.settings.view);
  const lost = useStore(pause, (s) => s.reason === 'lost');
  const phone = useStore(app, (s) => s.phone);
  useMenu(() => setPaused(false), { gestures: false });
  // El móvil cambia su botón a «Seguir» mientras dura la pausa.
  useEffect(() => {
    announceScreen(lost ? 'No te veo' : 'Pausa');
    return () => { if (app.get().screen.id === 'play') announceScreen('Jugando'); };
  }, [lost]);
  return (
    <div className="modal" data-modal role="dialog" aria-label="Pausa">
      <div className="sheet">
        <h2>{lost ? (phone ? 'No te veo' : 'Se ha perdido el móvil') : 'Pausa'}</h2>
        <p>{lost ? (phone ? 'Vuelve al centro del encuadre y seguimos.' : 'Comprueba que sigue encendido y en la misma red.') : 'Bebe agua y respira.'}</p>
        <nav className="col">
          <Btn first className="main" hint="Vuelve a la partida donde la dejaste" onClick={() => setPaused(false)}>Seguir</Btn>
          {boxing && <Btn hint="Cambia la cámara: desde tus ojos o viéndote de espaldas" onClick={() => updateSettings({ view: view === 'first' ? 'third' : 'first' })}>Ver en {view === 'first' ? 'tercera' : 'primera'} persona</Btn>}
          {phone && <Btn hint="Ponte de frente en el centro y el móvil vuelve a medirte" onClick={recalibrate}>Volver a calibrar</Btn>}
          <Btn hint="Termina ahora; esta partida no cuenta" onClick={exit}>Salir sin guardar</Btn>
        </nav>
      </div>
    </div>
  );
}

function Fit({ session }: { session: Session }) {
  const { counters: c, seconds } = session.tracker;
  return <div className="fit"><span>{clock(seconds)}</span><span>{Math.round(c.calories)} kcal</span><span>{totalPunches(c) + c.kicks} golpes</span></div>;
}
const Bar = ({ v, className = '' }: { v: number; className?: string }) => <i className={`bar ${className}`}><b style={{ transform: `scaleX(${Math.max(0, Math.min(1, v))})` }} /></i>;

const DEFENSE = { jab: 'Guardia alta', hook: 'Agáchate', upper: 'A un lado', body: 'Guardia baja', front: '¡Patada! Guardia baja', high: '¡Patada alta! Agáchate' };

function Boxing({ spec }: { spec: Of<'boxing'> }) {
  const { profile } = save.get();
  const s = profile.settings;
  const [match] = useState(() => new Match(opponent(spec.foe), {
    rounds: spec.rounds, roundSeconds: s.roundSeconds, restSeconds: s.restSeconds,
    kicks: s.kicks,
    difficulty: spec.difficulty * { suave: 0.88, media: 1, alta: 1.1 }[s.intensity],
  }));
  const session = useSession('boxing', spec);
  const over = () => {
    const won = match.winner === 'player';
    const cup = CHAMPIONSHIPS.find((c) => c.id === spec.championship);
    let belt = false;
    session.finish({
      title: `Contra ${match.foeDef.name}`, won, score: match.score,
      headline: won ? `¡Victoria por ${match.outcome}!` : match.winner === 'draw' ? 'Combate nulo' : `Derrota por ${match.outcome}`,
      lines: [['Mejor combo', String(match.bestCombo)], ['Caídas del rival', String(match.knockdowns.foe)]],
      progress: (p) => {
        if (!won || !cup) return {};
        const beaten = [...new Set([...p.beaten, spec.foe])];
        belt = cup.foes.every((f) => beaten.includes(f)) && !p.belts.includes(cup.id);
        return { beaten, belts: belt ? [...p.belts, cup.id] : p.belts };
      },
    });
  };
  useScene('boxing', <BoxingScene match={match} session={session} onOver={over} />, [match]);
  useTick(15);
  const m = match;
  const kind = m.attack && m.foe === 'telegraph' ? attackKind(m.attack) : null;
  return (
    <>
      {m.hurts > 0 && m.phase !== 'over' && <i key={m.hurts} className="hurt-flash" />}
      <div className="fight-top">
        <div className="fighter me"><strong>{profile.name}</strong><Bar v={m.health / 100} className="hp" /><Bar v={m.stamina / 100} className={`st${m.stamina < 25 ? ' low' : ''}`} /><small className="st-label">Fuerza</small></div>
        <div className="clock"><b>{clock(m.phase === 'rest' ? m.timer : m.clock)}</b><span>{m.phase === 'rest' ? 'Descanso' : `Asalto ${m.round} de ${m.opt.rounds}`}</span></div>
        <div className="fighter foe"><strong>{m.foeDef.name}</strong><Bar v={m.foeHealth / m.foeDef.health} className="hp" /><Bar v={m.foeStamina / 100} className="st" /></div>
      </div>
      {kind && <div className="cue">{DEFENSE[kind]}{(kind === 'hook' || kind === 'high') && <small>o esquiva a tu {attackSide(m.attack!) === 'L' ? 'izquierda' : 'derecha'}</small>}</div>}
      {m.phase === 'intro' && <div className="big"><h2>{m.foeDef.name}</h2><p>«{m.foeDef.intro}»</p></div>}
      {m.phase === 'rest' && <div className="big"><h2>Respira</h2><p>Levanta los brazos para seguir ya.</p></div>}
      {m.phase === 'foeDown' && <div className="big"><h2>{m.count || ''}</h2></div>}
      {m.phase === 'playerDown' && (
        <div className="big"><h2>{m.count || '¡Arriba!'}</h2><p>{m.knockdowns.player >= 3 ? 'Tercera caída' : '¡Golpea rápido para levantarte!'}</p><Bar v={m.getUp / m.getUpNeeded} className="up" /></div>
      )}
      {m.phase === 'over' && <div className="big"><h2>{m.outcome === 'nulo' ? 'Nulo' : m.outcome === 'puntos' ? 'A los puntos' : m.outcome}</h2></div>}
      {m.combo > 2 && <div className="combo"><b>{m.combo}</b> golpes seguidos</div>}
      <Fit session={session} />
    </>
  );
}

/** Torneo sin fin: la vida pasa de un combate al siguiente y cada rival aprieta más. */
function TournamentGame({ spec }: { spec: Of<'boxing'> }) {
  const { profile } = save.get();
  const s = profile.settings;
  const [t] = useState(() => new Tournament({ kicks: s.kicks, difficulty: { suave: 0.88, media: 1, alta: 1.1 }[s.intensity] }));
  const [m, setMatch] = useState(t.match);
  const session = useSession('boxing', spec);
  const over = () => {
    // La escena avisa en cada fotograma mientras el combate está acabado: solo cuenta la primera vez.
    if (t.match !== m || t.done) return;
    if (t.advance()) return setMatch(t.match);
    const key = tourneyKey(!!s.kicks);
    const best = save.get().profile.records[key] ?? 0;
    const name = (n: number) => (n === 1 ? '1 rival' : `${n} rivales`);
    session.finish({
      title: 'Torneo sin fin', won: t.wins > 0, score: t.points,
      headline: t.wins > best ? `¡Nuevo récord! ${name(t.wins)}` : t.wins ? `${name(t.wins)} ganados` : 'Fuera en el primer combate',
      lines: [['Rivales ganados', String(t.wins)], ['Te ganó', m.foeDef.name], ['Mejor marca', name(Math.max(best, t.wins))]],
      progress: (p) => (t.wins > (p.records[key] ?? 0) ? { records: { ...p.records, [key]: t.wins } } : {}),
    });
  };
  useScene('boxing', <BoxingScene key={t.stage} match={m} session={session} onOver={over} />, [m]);
  useTick(15);
  const kind = m.attack && m.foe === 'telegraph' ? attackKind(m.attack) : null;
  return (
    <>
      {m.hurts > 0 && m.phase !== 'over' && <i key={m.hurts} className="hurt-flash" />}
      <div className="fight-top">
        <div className="fighter me"><strong>{profile.name}</strong><Bar v={m.health / 100} className="hp" /><Bar v={m.stamina / 100} className={`st${m.stamina < 25 ? ' low' : ''}`} /><small className="st-label">Fuerza</small></div>
        <div className="clock"><b>{clock(m.clock)}</b><span>Rival {t.stage + 1} · {t.score.toLocaleString('es')} puntos</span></div>
        <div className="fighter foe"><strong>{m.foeDef.name}</strong><Bar v={m.foeHealth / m.foeDef.health} className="hp" /><Bar v={m.foeStamina / 100} className="st" /></div>
      </div>
      {kind && <div className="cue">{DEFENSE[kind]}{(kind === 'hook' || kind === 'high') && <small>o esquiva a tu {attackSide(m.attack!) === 'L' ? 'izquierda' : 'derecha'}</small>}</div>}
      {m.phase === 'intro' && (
        <div className="big">
          <h2>Rival {t.stage + 1} · {m.foeDef.name}</h2>
          <p>«{m.foeDef.nick}»{t.stage > 0 && ` · Recuperas ${t.recovered} de vida`}</p>
        </div>
      )}
      {m.phase === 'foeDown' && <div className="big"><h2>{m.count || ''}</h2></div>}
      {m.phase === 'playerDown' && (
        <div className="big"><h2>{m.count || '¡Arriba!'}</h2><p>{m.knockdowns.player >= 3 ? 'Tercera caída' : '¡Golpea rápido para levantarte!'}</p><Bar v={m.getUp / m.getUpNeeded} className="up" /></div>
      )}
      {m.phase === 'over' && <div className="big"><h2>{m.winner === 'foe' ? 'Fin del torneo' : '¡Siguiente rival!'}</h2></div>}
      {m.combo > 2 && <div className="combo"><b>{m.combo}</b> golpes seguidos</div>}
      <Fit session={session} />
    </>
  );
}

function Rhythm({ spec }: { spec: Of<'rhythm'> }) {
  const song = SONGS.find((x) => x.id === spec.song)!;
  const [run] = useState(() => new RhythmRun(buildChart(song, spec.level), spec.level, save.get().profile.settings.delayMs / 1000));
  const session = useSession('rhythm', spec);
  const over = () => {
    const key = `${song.id}:${spec.level}`;
    session.finish({
      title: `${song.name} (${LEVELS[spec.level].name})`, score: run.score, won: run.accuracy > 0.5, coins: Math.round(run.score / 1500),
      headline: `Nota ${run.grade}`,
      lines: [['Precisión', `${Math.round(run.accuracy * 100)} %`], ['Combo máximo', String(run.maxCombo)]],
      progress: (p) => (run.score > (p.songs[key] ?? 0) ? { songs: { ...p.songs, [key]: run.score } } : {}),
    });
  };
  useScene('rhythm', <RhythmScene run={run} song={song} speed={spec.speed} session={session} onOver={over} />, [run]);
  useTick(15);
  const t = audio.position();
  const next = run.chart.obstacles.find((o) => o.t + o.dur > t);
  const warn = next && next.t - t < 1.5 ? next.kind : null;
  return (
    <>
      <div className="beat-top">
        <div className="score"><b>{run.score.toLocaleString('es')}</b><span>{song.name}</span></div>
        <Bar v={t / run.chart.duration} className="song-bar" />
        <div className={`mult x${run.multiplier}`}><b>×{run.multiplier}</b><span>Combo {run.combo}</span></div>
      </div>
      {t < 0 && <div className="big"><h2>{Math.ceil(-t)}</h2><p>Rojo con la izquierda, azul con la derecha</p></div>}
      {warn && <div className="cue">{warn === 'agachar' ? 'Agáchate' : warn === 'izquierda' ? 'A la izquierda' : 'A la derecha'}</div>}
      <Fit session={session} />
    </>
  );
}

function Gym({ spec }: { spec: Of<'gym'> }) {
  const s = save.get().profile.settings;
  const free = spec.kind === 'free';
  // Sin piernas a la vista no se cuentan pasos ni patadas: se cambian por otra cosa.
  const fit = (b: Block[]) => (free || input.source !== 'phone' || input.legs ? b : withoutLegs(b));
  const [gym] = useState(() => new GymSession(fit(
    spec.kind === 'routine' ? buildRoutine(spec.minutes, spec.focus, s.intensity, s.restSeconds, spec.custom, Math.floor(Math.random() * 60))
    : spec.kind === 'free' ? [{ kind: 'work', exercise: spec.exercise, seconds: 1, stage: 'principal' }]
    : spec.kind === 'warmup' ? warmupBlocks() : cooldownBlocks()),
    s.intensity, s.stance, free));
  const session = useSession('gym', spec);
  const title = spec.kind === 'routine' ? spec.focus === 'fitboxing' && !spec.custom ? `Clase de fitboxing de ${spec.minutes} min` : `Rutina de ${spec.minutes} min` : spec.kind === 'free' ? EXERCISES[spec.exercise].name : spec.kind === 'warmup' ? 'Calentamiento' : 'Vuelta a la calma';
  const over = () => session.finish({
    title, score: gym.score, won: true, headline: '¡Buen trabajo!',
    lines: [
      ...(gym.goals ? [['Objetivos cumplidos', String(gym.goals)] as [string, string]] : []),
      ...(gym.combosDone ? [['Combinaciones', String(gym.combosDone)] as [string, string]] : []),
    ],
  });
  useScene('gym', <GymScene gym={gym} session={session} onOver={over} />, [gym]);
  useTick(10);
  // Aquí OK salta de ejercicio o termina la práctica libre.
  useEffect(() => input.onNav((a) => {
    if (a === 'ok') free ? over() : gym.skip();
    else if (a === 'back' || a === 'pause') setPaused(true);
  }), [gym]);
  const rest = gym.block.kind === 'rest';
  const stages = { calentamiento: 'Calentamiento', principal: 'Entrenamiento', calma: 'Vuelta a la calma' };
  return (
    <>
      <section className="gym-card">
        <p>{free ? 'Práctica libre' : gym.block.round ? `Ronda ${gym.block.round} de ${gym.block.rounds}` : stages[gym.block.stage]}</p>
        <h2>{rest ? 'Descanso' : gym.exercise.name}</h2>
        <p className="cueline">{rest ? `Después: ${gym.exercise.name}` : gym.exercise.cue}</p>
        {!free && <div className="count-down">{clock(Math.ceil(gym.left))}</div>}
        {!rest && gym.exercise.unit && <p className="reps"><b>{gym.reps}</b>{!free && ` / ${gym.goal}`} {gym.exercise.unit}</p>}
        {!rest && gym.goal > 0 && <Bar v={gym.reps / gym.goal} />}
      </section>
      {gym.block.exercise === 'combos' && !rest && (
        <ol className="combo-seq">{gym.combo.map((c, i) => <li key={i} className={`${c.hand} ${i < gym.comboAt ? 'done' : i === gym.comboAt ? 'now' : ''}`}>{c.label}<small>{c.hand === 'L' ? 'izquierda' : 'derecha'}</small></li>)}</ol>
      )}
      {gym.block.exercise === 'bajapega' && !rest && (
        <ol className="combo-seq">{['Sentadilla', 'Golpe', 'Golpe'].map((name, i) => <li key={i} className={`${i ? '' : 'R'} ${i < gym.stage ? 'done' : i === gym.stage ? 'now' : ''}`}>{name}<small>{i ? 'al subir' : 'baja la cadera'}</small></li>)}</ol>
      )}
      {!rest && gym.order && <div className="cue order">{gym.order.text}{gym.order.span !== Infinity && <Bar v={gym.order.life / gym.order.span} />}</div>}
      {!rest && gym.block.exercise === 'barra' && <div className="cue order">{gym.bar.side === 0 ? 'Ponte a un lado de la barra' : gym.bar.side < 0 ? 'Pasa a la derecha' : 'Pasa a la izquierda'}</div>}
      {!free && <Bar v={gym.elapsed / gym.total} className="total" />}
      <button type="button" className="tip" onClick={() => (free ? over() : gym.skip())}>{free ? 'OK para terminar' : 'OK para pasar al siguiente'}</button>
      <Fit session={session} />
    </>
  );
}

const ENEMY_CUE = { alto: 'Agáchate', izquierda: 'A la derecha', derecha: 'A la izquierda' };
const BOSS_CUE = { barrido: 'Agáchate', izquierda: 'A la derecha', derecha: 'A la izquierda', proyectil: 'Guardia alta' };

function Adventure({ spec }: { spec: Of<'adventure'> }) {
  const world = useMemo(() => WORLDS.find((w) => w.id === spec.world)!, [spec.world]);
  const [run] = useState(() => new AdventureRun(world, gearOf(save.get().profile.equipped), input.source !== 'phone' || input.legs, undefined, !save.get().profile.learned.includes('onda')));
  const session = useSession('adventure', spec);
  const over = () => session.finish({
    title: world.name, score: run.score, won: run.phase === 'won', coins: run.coins,
    headline: run.phase === 'won' ? `¡Mundo superado! ${'★'.repeat(run.stars)}` : 'Sin corazones',
    lines: [['Monedas', String(run.coins)], ['Obstáculos', String(run.cleared)]],
    progress: (p) => (run.phase === 'won' ? { stars: { ...p.stars, [world.id]: Math.max(run.stars, p.stars[world.id] ?? 0) } } : {}),
  });
  useScene('adventure', <AdventureScene run={run} session={session} onOver={over} />, [run]);
  useTick(15);
  const next = run.phase === 'run' ? run.entities.find((e) => e.state === 'on' && e.kind !== 'coin') : undefined;
  const near = next && next.d - run.d < 8 ? next : null;
  let cue = '';
  if (run.phase === 'boss') cue = run.bossState === 'telegraph' ? BOSS_CUE[run.bossAttack] : run.bossState === 'open' ? '¡Golpea!' : '';
  else if (run.lesson) cue = run.charge < WAVE_CHARGE ? 'Salta abriendo brazos y piernas' : '¡Manos juntas en la cadera y empuja!';
  else if (run.enemyWind > 0) cue = ENEMY_CUE[run.enemyAttack];
  else if (run.countering) cue = '¡Golpea ya!';
  else if (near) cue = { beam: 'Agáchate', hurdle: '¡Rodilla arriba!', wall: near.lane > 0 ? 'A la derecha' : 'A la izquierda', crate: '¡Rómpela! La patada vale doble', enemy: '¡Golpea o patea!', chest: '¡Ábrelo a golpes!', coin: '' }[near.kind];
  else if (run.phase === 'run' && run.speed < 0.4) cue = 'Corre en el sitio';
  if (!cue && run.charge >= WAVE_CHARGE) cue = '¡Onda lista! Carga en la cadera y empuja';
  return (
    <>
      <div className="adv-top">
        <div className="hearts" aria-label={`${run.hearts} corazones`}>{Array.from({ length: run.gear.hearts }, (_, i) => <i key={i} className={i < run.hearts ? 'on' : ''} />)}</div>
        {run.phase === 'run'
          ? <div className="way"><Bar v={run.d / world.length} /><span>{Math.max(0, Math.round(world.length - run.d))} m hasta {world.boss.name}</span></div>
          : <div className="way boss"><Bar v={run.bossHp / world.boss.hp} className="hp" /><span>{world.boss.name}</span></div>}
        <div className="coins">{run.coins}</div>
      </div>
      <div className={`energy ${run.charge >= WAVE_CHARGE ? 'full' : ''}`} aria-label={`Onda Khame: ${run.charge} de ${WAVE_CHARGE}`}>
        <span>Onda Khame</span>{Array.from({ length: WAVE_CHARGE }, (_, i) => <i key={i} className={i < run.charge ? 'on' : ''} />)}
      </div>
      {run.lesson && (
        <section className="lesson">
          <h2>Aprende la Onda Khame</h2>
          <ol>
            <li className={run.charge >= WAVE_CHARGE ? 'done' : 'now'}><b>3 saltos de payaso</b><span>Abre brazos y piernas a la vez para cargar energía.</span></li>
            <li className={run.charge >= WAVE_CHARGE ? 'now' : ''}><b>¡Suelta la onda!</b><span>Junta las manos a un lado de la cadera, carga un segundo y empújalas de golpe hacia la pantalla.</span></li>
          </ol>
        </section>
      )}
      {cue && <div className={`cue ${cue.startsWith('¡Golpea') ? 'go' : ''}`}>{cue}</div>}
      <Fit session={session} />
    </>
  );
}

function SwordGame({ spec }: { spec: Of<'sword'> }) {
  const stage = STAGES.find((x) => x.id === spec.stage) ?? STAGES[0];
  const lead = save.get().profile.settings.stance === 'southpaw' ? 'L' : 'R';
  const [run] = useState(() => new SwordRun(stage, spec.style));
  const [blades] = useState(() => new Blades(spec.style, lead));
  const session = useSession('sword', spec);
  const [clock] = useState(() => ({ t: 0 }));
  const over = () => {
    const key = `espada:${stage.id}`;
    session.finish({
      title: `${stage.name} · ${SWORD_STYLES.find((x) => x.v === spec.style)!.name}`, score: run.score, won: run.stars > 0,
      coins: run.coins + Math.round(run.score / 2500),
      headline: run.over ? 'Sin vidas: cuidado con las bombas' : run.stars ? `¡Superado! ${'★'.repeat(run.stars)}` : 'Se cayó demasiada fruta',
      lines: [['Frutas cortadas', `${run.cuts} de ${run.total}`], ['Más de un tajo', String(run.bestMulti)], ['Combo máximo', String(run.maxCombo)], ['Bombas cortadas', String(run.bombs)], ['Hoja más rápida', `${run.topSpeed.toFixed(1)} m/s`]],
      progress: (p) => ({
        ...(run.stars ? { stars: { ...p.stars, [swordKey(stage.id)]: Math.max(run.stars, p.stars[swordKey(stage.id)] ?? 0) } } : {}),
        ...(run.score > (p.songs[key] ?? 0) ? { songs: { ...p.songs, [key]: run.score } } : {}),
      }),
    });
  };
  useScene('sword', <SwordScene run={run} blades={blades} session={session} onOver={over} clock={clock} />, [run]);
  useTick(15);
  const t = clock.t;
  const first = run.fruits[0]?.t ?? 0;
  const bomb = run.fruits.some((f) => f.kind === 'bomba' && f.state === 'on');
  const cue = bomb ? '¡Bomba! No la cortes' : '';
  return (
    <>
      <div className="sword-top">
        <div className="score"><b>{run.score.toLocaleString('es')}</b><span>{stage.name}</span></div>
        <div className="cuts">{run.cuts} frutas<Bar v={Math.min(1, t / run.duration)} /></div>
        <div className={`mult x${run.multiplier}`}><b>×{run.multiplier}</b><span>Combo {run.combo}</span>
          <i className="lives" aria-label={`${run.lives} vidas`}>{Array.from({ length: LIVES }, (_, k) => <i key={k} className={k < run.lives ? 'on' : ''} />)}</i></div>
      </div>
      {t < first &&<div className="big"><h2>{Math.max(1, Math.ceil(first - t))}</h2><p>{spec.style === 'dual' ? 'Una espada en cada mano' : spec.style === 'two' ? 'Junta las manos en la empuñadura' : 'La espada va en tu mano buena'}. Solo cortan los tajos rápidos</p></div>}
      {cue && <div className="cue">{cue}</div>}
      <Fit session={session} />
    </>
  );
}
