// Genera public/models/fighter.glb: el personaje original del juego, por piezas articuladas.
// Los nodos se llaman como la articulación que los mueve y los materiales como lo que colorean.
import { writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((b) => { this.result = b; this.onloadend(); });
  }
};

const mats = {};
const mat = (name, color, rough = 0.75) =>
  (mats[name] ??= Object.assign(new THREE.MeshStandardMaterial({ color, roughness: rough }), { name }));
const skin = mat('skin', '#f2b98c'), hair = mat('hair', '#4a2c1c'), shirt = mat('shirt', '#1f5fd6');
const shorts = mat('shorts', '#24262d'), gloves = mat('gloves', '#e5383b', 0.35), eyes = mat('eyes', '#2a1c16', 0.3);
const white = mat('white', '#fffaf0'), dark = mat('dark', '#3b2320'), shoe = mat('shoe', '#f4ebdd'), accent = mat('accent', '#ffc531');

const root = new THREE.Group();
root.name = 'fighter';
const node = (name, parent = root) => {
  const g = new THREE.Group();
  g.name = name;
  parent.add(g);
  return g;
};
const add = (parent, geo, material, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } = {}) => {
  const m = new THREE.Mesh(geo, material);
  m.position.set(...p);
  m.rotation.set(...r);
  m.scale.set(...(typeof s === 'number' ? [s, s, s] : s));
  parent.add(m);
  return m;
};
const ball = (r, w = 20, h = 14) => new THREE.SphereGeometry(r, w, h);
const lathe = (pts, seg = 20) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

// Cabeza: origen en la base del cuello, mirando a +Z.
const head = node('head');
add(head, new THREE.CylinderGeometry(0.06, 0.07, 0.1, 12), skin, { p: [0, 0.02, 0] });
add(head, ball(0.215, 26, 20), skin, { p: [0, 0.23, 0], s: [1, 0.98, 0.95] });
add(head, ball(0.04, 10, 8), skin, { p: [0, 0.2, 0.205], s: [0.9, 0.8, 0.8] });
for (const k of [-1, 1]) {
  add(head, ball(0.048, 10, 8), skin, { p: [k * 0.21, 0.22, 0], s: [0.55, 1, 0.8] });
  add(head, ball(0.046, 12, 10), white, { p: [k * 0.078, 0.26, 0.172], s: [0.8, 1.15, 0.5] });
  add(head, ball(0.028, 12, 10), eyes, { p: [k * 0.074, 0.258, 0.19], s: [0.9, 1.25, 0.5] });
  add(head, ball(0.009, 6, 6), white, { p: [k * 0.074 + 0.009, 0.273, 0.204] });
}
const FACES = {
  sonrisa: { brow: 0.08, y: 0.335 },
  serio: { brow: -0.05, y: 0.325 },
  fiero: { brow: -0.38, y: 0.318 },
};
for (const [name, f] of Object.entries(FACES)) {
  const g = node(`face_${name}`, head);
  for (const k of [-1, 1]) {
    add(g, new THREE.CapsuleGeometry(0.011, 0.055, 3, 8), hair, { p: [k * 0.08, f.y, 0.187], r: [0, k * 0.35, Math.PI / 2 - k * f.brow] });
  }
  if (name === 'sonrisa') add(g, new THREE.TorusGeometry(0.052, 0.011, 6, 14, Math.PI), dark, { p: [0, 0.148, 0.186], r: [-0.25, 0, Math.PI] });
  if (name === 'serio') add(g, new THREE.CapsuleGeometry(0.01, 0.06, 3, 8), dark, { p: [0, 0.125, 0.186], r: [0, 0, Math.PI / 2] });
  if (name === 'fiero') {
    add(g, new THREE.BoxGeometry(0.1, 0.036, 0.02), dark, { p: [0, 0.125, 0.18] });
    add(g, new THREE.BoxGeometry(0.084, 0.018, 0.02), white, { p: [0, 0.129, 0.184] });
  }
}
const cap = (r, theta) => new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, theta);
const H = Object.fromEntries(['corto', 'cresta', 'melena', 'moño', 'rizado', 'gorra'].map((n) => [n, node(`hair_${n}`, head)]));
const crown = { p: [0, 0.235, -0.012], r: [-0.32, 0, 0] };
add(H.corto, cap(0.226, 1.5), hair, crown);
for (let i = 0; i < 5; i++) add(H.corto, ball(0.055, 8, 6), hair, { p: [-0.1 + i * 0.05, 0.4 - Math.abs(i - 2) * 0.012, 0.115], s: [1, 0.6, 0.9] });
add(H.cresta, cap(0.219, 1.35), hair, crown);
for (let i = 0; i < 7; i++) {
  const a = -0.75 + i * 0.36;
  add(H.cresta, new THREE.ConeGeometry(0.052, 0.17, 8), hair, { p: [0, 0.23 + Math.cos(a) * 0.27, -Math.sin(a) * 0.27], r: [-a, 0, 0], s: [0.6, 1, 1.1] });
}
add(H.melena, cap(0.232, 1.6), hair, crown);
add(H.melena, new THREE.CapsuleGeometry(0.15, 0.14, 6, 16), hair, { p: [0, 0.13, -0.115], s: [1.3, 1, 0.62] });
for (const k of [-1, 1]) add(H.melena, new THREE.CapsuleGeometry(0.045, 0.2, 4, 8), hair, { p: [k * 0.2, 0.17, 0.03], r: [0, 0, k * 0.08] });
add(H['moño'], cap(0.227, 1.55), hair, crown);
add(H['moño'], ball(0.085, 14, 10), hair, { p: [0, 0.47, -0.09] });
add(H['moño'], new THREE.TorusGeometry(0.05, 0.016, 6, 14), accent, { p: [0, 0.42, -0.07], r: [1.2, 0, 0] });
for (let i = 0; i < 26; i++) {
  const y = 1 - (i / 25) * 0.95, a = i * 2.4, r = Math.sqrt(1 - y * y);
  const z = Math.sin(a) * r;
  if (z > 0.55 && y < 0.62) continue;
  add(H.rizado, ball(0.075, 8, 6), hair, { p: [Math.cos(a) * r * 0.205, 0.25 + y * 0.2, z * 0.2 - 0.015] });
}
add(H.gorra, cap(0.232, 1.45), hair, { p: [0, 0.25, -0.005], r: [-0.12, 0, 0] });
add(H.gorra, new THREE.CylinderGeometry(0.15, 0.15, 0.018, 20, 1, false, -Math.PI / 2, Math.PI), hair, { p: [0, 0.3, 0.17], r: [0.12, 0, 0], s: [1, 1, 1] });

const E = Object.fromEntries(['gafas', 'bigote', 'barba', 'cinta'].map((n) => [n, node(`extra_${n}`, head)]));
for (const k of [-1, 1]) {
  add(E.gafas, new THREE.TorusGeometry(0.058, 0.009, 6, 20), dark, { p: [k * 0.08, 0.258, 0.205], r: [0, k * 0.2, 0] });
  add(E.gafas, new THREE.CylinderGeometry(0.006, 0.006, 0.19, 6), dark, { p: [k * 0.175, 0.265, 0.11], r: [Math.PI / 2, 0, k * 0.4] });
  add(E.bigote, new THREE.CapsuleGeometry(0.019, 0.055, 4, 8), hair, { p: [k * 0.04, 0.164, 0.205], r: [0, k * 0.3, Math.PI / 2 + k * 0.35] });
}
add(E.gafas, new THREE.CylinderGeometry(0.006, 0.006, 0.05, 6), dark, { p: [0, 0.265, 0.215], r: [0, 0, Math.PI / 2] });
for (let i = 0; i < 13; i++) {
  const a = -1.35 + i * 0.225;
  add(E.barba, ball(0.05, 8, 6), hair, { p: [Math.sin(a) * 0.185, 0.105 - Math.cos(a) * 0.045, Math.cos(a) * 0.155], s: [1, 1.1, 0.8] });
}
add(E.cinta, new THREE.TorusGeometry(0.212, 0.022, 8, 28), accent, { p: [0, 0.33, -0.01], r: [Math.PI / 2 - 0.1, 0, 0], s: [0.93, 0.93, 1.3] });

// Tronco: de cadera (0) a hombros (0.42).
const torso = node('torso');
add(torso, lathe([[0, -0.02], [0.13, -0.02], [0.15, 0.06], [0.145, 0.16], [0.175, 0.3], [0.175, 0.37], [0.12, 0.43], [0.05, 0.45], [0, 0.45]], 24), shirt, { s: [1.08, 1, 0.78] });
add(torso, lathe([[0, -0.1], [0.09, -0.1], [0.155, -0.05], [0.162, 0.05], [0.156, 0.075]], 24), shorts, { s: [1.08, 1, 0.8] });
add(torso, new THREE.TorusGeometry(0.157, 0.02, 8, 26), accent, { p: [0, 0.07, 0], r: [Math.PI / 2, 0, 0], s: [1.08, 0.8, 1] });

// Extremidades: el hueso va de 0 a +Y.
const limb = (name, len, r0, r1, m) => {
  const g = node(name);
  add(g, lathe([[0, -r0 * 0.9], [r0 * 0.7, -r0 * 0.6], [r0, 0], [(r0 + r1) / 2, len / 2], [r1, len], [r1 * 0.6, len + r1 * 0.7], [0, len + r1 * 0.9]], 14), m);
  return g;
};
const upper = limb('upperArm', 0.2, 0.062, 0.052, skin);
add(upper, lathe([[0, -0.07], [0.055, -0.045], [0.076, 0], [0.074, 0.085], [0.05, 0.09]], 14), shirt);
limb('foreArm', 0.19, 0.052, 0.046, skin);
const thigh = limb('thigh', 0.28, 0.082, 0.062, skin);
add(thigh, lathe([[0, -0.08], [0.08, -0.05], [0.1, 0.02], [0.105, 0.19], [0.08, 0.195]], 16), shorts);
const shin = limb('shin', 0.28, 0.062, 0.05, skin);
add(shin, lathe([[0.062, 0.14], [0.06, 0.2], [0.056, 0.28]], 14), white);

const glove = node('glove'); // muñeca en el origen, puño hacia +Y
add(glove, new THREE.CylinderGeometry(0.066, 0.06, 0.08, 16), white, { p: [0, -0.005, 0] });
add(glove, ball(0.115, 20, 16), gloves, { p: [0, 0.125, 0], s: [0.95, 1.05, 0.9] });
add(glove, new THREE.CapsuleGeometry(0.04, 0.06, 5, 10), gloves, { p: [0.085, 0.09, 0.03], r: [0, 0, -0.25] });
const foot = node('shoe'); // tobillo en el origen, punta hacia +Z
add(foot, new THREE.CapsuleGeometry(0.066, 0.1, 6, 14), shoe, { p: [0, -0.025, 0.045], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.85] });
add(foot, new THREE.CylinderGeometry(0.057, 0.06, 0.08, 14), shoe, { p: [0, 0.02, -0.01] });
add(foot, new THREE.CapsuleGeometry(0.07, 0.1, 4, 14), dark, { p: [0, -0.07, 0.045], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.22] });

// Une las mallas de cada nodo que comparten material: menos llamadas de dibujo en la TV.
const { mergeGeometries } = await import('three/addons/utils/BufferGeometryUtils.js');
const compact = (g) => {
  const by = new Map();
  for (const c of [...g.children]) {
    if (!c.isMesh) { compact(c); continue; }
    c.updateMatrix();
    const geo = c.geometry.index ? c.geometry.clone() : c.geometry.clone();
    geo.applyMatrix4(c.matrix);
    geo.deleteAttribute('uv');
    by.set(c.material, [...(by.get(c.material) ?? []), geo]);
    g.remove(c);
  }
  for (const [m, list] of by) {
    const mesh = new THREE.Mesh(mergeGeometries(list), m);
    mesh.name = `${g.name}_${m.name}`;
    g.add(mesh);
  }
};
compact(root);
const glb = await new GLTFExporter().parseAsync(root, { binary: true });
writeFileSync(new URL('../public/models/fighter.glb', import.meta.url), Buffer.from(glb));
let tris = 0;
root.traverse((o) => { if (o.isMesh) tris += o.geometry.index.count / 3; });
console.log(`fighter.glb: ${(glb.byteLength / 1024).toFixed(0)} KB, ${tris} triángulos (con todas las variantes)`);
process.exit(0);
