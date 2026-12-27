import { useStore } from '../../engine/store';
import { save } from '../../fitness/db';
import { goalProgress, levelOf, streak } from '../../fitness/progress';
import { app, go, MODE_NAMES } from '../app';
import { usingWebcam } from '../connection';
import { useMenuScene } from '../MenuScene';
import { Btn, useMenu } from '../nav';
import { MODE_ART, MODE_TEXT } from '../modeArt';

const MODES = (['boxing', 'rhythm', 'gym', 'adventure', 'sword'] as const).map((id) => ({ id, text: MODE_TEXT[id] }));
const ART = MODE_ART;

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
        <Btn className="me" hint="Tu personaje, tus logros, tu progreso y los ajustes" onClick={() => go({ id: 'profile' })}>Tu perfil</Btn>
        <Btn hint="Imagen, música, efectos, voz y sensibilidad de los golpes" onClick={() => go({ id: 'settings', back: 'home' })}>Ajustes</Btn>
        <Btn hint="Aprende cada golpe y movimiento paso a paso" onClick={() => go({ id: 'tutorial' })}>Tutorial</Btn>
        <Btn hint="Conecta el móvil o cambia de cámara" onClick={() => go({ id: 'pair' })}>Conexión</Btn>
      </nav>
    </main>
  );
}
