import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

/** Impacto de cómic: una estrella que estalla y un anillo que se abre. Siempre mira a la cámara. */
export class Impact {
  t = 1;
  size = 1;
  spin = 0;
  readonly at = new THREE.Vector3();
  hit(x: number, y: number, z: number, size: number) {
    this.at.set(x, y, z);
    this.t = 0;
    this.size = size;
    this.spin = Math.random() * 6;
  }
}
export function ImpactMesh({ impact }: { impact: Impact }) {
  const star = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const shape = useMemo(() => {
    const s = new THREE.Shape();
    for (let i = 0; i <= 18; i++) {
      const r = i % 2 ? 0.12 : 0.25 + (i % 4 ? 0.07 : 0);
      const a = (i / 18) * Math.PI * 2;
      if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    return new THREE.ShapeGeometry(s);
  }, []);
  useEffect(() => () => shape.dispose(), [shape]);
  useFrame(({ camera }, dt) => {
    impact.t = Math.min(1, impact.t + dt / 0.26);
    const { t, size } = impact;
    for (const m of [star.current!, ring.current!]) {
      m.visible = t < 1;
      m.position.copy(impact.at);
      m.quaternion.copy(camera.quaternion);
      (m.material as THREE.MeshBasicMaterial).opacity = 1 - t * t;
    }
    star.current!.rotateZ(impact.spin);
    star.current!.scale.setScalar(size * (0.5 + Math.sqrt(t) * 0.7));
    ring.current!.scale.setScalar(size * (0.4 + Math.sqrt(t) * 2));
  });
  return (
    <>
      <mesh ref={star} geometry={shape} renderOrder={5}><meshBasicMaterial color="#fff3b8" transparent depthTest={false} toneMapped={false} /></mesh>
      <mesh ref={ring} renderOrder={4}><ringGeometry args={[0.215, 0.235, 40]} /><meshBasicMaterial color="#ffffff" transparent depthTest={false} /></mesh>
    </>
  );
}
