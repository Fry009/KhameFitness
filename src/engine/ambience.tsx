import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { seeded } from '../audio/songs';

/** Partículas del aire. Se repiten alrededor de la cámara, así que valen para un camino infinito. */
export const AIR = {
  polen: { color: '#fffbe0', size: 0.045, wind: [0.25, 0.08, 0.1], count: 150, add: false },
  hojas: { color: '#ffe36b', size: 0.07, wind: [0.5, -0.3, 0.2], count: 110, add: false },
  arena: { color: '#fff0c4', size: 0.04, wind: [1.1, 0.03, 0.2], count: 190, add: false },
  cristal: { color: '#a8f4ff', size: 0.06, wind: [0.05, 0.14, 0.04], count: 170, add: true },
  ascuas: { color: '#ffb13d', size: 0.06, wind: [0.2, 0.75, 0.1], count: 180, add: true },
  luces: { color: '#ffe9a8', size: 0.05, wind: [0.15, 0.1, 0.05], count: 130, add: true },
  datos: { color: '#7dffe0', size: 0.045, wind: [0, 0.5, 0], count: 150, add: true },
} as const;

export function Air({ kind }: { kind: keyof typeof AIR }) {
  const def = AIR[kind];
  const geo = useMemo(() => {
    const r = seeded(def.count);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: def.count * 3 }, () => r()), 3));
    g.setAttribute('seed', new THREE.BufferAttribute(Float32Array.from({ length: def.count }, () => r()), 1));
    return g;
  }, [def]);
  const mat = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: def.add ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { t: { value: 0 }, tint: { value: new THREE.Color(def.color).multiplyScalar(def.add ? 1.5 : 1) }, size: { value: def.size }, wind: { value: new THREE.Vector3(...def.wind) }, tall: { value: 1 } },
    vertexShader: /* glsl */`
      uniform float t, size, tall; uniform vec3 wind; attribute float seed; varying float a;
      void main() {
        vec3 box = vec3( 16., 7., 18. );
        vec3 p = position * box + wind * t * ( .6 + seed * .8 ) + vec3( sin( t * .7 + seed * 40. ), sin( t * .9 + seed * 70. ) * .5, 0. ) * .35;
        p = mod( p - cameraPosition, box ) - box * .5 + cameraPosition;
        vec4 v = viewMatrix * vec4( p, 1. );
        gl_Position = projectionMatrix * v;
        gl_PointSize = min( size * ( .5 + seed ) * tall * projectionMatrix[ 1 ][ 1 ] / max( .3, - v.z ), tall * .03 );
        // Se desvanece junto a la cámara y en el límite de la caja: nunca aparece de golpe.
        a = smoothstep( 1., 2.6, - v.z ) * ( 1. - smoothstep( 6., 9., - v.z ) ) * ( .55 + .45 * sin( t * 2. + seed * 50. ) ) * smoothstep( -.1, .3, p.y );
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 tint; varying float a;
      void main() {
        gl_FragColor = vec4( tint, a * smoothstep( .5, .12, length( gl_PointCoord - .5 ) ) );
        #include <colorspace_fragment>
      }`,
  }), [def]);
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  useFrame(({ gl }, dt) => {
    mat.uniforms.t.value += Math.min(dt, 0.05);
    mat.uniforms.tall.value = gl.domElement.height / 2;
  });
  return <points geometry={geo} material={mat} frustumCulled={false} />;
}

const REACH = 46;
/** Matas a los lados del camino, mecidas por el viento. Las mismas se recolocan por delante al avanzar. */
export function Tufts({ color, tip, count = 620, height = 0.34, from = 2.35, to = 13 }: { color: string; tip: string; count?: number; height?: number; from?: number; to?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const uniforms = useMemo(() => ({ kbT: { value: 0 }, kbZ: { value: 0 } }), []);
  const geo = useMemo(() => {
    const pos: number[] = [];
    const col: number[] = [];
    const [a, b] = [new THREE.Color(color), new THREE.Color(tip)];
    for (let i = 0; i < 5; i++) {
      const ang = i * 1.26;
      const [x, z] = [Math.cos(ang), Math.sin(ang)];
      const h = height * (0.7 + ((i * 7) % 5) * 0.1);
      const w = 0.035;
      pos.push(x * 0.05 - z * w, 0, z * 0.05 + x * w, x * 0.05 + z * w, 0, z * 0.05 - x * w, x * 0.17, h, z * 0.17);
      col.push(a.r, a.g, a.b, a.r, a.g, a.b, b.r, b.g, b.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    // Normales hacia arriba: la mata recibe la misma luz que el suelo y se funde con él.
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  }, [color, tip, height]);
  const mat = useMemo(() => {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    m.defines = { KB_OWN_RIM: '' };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = `uniform float kbT, kbZ;\n${s.vertexShader}`.replace('#include <project_vertex>', /* glsl */`
        vec4 kbW = instanceMatrix * vec4( transformed, 1. );
        kbW.z += ceil( ( kbZ + 3. - instanceMatrix[ 3 ].z ) / ${REACH}. - 1. ) * ${REACH}.;
        float kbSway = position.y * ( sin( kbT * 1.7 + kbW.x * .8 + kbW.z * .5 ) * .35 + sin( kbT * 3.9 + kbW.z * 2. ) * .12 );
        kbW.x += kbSway;
        vec4 mvPosition = viewMatrix * kbW;
        gl_Position = projectionMatrix * mvPosition;`);
    };
    return m;
  }, [uniforms]);
  useEffect(() => {
    const r = seeded(91);
    const o = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      // Más juntas cerca del camino, que es donde se miran.
      o.position.set((r() < 0.5 ? -1 : 1) * (from + r() ** 1.7 * (to - from)), 0, -r() * REACH);
      o.rotation.y = r() * 6;
      o.scale.setScalar(0.65 + r() * 0.8);
      o.updateMatrix();
      ref.current!.setMatrixAt(i, o.matrix);
    }
    ref.current!.instanceMatrix.needsUpdate = true;
  }, [count, from, to]);
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  useFrame(({ camera }, dt) => {
    uniforms.kbT.value += Math.min(dt, 0.05);
    uniforms.kbZ.value = camera.position.z;
  });
  return <instancedMesh ref={ref} args={[geo, mat, count]} frustumCulled={false} />;
}

type Shape = 'bosque' | 'templo' | 'volcan' | 'ciudad' | 'cueva' | 'futuro';
/** Siluetas del horizonte en dos planos, teñidas por la bruma: dan profundidad a cada mundo. */
export function Horizon({ shape, near, far }: { shape: Shape; near: string; far: string }) {
  const ref = useRef<THREE.Group>(null);
  const layers = useMemo(() => {
    const r = seeded(shape.length * 13);
    const base = {
      bosque: () => new THREE.SphereGeometry(1, 20, 10, 0, 7, 0, Math.PI / 2), templo: () => new THREE.ConeGeometry(1, 1, 4).translate(0, 0.5, 0),
      volcan: () => new THREE.CylinderGeometry(0.22, 1, 1, 9).translate(0, 0.5, 0), ciudad: () => new THREE.BoxGeometry(0.9, 1, 0.9).translate(0, 0.5, 0),
      cueva: () => new THREE.ConeGeometry(0.5, 1, 5).translate(0, 0.5, 0), futuro: () => new THREE.CylinderGeometry(0.35, 0.5, 1, 12).translate(0, 0.5, 0),
    }[shape]();
    const thin = shape === 'ciudad' || shape === 'cueva' || shape === 'futuro';
    const n = thin ? 46 : 20;
    return [[195, 1.5], [150, 1]].map(([dist, k], layer) => {
      const mesh = new THREE.InstancedMesh(base, new THREE.MeshBasicMaterial({ color: layer ? near : far, fog: false }), n);
      const o = new THREE.Object3D();
      for (let i = 0; i < n; i++) {
        const a = -Math.PI * 0.5 + ((i + r() * 0.7) / n - 0.5) * 2.7;
        const w = thin ? 7 + r() * 8 : 24 + r() * 22;
        o.position.set(Math.cos(a) * dist, -3, Math.sin(a) * dist);
        o.rotation.y = r() * 3;
        o.scale.set(w * k, (thin ? 9 + r() * 24 : 9 + r() * 15) * k, w * k);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      }
      mesh.frustumCulled = false;
      mesh.renderOrder = -9 + layer;
      (mesh.material as THREE.Material).depthWrite = false;
      return mesh;
    });
  }, [shape, near, far]);
  useEffect(() => () => layers.forEach((m) => { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); }), [layers]);
  useFrame(({ camera }) => { ref.current!.position.z = camera.position.z; });
  return <group ref={ref}>{layers.map((m) => <primitive key={m.uuid} object={m} />)}</group>;
}
