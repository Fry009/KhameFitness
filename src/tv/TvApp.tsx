import { Canvas } from '@react-three/fiber';
import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { audio } from '../audio/audio';
import { input } from '../engine/input';
import { castPort, castTune, startCast } from '../cast/caster';
import { startKeyboard } from '../engine/keyboard';
import { AdaptiveQuality, CastPace, cinema, resolution, useShadows } from '../engine/scene';
import { useStore } from '../engine/store';
import { loadSave, save } from '../fitness/db';
import '../engine/shading';
import { app, go, MODE_NAMES, type Screen } from './app';
import { announceScreen, useConnection } from './connection';
import { Play } from './Play';
import { AvatarScreen, ProfileScreen, ProgressScreen, SettingsScreen } from './screens/Profile';
import { Home } from './screens/Home';
import { AdventureMenu, BoxingMenu, GymMenu, RhythmMenu, SwordMenu } from './screens/Modes';
import { Pair } from './screens/Pair';
import { Ready } from './screens/Ready';
import { AchievementToast, Results } from './screens/Results';
import { FocusHint } from './FocusHint';
import { Tutorial } from './screens/Tutorial';
import { pops, stage } from './stage';
import './tv.css';

const TITLES: Record<Screen['id'], string> = {
  pair: 'Conexión', tutorial: 'Tutorial', home: 'Menú principal', boxing: MODE_NAMES.boxing, rhythm: MODE_NAMES.rhythm, gym: MODE_NAMES.gym,
  adventure: MODE_NAMES.adventure, sword: MODE_NAMES.sword, profile: 'Tu perfil', avatar: 'Tu personaje', progress: 'Tu progreso', settings: 'Ajustes', ready: 'Preparados', play: 'Jugando', results: 'Resultados',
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

const Cinema = lazy(() => import('../engine/cinema'));

function Stage() {
  const { node } = useStore(stage, (s) => s);
  const dpr = useStore(resolution, (s) => s.dpr);
  const shadows = useShadows();
  const rich = useStore(cinema, (s) => s.ok);
  const alta = useStore(save, (s) => s.profile.settings.quality === 'alta');
  return (
    <Canvas className="stage" flat dpr={dpr} shadows={shadows ? 'percentage' : false} camera={{ fov: 50, near: 0.08, far: 340, position: [0, 1.5, 4] }}
      frameloop={castPort ? 'never' : 'always'} gl={{ antialias: !castPort || castTune.smooth, powerPreference: 'high-performance', stencil: false }}>
      <AdaptiveQuality />
      {!!castPort && <CastPace />}
      <Suspense fallback={null}>{node}</Suspense>
      {shadows && (rich || alta) && <Suspense fallback={null}><Cinema /></Suspense>}
    </Canvas>
  );
}

const WIPE_MS = 320;
const isPlay = (s: Screen) => s.id === 'play' || s.id === 'results';
/** Cortinilla al entrar y salir de la partida: el cambio de escena ocurre tapado. */
function useCurtain(screen: Screen) {
  const [shown, setShown] = useState(screen);
  const [wipe, setWipe] = useState<{ n: number; mode: string } | null>(null);
  const cut = screen === shown || (!isPlay(screen) && !isPlay(shown));
  useEffect(() => {
    if (cut) return setShown(screen);
    setWipe((w) => ({ n: (w?.n ?? 0) + 1, mode: screen.id === 'play' ? screen.spec.mode : 'menu' }));
    const swap = window.setTimeout(() => setShown(screen), WIPE_MS);
    return () => clearTimeout(swap);
  }, [screen]);
  return { shown: cut ? screen : shown, wipe };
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
    case 'sword': return <SwordMenu />;
    case 'profile': return <ProfileScreen />;
    case 'avatar': return <AvatarScreen />;
    case 'progress': return <ProgressScreen tab={screen.tab} />;
    case 'settings': return <SettingsScreen back={screen.back} />;
    case 'ready': return <Ready spec={screen.spec} title={screen.title} />;
    case 'play': return <Play key={screen.key} spec={screen.spec} />;
    case 'results': return <Results s={screen} />;
  }
}

export default function TvApp() {
  const screen = useStore(app, (s) => s.screen);
  const { shown, wipe } = useCurtain(screen);
  const phone = useStore(app, (s) => s.phone);
  const direct = useStore(app, (s) => s.direct);
  const { ready, persistent } = useStore(save, (s) => s);
  const settings = useStore(save, (s) => s.profile.settings);
  const was = useRef(false);
  useConnection();
  useEffect(() => (castPort && ready ? startCast() : undefined), [ready]);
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
    // El móvil puede conectar antes de saberse quién sirve la pantalla: se espera a tener las dos cosas.
    if (phone && direct === null && screen.id === 'pair') return;
    // Si la sirve el móvil, el menú está allí: esta pantalla se queda diciendo que se elija en él.
    if (phone && !was.current && screen.id === 'pair' && !direct) go({ id: 'tutorial' });
    was.current = phone;
  }, [phone, screen.id, direct]);
  useEffect(() => announceScreen(TITLES[screen.id]), [screen.id, phone]);

  if (!ready) return <div className="boot">KhameBox Fitness</div>;
  return (
    <Guard>
      <Stage />
      <Current screen={shown} />
      <Pops />
      <AchievementToast />
      <FocusHint key={shown.id} />
      {wipe && <div key={wipe.n} className={`wipe ${wipe.mode}`} aria-hidden="true"><i /><i /><i /></div>}
      {!persistent && screen.id === 'home' && <p className="warnbar">Este navegador no permite guardar datos: tu progreso se perderá al cerrar.</p>}
    </Guard>
  );
}
