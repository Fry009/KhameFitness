import * as THREE from 'three';
import { LM, type Hand } from '../pose/types';
import type { Look } from './looks';

const L = { shoulder: 0.185, hip: 0.095, torso: 0.42, upper: 0.2, fore: 0.19, thigh: 0.28, shin: 0.28 };
const UP = new THREE.Vector3(0, 1, 0);
const TINTS: Record<string, keyof Look> = {
  skin: 'skin', hair: 'hairColor', shirt: 'shirt', shorts: 'shorts', gloves: 'gloves', eyes: 'eyes',
};
const shadowGeo = new THREE.CircleGeometry(0.42, 24);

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
  private m = new THREE.Matrix4();
  private v = Array.from({ length: 12 }, () => new THREE.Vector3());
  private look!: Look;
  private shadow: THREE.Mesh;

  constructor(template: THREE.Object3D, look: Look, opts: { ghost?: number; castShadow?: boolean } = {}) {
    const byName = new Map<string, THREE.Material>();
    const material = (src: THREE.Material) => {
      const known = byName.get(src.name);
      if (known) return known;
      const color = (src as THREE.MeshStandardMaterial).color.clone();
      const m = src.name === 'gloves'
        ? new THREE.MeshPhongMaterial({ color, shininess: 70, specular: 0x555555 })
        : new THREE.MeshPhongMaterial({ color, shininess: 28, specular: 0x1c1c1c }); // brillo leve de juguete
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
        mesh.material = material(mesh.material as THREE.Material);
        mesh.castShadow = !!opts.castShadow;
      });
      this.parts[as] = node;
      this.body.add(node);
    };
    take('head');
    take('torso');
    for (const n of ['upperArm', 'foreArm', 'glove', 'thigh', 'shin', 'shoe']) {
      take(n, `${n}L`);
      take(n, `${n}R`);
    }
    this.parts.gloveL.scale.x = -1;
    this.shadow = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.015;
    this.group.add(this.body, this.shadow);
    this.setLook(look);
  }

  setLook(look: Look) {
    this.look = look;
    for (const m of this.materials) {
      const key = TINTS[m.name];
      if (key) (m as THREE.MeshPhongMaterial).color.set(look[key] as string);
    }
    this.parts.head.traverse((o) => {
      if (o.name.startsWith('hair_') && !o.name.startsWith(`hair_${look.hair}`)) o.visible = false;
      else if (o.name.startsWith('extra_') && !o.name.startsWith(`extra_${look.extra}`)) o.visible = false;
      else if (o.name.startsWith('face_') && !o.name.startsWith(`face_${look.face}`)) o.visible = false;
      else o.visible = true;
    });
    this.body.scale.setScalar(look.height);
    this.parts.torso.scale.set(look.build, 1, look.build);
  }

  /** Exagera un golpe reconocido: la profundidad que ve una sola cámara siempre se queda corta. */
  strike(hand: Hand) {
    this.strikes[hand] = 1;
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
    const { parts, v } = this;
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
    parts.torso.position.set(0, 0, 0);
    orient(parts.torso, spine, across);

    // La cabeza acompaña al tronco solo en parte y mira siempre hacia delante.
    parts.head.position.copy(chest);
    a.copy(spine).lerp(UP, 0.55).normalize();
    b.set(1, 0, 0).lerp(across, 0.35).normalize();
    orient(parts.head, a, b);

    let lowest = 1e9;
    for (const hand of ['L', 'R'] as Hand[]) {
      const o = hand === 'L' ? 0 : 1;
      const k2 = hand === 'L' ? 1 : -1;
      const s = this.strikes[hand];
      if (s > 0) this.strikes[hand] = Math.max(0, s - dt / 0.24);
      const reach = Math.sin(Math.PI * Math.min(1, s)) * 0.75;

      a.copy(chest).addScaledVector(across, k2 * L.shoulder * this.look.build * 0.98);
      const upper = parts[`upperArm${hand}`];
      upper.position.copy(a);
      dir.subVectors(p[LM.elbowL + o], p[LM.shoulderL + o]).normalize();
      if (reach) dir.lerp(t.set(-k2 * 0.18, 0.02, 1), reach).normalize();
      upper.quaternion.setFromUnitVectors(UP, dir);
      b.copy(a).addScaledVector(dir, L.upper);
      const fore = parts[`foreArm${hand}`];
      fore.position.copy(b);
      dir.subVectors(p[LM.wristL + o], p[LM.elbowL + o]).normalize();
      if (reach) dir.lerp(t.set(-k2 * 0.18, 0.05, 1), reach).normalize();
      fore.quaternion.setFromUnitVectors(UP, dir);
      const glove = parts[`glove${hand}`];
      glove.position.copy(b).addScaledVector(dir, L.fore);
      glove.quaternion.copy(fore.quaternion);
      const g = 1 + reach * 0.3;
      glove.scale.set(hand === 'L' ? -g : g, g, g);

      c.copy(hipLine).multiplyScalar(k2 * L.hip * this.look.build);
      const thigh = parts[`thigh${hand}`];
      thigh.position.copy(c);
      dir.subVectors(p[LM.kneeL + o], p[LM.hipL + o]).normalize();
      thigh.quaternion.setFromUnitVectors(UP, dir);
      c.addScaledVector(dir, L.thigh);
      const shin = parts[`shin${hand}`];
      shin.position.copy(c);
      dir.subVectors(p[LM.ankleL + o], p[LM.kneeL + o]).normalize();
      shin.quaternion.setFromUnitVectors(UP, dir);
      c.addScaledVector(dir, L.shin);
      const shoe = parts[`shoe${hand}`];
      shoe.position.copy(c);
      shoe.rotation.set(0, k2 * 0.18, 0);
      lowest = Math.min(lowest, c.y);
    }
    // El pie más bajo toca el suelo: agacharse baja el cuerpo y las rodillas no lo hacen flotar.
    this.body.position.y = (0.085 - lowest) * this.look.height;
    this.shadow.scale.setScalar(this.look.build);
  }

  dispose() {
    this.materials.forEach((m) => m.dispose());
    (this.shadow.material as THREE.Material).dispose();
  }
}
