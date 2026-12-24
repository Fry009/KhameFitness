import { BARS_PER_SECTION, degree, midiHz, seeded, songSeconds, type Song } from './songs';

const LOOKAHEAD = 0.18;

/** Música y efectos sintetizados con Web Audio: nada que descargar ni licenciar. */
class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private limiter!: DynamicsCompressorNode;
  private music!: GainNode;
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
  private lead: number[] = [];
  /** Reloj de respaldo cuando el navegador aún no deja sonar audio. */
  private wallStart = 0;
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
    this.lead = Array.from({ length: 32 }, () => (rand() < 0.45 ? Math.floor(rand() * 7) + 7 : -1));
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
      this.playStep(song, this.step % total, Math.max(ctx.currentTime, this.startAt + this.step * len));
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

    const kicks = { synthwave: [0, 4, 8, 12], house: [0, 4, 8, 12], drumbass: [0, 10], latin: [0, 3, 8, 11], ambient: [] as number[] }[style];
    if (kicks.includes(s) && (energy > 0 || s === 0)) this.kick(t);
    const snares = { synthwave: [4, 12], house: [4, 12], drumbass: [4, 12], latin: [3, 6, 11, 14], ambient: [] as number[] }[style];
    if (energy > 0 && snares.includes(s)) this.burst(this.music, t, 0.13, style === 'latin' ? 2600 : 1700, 0.35, 'bandpass');
    if (energy > 1 && (style === 'house' ? s % 4 === 2 : s % 2 === 0)) this.burst(this.music, t, 0.035, 8000, 0.16, 'highpass');

    if (style === 'ambient') {
      if (s === 0) for (const d of [0, 2, 4]) this.tone(this.music, midiHz(degree(root + 12, chord + d)), t, len * 18, 0.09, 'sine', 0.5);
      return;
    }
    const bass = { synthwave: s % 2 === 0, house: s % 4 === 2 || s === 15, drumbass: [0, 3, 6, 10, 13].includes(s), latin: [0, 3, 6, 10, 12].includes(s) }[style];
    if (bass) this.tone(this.music, midiHz(degree(root - 12, chord) + (s % 8 === 6 ? 12 : 0)), t, len * 1.6, 0.3, 'sawtooth', 0.005, 420);
    if (energy > 0 && s % 4 === (style === 'house' ? 2 : 0)) {
      for (const d of [0, 2, 4]) this.tone(this.music, midiHz(degree(root + 12, chord + d)), t, len * 2.4, 0.05, 'sawtooth', 0.01, 1500);
    }
    const note = this.lead[step % 32];
    if (energy > 1 && note >= 0) {
      this.tone(this.music, midiHz(degree(root + (energy > 2 ? 24 : 12), chord + note - 7)), t, len * 1.8, 0.09, 'square', 0.004, 2600);
    }
  }

  private tone(out: AudioNode, hz: number, t: number, dur: number, gain: number, type: OscillatorType, attack: number, cutoff?: number, slideTo?: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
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
    node.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + dur + attack + 0.05);
  }

  private burst(out: AudioNode, t: number, dur: number, hz: number, gain: number, type: BiquadFilterType) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  private kick(t: number) {
    this.tone(this.music, 140, t, 0.22, 0.7, 'sine', 0.002, undefined, 42);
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
  | 'rep' | 'tick' | 'go' | 'win' | 'lose' | 'move' | 'ok' | 'crowd' | 'charge' | 'wave';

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
