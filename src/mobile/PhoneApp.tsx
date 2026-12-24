import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useStore } from '../engine/store';
import { native, nativeDevices, shareTv, type NativeDevices } from '../net/native';
import type { CatalogMode, NavAction, WireMessage } from '../net/protocol';
import { Link, type LinkStatus } from '../net/socket';
import { BodyAnimator } from '../pose/simulator';
import type { Move, PoseFrame } from '../pose/types';
import { CAL_TEXT, Silhouette } from '../ui/framing';
import { Chooser } from './Chooser';
import { loadDetector } from './detector';
import { Tracker, type TrackerState } from './tracker';
import { wideZoom, type Facing } from './wide';
import './phone.css';

const params = new URLSearchParams(location.search);
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
const MOVE_TEXT = { jab: 'Jab', cross: 'Directo', hook: 'Gancho', uppercut: 'Uppercut' };
const describe = (m: Move) => {
  if (m.k === 'punch') return `${MOVE_TEXT[m.type]} ${m.hand === 'L' ? 'izquierdo' : 'derecho'} · ${m.speed.toFixed(1)} m/s`;
  if (m.k === 'kick') return `Patada ${m.type === 'round' ? 'circular' : 'frontal'} ${m.side === 'L' ? 'izquierda' : 'derecha'}`;
  if (m.k === 'dodge') return m.dir < 0 ? 'Esquiva a la izquierda' : 'Esquiva a la derecha';
  if (m.k === 'knee') return `Rodilla ${m.side === 'L' ? 'izquierda' : 'derecha'}`;
  return { squat: 'Sentadilla', armsUp: 'Brazos arriba', jack: 'Salto de payaso', wave: '¡Onda Khame!', form: 'Corrige la técnica', step: 'Paso' }[m.k];
};

const LENS_KEY = 'kb-lente';
const savedLens = (): Facing => {
  const v = localStorage.getItem(LENS_KEY);
  return v === 'environment' || v === 'wide' ? v : 'user';
};

const CAMERA_HELP: Partial<Record<TrackerState['camera'], string>> = {
  denied: 'No hay permiso para usar la cámara. Actívalo en los ajustes de la app o del navegador y vuelve a intentarlo.',
  missing: 'No se encuentra ninguna cámara en este dispositivo.',
  insecure: 'El navegador solo permite la cámara con conexión segura. Abre la dirección que empieza por https:// o usa la app de Android.',
  failed: 'No se pudo abrir la cámara. Cierra otras apps que la estén usando e inténtalo de nuevo. Si tampoco va la cámara del móvil, reinícialo.',
  offline: 'Se cortó la conexión antes de cargar el detector. Comprueba el cable o la WiFi y reinténtalo.',
};

function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const ask = () => document.visibilityState === 'visible' && navigator.wakeLock.request('screen').then((l) => (lock = l), () => {});
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, [on]);
}

export default function PhoneApp() {
  const [target, setTarget] = useState<string | null>(() => params.get('sala')?.toUpperCase() ?? null);
  if (native) return <NativeConnect />;
  if (!target) return <CodeEntry onCode={setTarget} />;
  return <Controller room={target} onLeave={() => setTarget(null)} />;
}

function Frame({ children, status }: { children: ReactNode; status?: ReactNode }) {
  return (
    <main className="ph">
      <header className="ph-top">
        <strong className="ph-brand">KhameBox</strong>
        {status}
      </header>
      {children}
    </main>
  );
}

function CodeEntry({ onCode }: { onCode: (c: string) => void }) {
  const [code, setCode] = useState('');
  return (
    <Frame>
      <form className="ph-card" onSubmit={(e) => { e.preventDefault(); if (code.length === 5) onCode(code); }}>
        <h1>Conecta con la TV</h1>
        <p>Escanea el código QR de la televisión o escribe las cinco letras que aparecen debajo.</p>
        <label htmlFor="code">Código de la TV</label>
        <input id="code" autoCapitalize="characters" autoComplete="off" maxLength={5} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
        <button className="ph-main" disabled={code.length !== 5}>Conectar</button>
        <AllInOne />
      </form>
    </Frame>
  );
}

/** App de Android: encuentra la TV sola por WiFi y ofrece Bluetooth si no hay red. */
const isTablet = Math.min(screen.width, screen.height) >= 600;
/** Todo en uno: la tablet captura con la cámara selfie y muestra el juego. */
const AllInOne = () => (isTablet ? <button className="ph-main" onClick={() => { native?.playHere(); location.assign('/?todo=1'); }}>Jugar en esta tablet</button> : null);

function NativeConnect() {
  const [list, setList] = useState<NativeDevices>(nativeDevices);
  const [on, setOn] = useState(false);
  const [showBt, setShowBt] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [noWifi, setNoWifi] = useState(false);
  const tried = useRef(false);
  useEffect(() => {
    if (on) return;
    const id = window.setInterval(() => setList(nativeDevices()), 700);
    return () => clearInterval(id);
  }, [on]);
  const wifi = (host: string, port: number) => {
    native!.connectWifi(host, port);
    setOn(true);
  };
  useEffect(() => {
    if (tried.current) return;
    if (list.scanned) {
      tried.current = true;
      wifi(list.scanned.host, list.scanned.port);
    }
  }, [list]);
  if (on) return <Controller room="LOCAL" share={url} onLeave={() => { setOn(false); setUrl(null); }} />;
  const share = () => {
    const at = shareTv();
    setNoWifi(!at);
    if (!at) return;
    setUrl(at);
    setOn(true);
  };
  return (
    <Frame>
      <section className="ph-card">
        <AllInOne />
        {native?.shareTv && (
          <>
            <h1>Juega en cualquier tele</h1>
            <p>Sin instalar nada en ella: el juego sale de este móvil por la WiFi.</p>
            <button className="ph-main" onClick={share}>Jugar en la tele</button>
            {noWifi && <p role="alert"><b>Conecta el móvil a la misma WiFi que la tele y vuelve a pulsar.</b></p>}
          </>
        )}
        <h1>Elige tu pantalla</h1>
        <p>Abre KhameBox en la TV o en el PC, con el móvil en la misma red WiFi o conectado por cable al PC.</p>
        <div className="ph-list">
          {list.wifi.map((d) => <button key={d.host + d.port} className="ph-main" onClick={() => wifi(d.host, d.port)}>{d.name}<small>{d.host === '127.0.0.1' ? 'Cable USB' : 'WiFi'}</small></button>)}
          {!list.wifi.length && <p className="ph-wait">Buscando pantallas…</p>}
        </div>
        {!showBt && <button className="ph-plain" onClick={() => { native!.enableBluetooth(); setShowBt(true); }}>No tengo WiFi: usar Bluetooth</button>}
        {showBt && (
          <div className="ph-list">
            <p>Empareja antes el móvil con la TV o el PC en los ajustes de Bluetooth. Después elígela aquí:</p>
            {list.bluetooth.map((d) => <button key={d.address} className="ph-main" onClick={() => { native!.connectBluetooth(d.address); setOn(true); }}>{d.name}<small>Bluetooth</small></button>)}
            {!list.bluetooth.length && <p className="ph-wait">No hay dispositivos emparejados.</p>}
          </div>
        )}
        <a className="ph-plain" href="https://khamefitness.khamesoul.workers.dev/privacidad">Privacidad y licencias</a>
      </section>
    </Frame>
  );
}

const LG_TEXT: Record<string, string> = {
  searching: 'Buscando la tele…', accept: 'Acepta en la tele con su mando.', done: 'Abriendo el juego en la tele…',
  none: 'No encuentro ninguna tele LG encendida. Escribe la dirección en su navegador.', denied: 'La tele no dio permiso. Vuelve a intentarlo y acepta.',
  error: 'La tele no ha respondido. Escribe la dirección en su navegador.',
};
/** Pasos para abrir el juego en la tele, mientras no se ha conectado. */
function ShareCard({ url, onLeave }: { url: string; onLeave: () => void }) {
  const [lg, setLg] = useState('idle');
  useEffect(() => {
    const id = window.setInterval(() => setLg(native?.lgState?.() ?? 'idle'), 500);
    return () => clearInterval(id);
  }, []);
  const busy = lg === 'searching' || lg === 'accept';
  return (
    <section className="ph-card">
      <h1>Abre esto en la tele</h1>
      <ol className="ph-steps"><li>Enciende la tele, en la misma WiFi que el móvil.</li><li>Abre su navegador de internet.</li><li>Escribe esta dirección:</li></ol>
      <p className="ph-url">{url}</p>
      {native?.openLg && <button className="ph-main" disabled={busy} onClick={() => native!.openLg!()}>Tengo una tele LG: ábrelo solo</button>}
      {LG_TEXT[lg] && <p role="status">{LG_TEXT[lg]}</p>}
      <p>En cuanto se abra, aquí saldrá el menú para elegir juego. Deja la app abierta mientras juegas.</p>
      <button className="ph-plain" onClick={onLeave}>Volver</button>
    </section>
  );
}

function Controller({ room, share, onLeave }: { room: string; share?: string | null; onLeave: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [link, setLink] = useState<LinkStatus>('connecting');
  const [peer, setPeer] = useState(false);
  const [latency, setLatency] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [modes, setModes] = useState<CatalogMode[]>([]);
  const [choosing, setChoosing] = useState(true);
  /** Opciones tocadas en cada modo: se conservan entre partidas. */
  const [opts, setOpts] = useState<Record<string, Record<string, string>>>({});
  const [picked, setPicked] = useState('');
  const tracker = useMemo(() => new Tracker(() => video.current), []);
  const { camera, facing, cal, lastMove } = useStore(tracker.state, (s) => s);
  useWakeLock(camera === 'on');
  const [zoom, setZoom] = useState<number | null>(null);
  // En el navegador las lentes solo se conocen después de dar permiso.
  useEffect(() => void wideZoom().then(setZoom), [camera]);
  useEffect(() => {
    const lens = savedLens();
    void wideZoom().then((z) => {
      if (tracker.state.get().camera === 'off' && (lens !== 'wide' || z)) tracker.state.set({ facing: lens });
    });
  }, [tracker]);
  const pick = (lens: Facing) => {
    localStorage.setItem(LENS_KEY, lens);
    void tracker.start(lens);
  };
  const wideName = zoom ? `${zoom.toFixed(1).replace('.', ',')}×` : '';

  useEffect(() => {
    let rtt = 0;
    let unanswered = 0;
    let online = false;
    // Se descarga mientras hay conexión, sin esperar a que se pulse el botón.
    if (!params.has('sim')) loadDetector('GPU').catch(() => {});
    const l = new Link({
      hello: () => ({ role: 'phone', room }),
      onStatus: (s) => {
        setLink(s);
        unanswered = 0;
        if (s !== 'open') setPeer(false);
      },
      onMessage: (m: WireMessage) => {
        unanswered = 0;
        if (m.t === 'joined') {
          online = m.peer;
          setPeer(m.peer);
          tracker.announce();
        } else if (m.t === 'peer') {
          online = m.on;
          setPeer(m.on);
        }
        else if (m.t === 'pong') {
          rtt = performance.now() - m.at;
          setLatency(Math.round(rtt / 2));
        } else if (m.t === 'screen') {
          setTitle(m.title);
          // Al acabar la partida se vuelve a ofrecer el menú.
          if (m.title === 'Resultados') setChoosing(true);
        } else if (m.t === 'catalog') setModes(m.modes);
        tracker.onMessage(m);
      },
    });
    tracker.link = l;
    const ping = window.setInterval(() => {
      if (online && ++unanswered > 4) return l.reconnect();
      l.send({ t: 'ping', at: performance.now(), rtt });
    }, 1000);
    if (params.has('sim')) {
      const anim = new BodyAnimator();
      Object.assign(window, { __sim: anim, __tracker: tracker });
      tracker.simulate(anim, Number(params.get('aspecto')) || 0.75);
    }
    return () => {
      clearInterval(ping);
      l.stop();
      tracker.stop();
    };
  }, [room, tracker]);

  const nav = (a: NavAction) => {
    navigator.vibrate?.(12);
    tracker.link?.send({ t: 'nav', a });
  };

  const state = link === 'open' ? (peer ? 'ok' : 'wait') : 'off';
  const label = state === 'ok' ? `Conectado${latency === null ? '' : ` · ${latency} ms`}` : state === 'wait' ? 'Esperando a la TV' : 'Reconectando…';
  const status = <span className={`ph-link ${state}`} role="status">{label}</span>;

  if (link === 'no-room' || link === 'replaced') {
    return (
      <Frame>
        <section className="ph-card">
          <h1>{link === 'no-room' ? 'Esa TV no está disponible' : 'Otro móvil tiene el control'}</h1>
          <p>{link === 'no-room' ? 'El código ha caducado o no es correcto. Mira el que aparece ahora en la televisión.' : 'Solo puede haber un móvil conectado a la vez.'}</p>
          <button className="ph-main" onClick={onLeave}>Volver a conectar</button>
        </section>
      </Frame>
    );
  }
  if (share && !peer && !modes.length) return <Frame status={status}><ShareCard url={share} onLeave={onLeave} /></Frame>;
  const playing = title === 'Jugando';
  const menu = choosing && peer && modes.length > 0 && !playing;
  const choose = (mode: string, item: string, name: string) => {
    tracker.link?.send({ t: 'choose', mode, item, opts: opts[mode] });
    setPicked(name);
    setChoosing(false);
    // El toque vale como permiso: la cámara se abre sola con la lente de la última vez.
    if (camera !== 'on' && camera !== 'starting') void tracker.start();
  };
  // El navegador no repite una importación fallida: hay que recargar la página. La app lleva los archivos dentro.
  const retry = () => (native ? void tracker.start() : location.assign(`/movil?sala=${room}`));
  const help = CAMERA_HELP[camera];
  return (
    <Frame status={status}>
      {menu && <Chooser modes={modes} opts={opts} onOption={(mode, id, v) => setOpts({ ...opts, [mode]: { ...opts[mode], [id]: v } })} onPick={choose} onClose={() => setChoosing(false)} />}
      <section hidden={menu} className={`ph-view ${camera === 'on' ? 'live' : ''}`}>
        <video ref={video} playsInline muted className={facing === 'user' ? 'mirror' : ''} />
        <Skeleton tracker={tracker} mirror={facing === 'user'} />
        {camera === 'on' && !cal.done && <Silhouette className="ph-sil" />}
        {camera === 'on' && (
          <div className={`ph-note ${cal.done ? 'done' : ''}`} role="status">
            {cal.done ? (lastMove ? describe(lastMove) : 'Calibrado. ¡A jugar!') : CAL_TEXT[cal.status].title}
            {!cal.done && cal.progress > 0 && <i style={{ width: `${cal.progress * 100}%` }} />}
          </div>
        )}
        {camera !== 'on' && (
          <div className="ph-start">
            <h1>{camera === 'starting' ? 'Preparando la cámara…' : 'Apoya el móvil bajo la TV'}</h1>
            <p>{help ?? 'Vale en vertical o en horizontal. La imagen se analiza aquí mismo y nunca sale del móvil: a la TV solo llegan los movimientos.'}</p>
            {camera === 'offline'
              ? <button className="ph-main" disabled={link !== 'open'} onClick={retry}>{link === 'open' ? 'Reintentar' : 'Esperando conexión…'}</button>
              : camera !== 'starting' && (
                <>
                  <button className="ph-main" onClick={() => tracker.start()}>Activar cámara</button>
                  {zoom && (facing === 'wide'
                    ? <button onClick={() => pick('user')}>Usar la cámara frontal</button>
                    : <button onClick={() => pick('wide')}>Usar gran angular {wideName}</button>)}
                  {zoom && <p className="ph-tip">Con el gran angular cabes entero desde más cerca. Pon el móvil con la cámara de atrás mirando hacia ti y sigue el encuadre en la TV.</p>}
                </>
              )}
          </div>
        )}
      </section>
      <section hidden={menu} className="ph-pad">
        {!playing && modes.length > 0 && peer && <button className="ph-main" onClick={() => setChoosing(true)}>{picked ? 'Elegir otro juego' : 'Elegir juego'}</button>}
        {native && state !== 'ok' && <button onClick={onLeave}>Elegir otra TV</button>}
        {title && <p className="ph-title">En la TV: {title}</p>}
        <div className="ph-remote">
          <button className="up" aria-label="Arriba" onClick={() => nav('up')} />
          <button className="left" aria-label="Izquierda" onClick={() => nav('left')} />
          <button className="ok" onClick={() => nav('ok')}>OK</button>
          <button className="right" aria-label="Derecha" onClick={() => nav('right')} />
          <button className="down" aria-label="Abajo" onClick={() => nav('down')} />
        </div>
        <div className="ph-row">
          <button onClick={() => nav('back')}>Volver</button>
          <button onClick={() => nav('pause')}>Pausa</button>
        </div>
        <div className="ph-row small">
          <button disabled={camera !== 'on'} onClick={() => tracker.recalibrate()}>Recalibrar</button>
          {(['user', 'environment', ...(zoom ? ['wide' as const] : [])] as const).map((lens) => (
            <button key={lens} disabled={camera === 'starting'} aria-pressed={facing === lens} onClick={() => pick(lens)}>
              {lens === 'user' ? 'Frontal' : lens === 'environment' ? 'Trasera' : wideName}
            </button>
          ))}
        </div>
      </section>
    </Frame>
  );
}

/** Esqueleto sobre la vista previa, dibujado con la misma escala que `object-fit: cover`. */
function Skeleton({ tracker, mirror }: { tracker: Tracker; mirror: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    let last: PoseFrame | null = null;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const f = tracker.frame;
      const canvas = ref.current!;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (f === last && canvas.width === w && canvas.height === h) return;
      last = f;
      canvas.width = w;
      canvas.height = h;
      if (!f) return;
      const c = canvas.getContext('2d')!;
      const s = Math.max(w / f.aspect, h);
      const x = (i: number) => {
        const v = w / 2 + (f.image[i * 4] - 0.5) * s * f.aspect;
        return mirror ? w - v : v;
      };
      const y = (i: number) => h / 2 + (f.image[i * 4 + 1] - 0.5) * s;
      const sure = (i: number) => f.image[i * 4 + 3] > 0.5;
      c.lineWidth = Math.max(3, h / 110);
      c.lineCap = 'round';
      for (const [a, b] of BONES) {
        if (!sure(a) || !sure(b)) continue;
        // Izquierda en rojo y derecha en azul, como los objetivos del juego.
        c.strokeStyle = a % 2 && b % 2 ? '#ff5a5f' : a % 2 || b % 2 ? '#fffaf0' : '#4f9bff';
        c.beginPath();
        c.moveTo(x(a), y(a));
        c.lineTo(x(b), y(b));
        c.stroke();
      }
      c.fillStyle = '#ffc531';
      for (const i of [0, 15, 16]) if (sure(i)) c.fillRect(x(i) - 6, y(i) - 6, 12, 12);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [tracker, mirror]);
  return <canvas ref={ref} aria-hidden="true" />;
}
