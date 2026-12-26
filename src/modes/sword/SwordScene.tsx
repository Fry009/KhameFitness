import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { audio } from '../../audio/audio';
import { BACKGROUND, seeded } from '../../audio/songs';
import { Air } from '../../engine/ambience';
import { Impact, ImpactMesh } from '../../engine/impact';
import { input } from '../../engine/input';
import { Debris } from '../../engine/physics';
import { DebrisMesh, Shake } from '../../engine/scene';
import { Sky } from '../../engine/park';
import { save } from '../../fitness/db';
import { useGameLoop, type Session } from '../../tv/session';
import { pop } from '../../tv/stage';
import { BLADE, type Blades, type Sword } from './blade';
import { CUT_Z, FAR_Z, type Bamboo, type SwordRun } from './run';

export const LEFT = '#ff4d5a';
export const RIGHT = '#3d8bff';
const STEEL = '#eef6ff';
const FOG = '#d9ead2';
const SLOTS = 14;
const PIECES = 10;
const RADIUS = 0.07;
const TRAIL = 12;
/** Tono de la hoja: cada espada el de su mano; a dos manos, acero. */
const tint = (s: Sword) => (s.hand === 'L' ? LEFT : s.hand === 'R' ? RIGHT : '#9fe8ff');

/** Caña: verde con brillo a un lado y un nudo oscuro arriba de cada tramo. Se repite a lo alto. */
function useBambooTexture() {
  return useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 128;
    const g = c.getContext('2d')!;
    const side = g.createLinearGradient(0, 0, 64, 0);
    side.addColorStop(0, '#4f8a2c');
    side.addColorStop(0.35, '#9ccc55');
    side.addColorStop(0.55, '#7fb342');
    side.addColorStop(1, '#3f6f22');
    g.fillStyle = side;
    g.fillRect(0, 0, 64, 128);
    g.fillStyle = 'rgba(255,255,220,0.18)';
    for (let i = 0; i < 9; i++) g.fillRect(Math.random() * 64, 0, 1, 128);
    g.fillStyle = '#35571c';
    g.fillRect(0, 6, 64, 5);
    g.fillStyle = 'rgba(220,240,170,0.7)';
    g.fillRect(0, 11, 64, 3);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
}

/** El bosque de alrededor: se mueve hacia el jugador, que camina entre las cañas. */
function Forest({ run, clock, texture }: { run: SwordRun; clock: { t: number }; texture: THREE.Texture }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const leaves = useRef<THREE.InstancedMesh>(null);
  const COUNT = 240;
  const LEAVES = 260;
  const SPAN = 70;
  const stalks = useMemo(() => {
    const r = seeded(91);
    return Array.from({ length: COUNT }, () => {
      const side = r() < 0.5 ? -1 : 1;
      return { x: side * (2.1 + r() ** 1.6 * 13), z: r() * SPAN, h: 6 + r() * 7, w: 0.6 + r() * 1.4, lean: (r() - 0.5) * 0.08, spin: r() * 6 };
    });
  }, []);
  const litter = useMemo(() => {
    const r = seeded(7);
    return Array.from({ length: LEAVES }, () => ({ x: (r() - 0.5) * 9, z: r() * SPAN, a: r() * 6, s: 0.08 + r() * 0.12, c: r() }));
  }, []);
  const mat = useMemo(() => {
    const t = texture.clone();
    t.repeat.set(1, 18);
    t.needsUpdate = true;
    return new THREE.MeshLambertMaterial({ map: t });
  }, [texture]);
  useEffect(() => () => mat.dispose(), [mat]);
  const o = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    const m = leaves.current!;
    const tones = ['#c7a44a', '#9bb04a', '#7d9a3c', '#d6b960'].map((c) => new THREE.Color(c));
    litter.forEach((l, i) => m.setColorAt(i, tones[Math.floor(l.c * tones.length)]));
    m.instanceColor!.needsUpdate = true;
  }, [litter]);
  useFrame(() => {
    const walked = clock.t * run.speed * 0.35;
    stalks.forEach((s, i) => {
      const z = 4 - ((s.z + walked) % SPAN);
      o.position.set(s.x, s.h / 2 - 0.05, z);
      o.rotation.set(s.lean, s.spin, s.lean * 0.6);
      o.scale.set(s.w, s.h, s.w);
      o.updateMatrix();
      ref.current!.setMatrixAt(i, o.matrix);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
    litter.forEach((l, i) => {
      o.position.set(l.x, 0.012, 4 - ((l.z + walked) % SPAN));
      o.rotation.set(-Math.PI / 2, 0, l.a);
      o.scale.setScalar(l.s);
      o.updateMatrix();
      leaves.current!.setMatrixAt(i, o.matrix);
    });
    leaves.current!.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <instancedMesh ref={ref} args={[undefined, undefined, COUNT]} frustumCulled={false} material={mat}>
        <cylinderGeometry args={[0.07, 0.08, 1, 10]} />
      </instancedMesh>
      <instancedMesh ref={leaves} args={[undefined, undefined, LEAVES]} frustumCulled={false}>
        <circleGeometry args={[1, 5]} />
        <meshLambertMaterial />
      </instancedMesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, -30]} receiveShadow>
        <planeGeometry args={[80, 90]} />
        <meshLambertMaterial color="#6f8f45" />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.005, -30]}>
        <planeGeometry args={[2.6, 90]} />
        <meshLambertMaterial color="#b49a6a" />
      </mesh>
    </>
  );
}

interface Piece { on: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; rz: number; spin: number; spinZ: number; h: number; gold: boolean; life: number; angle: number }

/** Una hoja: empuñadura, guarda y filo con estela. */
function SwordMesh({ index, blades, look }: { index: number; blades: Blades; look: string }) {
  const group = useRef<THREE.Group>(null);
  const s = blades.swords[index];
  const color = tint(s);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 2 * 3), 3));
    const alpha = new Float32Array(TRAIL * 2);
    for (let i = 0; i < TRAIL; i++) alpha[i * 2] = alpha[i * 2 + 1] = 1 - i / TRAIL;
    g.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
    const idx: number[] = [];
    for (let i = 0; i < TRAIL - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(idx);
    return g;
  }, []);
  const trailMat = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { tint: { value: new THREE.Color(color) }, strength: { value: 0 } },
    vertexShader: 'attribute float alpha; varying float a; void main(){ a = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 tint; uniform float strength; varying float a; void main(){ gl_FragColor = vec4(tint * 1.3, a * a * strength); }',
  }), [color]);
  useEffect(() => () => { geo.dispose(); trailMat.dispose(); }, [geo, trailMat]);
  const history = useMemo(() => Array.from({ length: TRAIL }, () => [new THREE.Vector3(), new THREE.Vector3()]), []);
  const dir = useMemo(() => new THREE.Vector3(), []);
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const started = useRef(false);
  useFrame(() => {
    const g = group.current!;
    g.visible = s.on;
    g.position.set(...s.grip);
    dir.set(s.tip[0] - s.grip[0], s.tip[1] - s.grip[1], s.tip[2] - s.grip[2]).normalize();
    g.quaternion.setFromUnitVectors(up, dir);
    // La estela: del medio de la hoja a la punta, en los últimos fotogramas.
    const [mid, tip] = history.pop()!;
    mid.set(...s.grip).lerp(new THREE.Vector3(...s.tip), 0.35);
    tip.set(...s.tip);
    history.unshift([mid, tip]);
    // Al empezar, o si la espada salta (se pierde la mano y vuelve), la estela no cruza la pantalla.
    for (let i = 1; i < TRAIL; i++) {
      if (!started.current || history[i][1].distanceTo(history[i - 1][1]) > 0.7) {
        history[i][0].copy(history[i - 1][0]);
        history[i][1].copy(history[i - 1][1]);
      }
    }
    started.current = true;
    const p = geo.attributes.position as THREE.BufferAttribute;
    history.forEach(([a, b], i) => {
      p.setXYZ(i * 2, a.x, a.y, a.z);
      p.setXYZ(i * 2 + 1, b.x, b.y, b.z);
    });
    p.needsUpdate = true;
    geo.computeBoundingSphere();
    trailMat.uniforms.strength.value = s.on ? Math.min(0.55, Math.max(0, (s.speed - 1.5) / 4)) : 0;
  });
  return (
    <>
      <group ref={group}>
        {/* Mano que la sujeta */}
        <mesh position={[0, -0.07, 0]} scale={[0.8, 1.3, 0.8]}><sphereGeometry args={[0.04, 16, 12]} /><meshPhongMaterial color={look} shininess={60} /></mesh>
        <mesh position={[0, -0.02, 0]}><cylinderGeometry args={[0.022, 0.024, 0.26, 10]} /><meshLambertMaterial color="#2a1d18" /></mesh>
        <mesh position={[0, 0.12, 0]} rotation-x={Math.PI / 2}><torusGeometry args={[0.045, 0.014, 8, 20]} /><meshPhongMaterial color="#e1b54a" shininess={90} /></mesh>
        <mesh position={[0, 0.13 + (BLADE - 0.13) / 2, 0]}>
          <boxGeometry args={[0.034, BLADE - 0.13, 0.008]} />
          <meshPhongMaterial color={STEEL} emissive={color} emissiveIntensity={0.55} shininess={120} specular="#ffffff" />
        </mesh>
        <mesh position={[0.019, 0.13 + (BLADE - 0.13) / 2, 0]}>
          <boxGeometry args={[0.006, BLADE - 0.14, 0.01]} />
          <meshBasicMaterial color={color} />
        </mesh>
      </group>
      <mesh geometry={geo} material={trailMat} frustumCulled={false} />
    </>
  );
}

export function SwordScene({ run, blades, session, onOver, clock }: { run: SwordRun; blades: Blades; session: Session; onOver: () => void; clock: { t: number } }) {
  const texture = useBambooTexture();
  const { lights, look } = { lights: save.get().profile.settings.lights, look: save.get().profile.look.gloves };
  const slots = useRef<(THREE.Group | null)[]>([]);
  const pieces = useRef<(THREE.Group | null)[]>([]);
  const state = useMemo(() => Array.from({ length: PIECES }, (): Piece => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0, spin: 0, spinZ: 0, h: 1, gold: false, life: 0, angle: 0 })), []);
  const next = useRef(0);
  const debris = useMemo(() => new Debris(120, 0.02), []);
  const impact = useMemo(() => new Impact(), []);
  const shake = useMemo(() => new Shake(), []);
  const swishAt = useRef([0, 0]);
  const mats = useMemo(() => Array.from({ length: SLOTS * 2 }, () => {
    const t = texture.clone();
    t.needsUpdate = true;
    return new THREE.MeshLambertMaterial({ map: t });
  }), [texture]);
  const pieceMats = useMemo(() => Array.from({ length: PIECES }, () => {
    const t = texture.clone();
    t.needsUpdate = true;
    return new THREE.MeshLambertMaterial({ map: t });
  }), [texture]);
  useEffect(() => () => [...mats, ...pieceMats].forEach((m) => m.dispose()), [mats, pieceMats]);

  useEffect(() => {
    input.free = true;
    audio.play(BACKGROUND.sword);
    return () => {
      input.free = false;
      audio.stop();
    };
  }, []);

  useGameLoop(session, (dt) => {
    clock.t += dt;
    const { body, world } = input;
    blades.update(world, dt, body.x, body.crouch);
    // Silbido al blandir, como mucho cada cuarto de segundo por espada.
    blades.swords.forEach((s, i) => {
      if (s.on && s.speed > 3 && clock.t - swishAt.current[i] > 0.28) {
        swishAt.current[i] = clock.t;
        audio.fx('swish', Math.min(1, (s.speed - 3) / 4));
      }
    });
    run.update(clock.t, blades.swords);
    for (const e of run.drain()) {
      if (e.e === 'cut') {
        const { b } = e;
        audio.fx('slice', Math.min(1, e.speed / 6));
        if (b.gold) audio.fx('coin');
        const z = run.z(b, clock.t);
        const p = state[next.current];
        next.current = (next.current + 1) % PIECES;
        Object.assign(p, {
          on: true, x: b.x, y: b.cutY, z, h: b.h - b.cutY, gold: b.gold, life: 2.2, angle: b.cutAngle,
          vx: b.push * (1 + e.speed * 0.35), vy: 1.2 + e.speed * 0.25, vz: -0.6, rx: 0, rz: 0, spin: (Math.random() - 0.5) * 3, spinZ: -b.push * (2 + e.speed),
        });
        debris.burst(b.x, b.cutY, z, 8 + Math.round(e.speed * 2), 1.8 + e.speed * 0.3, b.gold ? '#ffd84a' : '#a9d36a', 0.05);
        impact.glow = lights ? 0.6 : 0.2;
        impact.hit(b.x, b.cutY, z + 0.05, e.perfect ? 0.55 : 0.38, b.gold ? '#ffd84a' : e.perfect ? '#ffffff' : '#dff7c4');
        shake.hit(e.perfect ? 0.14 : 0.08);
        pop(b.gold ? `¡Bambú dorado! +${e.points}` : e.perfect ? `¡Corte perfecto! +${e.points}` : `+${e.points}`, b.gold || e.perfect ? 'great' : 'good', 520);
      } else if (e.e === 'miss') {
        audio.fx('miss');
        pop('Se escapó', 'bad', 450);
      } else pop(e.b.hand === 'L' ? '¡Con la roja!' : '¡Con la azul!', 'info', 500);
    }
    if (clock.t > run.duration) onOver();
  });

  useFrame(({ camera }, raw) => {
    const dt = Math.min(raw, 0.05);
    const { body } = input;
    camera.position.set(body.x * 0.5, 1.68 - body.crouch * 0.55, 0.62);
    camera.rotation.set(-0.2, 0, -body.lean * 0.08);
    shake.apply(camera, dt);
    debris.update(dt);

    // Cañas visibles, cada una en un hueco libre.
    let n = 0;
    const now = clock.t;
    for (const b of run.bamboos) {
      if (n >= SLOTS) break;
      const z = run.z(b, now);
      if (z < FAR_Z - 0.5) break;
      if (z > 2.5) continue;
      const g = slots.current[n]!;
      placeBamboo(g, b, z, now, mats[n * 2], mats[n * 2 + 1]);
      n++;
    }
    for (let i = n; i < SLOTS; i++) slots.current[i]!.visible = false;

    // Trozos cortados: salen despedidos, giran y caen.
    state.forEach((p, i) => {
      const g = pieces.current[i]!;
      if (!p.on) return void (g.visible = false);
      p.life -= dt;
      if (p.life <= 0) p.on = false;
      p.vy -= 9.8 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += (p.vz + run.speed * 0.35) * dt;
      p.rz += p.spinZ * dt;
      p.rx += p.spin * dt;
      if (p.y < 0.05) {
        p.y = 0.05;
        p.vy *= -0.25;
        p.vx *= 0.6;
        p.spinZ *= 0.5;
      }
      g.visible = true;
      g.position.set(p.x, p.y, p.z);
      g.rotation.set(p.rx, 0, p.angle + p.rz);
      const m = g.children[0] as THREE.Mesh;
      m.scale.set(1, p.h, 1);
      m.position.y = p.h / 2;
      const mat = pieceMats[i];
      mat.map!.repeat.set(1, p.h / 0.4);
      mat.color.set(p.gold ? '#ffd84a' : '#ffffff');
      m.material = mat;
    });
  });

  return (
    <>
      <Sky top="#78b59a" mid="#cfe6c4" low={FOG} />
      <fog attach="fog" args={[FOG, 9, 48]} />
      <hemisphereLight args={['#fff6dc', '#4b6b2c', 1.7]} />
      <directionalLight position={[2, 6, 3]} intensity={1.7} color="#fff1cf" />
      <Forest run={run} clock={clock} texture={texture} />
      {Array.from({ length: SLOTS }, (_, i) => (
        <group key={i} ref={(g) => { slots.current[i] = g; }} visible={false}>
          <mesh><cylinderGeometry args={[RADIUS, RADIUS * 1.1, 1, 14]} /></mesh>
          <mesh><cylinderGeometry args={[RADIUS, RADIUS, 1, 14]} /></mesh>
          {/* Línea del corte que se pide */}
          <mesh><boxGeometry args={[0.36, 0.022, 0.02]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.9} /></mesh>
          {/* Anillo de color con dos espadas */}
          <mesh rotation-x={Math.PI / 2}><torusGeometry args={[RADIUS + 0.018, 0.016, 8, 22]} /><meshBasicMaterial /></mesh>
          {/* Hojas de la punta */}
          <mesh><coneGeometry args={[0.13, 0.32, 5]} /><meshLambertMaterial color="#79a83f" /></mesh>
        </group>
      ))}
      {Array.from({ length: PIECES }, (_, i) => (
        <group key={i} ref={(g) => { pieces.current[i] = g; }} visible={false}>
          <mesh><cylinderGeometry args={[RADIUS, RADIUS, 1, 14]} /></mesh>
        </group>
      ))}
      {blades.swords.map((_, i) => <SwordMesh key={i} index={i} blades={blades} look={look} />)}
      <Air kind="hojas" />
      <ImpactMesh impact={impact} />
      <DebrisMesh debris={debris} />
    </>
  );
}

const LINE_ANGLE = { h: 0, dr: -Math.PI / 4, dl: Math.PI / 4 };

/** Coloca una caña: entera, o el tocón con el corte inclinado si ya la han cortado. */
function placeBamboo(g: THREE.Group, b: Bamboo, z: number, now: number, stalkMat: THREE.MeshLambertMaterial, topMat: THREE.MeshLambertMaterial) {
  g.visible = true;
  g.position.set(b.x, 0, z);
  const [stalk, top, line, ring, crown] = g.children as THREE.Mesh[];
  const cut = b.state === 'cut';
  const low = cut ? b.cutY : b.h;
  stalk.scale.set(1, low, 1);
  stalk.position.y = low / 2;
  stalk.material = stalkMat;
  stalkMat.map!.repeat.set(1, low / 0.4);
  stalkMat.color.set(b.gold ? '#ffd84a' : '#ffffff');
  stalkMat.emissive.set(b.gold ? '#6b4a00' : '#000000');
  // Las que se escapan se ven apagadas.
  stalkMat.opacity = 1;
  top.visible = false;
  top.material = topMat;
  crown.visible = !cut;
  crown.position.y = b.h + 0.1;
  ring.visible = !!b.hand && !cut;
  if (b.hand) (ring.material as THREE.MeshBasicMaterial).color.set(b.hand === 'L' ? LEFT : RIGHT);
  ring.position.y = Math.min(b.h - 0.15, 1.25);
  // La marca del corte: de través o en diagonal, a la altura buena para cortar.
  line.visible = b.dir !== 'any' && !cut;
  if (line.visible) {
    line.position.set(0, Math.min(b.h - 0.2, b.h > 1.2 ? 1.25 : b.h * 0.6), RADIUS + 0.01);
    line.rotation.set(0, 0, LINE_ANGLE[b.dir as 'h' | 'dr' | 'dl']);
    const pulse = 0.65 + 0.35 * Math.sin(now * 9);
    (line.material as THREE.MeshBasicMaterial).opacity = pulse;
  }
  if (b.state === 'miss') stalkMat.color.set('#8a8f80');
  // Al alcance de la hoja, brilla: es el momento de cortar.
  else if (!cut && !b.gold && z > CUT_Z - 0.75 && z < CUT_Z + 0.6) stalkMat.emissive.setRGB(0.12 + 0.08 * Math.sin(now * 12), 0.2, 0.02);
}
