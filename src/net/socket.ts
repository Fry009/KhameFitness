import type { WireMessage } from './protocol';

export type LinkStatus = 'connecting' | 'open' | 'closed' | 'replaced' | 'no-room';

interface Options {
  hello: () => Record<string, unknown>;
  onMessage: (msg: WireMessage) => void;
  onBinary?: (data: ArrayBuffer) => void;
  onStatus: (status: LinkStatus) => void;
}

/** Lo que necesita el detector para hablar con el juego, esté en otro aparato o en este. */
export interface Sender {
  send(msg: WireMessage): void;
  sendPose(buf: ArrayBuffer): void;
}

/** WebSocket con reconexión y descarte de poses si la red se atasca. */
export class Link implements Sender {
  private ws: WebSocket | null = null;
  private retry = 0;
  private timer = 0;
  private stopped = false;

  constructor(private opts: Options) {
    this.connect();
  }

  private connect() {
    this.opts.onStatus('connecting');
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      ws.send(JSON.stringify({ t: 'hello', ...this.opts.hello() }));
      this.opts.onStatus('open');
    };
    ws.onmessage = (e) => {
      if (typeof e.data !== 'string') return this.opts.onBinary?.(e.data);
      let msg: WireMessage;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg.t === 'error') {
        this.stop();
        this.opts.onStatus('no-room');
        return;
      }
      this.opts.onMessage(msg);
    };
    ws.onclose = (e) => {
      if (this.ws !== ws || this.stopped) return;
      if (e.code === 4001) {
        this.stopped = true;
        this.opts.onStatus('replaced');
        return;
      }
      this.opts.onStatus('closed');
      this.timer = window.setTimeout(() => this.connect(), Math.min(4000, 300 * 2 ** this.retry++));
    };
  }

  send(msg: WireMessage) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg));
  }

  /** Una pose vieja no sirve de nada: con cola pendiente se descarta en vez de acumular retraso. */
  sendPose(buf: ArrayBuffer) {
    if (this.ws?.readyState === 1 && this.ws.bufferedAmount < 1200) this.ws.send(buf);
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.ws?.close();
  }
}
