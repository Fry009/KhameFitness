import { useFrame, useLoader } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { audio, say } from '../../audio/audio';
import { BACKGROUND, seeded } from '../../audio/songs';
import { input } from '../../engine/input';
import { Debris, Spring } from '../../engine/physics';
import { DebrisMesh, FirstPersonGloves, Instances, Shake, type Placement } from '../../engine/scene';
import { Impact, ImpactMesh } from '../../engine/impact';
import { Park, Sky, toy } from '../../engine/park';
import { save } from '../../fitness/db';
import { useGameLoop, useMoves, type Session } from '../../tv/session';
import { pop } from '../../tv/stage';
import { BLOW_NAMES, isKick } from '../blows';
import type { AdventureRun } from './run';
import type { Entity, World } from './worlds';

const LANE_X = 1.15;
const AHEAD = 60;

/** Decorado de cada mundo, modelado en Blender (art/props.py): `a` a los lados, `c` el detalle junto al camino. */
function Scenery({ world }: { world: World }) {
  const { scene } = useLoader(GLTFLoader, '/models/props.glb');
  const { a, c } = useMemo(() => {
    const r = seeded(world.seed * 7);
    const a: Placement[] = [];
    const c: Placement[] = [];
    for (let d = -6; d < world.length + 45; d += 4.2) {
      for (const side of [-1, 1]) {
        a.push({ p: [side * (4.3 + r() * 4.5), 0, -d - r() * 3], s: 0.75 + r() * 0.7, r: r() * 6 });
        if (r() < 0.6) c.push({ p: [side * (2.75 + r() * 1.1), 0, -d - r() * 3 - 2], s: 0.6 + r() * 0.6, r: r() * 6 });
      }
    }
    return { a, c };
  }, [world]);
  const parts = useMemo(() => (['a', 'c'] as const).flatMap((list) => {
    const out: { list: 'a' | 'c'; mesh: THREE.Mesh }[] = [];
    toy(scene.getObjectByName(`${world.scenery}_${list}`)!).root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) out.push({ list, mesh: o as THREE.Mesh });
    });
    return out;
  }), [scene, world]);
  return (
    <>
      {parts.map(({ list, mesh }) => (
        <Instances key={mesh.uuid} items={list === 'a' ? a : c}>
          <primitive object={mesh.geometry} attach="geometry" dispose={null} />
          <primitive object={mesh.material} attach="material" />
        </Instances>
      ))}
    </>
  );
}

function Creature({ color, scale = 1 }: { color: string; scale?: number }) {
  return (
    <group scale={scale}>
      <mesh position-y={0.62} scale={[1, 0.92, 0.9]}><sphereGeometry args={[0.5, 20, 16]} /><meshLambertMaterial color={color} /></mesh>
      {[-1, 1].map((k) => (
        <group key={k}>
          <mesh position={[k * 0.18, 0.78, 0.4]} scale={[1, 1.2, 0.5]}><sphereGeometry args={[0.13, 12, 10]} /><meshLambertMaterial color="#fffaf0" /></mesh>
          <mesh position={[k * 0.16, 0.77, 0.475]} scale={[1, 1.2, 0.5]}><sphereGeometry args={[0.06, 10, 8]} /><meshLambertMaterial color="#1d1a1f" /></mesh>
          <mesh position={[k * 0.18, 0.96, 0.4]} rotation-z={k * 0.45}><boxGeometry args={[0.22, 0.05, 0.08]} /><meshLambertMaterial color="#1d1a1f" /></mesh>
          <mesh position={[k * 0.25, 0.12, 0.08]}><sphereGeometry args={[0.15, 10, 8]} /><meshLambertMaterial color="#1d1a1f" /></mesh>
        </group>
      ))}
      <mesh position={[0, 0.5, 0.42]} rotation-x={-0.2}><boxGeometry args={[0.24, 0.06, 0.06]} /><meshLambertMaterial color="#1d1a1f" /></mesh>
    </group>
  );
}

function EntityView({ e, run, world, wobble }: { e: Entity; run: AdventureRun; world: World; wobble: Map<number, Spring> }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }, dt) => {
    const g = ref.current!;
    const t = clock.elapsedTime + e.id;
    if (e.kind === 'enemy') {
      const s = wobble.get(e.id)?.update(Math.min(dt, 0.05)) ?? 0;
      g.position.y = Math.abs(Math.sin(t * 4)) * 0.14;
      // Coge impulso hacia atrás y hacia el lado por el que va a pegar; al final se lanza.
      const w = run.blocker === e ? run.enemyWind : 0;
      const lunge = w > 0.82 ? (w - 0.82) / 0.18 : 0;
      const side = run.enemyAttack === 'izquierda' ? -1 : run.enemyAttack === 'derecha' ? 1 : 0;
      g.rotation.x = -s * 0.5 - w * 0.4 + lunge * 1.1;
      g.rotation.z = -side * w * 0.45;
      g.position.x = side * w * 0.5;
      g.position.y += side ? 0 : w * 0.35;
      g.position.z = -e.d - s * 0.3 - w * 0.25 + lunge * 0.9;
    }
    g.visible = e.state === 'on' || e.kind === 'beam' || e.kind === 'hurdle' || e.kind === 'wall';
  });
  const { prop, prop2 } = world.colors;
  const z = -e.d;
  switch (e.kind) {
    case 'beam': return (
      <group ref={ref} position-z={z}>
        <mesh position-y={1.62}><boxGeometry args={[4.4, 0.5, 0.4]} /><meshLambertMaterial color={prop2} /></mesh>
        <mesh position={[0, 1.36, 0.21]}><boxGeometry args={[4.4, 0.08, 0.02]} /><meshBasicMaterial color="#ffc531" /></mesh>
        {[-2, 2].map((x) => <mesh key={x} position={[x, 0.95, 0]}><boxGeometry args={[0.3, 1.9, 0.3]} /><meshLambertMaterial color={prop} /></mesh>)}
      </group>
    );
    case 'hurdle': return (
      <group ref={ref} position-z={z}>
        <mesh position-y={0.24} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.24, 0.24, 3.6, 12]} /><meshLambertMaterial color={prop2} /></mesh>
        <mesh position-y={0.24} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.255, 0.255, 0.5, 12]} /><meshBasicMaterial color="#ffc531" /></mesh>
      </group>
    );
    case 'wall': return (
      <group ref={ref} position={[-e.lane * 0.85, 0, z]}>
        <mesh position-y={1.1}><boxGeometry args={[2.3, 2.2, 0.5]} /><meshLambertMaterial color={prop} /></mesh>
        <mesh position={[0, 1.2, 0.26]} rotation-z={e.lane > 0 ? -Math.PI / 2 : Math.PI / 2}><coneGeometry args={[0.45, 0.8, 3]} /><meshBasicMaterial color="#ffc531" /></mesh>
      </group>
    );
    case 'crate': return (
      <group ref={ref} position-z={z}>
        <mesh position-y={0.75}><boxGeometry args={[1.5, 1.5, 1]} /><meshLambertMaterial color="#c08a4a" /></mesh>
        {[-0.62, 0.62].map((x) => <mesh key={x} position={[x, 0.75, 0.02]}><boxGeometry args={[0.18, 1.54, 1.04]} /><meshLambertMaterial color="#8a5a2c" /></mesh>)}
        <mesh position={[0, 0.75, 0.52]}><ringGeometry args={[0.2, 0.29, 24]} /><meshBasicMaterial color="#e5383b" /></mesh>
      </group>
    );
    case 'chest': return (
      <group ref={ref} position-z={z}>
        <mesh position-y={0.4}><boxGeometry args={[1.5, 0.8, 0.9]} /><meshLambertMaterial color="#a4432f" /></mesh>
        <mesh position-y={0.8} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.45, 0.45, 1.5, 16, 1, false, 0, Math.PI]} /><meshLambertMaterial color="#c0553c" /></mesh>
        <mesh position={[0, 0.75, 0.47]}><boxGeometry args={[0.28, 0.32, 0.06]} /><meshLambertMaterial color="#ffc531" /></mesh>
      </group>
    );
    case 'enemy': return <group ref={ref} position-z={z}><Creature color={world.enemy.color} scale={1.35} /></group>;
    default: return <group ref={ref} />;
  }
}

function Boss({ run, recoil }: { run: AdventureRun; recoil: Spring }) {
  const { world } = run;
  const { boss } = world;
  const body = useRef<THREE.Group>(null);
  const arms = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const shot = useRef<THREE.Mesh>(null);
  const core = useRef<THREE.MeshLambertMaterial>(null);
  const beam = useRef<THREE.Mesh>(null);
  useFrame(({ clock }, raw) => {
    const dt = Math.min(raw, 0.05);
    const t = clock.elapsedTime;
    const g = body.current!;
    const r = recoil.update(dt);
    const dying = run.phase === 'won';
    const rise = run.phase === 'run' ? Math.max(0, 1 - (world.length - run.d) / 30) : 1;
    g.position.y = -3.4 * (1 - rise) + Math.sin(t * 2) * 0.05 - (dying ? 0.9 : 0);
    g.rotation.set(-r * 0.25 + (dying ? -0.5 : 0), 0, dying ? 0.4 : run.bossState === 'open' ? Math.sin(t * 9) * 0.05 : 0);
    const wind = run.bossState === 'telegraph' ? run.bossT : 0;
    const strike = run.bossState === 'strike' ? 1 : 0;
    // "izquierda" es la izquierda del jugador, que mira al jefe de frente.
    const use = [run.bossAttack === 'izquierda' || run.bossAttack === 'barrido', run.bossAttack === 'derecha'];
    arms.forEach((a, i) => {
      const side = i ? 1 : -1;
      const on = use[i];
      const target = on ? wind * 2.4 + (strike ? -0.4 : 0) : 0;
      const arm = a.current!;
      const k = 1 - Math.exp(-dt / 0.06);
      arm.rotation.x += (-target - arm.rotation.x) * k;
      const sweep = on && run.bossAttack === 'barrido' ? (wind ? -1.1 : strike ? 1.3 : 0) : 0;
      arm.rotation.y += (sweep * -side - arm.rotation.y) * k;
      arm.position.z += ((on && strike ? 1.5 : 0) - arm.position.z) * k;
    });
    const s = shot.current!;
    s.visible = run.bossAttack === 'proyectil' && (wind > 0 || strike > 0);
    s.position.set(0, 1.9, 0.9 + (strike ? run.bossT * 2 : 0));
    s.scale.setScalar(0.3 + wind * 0.9 + strike * 0.7);
    beam.current!.visible = run.bossAttack === 'barrido' && wind > 0;
    core.current!.emissiveIntensity = run.bossState === 'open' ? 0.7 + Math.sin(t * 6) * 0.15 : 0.15;
  });
  return (
    <group position-z={-world.length - 3.1}>
      <group ref={body}>
        <mesh position-y={1.5} scale={[1.25, 1.15, 0.95]}><icosahedronGeometry args={[1.25, 2]} /><meshLambertMaterial color={boss.color} flatShading /></mesh>
        <mesh position={[0, 1.25, 0.98]} scale={[1, 1, 0.4]}><sphereGeometry args={[0.42, 18, 14]} /><meshLambertMaterial ref={core} color={boss.accent} emissive={boss.accent} /></mesh>
        {[-1, 1].map((k) => (
          <group key={k}>
            <mesh position={[k * 0.45, 2.15, 0.95]}><sphereGeometry args={[0.22, 14, 12]} /><meshLambertMaterial color="#fffaf0" /></mesh>
            <mesh position={[k * 0.4, 2.12, 1.12]}><sphereGeometry args={[0.1, 10, 8]} /><meshLambertMaterial color="#1d1a1f" /></mesh>
            <mesh position={[k * 0.45, 2.42, 1.02]} rotation-z={k * 0.4}><boxGeometry args={[0.55, 0.13, 0.2]} /><meshLambertMaterial color="#1d1a1f" /></mesh>
            <mesh position={[k * 0.75, 2.85, 0]} rotation-z={-k * 0.35}><coneGeometry args={[0.28, 0.75, 6]} /><meshLambertMaterial color={boss.accent} /></mesh>
            <mesh position={[k * 0.65, 0.25, 0.1]}><sphereGeometry args={[0.45, 12, 10]} /><meshLambertMaterial color={boss.color} flatShading /></mesh>
          </group>
        ))}
        {[-1, 1].map((k, i) => (
          <group key={k} ref={arms[i]} position={[k * 1.45, 1.9, 0]}>
            <mesh position={[k * 0.12, -0.45, 0.1]}><capsuleGeometry args={[0.2, 0.7, 4, 10]} /><meshLambertMaterial color={boss.color} /></mesh>
            <mesh position={[k * 0.15, -1.1, 0.2]}><icosahedronGeometry args={[0.5, 1]} /><meshLambertMaterial color={boss.accent} flatShading /></mesh>
          </group>
        ))}
        <mesh ref={shot} visible={false}><icosahedronGeometry args={[0.45, 1]} /><meshBasicMaterial color={boss.accent} /></mesh>
        <mesh ref={beam} position={[0, 1.75, 1.6]} visible={false}><boxGeometry args={[4.5, 0.12, 0.12]} /><meshBasicMaterial color="#ffc531" transparent opacity={0.6} /></mesh>
      </group>
    </group>
  );
}

function Coins({ run }: { run: AdventureRun }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const coins = useMemo(() => run.entities.filter((e) => e.kind === 'coin'), [run]);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    coins.forEach((c, i) => {
      o.position.set(c.lane * LANE_X, 0.95, -c.d);
      o.rotation.set(Math.PI / 2, 0, clock.elapsedTime * 3 + c.d);
      o.scale.setScalar(c.state === 'on' && c.d < run.d + AHEAD ? 1 : 0);
      o.updateMatrix();
      ref.current!.setMatrixAt(i, o.matrix);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, coins.length]} frustumCulled={false}>
      <cylinderGeometry args={[0.2, 0.2, 0.05, 16]} />
      <meshLambertMaterial color="#ffc531" emissive="#c98a00" emissiveIntensity={0.4} />
    </instancedMesh>
  );
}

export function AdventureScene({ run, session, onOver }: { run: AdventureRun; session: Session; onOver: () => void }) {
  const { world } = run;
  const { voice } = save.get().profile.settings;
  const debris = useMemo(() => new Debris(100), []);
  const shake = useMemo(() => new Shake(), []);
  const recoil = useMemo(() => new Spring(140, 11), []);
  const wobble = useMemo(() => new Map<number, Spring>(), []);
  const [near, setNear] = useState<Entity[]>([]);
  const bob = useRef(0);
  const impact = useMemo(() => new Impact(), []);

  useEffect(() => {
    audio.play({ ...BACKGROUND.adventure, id: `adv-${world.id}`, seed: world.seed, root: 42 + (world.seed % 8) });
    say(`${world.name}. Corre en el sitio para avanzar.`, voice);
  }, [world]);
  useMoves((m) => run.move(m));

  useGameLoop(session, (dt) => {
    run.update(dt, input.body);
    for (const e of run.drain()) {
      switch (e.e) {
        case 'coin': audio.fx('coin'); break;
        case 'clear': audio.fx('rep'); pop('¡Superado!', 'great', 600); break;
        case 'crash': audio.fx('break'); shake.hit(0.7); break;
        case 'strike': {
          audio.fx('hit', isKick(e.blow) ? 0.95 : 0.6);
          shake.hit(isKick(e.blow) ? 0.22 : 0.08);
          impact.hit(0, isKick(e.blow) ? 0.85 : 1.1, -e.ent.d + 0.6, isKick(e.blow) ? 1.2 : 0.75);
          pop(e.counter ? `¡Contra! ${BLOW_NAMES[e.blow]}` : BLOW_NAMES[e.blow], e.counter ? 'great' : 'good', 500);
          const s = wobble.get(e.ent.id) ?? new Spring(150, 9);
          s.kick(isKick(e.blow) ? 9 : 5);
          wobble.set(e.ent.id, s);
          break;
        }
        case 'smash':
          audio.fx('break');
          audio.fx('coin');
          shake.hit(0.15);
          debris.burst(0, 0.9, -e.ent.d, 26, 4.2, e.ent.kind === 'enemy' ? world.enemy.color : e.ent.kind === 'chest' ? '#ffc531' : '#c08a4a', 0.2);
          pop(e.ent.kind === 'chest' ? '¡Tesoro!' : isKick(e.blow) ? '¡Patadón!' : '¡Toma ya!', 'great', 700);
          break;
        case 'enemyMiss': audio.fx('whoosh'); pop('¡Esquivado! Contraataca', 'great', 900); break;
        case 'boss': audio.fx('bell'); pop(world.boss.name, 'bad', 2000); say(`¡Cuidado! ${world.boss.name}`, voice); break;
        case 'bossTelegraph': audio.fx('tick'); break;
        case 'bossHit':
          audio.fx('hit', 0.9);
          recoil.kick(isKick(e.blow) ? 5 : 3);
          impact.hit(0, 1.3, -world.length - 1.8, isKick(e.blow) ? 1.7 : 1.1);
          pop(`${BLOW_NAMES[e.blow]} −${Math.max(1, Math.round(e.damage))}`, isKick(e.blow) ? 'great' : 'good', 500);
          debris.burst(0, 1.4, -world.length - 1.9, 6, 3, world.boss.accent, 0.1);
          break;
        case 'bossMiss': audio.fx('block'); break;
        case 'hurt': audio.fx('hurt'); shake.hit(0.6); pop('¡Ay!', 'bad'); break;
        case 'evade': audio.fx('whoosh'); pop('¡Ahora, pega!', 'great', 1100); break;
        case 'bossDown':
          audio.fx('win');
          for (let i = 0; i < 4; i++) debris.burst(0, 1 + i * 0.5, -world.length - 2.4, 24, 5, i % 2 ? '#ffc531' : world.boss.accent, 0.22);
          pop('¡Jefe derrotado!', 'great', 2400);
          break;
        case 'over': onOver(); break;
      }
    }
  });

  useFrame(({ camera }, raw) => {
    const dt = Math.min(raw, 0.05);
    bob.current += dt * run.speed * 2.1;
    const { body } = input;
    const hop = run.speed > 0.3 ? Math.abs(Math.sin(bob.current)) * 0.05 : 0;
    camera.position.set(THREE.MathUtils.clamp(body.x + body.lean * 0.4, -1.3, 1.3) * 0.95, 1.5 + hop - body.crouch * 0.55, -run.d);
    camera.rotation.set(-0.07, 0, -body.lean * 0.1);
    shake.apply(camera, dt);
    // Solo se montan los objetos cercanos.
    const list = run.entities.filter((e) => e.kind !== 'coin' && e.d > run.d - 3 && e.d < run.d + AHEAD && (e.state === 'on' || !['crate', 'enemy', 'chest'].includes(e.kind)));
    if (list.length !== near.length || list.some((e, i) => e !== near[i])) setNear(list);
  });

  const c = world.colors;
  const len = world.length + 90;
  return (
    <>
      <Sky top={c.sky} mid={c.mid} low={c.fog} />
      <fog attach="fog" args={[c.fog, 20, 62]} />
      <hemisphereLight args={['#ffffff', c.ground, 1.75]} />
      <directionalLight position={[4, 8, 5]} intensity={1.7} color={c.light} />
      {world.scenery !== 'cueva' && <Clouds />}
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.03, -len / 2 + 25]}><planeGeometry args={[150, len]} /><meshLambertMaterial color={c.ground} /></mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, -len / 2 + 25]}><planeGeometry args={[4.2, len]} /><meshLambertMaterial color={c.path} /></mesh>
      <PathMarks world={world} />
      <Scenery world={world} />
      <Coins run={run} />
      {near.map((e) => <EntityView key={e.id} e={e} run={run} world={world} wobble={wobble} />)}
      <Boss run={run} recoil={recoil} />
      <DebrisMesh debris={debris} />
      <ImpactMesh impact={impact} />
      <FirstPersonGloves legs />
    </>
  );
}

const CLOUDS = ['clouds'];
/** Las nubes de la bahía, siempre a la misma distancia del corredor. */
function Clouds() {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ camera }) => { ref.current!.position.z = camera.position.z; });
  return <group ref={ref}><Park only={CLOUDS} position={[0, -6, 0]} /></group>;
}

/** Losas del camino: dan sensación de velocidad al correr. */
function PathMarks({ world }: { world: World }) {
  const items = useMemo(() => {
    const out: Placement[] = [];
    for (let d = 0; d < world.length + 10; d += 2.6) out.push({ p: [((d * 7.3) % 1.6) - 0.8, 0.005, -d], s: [1.1, 0.02, 0.5], r: (d * 3) % 0.6 });
    return out;
  }, [world]);
  return <Instances items={items}><boxGeometry /><meshLambertMaterial color={world.colors.ground} transparent opacity={0.45} /></Instances>;
}
