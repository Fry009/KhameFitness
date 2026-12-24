import { useEffect, useRef, useState } from 'react';
import { NAV, TV_BACK_CODES } from '../engine/keys';
import type { RtcData } from '../net/protocol';
import { Link } from '../net/socket';
import type { FromScreen } from './caster';
import { Mirror } from './mirror';
import '../tv/tv.css';

const supported = 'RTCPeerConnection' in window;

/** La tele como pantalla: recibe el juego ya dibujado por el móvil. Ella no calcula nada. */
export default function Viewer() {
  const video = useRef<HTMLVideoElement>(null);
  const hud = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  const [away, setAway] = useState(false);
  const [mute, setMute] = useState(false);

  useEffect(() => {
    if (!supported) return;
    let pc: RTCPeerConnection | null = null;
    let dc: RTCDataChannel | null = null;
    const mirror = new Mirror(hud.current!);
    const tell = (m: FromScreen) => dc?.readyState === 'open' && dc.send(JSON.stringify(m));
    const el = video.current!;
    const loud = () => {
      el.muted = false;
      el.play().then(() => setMute(false), () => {
        el.muted = true;
        setMute(true);
        void el.play().catch(() => {});
      });
    };

    const take = async (d: RtcData) => {
      if (d.sdp) {
        pc?.close();
        const p = (pc = new RTCPeerConnection());
        // Llegan en flujos distintos, pero se reproducen en un solo elemento: muchas teles no admiten dos a la vez.
        const all = new MediaStream();
        p.ontrack = ({ receiver, track }) => {
          // Aquí importa la rapidez: cada fotograma se enseña en cuanto llega.
          Object.assign(receiver, { playoutDelayHint: 0, jitterBufferTarget: 0 });
          all.addTrack(track);
          if (el.srcObject === all) return;
          el.srcObject = all;
          loud();
        };
        p.ondatachannel = (e) => {
          dc = e.channel;
          dc.onmessage = (e) => {
            const m = JSON.parse(e.data);
            if ('away' in m) setAway(m.away);
            else mirror.apply(m);
          };
        };
        p.onicecandidate = (e) => e.candidate && link.send({ t: 'rtc', d: { ice: e.candidate.toJSON() } });
        p.onconnectionstatechange = () => { if (pc === p) setLive(p.connectionState === 'connected'); };
        await p.setRemoteDescription(d.sdp);
        await p.setLocalDescription(await p.createAnswer());
        link.send({ t: 'rtc', d: { sdp: p.localDescription!.toJSON() } });
      } else if (d.ice && pc) {
        // Algunos navegadores esconden su IP tras un nombre «.local» que la tele no sabe buscar; el móvil es quien sirve la página.
        const candidate = d.ice.candidate?.replace(/[\w-]+\.local/, location.hostname);
        await pc.addIceCandidate({ ...d.ice, candidate });
      }
    };
    let queue = Promise.resolve();
    const link = new Link({
      hello: () => ({ role: 'tv', key: 'pantalla', room: '' }),
      onStatus: () => {},
      onMessage: (m) => {
        if (m.t === 'rtc') queue = queue.then(() => take(m.d)).catch((e) => console.warn(e));
        else if (m.t === 'peer' && !m.on) setLive(false);
      },
    });

    let before = { frames: 0, delay: 0, out: 0, at: performance.now() };
    const stats = window.setInterval(async () => {
      if (pc?.connectionState !== 'connected') return;
      const now = { frames: 0, delay: 0, out: 0, at: performance.now() };
      let rtt = 0;
      (await pc.getStats()).forEach((r) => {
        if (r.type === 'candidate-pair' && r.nominated) rtt = r.currentRoundTripTime ?? 0;
        if (r.kind !== 'video') return;
        now.frames = Math.max(now.frames, r.framesDecoded ?? 0);
        now.delay = Math.max(now.delay, r.jitterBufferDelay ?? 0);
        now.out = Math.max(now.out, r.jitterBufferEmittedCount ?? 0);
      });
      const n = now.out - before.out;
      const wait = n > 0 ? (now.delay - before.delay) / n : 0;
      const fps = Math.round(((now.frames - before.frames) * 1000) / (now.at - before.at));
      before = now;
      // 45 ms: lo que tardan, a ojo, en comprimir, descomprimir y pintar.
      if (fps >= 0) tell({ fps, lag: Math.round((rtt / 2 + Math.max(0, wait)) * 1000 + 45) });
    }, 2000);

    const key = (e: KeyboardEvent) => {
      const nav = NAV[e.code] ?? NAV[e.key] ?? (TV_BACK_CODES.has(e.keyCode) ? 'back' : null);
      if (el.muted) loud();
      if (!nav) return;
      e.preventDefault();
      if (!e.repeat) tell({ nav });
    };
    const click = (e: MouseEvent) => {
      if (el.muted) loud();
      const button = (e.target as Element).closest('button');
      if (button) tell({ click: mirror.idOf(button) });
    };
    addEventListener('keydown', key);
    addEventListener('click', click);
    return () => {
      clearInterval(stats);
      removeEventListener('keydown', key);
      removeEventListener('click', click);
      link.stop();
      pc?.close();
    };
  }, []);

  return (
    <>
      <video ref={video} className="stage cast-video" autoPlay playsInline />
      <div ref={hud} hidden={!live} />
      {!live && (
        <main className="screen pair">
          <h1 className="logo">KhameBox <em>Fitness</em></h1>
          <section className="panel">
            <h2>{supported ? 'Conectando con tu móvil…' : 'Esta tele no puede recibir el juego'}</h2>
            <p className="lead">{supported ? 'Deja la app abierta en el móvil, en la misma WiFi.' : 'Su navegador es demasiado antiguo. Prueba con un ordenador o con un aparato Android TV.'}</p>
          </section>
        </main>
      )}
      {live && away && (
        <div className="modal">
          <div className="sheet">
            <h2>El juego está en pausa</h2>
            <p className="lead">Vuelve a abrir KhameBox en el móvil: es quien dibuja el juego.</p>
          </div>
        </div>
      )}
      {live && mute && <p className="warnbar">Pulsa OK en el mando de la tele para oír el sonido.</p>}
    </>
  );
}
