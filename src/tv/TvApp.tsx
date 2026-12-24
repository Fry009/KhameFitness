import { Canvas } from '@react-three/fiber';
import { Component, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { audio } from '../audio/audio';
import { input } from '../engine/input';
import { startKeyboard } from '../engine/keyboard';
import { AdaptiveQuality, useShadows } from '../engine/scene';
import { useStore } from '../engine/store';
import { loadSave, save } from '../fitness/db';
import { app, go, MODE_NAMES, type Screen } from './app';
import { announceScreen, useConnection } from './connection';
import { Play } from './Play';
import { AvatarScreen, ProgressScreen, SettingsScreen } from './screens/Profile';
import { Home } from './screens/Home';
import { AdventureMenu, BoxingMenu, GymMenu, RhythmMenu } from './screens/Modes';
import { Pair } from './screens/Pair';
import { Results } from './screens/Results';
import { Tutorial } from './screens/Tutorial';
import { pops, stage } from './stage';
import './tv.css';

const TITLES: Record<Screen['id'], string> = {
  pair: 'Conexión', tutorial: 'Tutorial', home: 'Menú principal', boxing: MODE_NAMES.boxing, rhythm: MODE_NAMES.rhythm, gym: MODE_NAMES.gym,
  adventure: MODE_NAMES.adventure, avatar: 'Tu personaje', progress: 'Tu progreso', settings: 'Ajustes', play: 'Jugando', results: 'Resultados',
};

class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    return this.state.failed
      ? <div className="fatal"><h1>Este televisor no puede dibujar el 3D</h1><p>Hace falta un navegador con WebGL 2. Prueba con la app de Android TV o un dispositivo como Chromecast con Google TV.</p></div>
      : this.props.children;
  }
}

function Stage() {
  const { node } = useStore(stage, (s) => s);
  const shadows = useShadows();
  return (
    <Canvas className="stage" flat shadows={shadows ? 'percentage' : false} camera={{ fov: 50, near: 0.08, far: 340, position: [0, 1.5, 4] }}
      gl={{ antialias: true, powerPreference: 'high-performance', stencil: false }}>
      <AdaptiveQuality />
      <Suspense fallback={null}>{node}</Suspense>
    </Canvas>
  );
}

function Pops() {
  const { list } = useStore(pops, (s) => s);
  return <div className="pops" aria-live="polite">{list.map((p) => <span key={p.id} className={`pop ${p.tone}`}>{p.text}</span>)}</div>;
}

function Current({ screen }: { screen: Screen }) {
  switch (screen.id) {
    case 'pair': return <Pair />;
    case 'tutorial': return <Tutorial />;
    case 'home': return <Home />;
    case 'boxing': return <BoxingMenu />;
    case 'rhythm': return <RhythmMenu />;
    case 'gym': return <GymMenu />;
    case 'adventure': return <AdventureMenu />;
    case 'avatar': return <AvatarScreen />;
    case 'progress': return <ProgressScreen />;
    case 'settings': return <SettingsScreen />;
    case 'play': return <Play key={screen.key} spec={screen.spec} />;
    case 'results': return <Results s={screen} />;
  }
}

export default function TvApp() {
  const screen = useStore(app, (s) => s.screen);
  const phone = useStore(app, (s) => s.phone);
  const { ready, persistent } = useStore(save, (s) => s);
  const settings = useStore(save, (s) => s.profile.settings);
  const was = useRef(false);
  useConnection();
  useEffect(() => {
    // Botón Atrás de la app de Android: en el inicio devuelve false y la app se cierra.
    Object.assign(window, {
      khameBack: () => {
        const { id } = app.get().screen;
        if ((id === 'home' || id === 'pair') && !document.querySelector('[data-modal]')) return false;
        input.nav('back');
        return true;
      },
    });
  }, []);
  useEffect(() => {
    void loadSave();
    const unlock = () => audio.unlock();
    addEventListener('pointerdown', unlock);
    addEventListener('keydown', unlock);
    const stop = startKeyboard();
    return () => {
      removeEventListener('pointerdown', unlock);
      removeEventListener('keydown', unlock);
      stop();
    };
  }, []);
  useEffect(() => audio.setVolumes(settings.music, settings.sfx), [settings.music, settings.sfx]);
  useEffect(() => {
    if (phone && !was.current && screen.id === 'pair') go({ id: 'tutorial' });
    was.current = phone;
  }, [phone, screen.id]);
  useEffect(() => announceScreen(TITLES[screen.id]), [screen.id, phone]);

  if (!ready) return <div className="boot">KhameBox Fitness</div>;
  return (
    <Guard>
      <Stage />
      <Current screen={screen} />
      <Pops />
      {!persistent && screen.id === 'home' && <p className="warnbar">Este navegador no permite guardar datos: tu progreso se perderá al cerrar.</p>}
    </Guard>
  );
}
