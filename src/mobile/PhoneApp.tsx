import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useStore } from '../engine/store';
import { native, nativeDevices, shareTv, type NativeDevices } from '../net/native';
import type { CatalogMode, NavAction, WireMessage } from '../net/protocol';
import { Link, type LinkStatus } from '../net/socket';
import { BodyAnimator } from '../pose/simulator';
import type { Move, PoseFrame } from '../pose/types';
import { CAL_TEXT, Silhouette } from '../ui/framing';
import { Chooser } from './Chooser';
import type { QrTarget } from './qr';
import { QrScan } from './QrScan';
import { loadDetector } from './detector';
import { Tracker, type TrackerState } from './tracker';
import { frontWideZoom, wideZoom, type Facing } from './wide';
import './phone.css';

const params = new URLSearchParams(location.search);
/** Puerto HTTP del servidor del PC (Radio.PC_PORT en Android). */
const PC_PORT = 8080;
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
  return v === 'environment' || v === 'wide' || v === 'wideFront' ? v : 'user';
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

interface CastInfo { on: boolean; fps: number; lag: number }
/** El juego entero corre aquí, en miniatura, y se emite a la tele: ella solo enseña la imagen. */
function Cast({ port, on, seen, onState }: { port: string; on: boolean; seen: boolean; onState: (s: CastInfo) => void }) {
  useEffect(() => {
    const hear = (e: MessageEvent) => { if (e.origin === location.origin && e.data?.cast) onState(e.data.cast); };
    addEventListener('message', hear);
    return () => removeEventListener('message', hear);
  }, [onState]);
  return (
    <div className="ph-cast">
      <div><iframe src={`/?emite=${port}`} title="Lo que se ve en la tele" allow="autoplay" tabIndex={-1} />{on && <b>En la tele</b>}</div>
      {/* Antes de conectar ya lo dice la tarjeta de pasos: aquí sobraría. */}
      {seen && <p>El juego sale de este móvil: no cambies de app ni apagues la pantalla.</p>}
    </div>
  );
}

function Frame({ children, status, cast, menu }: { children: ReactNode; status?: ReactNode; cast?: ReactNode; menu?: boolean }) {
  return (
    <main className={`ph ${menu ? 'menu' : ''}`}>
      <header className="ph-top">
        <strong className="ph-brand">KhameBox</strong>
        {status}
      </header>
      {cast}
      {children}
    </main>
  );
}

function CodeEntry({ onCode }: { onCode: (c: string) => void }) {
  const [code, setCode] = useState('');
  const [scan, setScan] = useState(false);
  const [note, setNote] = useState('');
  const found = (t: QrTarget) => {
    setScan(false);
    if (t.kind === 'tv') return setNote('Ese código es para la app KhameBox Móvil. Instálala desde Google Play y escanéalo con ella.');
    if (t.host === location.hostname) onCode(t.room);
    else location.assign(t.url);
  };
  if (scan) return <QrScan onFound={found} onClose={() => setScan(false)} />;
  return (
    <Frame>
      <form className="ph-card" onSubmit={(e) => { e.preventDefault(); if (code.length === 5) onCode(code); }}>
        <h1>Conecta con la TV</h1>
        <p>Escanea el código QR de la televisión o escribe las cinco letras que aparecen debajo.</p>
        <label htmlFor="code">Código de la TV</label>
        <input id="code" autoCapitalize="characters" autoComplete="off" maxLength={5} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
        <button className="ph-main" disabled={code.length !== 5}>Conectar</button>
        <button type="button" className="ph-plain" onClick={() => { setNote(''); setScan(true); }}>Escanear el código QR</button>
        {note && <p role="alert"><b>{note}</b></p>}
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
  /** Se ha pedido otra pantalla: ya no se vuelve solo a la de la tele. */
  const [other, setOther] = useState(false);
  const [scan, setScan] = useState(false);
  /** Cambia al conectar con otra pantalla: así el mando empieza de cero. */
  const [gen, setGen] = useState(0);
  /** Con el QR del PC se entra en esa pantalla y no en la última abierta. */
  const [room, setRoom] = useState('LOCAL');
  /** Nombre Bluetooth que venía en el QR: el plan B si no se llega por WiFi. */
  const [bt, setBt] = useState<string>();
  /** Pantalla que falta por emparejar: en cuanto aparezca en la lista, se conecta sola. */
  const [pairing, setPairing] = useState<string | null>(null);
  const tried = useRef(false);
  useEffect(() => {
    if (on) return;
    const id = window.setInterval(() => setList(nativeDevices()), 700);
    return () => clearInterval(id);
  }, [on]);
  const wifi = (host: string, port: number, code = 'LOCAL', name?: string) => {
    native!.connectWifi(host, port);
    setRoom(code);
    setBt(name);
    setPairing(null);
    setUrl(null);
    setGen((g) => g + 1);
    setOn(true);
  };
  const bluetooth = (address: string) => {
    native!.connectBluetooth(address);
    setUrl(null);
    setRoom('LOCAL');
    setBt(undefined);
    setPairing(null);
    setGen((g) => g + 1);
    setOn(true);
  };
  /** No se llega por WiFi: se prueba por Bluetooth, y si no está emparejado se explica cómo. */
  const noReach = () => {
    if (!bt) return;
    native!.enableBluetooth();
    setPairing(bt);
    setOther(true);
    setOn(false);
    setList(nativeDevices());
  };
  useEffect(() => {
    const d = !on && pairing && list.bluetooth.find((x) => x.name === pairing);
    if (d) bluetooth(d.address);
  }, [on, pairing, list]);
  /** QR de la app de la tele (con su puerto) o de la página del PC (puerto del PC, o el que anuncie en la WiFi). */
  const scanned = (t: QrTarget) => {
    setScan(false);
    setOther(true);
    if (t.kind === 'tv') return wifi(t.host, t.port, 'LOCAL', t.bt);
    const seen = nativeDevices().wifi.find((d) => d.host === t.host);
    wifi(t.host, t.port ?? seen?.port ?? PC_PORT, t.room, t.bt);
  };
  useEffect(() => {
    if (tried.current) return;
    if (list.scanned) {
      tried.current = true;
      wifi(list.scanned.host, list.scanned.port, 'LOCAL', list.scanned.bt);
    }
  }, [list]);
  const share = () => {
    const at = shareTv();
    setNoWifi(!at);
    if (!at) return;
    setUrl(at);
    setRoom('LOCAL');
    setOn(true);
  };
  // El juego se comparte nada más abrir la app: la dirección de la tele funciona sin pulsar nada.
  useEffect(() => {
    if (on || other || isTablet || list.scanned || !native?.shareTv) return;
    share();
    const id = window.setInterval(share, 2500);
    return () => clearInterval(id);
  }, [on, other, list.scanned]);
  if (scan) return <QrScan onFound={scanned} onClose={() => setScan(false)} />;
  if (on) return <Controller key={gen} room={room} share={url} onScan={() => setScan(true)} onStuck={bt ? noReach : undefined} onLeave={() => { setOther(true); setOn(false); setUrl(null); }} />;
  return (
    <Frame>
      <section className="ph-card">
        {pairing && (
          <>
            <h1>Conecta por Bluetooth</h1>
            <p role="status">No llego a la pantalla por WiFi. Empareja este móvil con <b>«{pairing}»</b> y se conectará solo.</p>
            {native?.bluetoothSettings && <button className="ph-main" onClick={() => native!.bluetoothSettings!()}>Abrir Bluetooth</button>}
          </>
        )}
        <AllInOne />
        <button className="ph-main" onClick={() => setScan(true)}>Escanear QR</button>
        {native?.shareTv && (
          <>
            <h1>Juega en cualquier tele</h1>
            <p>Sin instalar nada en ella: el juego sale de este móvil por la WiFi.</p>
            <button className="ph-main" onClick={() => { setOther(false); share(); }}>Jugar en la tele</button>
            {noWifi && <p role="alert"><b>Conecta el móvil a la misma WiFi que la tele.</b></p>}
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
            {list.bluetooth.map((d) => <button key={d.address} className="ph-main" onClick={() => bluetooth(d.address)}>{d.name}<small>Bluetooth</small></button>)}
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
function ShareCard({ url, onLeave, onScan }: { url: string; onLeave: () => void; onScan?: () => void }) {
  const [lg, setLg] = useState('idle');
  useEffect(() => {
    const id = window.setInterval(() => setLg(native?.lgState?.() ?? 'idle'), 500);
    return () => clearInterval(id);
  }, []);
  const busy = lg === 'searching' || lg === 'accept';
  return (
    <section className="ph-card">
      {onScan && (
        <>
          <h1>¿Ves un código QR?</h1>
          <p>Abre KhameBox en el PC o en la tele y escanéalo. Este móvil será la cámara y el mando.</p>
          <button className="ph-main" onClick={onScan}>Escanear QR</button>
        </>
      )}
      <h1>Tele sin la app</h1>
      <p>Enciéndela, en la misma WiFi que el móvil.</p>
      {native?.openLg && <button className="ph-main" disabled={busy} onClick={() => native!.openLg!()}>{busy ? 'Conectando…' : 'Abrir en mi tele LG'}</button>}
      {LG_TEXT[lg] && <p role="status"><b>{LG_TEXT[lg]}</b></p>}
      <p>{native?.openLg ? 'En otra tele, abre' : 'Abre'} su navegador de internet y escribe:</p>
      <p className="ph-url">http://{url}</p>
      <p>En cuanto se abra, aquí saldrá el menú para elegir juego. Deja la app abierta mientras juegas.</p>
      <button className="ph-plain" onClick={onLeave}>Usar un PC u otra pantalla</button>
    </section>
  );
}

function Controller({ room, share, onLeave, onScan, onStuck }: { room: string; share?: string | null; onLeave: () => void; onScan?: () => void; onStuck?: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [link, setLink] = useState<LinkStatus>('connecting');
  const [peer, setPeer] = useState(false);
  const reached = useRef(false);
  if (link !== 'connecting') reached.current ||= link === 'open';
  const stuck = useRef(onStuck);
  stuck.current = onStuck;
  // Recién escaneado y sin respuesta: se prueba el otro camino.
  useEffect(() => {
    const id = window.setTimeout(() => { if (!reached.current) stuck.current?.(); }, 7000);
    return () => clearTimeout(id);
  }, []);
  const [latency, setLatency] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  /** Lo seleccionado ahora mismo en la tele. */
  const [focus, setFocus] = useState<{ label: string; hint?: string } | null>(null);
  const [tv, setTv] = useState<CastInfo & { seen: boolean }>({ on: false, fps: 0, lag: 0, seen: false });
  const onCast = useCallback((s: CastInfo) => setTv((v) => ({ ...s, seen: v.seen || s.on })), []);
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
      if (tracker.state.get().camera === 'off' && (lens === 'wideFront' ? frontWideZoom() : lens !== 'wide' || z)) tracker.state.set({ facing: lens });
    });
  }, [tracker]);
  const pick = (lens: Facing) => {
    localStorage.setItem(LENS_KEY, lens);
    void tracker.start(lens);
  };
  const wideName = zoom ? `${zoom.toFixed(1).replace('.', ',')}×` : '';
  const front = frontWideZoom();
  const frontName = front ? `${front.toFixed(1).replace('.', ',')}×` : '';
  const selfie = facing === 'user' || facing === 'wideFront';

  useEffect(() => {
    let rtt = 0;
    let unanswered = 0;
    let online = false;
    // Se descarga mientras hay conexión, sin esperar a que se pulse el botón.
    if (!params.has('sim')) loadDetector().catch(() => {});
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
          // Al acabar o dejar la partida se vuelve a ofrecer el menú.
          setTitle((prev) => {
            const inGame = (t: string | null) => t === 'Jugando' || t === 'Pausa' || t === 'No te veo';
            if (m.title === 'Resultados' || (inGame(prev) && !inGame(m.title) && m.title !== 'Preparados')) setChoosing(true);
            return m.title;
          });
        } else if (m.t === 'catalog') setModes(m.modes);
        else if (m.t === 'focus') setFocus({ label: m.label, hint: m.hint });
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

  const state = link === 'open' ? (peer && (!share || tv.on) ? 'ok' : 'wait') : 'off';
  const label = state === 'ok' ? share ? `En la tele${tv.fps ? ` · ${tv.fps} fps · ${tv.lag} ms` : ''}` : `Conectado${latency === null ? '' : ` · ${latency} ms`}` : state === 'wait' ? 'Esperando a la TV' : 'Reconectando…';
  const status = <span className={`ph-link ${state}`} role="status">{label}</span>;

  const cast = share && <Cast port={share.split(':')[1]} on={tv.on} seen={tv.seen} onState={onCast} />;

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
  if (share && !tv.seen) return <Frame status={status} cast={cast}><ShareCard url={share} onLeave={onLeave} onScan={onScan} /></Frame>;
  const paused = title === 'Pausa' || title === 'No te veo';
  const playing = title === 'Jugando' || paused;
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
    <Frame status={status} cast={cast} menu={menu}>
      {menu && <Chooser modes={modes} opts={opts} onOption={(mode, id, v) => setOpts({ ...opts, [mode]: { ...opts[mode], [id]: v } })} onPick={choose} onClose={() => setChoosing(false)} />}
      <section hidden={menu} className={`ph-view ${camera === 'on' ? 'live' : ''} ${share && playing && cal.done ? 'lean' : ''}`}>
        <video ref={video} playsInline muted className={selfie ? 'mirror' : ''} />
        <Skeleton tracker={tracker} mirror={selfie} />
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
            <p>{help ?? 'Vale en vertical o en horizontal. La imagen se analiza aquí mismo y nunca sale del móvil: a la TV solo llega el juego.'}</p>
            {camera === 'offline'
              ? <button className="ph-main" disabled={link !== 'open'} onClick={retry}>{link === 'open' ? 'Reintentar' : 'Esperando conexión…'}</button>
              : camera !== 'starting' && (
                <>
                  <button className="ph-main" onClick={() => tracker.start()}>Activar cámara</button>
                  {(zoom || front) && <p className="ph-tip">¿Poco espacio? Abajo, en «Cámara», elige {[front && `Frontal ${frontName}`, zoom && `Trasera ${wideName}`].filter(Boolean).join(' o ')}: cabes entero desde más cerca.</p>}
                </>
              )}
          </div>
        )}
      </section>
      <section hidden={menu} className="ph-pad">
        {state !== 'ok' && <p className="ph-alert" role="alert">{state === 'off' ? 'Sin conexión. Comprueba la WiFi o el cable; seguimos intentándolo.' : share ? 'La tele se ha desconectado. Vuelve a abrir la dirección en su navegador.' : 'Abre KhameBox en la TV o en el PC. El móvil se conectará solo.'}</p>}
        {native && state !== 'ok' && <button onClick={onLeave}>Elegir otra pantalla</button>}
        {paused
          ? <button className="ph-main" onClick={() => nav('back')}>Seguir</button>
          : playing
          ? <button className="ph-main" onClick={() => nav('pause')}>Pausa</button>
          : peer && (modes.length > 0
            ? <button className="ph-main" onClick={() => setChoosing(true)}>{picked ? 'Elegir otro juego' : 'Elegir juego'}</button>
            : <p className="ph-wait">Cargando los juegos de la TV…</p>)}
        {title && <p className="ph-title">En la TV: <b>{title}</b></p>}
        {!playing && focus && peer && (
          <p className="ph-focus" role="status"><span>Seleccionado</span><b>{focus.label}</b>{focus.hint && <small>{focus.hint}</small>}<em>Pulsa OK para elegirlo</em></p>
        )}
        <div className="ph-remote" role="group" aria-label="Mando">
          <button className="up" aria-label="Arriba" disabled={!peer} onClick={() => nav('up')} />
          <button className="left" aria-label="Izquierda" disabled={!peer} onClick={() => nav('left')} />
          <button className="ok" disabled={!peer} onClick={() => nav('ok')}>OK</button>
          <button className="right" aria-label="Derecha" disabled={!peer} onClick={() => nav('right')} />
          <button className="down" aria-label="Abajo" disabled={!peer} onClick={() => nav('down')} />
          <button className="back" disabled={!peer} onClick={() => nav('back')}>Volver</button>
        </div>
        <div className="ph-lens" role="group" aria-label="Cámara del móvil">
          <span>Cámara del móvil</span>
          <div className="ph-row small">
            {/* Jugando no se cambia de lente: un toque sin querer cortaría la partida. */}
            {!playing && (['user', ...(front ? ['wideFront' as const] : []), 'environment', ...(zoom ? ['wide' as const] : [])] as const).map((lens) => (
              <button key={lens} disabled={camera === 'starting'} aria-pressed={facing === lens} onClick={() => pick(lens)}>
                {lens === 'user' ? 'Frontal' : lens === 'wideFront' ? `Frontal ${frontName}` : lens === 'environment' ? 'Trasera' : `Trasera ${wideName}`}
              </button>
            ))}
            <button className="cal" disabled={camera !== 'on'} onClick={() => tracker.recalibrate()}>Recalibrar</button>
          </div>
        </div>
      </section>
    </Frame>
  );
}

/** Esqueleto sobre la vista previa, dibujado con la misma escala que `object-fit: contain`. */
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
      const s = Math.min(w / f.aspect, h);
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
