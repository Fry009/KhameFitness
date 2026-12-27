import * as THREE from 'three';
import { LM, type Hand, type KickType, type PunchType } from '../pose/types';
import { aim, bend, slope, type Blow } from '../engine/limbs';
import { finish } from '../engine/shading';
import type { Look } from './looks';

const L = { shoulder: 0.185, hip: 0.095, torso: 0.42, upper: 0.2, fore: 0.19, thigh: 0.28, shin: 0.28 };
const UP = new THREE.Vector3(0, 1, 0);
/** Del centro de la cabeza al del guante cuando se tocan. */
const CLEAR = 0.305;
const SOFT = new THREE.Vector3(0, 0.7, 0.7);
const FRONT = new THREE.Vector3(0, 0.15, 1);
const TINTS: Record<string, keyof Look> = {
  skin: 'skin', hair: 'hairColor', shirt: 'shirt', shorts: 'shorts', gloves: 'gloves', eyes: 'eyes', accent: 'accent',
};
/** Color con el que salió el modelo: los aspectos antiguos, sin color de detalles, se quedan así. */
const ACCENT = '#ffc531';
/** Peinados que no vienen en el modelo: cuál de los suyos se enseña debajo. */
const BASE_HAIR: Partial<Record<Look['hair'], string>> = { coleta: 'corto' };
/** Centro y semiejes de la cabeza en el modelo (art/fighter.py). */
const HC = new THREE.Vector3(0, 0.235, 0);
const HS = new THREE.Vector3(0.222, 0.212, 0.205);
const sphere = new THREE.SphereGeometry(1, 24, 16);
/** Casquete inclinado hacia atrás: tapa la coronilla y la nuca, nunca la cara. */
const capGeo = (theta: number) => new THREE.SphereGeometry(1, 32, 14, 0, Math.PI * 2, 0, theta).rotateX(-0.42);
/** Borde de luz: separa la figura del fondo como en un juego de estudio, sin luces extra. */
function rim(m: THREE.MeshPhongMaterial, strength: number, name: string) {
  finish(m, name);
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (s, gl) => {
    before.call(m, s, gl);
    s.uniforms.rimPower = { value: strength };
    s.fragmentShader = `uniform float rimPower;\n${s.fragmentShader}`.replace(
      '#include <opaque_fragment>',
      `float rimEdge = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
      outgoingLight += mix(diffuseColor.rgb, vec3(0.85, 0.95, 1.0), 0.55) * rimEdge * rimPower * (0.45 + 0.55 * normal.y);
      #include <opaque_fragment>`);
  };
  m.defines = { ...m.defines, KB_OWN_RIM: '' };
  m.customProgramCacheKey = () => `rim-${name}`;
}

/** Hacia dónde van brazo y antebrazo en cada golpe: [hacia fuera, arriba, adelante]. */
const STRIKE: Record<'straight' | 'hook' | 'uppercut', { upper: number[]; fore: number[]; palm: number[] }> = {
  straight: { upper: [-0.18, 0.02, 1], fore: [-0.18, 0.05, 1], palm: [0, -1, 0] },
  hook: { upper: [0.75, 0.08, 0.75], fore: [-0.9, 0.06, 0.55], palm: [0, -1, -0.2] },
  uppercut: { upper: [-0.1, -0.25, 1], fore: [-0.2, 1, 0.45], palm: [0, 0, -1] },
};

/** Sombra de contacto: oscura bajo los pies y que se apaga suave hacia fuera. Sin sombras de verdad es lo que asienta al muñeco en el suelo. */
const shadowGeo = new THREE.PlaneGeometry(1.05, 1.05);
let shadowTex: THREE.Texture | null = null;
function contactShadow() {
  if (shadowTex) return shadowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, a] of [[0, 1], [0.22, 0.86], [0.45, 0.5], [0.7, 0.17], [1, 0]]) r.addColorStop(at, `rgba(0, 0, 0, ${a})`);
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  shadowTex = new THREE.CanvasTexture(c);
  return shadowTex;
}

/** Borde de arriba de los párpados en el modelo: se cierran desde ahí. */
const LID_TOP = 0.323;
/** Lo que caen los párpados en reposo según el gesto. */
const LID_REST: Record<string, number> = { sonrisa: 0, serio: 0.2, fiero: 0.26 };
const limit = (v: number, m: number) => Math.max(-m, Math.min(m, v));

/**
 * Personaje articulado que copia una pose de 33 puntos.
 * Solo toma las direcciones de los huesos: las proporciones cartoon son siempre las del personaje.
 */
export class Rig {
  readonly group = new THREE.Group();
  private parts: Record<string, THREE.Object3D> = {};
  private body = new THREE.Group();
  private materials: THREE.Material[] = [];
  private points: THREE.Vector3[] = Array.from({ length: 33 }, () => new THREE.Vector3());
  private ready = false;
  private strikes: Record<Hand, number> = { L: 0, R: 0 };
  private strokes: Record<Hand, keyof typeof STRIKE> = { L: 'straight', R: 'straight' };
  private blows: Record<Hand, { tilt: number; force: number }> = { L: { tilt: 0, force: 0.6 }, R: { tilt: 0, force: 0.6 } };
  private kicks: Record<Hand, { t: number; type: KickType }> = { L: { t: 0, type: 'front' }, R: { t: 0, type: 'front' } };
  /** Latigazo de la cabeza al recibir: x = hacia atrás, y = hacia el lado. */
  private snap = { x: 0, y: 0 };
  /** Lo que queda de cara de dolor, en segundos. */
  private hurt = 0;
  private hurting = false;
  /** Hacia dónde mira la cabeza de verdad; `level` es su inclinación normal, que cambia con cada persona y cámara. */
  private gaze = { yaw: 0, pitch: 0, roll: 0, level: 0, known: false };
  private feet: Record<Hand, { yaw: number; pitch: number }> = { L: { yaw: 0.18, pitch: 0 }, R: { yaw: -0.18, pitch: 0 } };
  private blink = 1 + Math.random() * 3;
  private lungs = Math.random() * 6;
  /** 0 descansado, 1 sin aire: respira más hondo y más deprisa. */
  effort = 0.2;
  private m = new THREE.Matrix4();
  private v = Array.from({ length: 12 }, () => new THREE.Vector3());
  private aimed = new THREE.Vector3();
  private skull = new THREE.Vector3();
  private wrist = new THREE.Vector3();
  private elbow = new THREE.Vector3();
  private look!: Look;
  private shadow: THREE.Mesh;
  /** Un óvalo más oscuro bajo cada pie: se encoge y se aclara al levantarlo. */
  private soles: Record<Hand, THREE.Mesh>;
  private stepAt: Record<Hand, THREE.Vector3> = { L: new THREE.Vector3(), R: new THREE.Vector3() };

  constructor(template: THREE.Object3D, look: Look, opts: { ghost?: number; castShadow?: boolean } = {}) {
    const byName = new Map<string, THREE.Material>();
    const material = (src: THREE.Material) => {
      const known = byName.get(src.name);
      if (known) return known;
      const color = (src as THREE.MeshStandardMaterial).color.clone();
      const m = src.name === 'gloves'
        ? new THREE.MeshPhongMaterial({ color, shininess: 70, specular: 0x555555 })
        : new THREE.MeshPhongMaterial({ color, shininess: 28, specular: 0x1c1c1c }); // brillo leve de juguete
      rim(m, src.name === 'gloves' ? 0.75 : 0.5, src.name === 'sleeve' ? 'shirt' : src.name);
      m.side = src.side;
      m.name = src.name;
      if (opts.ghost) {
        m.transparent = true;
        m.opacity = opts.ghost;
      }
      byName.set(src.name, m);
      this.materials.push(m);
      return m;
    };
    const take = (name: string, as = name) => {
      const node = template.getObjectByName(name)!.clone(true);
      node.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        let src = mesh.material as THREE.Material;
        // Las mangas, aparte: sin mangas se tiñen del color de la piel.
        if (name === 'upperArm' && src.name === 'shirt') {
          src = src.clone();
          src.name = 'sleeve';
        }
        mesh.material = material(src);
        mesh.castShadow = !!opts.castShadow;
      });
      this.parts[as] = node;
      this.body.add(node);
    };
    take('head');
    take('torso');
    take('pelvis');
    for (const n of ['upperArm', 'foreArm', 'glove', 'thigh', 'shin', 'shoe']) {
      take(n, `${n}L`);
      take(n, `${n}R`);
    }
    this.parts.gloveL.scale.x = -1;
    this.buildExtras(material);
    // Con sombras de verdad (PC) solo oscurece el contacto; sin ellas (móvil, tele) hace de sombra entera.
    const dark = (opacity: number, y: number) => {
      const m = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ map: contactShadow(), transparent: true, opacity, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      return m;
    };
    this.shadow = dark(opts.castShadow ? 0.3 : 0.62, 0.015);
    this.soles = { L: dark(opts.castShadow ? 0.4 : 0.85, 0.017), R: dark(opts.castShadow ? 0.4 : 0.85, 0.017) };
    this.group.add(this.body, this.shadow, this.soles.L, this.soles.R);
    this.setLook(look);
  }

  /** Peinados y prendas que no vienen en el modelo: piezas sencillas pegadas a la cabeza y al tronco. */
  private extras: Record<string, THREE.Object3D> = {};
  private buildExtras(material: (src: THREE.Material) => THREE.Material) {
    const hair = this.materials.find((m) => m.name === 'hair') ?? material(Object.assign(new THREE.MeshStandardMaterial(), { name: 'hair' }));
    const shirt = this.materials.find((m) => m.name === 'shirt') ?? material(Object.assign(new THREE.MeshStandardMaterial(), { name: 'shirt' }));
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, at: THREE.Vector3, size: THREE.Vector3, rotX = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(at);
      m.scale.copy(size);
      m.rotation.x = rotX;
      m.castShadow = true;
      return m;
    };
    const head = this.parts.head;
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    // Rapado: una capa fina pegada al cráneo.
    const rapado = new THREE.Group();
    rapado.add(mesh(capGeo(1.5), hair, v(0, HC.y + 0.006, -0.008), v(HS.x + 0.007, HS.y + 0.007, HS.z + 0.007)));
    // Afro: volumen redondo y grande con algo de textura de rizo.
    const afro = new THREE.Group();
    afro.add(mesh(capGeo(1.78), hair, v(0, HC.y + 0.05, -0.04), v(0.3, 0.27, 0.27)));
    for (let i = 0; i < 26; i++) {
      const y = 1 - (i / 25) * 1.2;
      const a = i * 2.39996;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const p = v(Math.cos(a) * r, y, Math.sin(a) * r).applyAxisAngle(v(1, 0, 0), -0.42);
      if (p.z > 0.45 && p.y < 0.55) continue; // la cara, despejada
      afro.add(mesh(sphere, hair, v(p.x * 0.29, HC.y + 0.05 + p.y * 0.26, -0.04 + p.z * 0.26), v(0.055, 0.055, 0.055)));
    }
    // Coleta: el pelo corto del modelo y una cola que cae por la nuca.
    const coleta = new THREE.Group();
    const tail = [[0.4, -0.2, 0.05], [0.33, -0.26, 0.058], [0.25, -0.285, 0.052], [0.17, -0.29, 0.044], [0.1, -0.28, 0.034], [0.045, -0.265, 0.022]];
    for (const [y, z, r] of tail) coleta.add(mesh(sphere, hair, v(0, y, z), v(r, r * 1.25, r)));
    coleta.add(mesh(new THREE.TorusGeometry(0.04, 0.012, 8, 20), this.materials.find((m) => m.name === 'accent') ?? hair, v(0, 0.385, -0.215), v(1, 1, 1), 1.1));
    for (const [k, g] of Object.entries({ rapado, afro, coleta })) {
      g.name = `kb_${k}`;
      head.add(g);
      this.extras[k] = g;
    }
    // Capucha de la sudadera, caída sobre la espalda.
    const hood = new THREE.Group();
    hood.add(mesh(sphere, shirt, v(0, 0.405, -0.12), v(0.15, 0.09, 0.08), -0.35));
    hood.add(mesh(new THREE.TorusGeometry(0.088, 0.026, 10, 28), shirt, v(0, 0.43, -0.02), v(1.2, 1, 1.05), Math.PI / 2 - 0.15));
    // Cordones por delante: de frente es lo que dice «sudadera».
    const lace = this.materials.find((m) => m.name === 'white') ?? shirt;
    for (const k of [-1, 1]) hood.add(mesh(sphere, lace, v(k * 0.035, 0.34, 0.1), v(0.009, 0.06, 0.009), -0.25));
    hood.name = 'kb_sudadera';
    this.parts.torso.add(hood);
    this.extras.sudadera = hood;
  }

  setLook(look: Look) {
    this.look = look;
    const top = look.top ?? 'camiseta';
    for (const m of this.materials) {
      const key = m.name === 'sleeve' ? (top === 'tirantes' ? 'skin' : 'shirt') : TINTS[m.name];
      if (key) (m as THREE.MeshPhongMaterial).color.set((look[key] as string | undefined) ?? ACCENT);
    }
    const hairModel = BASE_HAIR[look.hair] ?? look.hair;
    this.parts.head.traverse((o) => {
      if (o.name.startsWith('hair_') && !o.name.startsWith(`hair_${hairModel}`)) o.visible = false;
      else if (o.name.startsWith('extra_') && !o.name.startsWith(`extra_${look.extra}`)) o.visible = false;
      else if (o.name.startsWith('face_') && !o.name.startsWith(`face_${this.hurting ? 'dolor' : look.face}`)) o.visible = false;
      else o.visible = true;
    });
    for (const [k, g] of Object.entries(this.extras)) g.visible = k === look.hair || k === top;
    this.body.scale.setScalar(look.height);
    this.parts.pelvis.scale.set(look.build, 1, look.build);
  }

  /** Exagera un golpe reconocido: la profundidad que ve una sola cámara siempre se queda corta. */
  strike(hand: Hand, type: PunchType = 'jab', { power = 0.6, up }: Blow = {}) {
    this.blows[hand] = { tilt: slope(type, up), force: power };
    this.strikes[hand] = 1;
    this.strokes[hand] = type === 'hook' || type === 'uppercut' ? type : 'straight';
  }

  kick(side: Hand, type: KickType) {
    this.kicks[side] = { t: 1, type };
  }

  /** La cabeza sale hacia el lado contrario al golpe. */
  jolt(power: number, side: number) {
    this.snap.x = -power;
    this.snap.y = side * power;
    this.hurt = 0.28 + power * 0.25;
  }

  /** Parpadeo, gesto al recibir y respiración: lo que hace que no parezca un muñeco. */
  private live(dt: number) {
    this.hurt = Math.max(0, this.hurt - dt);
    if (this.hurt > 0 !== this.hurting) {
      this.hurting = this.hurt > 0;
      this.setLook(this.look);
    }
    this.blink -= dt;
    if (this.blink < -0.16) this.blink = 1.6 + Math.random() * 3.6;
    const shut = this.blink < 0 ? Math.sin((Math.PI * -this.blink) / 0.16) : 0;
    const lid = Math.max(this.hurting ? 0.62 : LID_REST[this.look.face], shut);
    const lids = this.parts.head.getObjectByName('lids')!;
    lids.visible = lid > 0.03;
    lids.scale.y = Math.max(0.01, lid);
    lids.position.y = LID_TOP * (1 - lids.scale.y);
    this.lungs += dt * (1.7 + this.effort * 3.6);
    const breath = Math.sin(this.lungs) * (0.008 + this.effort * 0.02);
    this.parts.torso.scale.set(this.look.build * (1 + breath * 0.6), 1 + breath * 0.35, this.look.build * (1 + breath * 1.6));
  }

  /** La cabeza sigue a la del jugador: nariz y orejas dicen hacia dónde mira. */
  private face(world: Float32Array, dt: number) {
    const { gaze } = this;
    const at = (i: number, c: number) => (c ? -1 : 1) * world[i * 4 + c];
    const seen = Math.min(world[LM.nose * 4 + 3], world[LM.earL * 4 + 3], world[LM.earR * 4 + 3]) > 0.4;
    let yaw = 0, pitch = 0, roll = 0;
    if (seen) {
      const f = [0, 1, 2].map((c) => at(LM.nose, c) - (at(LM.earL, c) + at(LM.earR, c)) / 2);
      const far = Math.max(0.05, Math.hypot(...f));
      yaw = Math.asin(limit(f[0] / far, 0.98));
      const tip = Math.asin(limit(f[1] / far, 0.98));
      if (!gaze.known) gaze.level = tip;
      gaze.known = true;
      gaze.level += (tip - gaze.level) * (1 - Math.exp(-dt / 5));
      pitch = tip - gaze.level;
      roll = Math.atan2(at(LM.earL, 1) - at(LM.earR, 1), Math.max(0.05, Math.abs(at(LM.earL, 0) - at(LM.earR, 0))));
    }
    // El modelo preciso coloca mejor la cabeza, pero le tiembla más.
    const k = 1 - Math.exp(-dt / 0.11);
    gaze.yaw += (limit(yaw, 0.95) - gaze.yaw) * k;
    gaze.pitch += (limit(pitch, 0.5) - gaze.pitch) * k;
    gaze.roll += (limit(roll, 0.5) - gaze.roll) * k;
  }

  footPosition(side: Hand, out: THREE.Vector3) {
    return this.parts[`shoe${side}`].getWorldPosition(out);
  }

  setOpacity(o: number) {
    for (const m of this.materials) m.opacity = o;
  }

  handPosition(hand: Hand, out: THREE.Vector3) {
    return this.parts[`glove${hand}`].getWorldPosition(out);
  }

  /** `world`: pose en ejes de MediaPipe. `tau`: suavizado en segundos entre fotogramas de red. */
  update(world: Float32Array, dt: number, tau = 0.035) {
    const k = this.ready ? 1 - Math.exp(-dt / tau) : 1;
    this.ready = true;
    const p = this.points;
    const [t] = this.v;
    for (let i = 0; i < 33; i++) {
      p[i].lerp(t.set(world[i * 4], -world[i * 4 + 1], -world[i * 4 + 2]), k);
    }
    const { parts, v, aimed } = this;
    const [, dir, spine, across, chest, hipLine, a, b, c, z, x] = v;

    spine.addVectors(p[LM.shoulderL], p[LM.shoulderR]).sub(p[LM.hipL]).sub(p[LM.hipR]).normalize();
    across.subVectors(p[LM.shoulderL], p[LM.shoulderR]).normalize();
    hipLine.subVectors(p[LM.hipL], p[LM.hipR]).setY(0).normalize();
    chest.copy(spine).multiplyScalar(L.torso);

    const orient = (o: THREE.Object3D, up: THREE.Vector3, right: THREE.Vector3) => {
      z.crossVectors(right, up).normalize();
      x.crossVectors(up, z).normalize();
      this.m.makeBasis(x, up, z);
      o.quaternion.setFromRotationMatrix(this.m);
    };
    this.live(dt);
    parts.torso.position.set(0, 0, 0);
    orient(parts.torso, spine, across);
    // La cadera gira con las piernas y no con los hombros: el cuerpo se retuerce por la cintura.
    a.copy(spine).lerp(UP, 0.6).normalize();
    orient(parts.pelvis, a, hipLine);

    // La cabeza acompaña al tronco solo en parte: hacia dónde mira lo dice la del jugador.
    parts.head.position.copy(chest);
    a.copy(spine).lerp(UP, 0.55).normalize();
    b.set(1, 0, 0);
    orient(parts.head, a, b);
    this.face(world, dt);
    const { gaze } = this;
    parts.head.rotateY(gaze.yaw);
    parts.head.rotateX(-gaze.pitch);
    parts.head.rotateZ(gaze.roll * 0.7);
    const { snap } = this;
    if (Math.abs(snap.x) > 0.002) {
      parts.head.rotateX(snap.x * 0.75);
      parts.head.rotateY(snap.y * 0.8);
      const calm = Math.exp(-dt / 0.13);
      snap.x *= calm;
      snap.y *= calm;
    }

    this.skull.copy(chest).add(t.set(0, 0.235, 0).applyQuaternion(parts.head.quaternion));
    let lowest = 1e9;
    for (const hand of ['L', 'R'] as Hand[]) {
      const o = hand === 'L' ? 0 : 1;
      const k2 = hand === 'L' ? 1 : -1;
      const s = this.strikes[hand];
      const blow = this.blows[hand];
      if (s > 0) this.strikes[hand] = Math.max(0, s - dt / (0.34 - 0.08 * blow.force));
      const stroke = STRIKE[this.strokes[hand]];
      // Sale de golpe y recoge más despacio.
      const reach = Math.sin(Math.PI * (1 - Math.min(1, s)) ** 0.6) * (0.78 + 0.14 * blow.force);
      const toward = (d: number[], tilt = 0) => t.set(k2 * d[0], d[1] + tilt, d[2]);
      // El golpe se exagera solo si el brazo ya va hacia ahí: si el reconocido no es el que se ve, manda la postura del jugador.
      const follow = (d: THREE.Vector3, to: THREE.Vector3) => {
        const w = reach * Math.min(1, Math.max(0, (d.dot(to.normalize()) + 0.2) / 0.9));
        if (w > 0) d.lerp(to, w).normalize();
      };

      a.copy(chest).addScaledVector(across, k2 * L.shoulder * this.look.build * 0.98);
      const upper = parts[`upperArm${hand}`];
      upper.position.copy(a);
      dir.subVectors(p[LM.elbowL + o], p[LM.shoulderL + o]).normalize();
      if (reach) follow(dir, toward(stroke.upper, blow.tilt));
      aimed.copy(dir);
      b.copy(a).addScaledVector(dir, L.upper);
      const fore = parts[`foreArm${hand}`];
      fore.position.copy(b);
      dir.subVectors(p[LM.wristL + o], p[LM.elbowL + o]).normalize();
      if (reach) follow(dir, toward(stroke.fore, blow.tilt * (this.strokes[hand] === 'hook' ? 0.3 : 1)));
      // La cabeza es grande y los brazos cortos: el guante se apoya en la cara, no la atraviesa.
      const { skull, wrist, elbow } = this;
      wrist.copy(b).addScaledVector(dir, L.fore);
      t.copy(wrist).addScaledVector(dir, 0.12).sub(skull);
      const inside = CLEAR - t.length();
      if (inside > 0) {
        t.z += 0.12; // antes hacia delante que hacia los lados
        wrist.addScaledVector(t.normalize(), inside);
        bend(a, wrist, L.upper, L.fore, t.subVectors(b, a), elbow);
        aimed.subVectors(elbow, a).normalize();
        b.copy(elbow);
        fore.position.copy(b);
        dir.subVectors(wrist, b).normalize();
      }
      // El bíceps mira hacia donde dobla el codo; con el brazo recto, hacia arriba y adelante.
      aim(upper.quaternion, aimed, t.copy(dir).addScaledVector(SOFT, 0.3));
      aim(fore.quaternion, dir, t.copy(aimed).negate().addScaledVector(SOFT, 0.3));
      const glove = parts[`glove${hand}`];
      glove.position.copy(b).addScaledVector(dir, L.fore);
      // Palmas enfrentadas en guardia, hacia abajo al estirar y según el golpe al pegar.
      c.set(-k2, 0, -0.45).lerp(t.set(0, -1, 0), Math.max(0, dir.z));
      if (reach) c.lerp(toward(stroke.palm), reach);
      x.crossVectors(dir, c).normalize();
      if (x.lengthSq() > 0.5) glove.quaternion.setFromRotationMatrix(this.m.makeBasis(x, dir, z.crossVectors(x, dir)));
      else glove.quaternion.copy(fore.quaternion);
      const g = 1 + reach * (0.12 + 0.25 * blow.force);
      glove.scale.set(hand === 'L' ? -g : g, g, g);

      c.copy(hipLine).multiplyScalar(k2 * L.hip * this.look.build);
      const thigh = parts[`thigh${hand}`];
      thigh.position.copy(c);
      dir.subVectors(p[LM.kneeL + o], p[LM.hipL + o]).normalize();
      const kick = this.kicks[hand];
      if (kick.t > 0) kick.t = Math.max(0, kick.t - dt / 0.42);
      const lift = Math.sin(Math.PI * kick.t);
      const high = kick.type === 'round' ? 0.55 : 0.12;
      // La circular entra desde fuera; la frontal va recta.
      const from = kick.type === 'round' ? k2 * (kick.t - 0.45) * 1.6 : 0;
      if (lift > 0) dir.lerp(t.set(from, high, 0.9).normalize(), lift * 0.95).normalize();
      aimed.copy(dir);
      c.addScaledVector(dir, L.thigh);
      const shin = parts[`shin${hand}`];
      shin.position.copy(c);
      dir.subVectors(p[LM.ankleL + o], p[LM.kneeL + o]).normalize();
      if (lift > 0) dir.lerp(t.set(from * 0.7, high + 0.12, 0.9).normalize(), lift * 0.95).normalize();
      // La rótula, hacia donde dobla la rodilla.
      aim(thigh.quaternion, aimed, t.copy(dir).negate().addScaledVector(FRONT, 0.3));
      aim(shin.quaternion, dir, t.copy(aimed).addScaledVector(FRONT, 0.3));
      c.addScaledVector(dir, L.shin);
      const shoe = parts[`shoe${hand}`];
      shoe.position.copy(c);
      // En el aire el pie acompaña a la espinilla y enseña la suela.
      const air = dir.z > 0 ? Math.min(1, Math.max(0, dir.y + 0.75) / 0.75) : 0;
      const foot = this.feet[hand];
      const [heel, toe] = [LM.heelL + o, LM.footL + o];
      const calm = 1 - Math.exp(-dt / 0.2);
      if (Math.min(world[heel * 4 + 3], world[toe * 4 + 3]) > 0.5) {
        const [fx, fy, fz] = [p[toe].x - p[heel].x, p[toe].y - p[heel].y, p[toe].z - p[heel].z];
        // De frente a la cámara el fondo del pie casi no se mide: con menos de 9 cm salía torcido del todo.
        foot.yaw += (limit(Math.atan2(fx, Math.max(0.09, fz)), 0.75) - foot.yaw) * calm;
        // Solo de puntillas de verdad: con el pie plano la cámara baila unos grados.
        foot.pitch += (Math.max(0, Math.min(0.7, Math.atan2(-fy, Math.hypot(fx, fz)) - 0.4)) - foot.pitch) * calm;
      } else {
        foot.yaw += (k2 * 0.2 - foot.yaw) * calm;
        foot.pitch -= foot.pitch * calm;
      }
      shoe.rotation.set(-1.35 * air + foot.pitch * (1 - air), foot.yaw * (1 - air), 0, 'YXZ');
      lowest = Math.min(lowest, c.y);
      this.stepAt[hand].copy(c);
    }
    // El pie más bajo toca el suelo: agacharse baja el cuerpo y las rodillas no lo hacen flotar.
    this.body.position.y = (0.085 - lowest) * this.look.height;
    // Las sombras van donde están los pies, no donde está el centro del muñeco.
    const h = this.look.height;
    const { L: fl, R: fr } = this.stepAt;
    this.shadow.position.set((fl.x + fr.x) * 0.5 * h, 0.015, (fl.z + fr.z) * 0.5 * h);
    this.shadow.scale.set(this.look.build * 0.95, 0.8, 1);
    for (const hand of ['L', 'R'] as Hand[]) {
      const at = this.stepAt[hand];
      const lift = (at.y - lowest) * h;
      const sole = this.soles[hand];
      sole.position.set(at.x * h, 0.017, at.z * h);
      sole.scale.setScalar(Math.max(0, 0.42 * (1 + lift * 0.8) * (1 - lift * 2.4)));
    }
  }

  dispose() {
    this.materials.forEach((m) => m.dispose());
    for (const g of Object.values(this.extras)) {
      g.traverse((o) => {
        const geo = (o as THREE.Mesh).geometry;
        if (geo && geo !== sphere) geo.dispose();
      });
    }
    for (const m of [this.shadow, this.soles.L, this.soles.R]) (m.material as THREE.Material).dispose();
  }
}
