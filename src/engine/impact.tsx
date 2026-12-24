import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

/** Impacto de cómic: estrella, anillo, resplandor y rayos que salen disparados. Siempre mira a la cámara. */
export class Impact {
  t = 1;
  size = 1;
  spin = 0;
  tint = '#ffd76a';
  /** Fuerza del resplandor: en primera persona, a tope taparía el golpe. */
  glow = 1;
  readonly at = new THREE.Vector3();
  hit(x: number, y: number, z: number, size: number, tint = '#ffd76a') {
    this.at.set(x, y, z);
    this.t = 0;
    this.size = size;
    this.spin = Math.random() * 6;
    this.tint = tint;
  }
}
const RAYS = 14;
const o = new THREE.Object3D();

export function ImpactMesh({ impact }: { impact: Impact }) {
  const group = useRef<THREE.Group>(null);
  const star = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const halo = useRef<THREE.Mesh>(null);
  const rays = useRef<THREE.InstancedMesh>(null);
  const { shape, ray, glow } = useMemo(() => {
    const s = new THREE.Shape();
    for (let i = 0; i <= 18; i++) {
      const r = i % 2 ? 0.12 : 0.25 + (i % 4 ? 0.07 : 0);
      const a = (i / 18) * Math.PI * 2;
      if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    // Rayo: rombo fino con la punta hacia fuera.
    const ray = new THREE.BufferGeometry();
    ray.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.3, 0.02, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0.3, -0.02, 0], 3));
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    return { shape: new THREE.ShapeGeometry(s), ray, glow: new THREE.CanvasTexture(c) };
  }, []);
  useEffect(() => () => { shape.dispose(); ray.dispose(); glow.dispose(); }, [shape, ray, glow]);
  useFrame(({ camera }, dt) => {
    impact.t = Math.min(1, impact.t + dt / 0.34);
    const { t, size, spin } = impact;
    const g = group.current!;
    g.visible = t < 1;
    if (!g.visible) return;
    g.position.copy(impact.at);
    g.quaternion.copy(camera.quaternion);
    g.scale.setScalar(size);
    const out = 1 - (1 - t) ** 3;
    const fade = (m: THREE.Mesh, v: number) => { (m.material as THREE.MeshBasicMaterial).opacity = v; };
    star.current!.rotation.z = spin + t * 0.5;
    star.current!.scale.setScalar(0.55 + out * 0.6);
    fade(star.current!, Math.max(0, 1 - t * 1.6) * (0.4 + 0.6 * impact.glow));
    ring.current!.scale.setScalar(0.4 + out * 2.3);
    fade(ring.current!, (1 - t) * 0.9);
    halo.current!.scale.setScalar(1.1 + out * 0.7);
    fade(halo.current!, (1 - t) ** 2 * 0.75 * impact.glow);
    (halo.current!.material as THREE.MeshBasicMaterial).color.set(impact.tint);
    (rays.current!.material as THREE.MeshBasicMaterial).color.set(impact.tint).multiplyScalar(1.6);
    fade(rays.current!, 1 - t * t);
    for (let i = 0; i < RAYS; i++) {
      const k = ((i * 37) % 11) / 11;
      const a = spin + (i / RAYS) * Math.PI * 2 + k * 0.3;
      const d = 0.14 + out * (0.4 + k * 0.45);
      o.position.set(Math.cos(a) * d, Math.sin(a) * d, 0);
      o.rotation.set(0, 0, a);
      o.scale.set((0.18 + k * 0.3) * (1 - t), 1 - t * 0.5, 1);
      o.updateMatrix();
      rays.current!.setMatrixAt(i, o.matrix);
    }
    rays.current!.instanceMatrix.needsUpdate = true;
  });
  const flat = { transparent: true, depthTest: false, depthWrite: false, toneMapped: false } as const;
  return (
    <group ref={group} visible={false}>
      <mesh ref={halo} renderOrder={4}><planeGeometry /><meshBasicMaterial map={glow} blending={THREE.AdditiveBlending} {...flat} /></mesh>
      <mesh ref={ring} renderOrder={5}><ringGeometry args={[0.215, 0.235, 40]} /><meshBasicMaterial color="#ffffff" {...flat} /></mesh>
      <instancedMesh ref={rays} args={[ray, undefined, RAYS]} renderOrder={6} frustumCulled={false}><meshBasicMaterial side={THREE.DoubleSide} {...flat} /></instancedMesh>
      <mesh ref={star} geometry={shape} renderOrder={7}><meshBasicMaterial color="#fff6cf" {...flat} /></mesh>
    </group>
  );
}
