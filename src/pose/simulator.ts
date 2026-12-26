import { clamp, lerp, type Hand, type KickType, type PunchType } from './types';
import { restState, synthPose, type SynthState } from './synth';

const PUNCH_SECONDS: Record<PunchType, number> = { jab: 0.34, cross: 0.4, hook: 0.46, uppercut: 0.46 };

const JACK_SECONDS = 0.85;
const WAVE_SECONDS = 1.8;
const KICK_SECONDS: Record<KickType, number> = { front: 0.7, round: 0.8 };

/** Anima un cuerpo paramétrico en el tiempo a partir de órdenes de alto nivel. */
export class BodyAnimator {
  state: SynthState = restState();
  world: Float32Array = new Float32Array(33 * 4);
  target = { x: 0, lean: 0, crouch: 0, run: 0, twist: 0, armsUp: 0, armsOut: 0, bend: 0, stance: 0, guard: 'high' as SynthState['guard'] };
  phase = 0;
  private queue: { hand: Hand; type: PunchType; speed: number }[] = [];
  private kneeHold: Record<Hand, number> = { L: 0, R: 0 };
  private punchSpeed: Record<Hand, number> = { L: 1, R: 1 };

  constructor(private response = 0.09) {
    synthPose(this.state, this.world);
  }

  punch(hand: Hand, type: PunchType, speed = 1) {
    const slot = hand === 'L' ? this.state.punchL : this.state.punchR;
    if (slot && slot.p < 0.6) {
      if (this.queue.length < 2) this.queue.push({ hand, type, speed });
      return;
    }
    this.punchSpeed[hand] = speed;
    this.state[hand === 'L' ? 'punchL' : 'punchR'] = { type, p: 0 };
  }

  kick(side: Hand, type: KickType, speed = 1) {
    const { state: s } = this;
    if (s.kickL || s.kickR) return; // siempre queda un pie en el suelo
    this.punchSpeed[side] = speed;
    s[side === 'L' ? 'kickL' : 'kickR'] = { type, p: 0 };
  }

  /** Un salto de payaso completo. */
  jack() {
    if (this.jackP >= 1) this.jackP = 0;
  }
  wave() {
    this.state.wave ??= 0;
  }
  private jackP = 1;

  knee(side: Hand) {
    this.kneeHold[side] = 0.4;
  }

  update(dt: number): Float32Array {
    const { state: s, target: g } = this;
    const k = 1 - Math.exp(-dt / this.response);
    s.x = lerp(s.x, g.x, k);
    s.lean = lerp(s.lean, g.lean, k);
    s.crouch = lerp(s.crouch, g.crouch, k);
    s.armsUp = lerp(s.armsUp, g.armsUp, k);
    s.armsOut = lerp(s.armsOut, g.armsOut, k);
    s.stance = lerp(s.stance, g.stance, k);
    s.guard = g.guard;
    s.legsOut = 0;
    if (this.jackP < 1) {
      this.jackP = Math.min(1, this.jackP + dt / JACK_SECONDS);
      const open = Math.sin(Math.PI * this.jackP);
      s.armsUp = open ** 1.4;
      s.armsOut = Math.sin(2 * Math.PI * Math.min(this.jackP, 1 - this.jackP)) * 0.6;
      s.legsOut = open;
      if (this.jackP === 1) s.armsUp = s.armsOut = 0;
    }
    if (s.wave !== null && (s.wave += dt / WAVE_SECONDS) >= 1) s.wave = null;

    let twist = g.twist - 0.18 * s.stance;
    for (const hand of ['L', 'R'] as Hand[]) {
      const key = hand === 'L' ? 'punchL' : 'punchR';
      const a = s[key];
      if (!a) continue;
      a.p += (dt / PUNCH_SECONDS[a.type]) * this.punchSpeed[hand];
      twist += (hand === 'L' ? -1 : 1) * 0.3 * Math.sin(Math.PI * clamp(a.p));
      if (a.p >= 1) s[key] = null;
    }
    let back = 0;
    for (const side of ['L', 'R'] as Hand[]) {
      const key = side === 'L' ? 'kickL' : 'kickR';
      const a = s[key];
      if (!a) continue;
      a.p += (dt / KICK_SECONDS[a.type]) * this.punchSpeed[side];
      const w = Math.sin(Math.PI * clamp(a.p));
      // El tronco se echa atrás para equilibrar; en la circular además gira la cadera.
      back = -0.16 * w;
      if (a.type === 'round') twist += (side === 'L' ? -1 : 1) * 0.55 * w;
      if (a.p >= 1) s[key] = null;
    }
    s.bend = lerp(s.bend, g.bend + back, k);
    s.twist = lerp(s.twist, twist, 1 - Math.exp(-dt / 0.05));
    if (this.queue.length) {
      const q = this.queue[0];
      const slot = q.hand === 'L' ? s.punchL : s.punchR;
      if (!slot || slot.p >= 0.6) {
        this.queue.shift();
        this.punch(q.hand, q.type, q.speed);
      }
    }

    // La fase avanza con la cadencia: marcha ~1.8 pasos/s, carrera ~3.4.
    const cadence = g.run > 0 ? 1.2 + g.run * 2.2 : 0;
    this.phase += dt * cadence * Math.PI;
    const amp = g.run > 0 ? 0.48 + g.run * 0.2 : 0;
    const wave = Math.sin(this.phase);
    for (const side of ['L', 'R'] as Hand[]) {
      const key = side === 'L' ? 'kneeL' : 'kneeR';
      this.kneeHold[side] = Math.max(0, this.kneeHold[side] - dt);
      const stride = amp * Math.max(0, side === 'L' ? wave : -wave);
      s[key] = lerp(s[key], this.kneeHold[side] > 0.12 ? 0.98 : stride, 1 - Math.exp(-dt / 0.05));
    }
    s.swing = -wave * 0.09 * clamp(g.run * 1.6);
    return synthPose(s, this.world);
  }
}
