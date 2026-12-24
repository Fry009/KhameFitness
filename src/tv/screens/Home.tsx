import { useStore } from '../../engine/store';
import { save } from '../../fitness/db';
import { goalProgress, levelOf, streak } from '../../fitness/progress';
import { app, go, MODE_NAMES } from '../app';
import { usingWebcam } from '../connection';
import { useMenuScene } from '../MenuScene';
import { Btn, useMenu } from '../nav';

const MODES = [
  { id: 'boxing', text: 'Nueve rivales, tres cinturones' },
  { id: 'rhythm', text: 'Pega al compás de la música' },
  { id: 'gym', text: 'Rutinas de 5 a 30 minutos' },
  { id: 'adventure', text: 'Corre por seis mundos' },
] as const;

/** Dibujo de cada modo, del mismo trazo grueso que el resto. */
const ART: Record<(typeof MODES)[number]['id'], string> = {
  boxing: 'M30 78V60C16 54 12 40 17 28 22 14 36 8 50 10c18 2 28 14 28 30 0 8-2 14-6 19v19zM30 86h42v10H30zM17 44c10-6 22-4 28 6',
  rhythm: 'M38 74V20l44-10v52M38 74a13 11 0 1 1-26 0 13 11 0 1 1 26 0M82 62a13 11 0 1 1-26 0 13 11 0 1 1 26 0M38 36l44-10',
  gym: 'M32 50h36M20 28h12v44H20zM68 28h12v44H68zM10 38h10v24H10zM80 38h10v24H80z',
  adventure: 'M24 94V12M24 14c18-10 32 10 56 0v38c-24 10-38-10-56 0',
};

export function TopBar({ title }: { title?: string }) {
  const { profile } = useStore(save, (s) => s);
  const { phone, latency, cal, tracking } = useStore(app, (s) => s);
  const lv = levelOf(profile.xp);
  return (
    <header className="topbar">
      {title ? <h1>{title}</h1> : <h1 className="logo">KhameBox <em>Fitness</em></h1>}
      <div className="stats">
        <span className="lv">Nivel {lv.level}<i><b style={{ width: `${lv.progress * 100}%` }} /></i></span>
        <span className="coins">{profile.coins}</span>
        <span className={`linkdot ${phone ? (tracking ? 'ok' : 'wait') : 'off'}`}>
          {phone ? (tracking ? usingWebcam() ? 'Cámara lista' : `Cámara · ${latency} ms` : cal?.done ? 'No te veo' : 'Sin calibrar') : 'Teclado'}
        </span>
      </div>
    </header>
  );
}

export function Home() {
  const { profile, history } = useStore(save, (s) => s);
  useMenuScene();
  useMenu();
  const days = streak(history);
  return (
    <main className="screen home">
      <TopBar />
      <nav className="modes">
        {MODES.map((m, i) => (
          <button key={m.id} type="button" data-nav={i ? '' : 'first'} className={`mode ${m.id}`} onClick={() => go({ id: m.id })}>
            <svg viewBox="0 0 100 104" aria-hidden="true"><path d={ART[m.id]} /></svg>
            <strong>{MODE_NAMES[m.id]}</strong><span>{m.text}</span>
          </button>
        ))}
      </nav>
      <aside className="goals">
        <h2>{days > 1 ? `${days} días seguidos` : 'Objetivos'}</h2>
        {goalProgress(profile, history).map((g) => (
          <div key={g.id} className={g.value >= g.goal ? 'goal met' : 'goal'}>
            <span>{g.label}</span><b>{g.value}<small> / {g.goal}</small></b>
            <i><u style={{ width: `${Math.min(100, (g.value / g.goal) * 100)}%` }} /></i>
          </div>
        ))}
      </aside>
      <nav className="row">
        <Btn onClick={() => go({ id: 'avatar' })}>Personaje</Btn>
        <Btn onClick={() => go({ id: 'progress' })}>Progreso</Btn>
        <Btn onClick={() => go({ id: 'tutorial' })}>Tutorial</Btn>
        <Btn onClick={() => go({ id: 'settings' })}>Ajustes</Btn>
        <Btn onClick={() => go({ id: 'pair' })}>Conexión</Btn>
      </nav>
    </main>
  );
}
