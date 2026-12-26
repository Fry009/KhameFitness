import { audio } from '../audio/audio';
import { input } from '../engine/input';
import type { NavAction, RtcData } from '../net/protocol';
import { Link } from '../net/socket';
import { capture, original } from './mirror';

/** Puerto del servidor que ve la tele. Si está, este juego se dibuja aquí y se emite a esa pantalla. */
export const castPort = Number(new URLSearchParams(location.search).get('emite')) || 0;

/**
 * Reparto de la gráfica del móvil entre el juego y el detector del cuerpo, medido en un Poco X3 Pro: así salen
 * 60 imágenes y 20 posturas por segundo. Bajar de 60 no compensa: el vídeo tarda el doble en llegar a la tele.
 */
export const castTune = { fps: 60, dpr: 0.75, smooth: false, rim: true };

export type FromScreen = { nav: NavAction } | { click: number } | { lag: number; fps: number };
export interface CastState { on: boolean; fps: number; lag: number }

const HUD_MS = 50;
const MAX_BITRATE = 8_000_000;

/** El codificador empieza con muy poca calidad y tarda en subir: en la red de casa se arranca ya alto. */
export const eager = (sdp: string) => sdp.replace(/^(a=fmtp:\d+ .*(?:profile-level-id|packetization-mode).*)$/gm, '$1;x-google-start-bitrate=6000;x-google-min-bitrate=2500');

export function startCast() {
  let pc: RTCPeerConnection | null = null;
  let hud: RTCDataChannel | null = null;
  let sent = '';
  let timer = 0;
  let sound: MediaStream | null = null;
  const root = document.getElementById('root')!;
  const tell = (cast: CastState) => parent.postMessage({ cast }, location.origin);

  const paint = () => {
    timer = 0;
    if (hud?.readyState !== 'open') return;
    if (hud.bufferedAmount > 120_000) return later();
    const text = JSON.stringify(capture(root, (e) => e.classList.contains('stage')));
    if (text === sent) return;
    sent = text;
    hud.send(text);
  };
  const later = () => { timer ||= window.setTimeout(paint, HUD_MS); };
  const watch = new MutationObserver(later);
  watch.observe(root, { subtree: true, childList: true, characterData: true, attributes: true });
  document.addEventListener('focusin', later);

  /** Con la app detrás de otra, Android deja de dibujar: la partida se para y la tele lo explica. */
  const away = () => {
    if (document.hidden) input.nav('pause');
    if (hud?.readyState === 'open') hud.send(JSON.stringify({ away: document.hidden }));
  };
  document.addEventListener('visibilitychange', away);

  const close = () => {
    pc?.close();
    pc = hud = null;
    document.documentElement.classList.remove('casting');
    tell({ on: false, fps: 0, lag: 0 });
  };

  const offer = async () => {
    close();
    const canvas = document.querySelector<HTMLCanvasElement>('.stage canvas');
    if (!canvas) return void window.setTimeout(offer, 300);
    const p = (pc = new RTCPeerConnection());
    const stream = canvas.captureStream(60);
    const [video] = stream.getVideoTracks();
    video.contentHint = 'motion';
    const tx = p.addTransceiver(video, { direction: 'sendonly', streams: [stream], sendEncodings: [{ maxBitrate: MAX_BITRATE, maxFramerate: 60 }] });
    // H.264 va por hardware en móviles y teles; el resto queda de reserva.
    const codecs = RTCRtpSender.getCapabilities('video')?.codecs ?? [];
    const h264 = (c: { mimeType: string }) => /h264/i.test(c.mimeType);
    if (codecs.some(h264)) tx.setCodecPreferences?.([...codecs.filter(h264), ...codecs.filter((c) => !h264(c))]);
    sound ??= audio.stream();
    const [track] = sound?.getAudioTracks() ?? [];
    // En un flujo distinto al de la imagen: juntos, la tele retiene la imagen para cuadrarla con el sonido.
    if (track) p.addTransceiver(track, { direction: 'sendonly', streams: [sound!] });
    const dc = (hud = p.createDataChannel('hud'));
    dc.onopen = () => {
      sent = '';
      paint();
      away();
    };
    dc.onmessage = (e) => {
      const m: FromScreen = JSON.parse(e.data);
      if ('nav' in m) input.nav(m.nav);
      else if ('click' in m) (original(m.click) as HTMLElement | undefined)?.click?.();
      else {
        audio.lag = m.lag / 1000;
        tell({ on: true, fps: m.fps, lag: m.lag });
      }
    };
    p.onicecandidate = (e) => e.candidate && link.send({ t: 'rtc', d: { ice: e.candidate.toJSON() } });
    p.onconnectionstatechange = () => {
      if (pc !== p) return;
      // La miniatura del móvil no se pinta mientras se emite: es gráfica que necesita el juego.
      if (p.connectionState === 'connected') document.documentElement.classList.add('casting');
      if (p.connectionState === 'connected') tell({ on: true, fps: 0, lag: 0 });
      if (p.connectionState === 'failed') void offer();
    };
    await p.setLocalDescription(await p.createOffer());
    const params = tx.sender.getParameters();
    params.degradationPreference = 'maintain-resolution';
    await tx.sender.setParameters(params).catch(() => {});
    if (pc === p) link.send({ t: 'rtc', d: { sdp: p.localDescription!.toJSON() } });
  };

  const answer = async (d: RtcData) => {
    const p = pc;
    if (!p) return;
    if (d.sdp) await p.setRemoteDescription({ type: d.sdp.type, sdp: eager(d.sdp.sdp ?? '') });
    else if (d.ice) await p.addIceCandidate(d.ice);
  };
  let queue = Promise.resolve();

  const link = new Link({
    url: `ws://127.0.0.1:${castPort}/ws`,
    hello: () => ({ role: 'phone', room: 'LOCAL' }),
    onStatus: () => {},
    onMessage: (m) => {
      if ((m.t === 'joined' && m.peer) || (m.t === 'peer' && m.on)) void offer();
      else if (m.t === 'peer') {
        close();
        input.nav('pause'); // la partida espera a que vuelva la tele
      } else if (m.t === 'rtc') queue = queue.then(() => answer(m.d)).catch((e) => console.warn(e));
    },
  });
  return () => {
    watch.disconnect();
    document.removeEventListener('focusin', later);
    document.removeEventListener('visibilitychange', away);
    clearTimeout(timer);
    link.stop();
    close();
  };
}
