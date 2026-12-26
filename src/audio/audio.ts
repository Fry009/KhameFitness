import { BARS_PER_SECTION, degree, midiHz, seeded, songSeconds, type Song } from './songs';

const LOOKAHEAD = 0.18;

/**
 * Cuatro compases de melodía: una frase de dos compases que camina por la escala (saltos cortos,
 * notas que se alargan) y una respuesta que la repite y cambia el final. -1 es silencio y -2 alarga
 * la nota anterior.
 */
function melody(rand: () => number): number[][] {
  const rhythm = Array.from({ length: 16 }, (_, s) => (s % 4 === 0 ? 0.75 : s % 2 === 0 ? 0.45 : 0.18));
  const phrase = () => {
    let d = Math.floor(rand() * 5);
    return rhythm.map((p, s) => {
      if (rand() > p) return s % 2 === 1 && rand() < 0.5 ? -2 : -1;
      d = Math.max(-2, Math.min(9, d + [-2, -1, -1, 1, 1, 2, 0, 3][Math.floor(rand() * 8)]));
      return d;
    });
  };
  const a = phrase(), b = phrase();
  const answer = a.map((n, s) => (s >= 8 ? b[s] : n));
  return [a, b, a, answer];
}

/** Música y efectos sintetizados con Web Audio: nada que descargar ni licenciar. */
class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private limiter!: DynamicsCompressorNode;
  private music!: GainNode;
  /** Acordes de fondo: bajan un momento con cada bombo para que la mezcla respire. */
  private pads!: GainNode;
  /** Envíos a la sala y al eco, que quitan el sonido seco de los osciladores. */
  private room!: GainNode;
  private echo!: GainNode;
  private sfx!: GainNode;
  private noise!: AudioBuffer;
  private out: MediaStreamAudioDestinationNode | null = null;
  /** Segundos que tarda en verse y oírse lo que suena ahora (0 salvo al emitir a otra pantalla). */
  lag = 0;
  private volumes = { music: 0.6, sfx: 0.8 };

  private song: Song | null = null;
  private loop = false;
  private startAt = 0;
  private step = 0;
  private timer = 0;
  /** Melodía por compases: una frase que se repite y varía, no notas sueltas al azar. */
  private lead: number[][] = [];
  private groove = 0;
  /** Reloj de respaldo cuando el navegador aún no deja sonar audio. */
  private wallStart = 0;
  private echoTimes: DelayNode[] = [];
  private pausedAt: number | null = null;

  /** Llamar desde un gesto del usuario; los navegadores bloquean el audio hasta entonces. */
  unlock() {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor({ latencyHint: 'interactive' });
      this.ctx = ctx;
      const limiter = (this.limiter = ctx.createDynamicsCompressor());
      limiter.threshold.value = -10;
      limiter.ratio.value = 8;
      this.master = ctx.createGain();
      this.master.connect(limiter).connect(ctx.destination);
      this.music = ctx.createGain();
      this.sfx = ctx.createGain();
      this.music.connect(this.master);
      this.sfx.connect(this.master);
      this.pads = ctx.createGain();
      this.pads.connect(this.music);
      // Sala: respuesta de ruido que se apaga en 2 s, sin descargar nada.
      const verb = ctx.createConvolver();
      const ir = ctx.createBuffer(2, ctx.sampleRate * 2, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const ch = ir.getChannelData(c);
        for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / ch.length) ** 3;
      }
      verb.buffer = ir;
      this.room = ctx.createGain();
      this.room.gain.value = 0.32;
      const wet = ctx.createBiquadFilter();
      wet.type = 'highpass';
      wet.frequency.value = 220;
      this.room.connect(wet).connect(verb).connect(this.music);
      // Eco a corchea con puntillo, rebotando de un lado a otro.
      this.echo = ctx.createGain();
      this.echo.gain.value = 0.28;
      const dl = ctx.createDelay(1), dr = ctx.createDelay(1);
      const fb = ctx.createGain();
      fb.gain.value = 0.38;
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.value = 2400;
      const merge = ctx.createChannelMerger(2);
      this.echo.connect(tone).connect(dl);
      dl.connect(dr).connect(fb).connect(dl);
      dl.connect(merge, 0, 0);
      dr.connect(merge, 0, 1);
      merge.connect(this.music);
      merge.connect(this.room);
      this.echoTimes = [dl, dr];
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.setVolumes(this.volumes.music, this.volumes.sfx);
    }
    if (this.ctx.state === 'suspended' && this.pausedAt === null) void this.ctx.resume().then(() => this.resync());
  }

  /** Si la canción empezó con el audio bloqueado, engancha el reloj real sin saltos. */
  private resync() {
    if (!this.ctx || !this.song || this.startAt) return;
    this.startAt = this.ctx.currentTime - (performance.now() - this.wallStart) / 1000;
    this.step = Math.max(0, Math.ceil(this.position() / this.stepLength()));
  }

  /** Saca el sonido por la emisión en vez de por este aparato. */
  stream() {
    this.unlock();
    if (!this.ctx) return null;
    if (!this.out) {
      this.out = this.ctx.createMediaStreamDestination();
      this.limiter.disconnect();
      this.limiter.connect(this.out);
    }
    return this.out.stream;
  }

  setVolumes(music: number, sfx: number) {
    this.volumes = { music, sfx };
    if (!this.ctx) return;
    this.music.gain.value = music * 0.5;
    this.sfx.gain.value = sfx * 0.9;
  }

  private stepLength = () => 60 / (this.song?.bpm ?? 120) / 4;

  play(song: Song, { loop = true, delay = 0.1 } = {}) {
    if (loop && this.song?.id === song.id && this.pausedAt === null) return;
    this.stop();
    this.unlock();
    this.song = song;
    this.loop = loop;
    this.step = 0;
    this.wallStart = performance.now() + delay * 1000;
    this.startAt = this.ctx?.state === 'running' ? this.ctx.currentTime + delay : 0;
    const rand = seeded(song.seed);
    this.lead = melody(rand);
    this.groove = song.style === 'house' || song.style === 'latin' ? 0.12 : song.style === 'synthwave' ? 0.06 : 0;
    const beat = 60 / song.bpm;
    for (const d of this.echoTimes) d.delayTime.value = Math.min(0.9, beat * 0.75);
    this.timer = window.setInterval(() => this.schedule(), 40);
  }

  /** Segundos desde el primer compás; negativo durante la cuenta atrás. */
  position() {
    if (this.pausedAt !== null) return this.pausedAt;
    if (this.ctx && this.startAt) return this.ctx.currentTime - this.startAt;
    return (performance.now() - this.wallStart) / 1000;
  }

  pause() {
    if (this.pausedAt !== null) return;
    this.pausedAt = this.position();
    void this.ctx?.suspend();
  }

  resume() {
    if (this.pausedAt === null) return;
    this.wallStart = performance.now() - this.pausedAt * 1000;
    this.pausedAt = null;
    void this.ctx?.resume();
  }

  stop() {
    clearInterval(this.timer);
    this.song = null;
    this.startAt = 0;
    if (this.pausedAt !== null) {
      this.pausedAt = null;
      void this.ctx?.resume();
    }
  }

  private schedule() {
    const { ctx, song } = this;
    if (!ctx || !song || !this.startAt || this.pausedAt !== null) return;
    const len = this.stepLength();
    const total = song.sections.length * BARS_PER_SECTION * 16;
    // Tras una pestaña en segundo plano, saltar lo perdido en vez de dispararlo todo de golpe.
    this.step = Math.max(this.step, Math.floor((ctx.currentTime - this.startAt) / len));
    while (this.startAt + this.step * len < ctx.currentTime + LOOKAHEAD) {
      if (!this.loop && this.step >= total) return;
      // Las semicorcheas pares se retrasan un poco: el ritmo suena tocado y no de máquina.
      const swing = this.step % 2 === 1 ? this.groove * len : 0;
      this.playStep(song, this.step % total, Math.max(ctx.currentTime, this.startAt + this.step * len + swing));
      this.step++;
    }
  }

  private playStep(song: Song, step: number, t: number) {
    const s = step % 16;
    const bar = Math.floor(step / 16);
    const energy = song.sections[Math.floor(bar / BARS_PER_SECTION)];
    const chord = song.chords[bar % song.chords.length];
    const len = this.stepLength();
    const { style, root } = song;
    const m = this.music;
    const human = () => (Math.random() - 0.5) * 0.008;

    const kicks = { synthwave: [0, 4, 8, 12], house: [0, 4, 8, 12], drumbass: [0, 10], latin: [0, 3, 8, 11], ambient: [] as number[] }[style];
    if (kicks.includes(s) && (energy > 0 || s === 0)) this.kick(t);
    const snares = { synthwave: [4, 12], house: [4, 12], drumbass: [4, 12], latin: [3, 6, 11, 14], ambient: [] as number[] }[style];
    if (energy > 0 && snares.includes(s)) this.snare(t, style === 'latin' ? 0.6 : 1);
    if (energy > 2 && style === 'drumbass' && s === 7) this.snare(t, 0.35);
    // Charles con acentos: a contratiempo fuerte, el resto flojo; abierto al final de cada tiempo en house.
    if (energy > 1 && (style === 'house' ? s % 2 === 0 || s % 4 === 2 : s % 2 === 0)) {
      const open = style === 'house' && s % 4 === 2;
      const accent = s % 4 === 2 ? 1 : 0.55;
      this.burst(m, t + human(), open ? 0.16 : 0.035, 8500, (open ? 0.12 : 0.15) * accent, 'highpass', s % 4 === 2 ? 0.35 : -0.35);
    }
    if (energy > 0 && style === 'latin' && [2, 7, 10, 15].includes(s)) this.tone(m, 820, t + human(), 0.06, 0.08, 'triangle', 0.002, undefined, undefined, 0.5);

    if (style === 'ambient') {
      if (s === 0) for (const d of [0, 2, 4, 6]) this.pad(midiHz(degree(root + 12, chord + d)), t, len * 18, 0.035, 0.9, 900);
      if (s === 8 && this.lead[bar % 4][0] >= 0) this.tone(m, midiHz(degree(root + 24, chord + this.lead[bar % 4][0])), t, len * 8, 0.04, 'sine', 0.05, undefined, undefined, 0, true);
      return;
    }
    const bass = { synthwave: s % 2 === 0, house: s % 4 === 2 || s === 15, drumbass: [0, 3, 6, 10, 13].includes(s), latin: [0, 3, 6, 10, 12].includes(s) }[style];
    if (bass) {
      const n = degree(root - 12, chord) + (s % 8 === 6 ? 12 : 0);
      this.tone(m, midiHz(n), t, len * 1.6, 0.2, 'sawtooth', 0.005, 380 + energy * 120);
      this.tone(m, midiHz(n - 12 * (n > 40 ? 1 : 0)), t, len * 1.8, 0.28, 'sine', 0.005);
    }
    // Acordes anchos que suenan todo el compás y respiran con el bombo.
    if (energy > 0 && s === 0) {
      for (const d of [0, 2, 4]) this.pad(midiHz(degree(root + 12, chord + d)), t, len * 15, 0.03 + energy * 0.006, 0.05, 1100 + energy * 500);
    }
    if (energy > 1 && style === 'house' && s % 4 === 2) {
      for (const d of [0, 2, 4]) this.tone(m, midiHz(degree(root + 12, chord + d)), t, len * 1.2, 0.035, 'sawtooth', 0.004, 1800, undefined, 0, true);
    }
    const note = this.lead[bar % 4][s];
    if (energy > 1 && note >= 0) {
      const hz = midiHz(degree(root + (energy > 2 ? 24 : 12), chord + note));
      const held = this.lead[bar % 4][s + 1] === -2 ? 3 : 1.4;
      this.leadNote(hz, t, len * held, energy > 2 ? 0.075 : 0.06);
    }
  }

  /** Acorde de tres osciladores desafinados y abiertos a los lados. */
  private pad(hz: number, t: number, dur: number, gain: number, attack: number, cutoff: number) {
    [-9, 0, 9].forEach((cents, i) => this.tone(this.pads, hz, t, dur, gain, 'sawtooth', attack, cutoff, undefined, (i - 1) * 0.6, true, cents));
  }

  /** Voz principal: dos osciladores con vibrato, eco y sala. */
  private leadNote(hz: number, t: number, dur: number, gain: number) {
    const ctx = this.ctx!;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.5;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(hz * 0.006, t + Math.min(0.25, dur));
    lfo.connect(depth);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.setTargetAtTime(gain * 0.6, t + 0.05, 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(3600, t);
    f.frequency.exponentialRampToValueAtTime(1500, t + dur);
    f.Q.value = 2;
    f.connect(g);
    g.connect(this.music);
    g.connect(this.echo);
    g.connect(this.room);
    for (const [type, cents] of [['sawtooth', -6], ['triangle', 6]] as [OscillatorType, number][]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(hz, t);
      o.detune.value = cents;
      depth.connect(o.frequency);
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.2);
    }
    lfo.start(t);
    lfo.stop(t + dur + 0.2);
  }

  private snare(t: number, level: number) {
    this.burst(this.music, t, 0.16, 1900, 0.32 * level, 'bandpass', 0, true);
    this.tone(this.music, 200, t, 0.09, 0.22 * level, 'triangle', 0.001, undefined, 150);
  }

  private tone(out: AudioNode, hz: number, t: number, dur: number, gain: number, type: OscillatorType, attack: number, cutoff?: number, slideTo?: number, pan = 0, wet = false, detune = 0) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.detune.value = detune;
    osc.frequency.setValueAtTime(hz, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, attack + 0.02));
    let node: AudioNode = osc;
    if (cutoff) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(cutoff * 2, t);
      f.frequency.exponentialRampToValueAtTime(cutoff, t + dur);
      node = osc.connect(f);
    }
    node.connect(g);
    let end: AudioNode = g;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      end = g.connect(p);
    }
    end.connect(out);
    if (wet && this.room) end.connect(this.room);
    osc.start(t);
    osc.stop(t + dur + attack + 0.05);
  }

  private burst(out: AudioNode, t: number, dur: number, hz: number, gain: number, type: BiquadFilterType, pan = 0, wet = false) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let end: AudioNode = src.connect(f).connect(g);
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      end = end.connect(p);
    }
    end.connect(out);
    if (wet && this.room) end.connect(this.room);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  private kick(t: number) {
    this.tone(this.music, 150, t, 0.3, 0.75, 'sine', 0.002, undefined, 40);
    this.burst(this.music, t, 0.012, 3500, 0.25, 'highpass');
    const d = this.pads.gain;
    d.cancelScheduledValues(t);
    d.setValueAtTime(0.35, t);
    d.linearRampToValueAtTime(1, t + 0.22);
  }

  fx(name: Sfx, power = 0.6) {
    const { ctx } = this;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const o = this.sfx;
    const notes = (list: number[], gap: number, type: OscillatorType = 'triangle', g = 0.22) =>
      list.forEach((n, i) => this.tone(o, midiHz(n), t + i * gap, gap * 2.2, g, type, 0.004));
    switch (name) {
      case 'hit':
        this.tone(o, 170 - power * 60, t, 0.14 + power * 0.1, 0.5 + power * 0.4, 'sine', 0.001, undefined, 45);
        this.burst(o, t, 0.06 + power * 0.06, 900 + power * 900, 0.5 + power * 0.4, 'bandpass');
        break;
      case 'whoosh': this.burst(o, t, 0.14, 700, 0.18, 'bandpass'); break;
      // Hoja cortando el aire: un silbido que sube.
      case 'swish': this.burst(o, t, 0.1 + power * 0.08, 1800 + power * 1600, 0.12 + power * 0.1, 'bandpass'); break;
      // Corte limpio: el chasquido hueco de la caña y el brillo del metal.
      case 'slice':
        this.burst(o, t, 0.05, 2600, 0.55 + power * 0.3, 'highpass');
        this.tone(o, 330 + power * 80, t, 0.09, 0.45, 'triangle', 0.001, 1800, 180);
        for (const h of [2400, 3610]) this.tone(o, h, t + 0.01, 0.5, 0.05, 'sine', 0.002, undefined, undefined, 0, true);
        break;
      case 'block': this.burst(o, t, 0.08, 420, 0.7, 'lowpass'); break;
      case 'hurt': this.tone(o, 210, t, 0.25, 0.4, 'sawtooth', 0.004, 900, 80); break;
      case 'bell': for (const h of [1, 2.76, 5.4]) this.tone(o, 660 * h, t, 1.4 / h, 0.25 / h, 'sine', 0.002); break;
      case 'perfect': notes([84, 91], 0.045); break;
      case 'good': notes([79], 0.06); break;
      case 'miss': this.tone(o, 120, t, 0.16, 0.25, 'triangle', 0.004, undefined, 70); break;
      case 'charge': this.tone(o, 220 + power * 440, t, 0.4, 0.22, 'sawtooth', 0.02, 2400, 330 + power * 760); break;
      case 'wave':
        this.tone(o, 900, t, 0.9, 0.34, 'sawtooth', 0.01, 3200, 90);
        this.tone(o, 70, t, 0.9, 0.5, 'triangle', 0.01);
        this.burst(o, t, 0.8, 1800, 0.4, 'bandpass');
        break;
      case 'coin': notes([88, 93], 0.06, 'square', 0.08); break;
      case 'break': this.burst(o, t, 0.28, 1400, 0.6, 'lowpass'); break;
      case 'rep': notes([72, 79], 0.07); break;
      case 'tick': this.tone(o, 880, t, 0.07, 0.2, 'square', 0.002, 2500); break;
      case 'go': notes([76, 83, 88], 0.07, 'square', 0.1); break;
      case 'win': notes([72, 76, 79, 84, 79, 84], 0.13, 'square', 0.13); break;
      case 'lose': notes([67, 63, 60, 55], 0.2, 'triangle', 0.25); break;
      case 'move': this.tone(o, 520, t, 0.05, 0.09, 'triangle', 0.002); break;
      case 'ok': notes([76, 81], 0.05, 'triangle', 0.16); break;
      case 'crowd': this.burst(o, t, 1.3, 1100, 0.22, 'bandpass'); break;
    }
  }

  songLength = songSeconds;
}

export type Sfx =
  | 'hit' | 'whoosh' | 'block' | 'hurt' | 'bell' | 'perfect' | 'good' | 'miss' | 'coin' | 'break'
  | 'rep' | 'tick' | 'go' | 'win' | 'lose' | 'move' | 'ok' | 'crowd' | 'charge' | 'wave' | 'swish' | 'slice';

export const audio = new AudioEngine();

let voice: SpeechSynthesisVoice | undefined;
/** Voz del entrenador; si la TV no tiene síntesis de voz, queda solo el texto en pantalla. */
export function say(text: string, enabled = true) {
  const synth = window.speechSynthesis;
  if (!enabled || !synth) return;
  voice ??= synth.getVoices().find((v) => v.lang.startsWith('es'));
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = voice?.lang ?? 'es-ES';
  if (voice) u.voice = voice;
  u.rate = 1.1;
  synth.speak(u);
}
