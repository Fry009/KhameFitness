import { input } from '../engine/input';
import { useStore } from '../engine/store';
import { save } from '../fitness/db';
import { Tracker } from '../mobile/tracker';
import { decodePose, isNewer, type WireMessage } from '../net/protocol';
import { Link } from '../net/socket';
import { useEffect } from 'react';
import { app, go } from './app';
import { catalog, specFor } from './choices';

let link: Link | null = null;
let webcam: Tracker | null = null;
let lastSeq = -1;

const store = (k: string) => {
  try { return sessionStorage.getItem(k) ?? ''; } catch { return ''; }
};
const keep = (k: string, v: string) => {
  try { sessionStorage.setItem(k, v); } catch { /* sin almacenamiento: se generará otra sala */ }
};

function sendConfig() {
  const { stance, sensitivity } = save.get().profile.settings;
  toTracker({ t: 'cfg', stance, sensitivity });
}
function toTracker(m: WireMessage) {
  webcam?.onMessage(m);
  link?.send(m);
}
export const recalibrate = () => {
  app.set({ cal: null });
  toTracker({ t: 'cmd', a: 'recalibrate' });
};
export const announceFocus = (label: string, hint?: string) => link?.send({ t: 'focus', label, hint });
export const announceScreen = (title: string) => {
  link?.send({ t: 'screen', title });
  // Se manda cada vez: al volver de una partida puede haber mundos nuevos.
  if (app.get().screen.id !== 'play') link?.send({ t: 'catalog', modes: catalog() });
};
function choose(mode: string, item: string, opts?: Record<string, string>) {
  if (app.get().screen.id === 'play') return;
  const spec = specFor(mode, item, opts);
  const title = catalog().find((m) => m.id === mode)?.items.find((i) => i.id === item)?.name;
  if (spec && title) go({ id: 'ready', spec, title });
}

function receive(m: WireMessage) {
  switch (m.t) {
    case 'joined':
      keep('kb-room', m.room);
      app.set({ room: m.room, phone: m.peer || !!webcam });
      if (m.peer) sendConfig();
      break;
    case 'peer':
      lastSeq = -1;
      if (webcam) break;
      app.set({ phone: m.on, tracking: false, cal: m.on ? app.get().cal : null });
      if (m.on) sendConfig();
      break;
    case 'move': input.emit(m.m); break;
    case 'nav': input.nav(m.a); break;
    case 'choose': choose(m.mode, m.item, m.opts); break;
    case 'cal':
      input.legs = m.legs;
      app.set({ cal: m });
      break;
    case 'track':
      input.tracking = m.on;
      app.set({ tracking: m.on });
      break;
    case 'ping':
      link?.send({ t: 'pong', at: m.at });
      if (m.rtt) app.set({ latency: Math.round(m.rtt / 2) });
      break;
  }
}
function receivePose(buf: ArrayBuffer) {
  const p = decodePose(buf);
  if (!p || !isNewer(p.seq, lastSeq)) return;
  lastSeq = p.seq;
  input.setPose('phone', p.points, p.body);
}

export function useConnection() {
  const stance = useStore(save, (s) => s.profile.settings.stance);
  const sensitivity = useStore(save, (s) => s.profile.settings.sensitivity);
  useEffect(() => {
    const key = store('kb-key') || Math.random().toString(36).slice(2) + Date.now().toString(36);
    keep('kb-key', key);
    const l = (link = new Link({
      hello: () => ({ role: 'tv', key, room: store('kb-room') }),
      onStatus: (s) => {
        app.set({ link: s });
        if (s !== 'open' && !webcam) app.set({ phone: false, tracking: false });
      },
      onMessage: receive,
      onBinary: receivePose,
    }));
    return () => l.stop();
  }, []);
  useEffect(sendConfig, [stance, sensitivity]);
}

/** Todo en uno (tablet): la cámara del propio aparato hace de móvil, sin pasar por la red. */
export const canUseWebcam = () => !!navigator.mediaDevices?.getUserMedia && !/TV|Tizen|Web0S|webOS|AFT/i.test(navigator.userAgent);
export function startWebcam() {
  if (!webcam) {
    const video = document.createElement('video');
    video.playsInline = true;
    video.muted = true;
    webcam = new Tracker(() => video);
    webcam.link = { send: receive, sendPose: receivePose };
    lastSeq = -1;
  }
  app.set({ phone: true, latency: 0 });
  sendConfig();
  void webcam.start('user');
  return webcam;
}
export const usingWebcam = () => !!webcam;
export function stopWebcam() {
  webcam?.stop();
  webcam = null;
  app.set({ phone: false, tracking: false, cal: null });
}
