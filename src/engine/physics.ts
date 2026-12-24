/** Física ligera a medida: péndulos, muelles y trozos con gravedad y rebote. */

/** Saco colgado: péndulo esférico amortiguado (ángulos pequeños en X y Z). */
export class Pendulum {
  ax = 0; az = 0; vx = 0; vz = 0;
  constructor(public length = 1.6, public damping = 0.9, private limit = 1) {}
  hit(ix: number, iz: number) {
    this.vx += ix / this.length;
    this.vz += iz / this.length;
  }
  update(dt: number) {
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.vx += (-(9.81 / this.length) * Math.sin(this.ax) - this.damping * this.vx) * h;
      this.vz += (-(9.81 / this.length) * Math.sin(this.az) - this.damping * this.vz) * h;
      this.ax += this.vx * h;
      this.az += this.vz * h;
      if (Math.abs(this.ax) > this.limit) { this.ax = Math.sign(this.ax) * this.limit; this.vx *= -0.5; }
      if (Math.abs(this.az) > this.limit) { this.az = Math.sign(this.az) * this.limit; this.vz *= -0.5; }
    }
  }
}

/** Muelle amortiguado para retrocesos y sacudidas. */
export class Spring {
  x = 0; v = 0;
  constructor(private stiffness = 180, private damping = 14) {}
  kick(v: number) { this.v += v; }
  update(dt: number, target = 0) {
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (this.stiffness * (target - this.x) - this.damping * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

export interface Chunk {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  rx: number; ry: number; spin: number; size: number; life: number; color: string;
}

/** Trozos y chispas: tamaño fijo, sin crear objetos durante la partida. */
export class Debris {
  items: Chunk[];
  private next = 0;
  constructor(readonly capacity = 90, private floor = 0.05) {
    this.items = Array.from({ length: capacity }, () => ({
      x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, spin: 0, size: 0, life: 0, color: '#fff',
    }));
  }
  burst(x: number, y: number, z: number, count: number, speed: number, color: string, size = 0.09) {
    for (let i = 0; i < count; i++) {
      const c = this.items[this.next];
      this.next = (this.next + 1) % this.capacity;
      const a = Math.random() * Math.PI * 2;
      const u = Math.random();
      c.x = x; c.y = y; c.z = z;
      c.vx = Math.cos(a) * speed * u;
      c.vz = Math.sin(a) * speed * u;
      c.vy = speed * (0.3 + Math.random() * 0.8);
      c.spin = (Math.random() - 0.5) * 14;
      c.size = size * (0.5 + Math.random());
      c.life = 0.7 + Math.random() * 0.6;
      c.color = color;
    }
  }
  update(dt: number) {
    for (const c of this.items) {
      if (c.life <= 0) continue;
      c.life -= dt;
      c.vy -= 12 * dt;
      c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      c.rx += c.spin * dt; c.ry += c.spin * 0.7 * dt;
      if (c.y < this.floor && c.vy < 0) {
        c.y = this.floor;
        c.vy *= -0.45;
        c.vx *= 0.7;
        c.vz *= 0.7;
      }
    }
  }
}
