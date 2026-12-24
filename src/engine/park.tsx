import { useFrame, useLoader } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import { grain } from './shading';

export const HAZE = '#c9ecfb';
const RING_ONLY = ['stands', 'plaza'];

/** Cielo degradado: del azul de arriba a la bruma del horizonte. Acompaña siempre a la cámara. */
export function Sky({ top = '#2f8fe8', mid = '#7fcdf6', low = HAZE }: { top?: string; mid?: string; low?: string }) {
  const ref = useRef<THREE.Mesh>(null);
  const geo = useMemo(() => {
    const g = new THREE.SphereGeometry(300, 24, 24);
    const pos = g.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const [a, b, c] = [low, mid, top].map((x) => new THREE.Color(x));
    const out = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const h = pos.getY(i) / 300;
      if (h < 0.28) out.copy(a).lerp(b, Math.max(0, h / 0.28));
      else out.copy(b).lerp(c, Math.min(1, (h - 0.28) / 0.5));
      out.toArray(colors, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  }, [top, mid, low]);
  useEffect(() => () => geo.dispose(), [geo]);
  useFrame(({ camera }) => { ref.current!.position.copy(camera.position); });
  return (
    <mesh ref={ref} geometry={geo} renderOrder={-10} frustumCulled={false}>
      <meshBasicMaterial vertexColors side={THREE.BackSide} fog={false} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** Copia propia de un modelo con materiales baratos: el estándar de glTF pesa demasiado en una TV. */
export function toy(src: THREE.Object3D) {
  const made = new Map<THREE.Material, THREE.Material>();
  const root = src.clone(true);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (!made.has(m)) {
      const opts = { color: m.color, vertexColors: m.vertexColors };
      made.set(m, m.name.startsWith('glow') ? new THREE.MeshBasicMaterial({ ...opts, toneMapped: false })
        : m.name === 'cloud' ? new THREE.MeshLambertMaterial({ ...opts, emissive: '#dcecf7', emissiveIntensity: 0.32, fog: false })
          : Object.assign(new THREE.MeshLambertMaterial({ ...opts, side: m.side }), { defines: grain(0.26) }));
    }
    mesh.material = made.get(m)!;
  });
  return { root, materials: [...made.values()] };
}

/** Bahía Khame, modelada en Blender (art/park.py). `ring`: con la plaza y la grada alrededor del cuadrilátero. */
export function Park({ ring = false, only, position }: { ring?: boolean; only?: string[]; position?: [number, number, number] }) {
  const { scene } = useLoader(GLTFLoader, '/models/park.glb');
  const { root, materials } = useMemo(() => toy(scene), [scene]);
  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials]);
  const parts = useMemo(() => Object.fromEntries(root.children.map((c) => [c.name, c])), [root]);
  useEffect(() => {
    for (const [name, part] of Object.entries(parts)) {
      part.visible = only ? only.includes(name) : ring || !RING_ONLY.includes(name);
      part.traverse((o) => { o.receiveShadow = name === 'plaza'; });
    }
  }, [parts, ring, only]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    parts.clouds.position.x = Math.sin(t * 0.012) * 14;
    parts.balloon_a.position.set(-17 + Math.sin(t * 0.07) * 3, 14 + Math.sin(t * 0.4) * 0.5, -46);
    parts.balloon_b.position.set(16 + Math.sin(t * 0.05 + 2) * 4, 19 + Math.sin(t * 0.33 + 1) * 0.6, -70);
    parts.boat_a.position.set(-34 + ((t * 0.5) % 40), -2.55, -72);
    parts.boat_a.rotation.set(Math.sin(t * 0.9) * 0.05, 0, Math.sin(t * 0.7) * 0.05);
    parts.boat_b.position.set(-30 - Math.sin(t * 0.04) * 9, -2.55, -54);
    parts.boat_b.rotation.set(Math.sin(t * 0.8 + 1) * 0.06, 2.6, Math.sin(t) * 0.05);
  });
  return <primitive object={root} position={position ?? [0, 0, 0]} />;
}
