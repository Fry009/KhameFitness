import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { LM } from '../pose/types';
import { input } from './input';

const COLORS = { core: '#eafcff', edge: '#38c6ff' };
const FLIGHT = 0.95;

/** Onda Khame: bola que crece entre las manos al cargar y rayo que sale disparado. */
export class WaveFx {
  /** 0..1, energía acumulada. */
  charge = 0;
  t = 1;
  readonly from = new THREE.Vector3();
  length = 10;
  fire(to: number) {
    this.t = 0;
    this.length = to;
  }
}

export function WaveMesh({ fx }: { fx: WaveFx }) {
  const orb = useRef<THREE.Group>(null);
  const beam = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  const head = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const tip = useMemo(() => new THREE.Vector3(), []);
  const shown = useRef(0);
  const mats = useMemo(() => {
    const make = (color: string, opacity: number, gain: number) => new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(gain), transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    const swirl = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { t: { value: 0 }, a: { value: 1 }, tint: { value: new THREE.Color(COLORS.edge).multiplyScalar(1.7) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
      fragmentShader: /* glsl */`
        uniform float t, a; uniform vec3 tint; varying vec2 vUv;
        void main() {
          float band = sin( vUv.x * 12.566 + vUv.y * 26. - t * 34. ) * .5 + .5;
          gl_FragColor = vec4( tint, pow( band, 3. ) * a * smoothstep( 0., .08, vUv.y ) );
          #include <colorspace_fragment>
        }`,
    });
    return { ring: make('#bff3ff', 0.9, 1.3), core: make(COLORS.core, 0.9, 1.3), glow: make(COLORS.edge, 0.32, 1.1), beam: make('#9fe6ff', 0.7, 1.1), halo: make('#1f8fff', 0.5, 1.1), swirl };
  }, []);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  useFrame(({ camera, clock }, raw) => {
    const dt = Math.min(raw, 0.05);
    const time = clock.elapsedTime;
    shown.current += (fx.charge - shown.current) * (1 - Math.exp(-dt / 0.08));
    fx.t = Math.min(1, fx.t + dt / FLIGHT);
    // Entre las dos manos del jugador, delante de la cámara.
    const w = input.world;
    const cx = (w[LM.shoulderL * 4] + w[LM.shoulderR * 4]) / 2;
    const cy = (w[LM.shoulderL * 4 + 1] + w[LM.shoulderR * 4 + 1]) / 2;
    const mid = (c: number) => (w[LM.wristL * 4 + c] + w[LM.wristR * 4 + c]) / 2;
    fx.from.set(-(mid(0) - cx) * 0.8, Math.min(-0.16, -(mid(1) - cy) * 0.7 - 0.22), -0.95).applyQuaternion(camera.quaternion).add(camera.position);

    const flying = fx.t < 1;
    const size = flying ? 0.13 * (1 - fx.t) + 0.03 : shown.current * 0.07;
    const o = orb.current!;
    o.visible = size > 0.01;
    o.position.copy(fx.from);
    o.scale.setScalar(size * (1 + Math.sin(time * 22) * 0.08));
    const b = beam.current!;
    b.visible = flying;
    light.current!.position.copy(fx.from);
    light.current!.intensity = flying ? 9 * (1 - fx.t) : shown.current * 2;
    const h = head.current!;
    const r = ring.current!;
    h.visible = flying && fx.t < 0.34;
    r.visible = flying && fx.t >= 0.3;
    if (!flying) return;
    // Sale disparada: la cabeza de energía va por delante y el rayo la sigue; al llegar, un anillo de choque.
    const reach = 1 - (1 - Math.min(1, fx.t / 0.3)) ** 2;
    const far = Math.max(0.1, fx.length + fx.from.z);
    tip.copy(fx.from).z -= far * reach;
    h.position.copy(tip);
    h.scale.setScalar(0.34 * (1 + Math.sin(time * 40) * 0.12));
    const boom = Math.max(0, (fx.t - 0.3) / 0.45);
    r.position.copy(fx.from).z -= far;
    r.scale.setScalar(0.4 + boom * 3.4);
    mats.ring.opacity = 0.9 * Math.max(0, 1 - boom);
    const thick = Math.min(1, fx.t / 0.1) * Math.min(1, (1 - fx.t) / 0.4) * (1 + Math.sin(time * 60) * 0.06);
    b.position.copy(fx.from);
    b.scale.set(thick, thick, Math.max(0.1, far * reach));
    spin.current!.rotation.z = time * 9;
    mats.swirl.uniforms.t.value = time;
    mats.swirl.uniforms.a.value = Math.min(1, (1 - fx.t) * 2.5);
  });
  return (
    <>
      <pointLight ref={light} color={COLORS.edge} distance={9} intensity={0} />
      <group ref={orb}>
        <mesh material={mats.core} renderOrder={6}><sphereGeometry args={[0.55, 20, 14]} /></mesh>
        <mesh material={mats.glow} renderOrder={5}><sphereGeometry args={[1, 20, 14]} /></mesh>
        <mesh material={mats.glow} renderOrder={5}><sphereGeometry args={[1.5, 20, 14]} /></mesh>
      </group>
      <group ref={head} visible={false}>
        <mesh material={mats.core} renderOrder={8}><sphereGeometry args={[0.6, 18, 12]} /></mesh>
        <mesh material={mats.glow} renderOrder={7}><sphereGeometry args={[1.1, 18, 12]} /></mesh>
      </group>
      <mesh ref={ring} visible={false} material={mats.ring} renderOrder={8}><ringGeometry args={[0.8, 1, 40]} /></mesh>
      {/* Mide 1 de largo hacia −z y se estira hasta el objetivo. */}
      <group ref={beam} visible={false}>
        <mesh material={mats.beam} rotation-x={-Math.PI / 2} position-z={-0.5} renderOrder={6}><cylinderGeometry args={[0.26, 0.05, 1, 20, 1, true]} /></mesh>
        <mesh material={mats.halo} rotation-x={-Math.PI / 2} position-z={-0.5} renderOrder={5}><cylinderGeometry args={[0.5, 0.1, 1, 20, 1, true]} /></mesh>
        <group ref={spin}><mesh material={mats.swirl} rotation-x={-Math.PI / 2} position-z={-0.5} renderOrder={7}><cylinderGeometry args={[0.62, 0.12, 1, 28, 1, true]} /></mesh></group>
      </group>
    </>
  );
}
