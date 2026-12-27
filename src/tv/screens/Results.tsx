import { useEffect } from 'react';
import { audio } from '../../audio/audio';
import { useStore } from '../../engine/store';
import { save, unlocks } from '../../fitness/db';
import type { Achievement } from '../../fitness/progress';
import { totalPunches } from '../../fitness/types';
import { app, go, start, type Screen } from '../app';
import { useMenuScene } from '../MenuScene';
import { Btn, useMenu } from '../nav';

const CUP = 'M7 3h10v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 14.9V18h3v3H8v-3h3v-3.1A5 5 0 0 1 8.3 12H8a4 4 0 0 1-4-4V5h3V3zM6 7v1a2 2 0 0 0 2 2V7H6zm12 0h-2v3a2 2 0 0 0 2-2V7z';

function Medal({ a, i = 0 }: { a: Achievement; i?: number }) {
  return (
    <div className="medal" style={{ animationDelay: `${0.25 + i * 0.18}s` }}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={CUP} /></svg>
      <div><small>Logro conseguido</small><strong>{a.name}</strong><span>{a.text} · +20 monedas</span></div>
    </div>
  );
}

/** Aviso de logro ganado fuera de los resultados (por ejemplo, entre combates del torneo). */
export function AchievementToast() {
  const { list } = useStore(unlocks, (s) => s);
  const screen = useStore(app, (s) => s.screen.id);
  const first = list[0];
  useEffect(() => {
    if (!first) return;
    audio.fx('win', 0.5);
    const t = window.setTimeout(() => unlocks.set({ list: unlocks.get().list.slice(1) }), 3600);
    return () => clearTimeout(t);
  }, [first]);
  if (!first || screen === 'results') return null;
  return <div className="toast" role="status" key={first.id}><Medal a={first} /></div>;
}

export function Results({ s }: { s: Extract<Screen, { id: 'results' }> }) {
  const { record: r, rewards, spec } = s;
  const cooldown = useStore(save, (x) => x.profile.settings.cooldown) && spec.mode !== 'gym';
  useMenuScene();
  const back = () => go({ id: spec.mode });
  useMenu(back);
  useEffect(() => {
    if (!rewards.achievements.length) return;
    const t = window.setTimeout(() => audio.fx('win', 0.6), 300);
    return () => clearTimeout(t);
  }, [rewards]);
  const facts: [string, string | number][] = [
    ['Tiempo activo', `${Math.floor(r.activeSeconds / 60)}:${String(Math.floor(r.activeSeconds % 60)).padStart(2, '0')}`],
    ['Kcal estimadas', Math.round(r.calories)], ['Golpes', totalPunches(r)],
    ...(r.squats ? [['Sentadillas', r.squats] as [string, number]] : []), ...(r.dodges ? [['Esquivas', r.dodges] as [string, number]] : []),
    ...(r.steps ? [['Pasos', r.steps] as [string, number]] : []), ...s.lines,
  ];
  return (
    <main className="screen results">
      <header><h1>{s.headline}</h1><p className="lead">{r.title} · {r.score.toLocaleString('es')} puntos</p></header>
      <section className="panel wide">
        <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <p className="earn">+{r.xp} XP · +{r.coins} monedas</p>
        <ul className="news">
          {rewards.levelUp && <li>¡Subes al nivel {rewards.levelUp}!</li>}
          {rewards.goalsMet.map((g) => <li key={g}>Objetivo cumplido: {g.toLowerCase()}</li>)}
          {rewards.records.map((g) => <li key={g}>Récord: {g.toLowerCase()}</li>)}
        </ul>
        {!!rewards.achievements.length && <div className="medals">{rewards.achievements.map((a, i) => <Medal key={a.id} a={a} i={i} />)}</div>}
      </section>
      <nav className="row">
        <Btn first className="main" hint="Vuelve al menú de este modo" onClick={back}>Continuar</Btn>
        <Btn hint="Juega otra vez lo mismo" onClick={() => start(spec)}>Repetir</Btn>
        {cooldown && <Btn hint="Estiramientos suaves para terminar" onClick={() => start({ mode: 'gym', kind: 'cooldown' })}>Vuelta a la calma</Btn>}
      </nav>
    </main>
  );
}
