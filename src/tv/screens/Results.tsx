import { useStore } from '../../engine/store';
import { save } from '../../fitness/db';
import { totalPunches } from '../../fitness/types';
import { go, start, type Screen } from '../app';
import { useMenuScene } from '../MenuScene';
import { Btn, useMenu } from '../nav';

export function Results({ s }: { s: Extract<Screen, { id: 'results' }> }) {
  const { record: r, rewards, spec } = s;
  const cooldown = useStore(save, (x) => x.profile.settings.cooldown) && spec.mode !== 'gym';
  useMenuScene();
  const back = () => go({ id: spec.mode });
  useMenu(back);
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
          {rewards.achievements.map((a) => <li key={a.id}>Logro: {a.name}</li>)}
        </ul>
      </section>
      <nav className="row">
        <Btn first className="main" onClick={back}>Continuar</Btn>
        <Btn onClick={() => start(spec)}>Repetir</Btn>
        {cooldown && <Btn onClick={() => start({ mode: 'gym', kind: 'cooldown' })}>Vuelta a la calma</Btn>}
      </nav>
    </main>
  );
}
