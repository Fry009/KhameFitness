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
  colors: { sky: string; mid: string; fog: string; ground: string; path: string; prop: string; prop2: string; light: string };
  scenery: 'bosque' | 'templo' | 'volcan' | 'ciudad' | 'cueva' | 'futuro';
  enemy: { name: string; hp: number; color: string };
}

export const WORLDS: World[] = [
  { id: 'bosque', name: 'Bosque Brinco', tagline: 'Setas, troncos y un oso con mal despertar', scenery: 'bosque', length: 320, seed: 3, gap: 15,
    colors: { sky: '#2f8fe8', mid: '#7fcdf6', fog: '#cdeefa', ground: '#7ed04b', path: '#f0d9a4', prop: '#46ab3f', prop2: '#a56c3b', light: '#fff6dd' },
    enemy: { name: 'Setín', hp: 3.5, color: '#e2574c' },
    boss: { name: 'Osorrón', hp: 55, power: 1, telegraph: 1.5, attacks: ['izquierda', 'derecha'], color: '#8a5a33', accent: '#ffc531' } },
  { id: 'templo', name: 'Templo del Eco', tagline: 'Columnas que caen y trampas en las losas', scenery: 'templo', length: 380, seed: 14, gap: 14,
    colors: { sky: '#38a5e6', mid: '#a5dcf0', fog: '#fdeec6', ground: '#e8cd88', path: '#fbeecb', prop: '#f1dcae', prop2: '#43b39b', light: '#fff0cc' },
    enemy: { name: 'Vasijo', hp: 3.5, color: '#c96f3b' },
    boss: { name: 'Ídolo Tamborán', hp: 70, power: 1, telegraph: 1.35, attacks: ['izquierda', 'derecha', 'barrido'], color: '#b99150', accent: '#3fd0b6' } },
  { id: 'cueva', name: 'Cueva Cristal', tagline: 'Techos bajos: aquí mandan las piernas', scenery: 'cueva', length: 420, seed: 25, gap: 13,
    colors: { sky: '#3a3f9e', mid: '#5a68cc', fog: '#8fa4ee', ground: '#5663bd', path: '#9fabea', prop: '#4cc7dc', prop2: '#c17cf0', light: '#e2efff' },
    enemy: { name: 'Murcigordo', hp: 5, color: '#7b5bd0' },
    boss: { name: 'Gema Gruñona', hp: 85, power: 1, telegraph: 1.25, attacks: ['barrido', 'proyectil', 'izquierda'], color: '#4a57a0', accent: '#58d5e0' } },
  { id: 'volcan', name: 'Volcán Tontorrón', tagline: 'El suelo quema: no te pares', scenery: 'volcan', length: 460, seed: 36, gap: 12.5,
    colors: { sky: '#f0683f', mid: '#ffa062', fog: '#ffd9a0', ground: '#a9655a', path: '#dba184', prop: '#8d5a5e', prop2: '#ff7a2a', light: '#ffe6c0' },
    enemy: { name: 'Brasillo', hp: 5, color: '#ff7a2f' },
    boss: { name: 'Magmadón', hp: 100, power: 1, telegraph: 1.15, attacks: ['izquierda', 'derecha', 'proyectil', 'barrido'], color: '#4a2a2e', accent: '#ff7a2f' } },
  { id: 'ciudad', name: 'Ciudad Azotea', tagline: 'De tejado en tejado antes de que anochezca', scenery: 'ciudad', length: 500, seed: 47, gap: 12,
    colors: { sky: '#ff8f6b', mid: '#ffbf87', fog: '#ffe9c4', ground: '#a8b7cb', path: '#eef1f5', prop: '#f0855a', prop2: '#ffd166', light: '#fff0da' },
    enemy: { name: 'Palomatón', hp: 5, color: '#8f9bb3' },
    boss: { name: 'Grúa Gruá', hp: 115, power: 1, telegraph: 1.05, attacks: ['barrido', 'izquierda', 'derecha', 'proyectil'], color: '#e0a526', accent: '#24262d' } },
  { id: 'futuro', name: 'Estación Omega', tagline: 'El último circuito, contra la máquina que nunca suda', scenery: 'futuro', length: 540, seed: 58, gap: 11.5,
    colors: { sky: '#2f7fd8', mid: '#6fd0ee', fog: '#d2f7f5', ground: '#a9d8e6', path: '#f1fbff', prop: '#7fb4d8', prop2: '#35d8b6', light: '#ffffff' },
    enemy: { name: 'Dronzón', hp: 7, color: '#35f0c0' },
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
    add(kind, d, lane, kind === 'enemy' ? w.enemy.hp : kind === 'crate' ? 2 : 1);
    const coinLane = kind === 'wall' ? lane : Math.floor(rand() * 3) - 1;
    for (let i = 0; i < 3; i++) add('coin', d + 4 + i * 1.6, kind === 'wall' ? 0 : coinLane);
    n++;
  }
  add('chest', w.length - 10, 0, 4);
  return out.sort((a, b) => a.d - b.d);
}
