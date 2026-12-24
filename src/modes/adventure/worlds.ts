import { seeded } from '../../audio/songs';

export type EntityKind = 'coin' | 'beam' | 'hurdle' | 'wall' | 'crate' | 'enemy' | 'chest';
export interface Entity {
  id: number;
  kind: EntityKind;
  /** Metros desde la salida. */
  d: number;
  /** Carril -1, 0, 1. En los muros, el carril LIBRE. */
  lane: number;
  hp: number;
  state: 'on' | 'done';
}

export type BossAttack = 'barrido' | 'izquierda' | 'derecha' | 'proyectil';
export interface World {
  id: string;
  name: string;
  tagline: string;
  boss: { name: string; hp: number; power: number; telegraph: number; attacks: BossAttack[]; color: string; accent: string };
  length: number;
  seed: number;
  /** Metros entre obstáculos. */
  gap: number;
  colors: { sky: string; fog: string; ground: string; path: string; prop: string; prop2: string; light: string };
  scenery: 'bosque' | 'templo' | 'volcan' | 'ciudad' | 'cueva' | 'futuro';
  enemy: { name: string; hp: number; color: string };
}

export const WORLDS: World[] = [
  { id: 'bosque', name: 'Bosque Brinco', tagline: 'Setas, troncos y un oso con mal despertar', scenery: 'bosque', length: 320, seed: 3, gap: 15,
    colors: { sky: '#8fd3f0', fog: '#bfe6e4', ground: '#6cb552', path: '#d9b27a', prop: '#2f8f4e', prop2: '#8a5a33', light: '#fff3d0' },
    enemy: { name: 'Setín', hp: 2, color: '#e2574c' },
    boss: { name: 'Osorrón', hp: 55, power: 1, telegraph: 1.5, attacks: ['izquierda', 'derecha'], color: '#8a5a33', accent: '#ffc531' } },
  { id: 'templo', name: 'Templo del Eco', tagline: 'Columnas que caen y trampas en las losas', scenery: 'templo', length: 380, seed: 14, gap: 14,
    colors: { sky: '#f6c98a', fog: '#f0d3a0', ground: '#c9a766', path: '#efe0bb', prop: '#dcc38d', prop2: '#3f9c8b', light: '#ffe2ad' },
    enemy: { name: 'Vasijo', hp: 2, color: '#c96f3b' },
    boss: { name: 'Ídolo Tamborán', hp: 70, power: 1, telegraph: 1.35, attacks: ['izquierda', 'derecha', 'barrido'], color: '#b99150', accent: '#3fd0b6' } },
  { id: 'cueva', name: 'Cueva Cristal', tagline: 'Techos bajos: aquí mandan las piernas', scenery: 'cueva', length: 420, seed: 25, gap: 13,
    colors: { sky: '#1d2444', fog: '#28325c', ground: '#3b4270', path: '#6a74a8', prop: '#58d5e0', prop2: '#b06be0', light: '#a9d9ff' },
    enemy: { name: 'Murcigordo', hp: 3, color: '#7b5bd0' },
    boss: { name: 'Gema Gruñona', hp: 85, power: 1, telegraph: 1.25, attacks: ['barrido', 'proyectil', 'izquierda'], color: '#4a57a0', accent: '#58d5e0' } },
  { id: 'volcan', name: 'Volcán Tontorrón', tagline: 'El suelo quema: no te pares', scenery: 'volcan', length: 460, seed: 36, gap: 12.5,
    colors: { sky: '#5a2333', fog: '#7d3436', ground: '#3b2a30', path: '#75545a', prop: '#2a1d24', prop2: '#ff7a2f', light: '#ffb27a' },
    enemy: { name: 'Brasillo', hp: 3, color: '#ff7a2f' },
    boss: { name: 'Magmadón', hp: 100, power: 1, telegraph: 1.15, attacks: ['izquierda', 'derecha', 'proyectil', 'barrido'], color: '#4a2a2e', accent: '#ff7a2f' } },
  { id: 'ciudad', name: 'Ciudad Azotea', tagline: 'De tejado en tejado antes de que anochezca', scenery: 'ciudad', length: 500, seed: 47, gap: 12,
    colors: { sky: '#f2936b', fog: '#f7b58c', ground: '#5b6478', path: '#a7afbf', prop: '#7b86a0', prop2: '#ffe08a', light: '#ffd9b8' },
    enemy: { name: 'Palomatón', hp: 3, color: '#8f9bb3' },
    boss: { name: 'Grúa Gruá', hp: 115, power: 1, telegraph: 1.05, attacks: ['barrido', 'izquierda', 'derecha', 'proyectil'], color: '#e0a526', accent: '#24262d' } },
  { id: 'futuro', name: 'Estación Omega', tagline: 'El último circuito, contra la máquina que nunca suda', scenery: 'futuro', length: 540, seed: 58, gap: 11.5,
    colors: { sky: '#0c1a2b', fog: '#123048', ground: '#12283a', path: '#1f4a5e', prop: '#1c3b52', prop2: '#35f0c0', light: '#c8f4ff' },
    enemy: { name: 'Dronzón', hp: 4, color: '#35f0c0' },
    boss: { name: 'Sedentario-9000', hp: 135, power: 1, telegraph: 0.95, attacks: ['proyectil', 'barrido', 'izquierda', 'derecha'], color: '#2a4a62', accent: '#ff4f79' } },
];

/** Nivel determinista: calienta con lo fácil, alterna tipos y deja monedas entre medias. */
export function buildLevel(w: World): Entity[] {
  const rand = seeded(w.seed);
  const out: Entity[] = [];
  let id = 0;
  const add = (kind: EntityKind, d: number, lane = 0, hp = 1) => out.push({ id: id++, kind, d, lane, hp, state: 'on' });
  const kinds: EntityKind[] = ['beam', 'hurdle', 'wall', 'crate', 'enemy'];
  let last: EntityKind | null = null;
  let n = 0;
  for (let d = 24; d < w.length - 22; d += w.gap * (0.85 + rand() * 0.4)) {
    let kind = n < kinds.length ? kinds[[3, 0, 2, 1, 4][n]] : kinds[Math.floor(rand() * kinds.length)];
    if (kind === last) kind = kinds[(kinds.indexOf(kind) + 1) % kinds.length];
    last = kind;
    const lane = kind === 'wall' ? (rand() < 0.5 ? -1 : 1) : 0;
    add(kind, d, lane, kind === 'enemy' ? w.enemy.hp : 1);
    const coinLane = kind === 'wall' ? lane : Math.floor(rand() * 3) - 1;
    for (let i = 0; i < 3; i++) add('coin', d + 4 + i * 1.6, kind === 'wall' ? 0 : coinLane);
    n++;
  }
  add('chest', w.length - 10);
  return out.sort((a, b) => a.d - b.d);
}
