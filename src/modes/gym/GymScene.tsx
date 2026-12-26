import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { audio, say } from '../../audio/audio';
import { BACKGROUND } from '../../audio/songs';
import { Avatar } from '../../characters/Avatar';
import { CLOTHES, HAIR_COLORS, SKINS, type Look } from '../../characters/looks';
import { input } from '../../engine/input';
import { Debris, Pendulum, Spring } from '../../engine/physics';
import { DebrisMesh, Instances, Sun, useLabel, type Placement } from '../../engine/scene';
import { HAZE, Park, Sky } from '../../engine/park';
import { Air } from '../../engine/ambience';
import { Impact, ImpactMesh } from '../../engine/impact';
import { grain } from '../../engine/shading';
import { save } from '../../fitness/db';
import { BodyAnimator } from '../../pose/simulator';
import { useGameLoop, useMoves, type Session } from '../../tv/session';
import { pop } from '../../tv/stage';
import type { ExerciseId } from './routine';
import { FORM_TEXT, type GymSession } from './session';

export const COACH: Look = {
  skin: SKINS[3], hair: 'moño', hairColor: HAIR_COLORS[0], face: 'sonrisa', extra: 'cinta',
  shirt: CLOTHES[2], shorts: CLOTHES[5], gloves: CLOTHES[3], eyes: '#24170f', build: 0.98, height: 1.06,
};

/** El entrenador hace el ejercicio a la vez que tú, en espejo. */
export function driveCoach(a: BodyAnimator, ex: ExerciseId | 'descanso', t: number, step: { n: number }) {
  const g = a.target;
  Object.assign(g, { x: 0, lean: 0, crouch: 0.04, run: 0, twist: 0, armsUp: 0, armsOut: 0, bend: 0, guard: 'high' });
  const every = (secs: number, f: (i: number) => void) => {
    const n = Math.floor(t / secs);
    if (n !== step.n) {
      step.n = n;
      f(n);
    }
  };
  const wave = (secs: number) => 0.5 - 0.5 * Math.cos((t / secs) * Math.PI * 2);
  switch (ex) {
    case 'saco': every(0.8, (i) => a.punch(i % 2 ? 'R' : 'L', i % 4 === 3 ? 'hook' : i % 2 ? 'cross' : 'jab')); break;
    case 'combos': every(0.75, (i) => i % 4 < 3 && a.punch(i % 2 ? 'R' : 'L', (['jab', 'cross', 'hook'] as const)[i % 4])); break;
    case 'pera': every(0.42, (i) => a.punch(i % 2 ? 'R' : 'L', 'jab', 1.4)); break;
    case 'dianas': every(1.2, (i) => a.punch(i % 2 ? 'R' : 'L', 'jab')); break;
    case 'sentadillas': g.crouch = wave(2.8); break;
    case 'rodillas': every(0.9, (i) => a.knee(i % 2 ? 'R' : 'L')); break;
    case 'marcha': g.run = 0.4; g.guard = 'low'; break;
    case 'carrera': g.run = 0.9; g.guard = 'low'; break;
    case 'brazos': g.armsUp = wave(2); g.guard = 'none'; break;
    case 'esquivas': g.x = Math.sin((t / 3.4) * Math.PI * 2) * 0.4; g.lean = g.x * 0.7; g.crouch = 0.15; break;
    case 'respirar': g.armsUp = wave(7); g.guard = 'none'; break;
    case 'estirar': g.lean = Math.sin((t / 9) * Math.PI * 2) * 0.55; g.armsUp = 0.9; g.guard = 'none'; break;
    default: g.guard = 'none'; g.crouch = 0.03 + wave(2.4) * 0.05;
  }
}

const OUTSIDE: [number, number, number] = [0, 0.7, 4];

function Room() {
  const poster = useLabel((c, w, h) => {
    c.fillStyle = '#e5383b';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#f4ebdd';
    c.textAlign = 'center';
    c.font = '900 92px "Archivo Variable", sans-serif';
    c.fillText('TU CUERPO', w / 2, 112);
    c.fillText('ES EL MANDO', w / 2, 212);
  }, 768, 256);
  const { planks, tiles, rack, columns, beams } = useMemo(() => {
    const planks: Placement[] = [];
    for (let i = 0; i < 25; i++) planks.push({ p: [-4.62 + i * 0.385, -0.02, -0.4], s: [0.375, 0.04, 7.4], c: ['#e9bd84', '#e2b377', '#efc791'][(i * 7) % 3] });
    const tiles: Placement[] = [];
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) tiles.push({ p: [x * 1.1, 0.012, z * 1.1 - 0.2], s: [1.08, 0.03, 1.08], c: (x + z) % 2 ? '#3f9bf0' : '#5cb0f7' });
    const rack: Placement[] = [];
    ['#e5383b', '#ffc531', '#3f9bf0', '#3ecf9b'].forEach((c, i) =>
      [-1, 1].forEach((k) => rack.push({ p: [-3.6 + i * 0.5 + k * 0.13, 0.62, -3.55], s: 0.13 - i * 0.008, c })));
    const columns: Placement[] = [-4.6, -1.55, 1.55, 4.6].map((x) => ({ p: [x, 1.9, -4] }));
    for (const z of [-0.6, 2.8]) for (const x of [-4.6, 4.6]) columns.push({ p: [x, 1.9, z] });
    const beams: Placement[] = [-3, -0.6, 1.8].map((z) => ({ p: [0, 3.75, z], s: [9.5, 0.16, 0.16] }));
    return { planks, tiles, rack, columns, beams };
  }, []);
  return (
    <>
      <Park position={OUTSIDE} />
      <Instances items={planks}><boxGeometry /><meshPhongMaterial shininess={36} specular="#4a4034" defines={grain(0.24)} /></Instances>
      <Instances items={tiles}><boxGeometry /><meshLambertMaterial defines={grain(0.14)} /></Instances>
      {/* Pabellón abierto: murete, columnas blancas y dintel con el cartel. */}
      <mesh position={[0, 0.35, -4]}><boxGeometry args={[9.4, 0.7, 0.16]} /><meshLambertMaterial color="#ffffff" /></mesh>
      <mesh position={[0, 0.73, -3.97]}><boxGeometry args={[9.5, 0.08, 0.3]} /><meshLambertMaterial color="#ff9a4a" /></mesh>
      {[-4.65, 4.65].map((x) => (
        <group key={x} position={[x, 0, -0.5]}>
          <mesh position-y={0.35}><boxGeometry args={[0.16, 0.7, 7.2]} /><meshLambertMaterial color="#ffffff" /></mesh>
          <mesh position-y={0.73}><boxGeometry args={[0.3, 0.08, 7.2]} /><meshLambertMaterial color="#ff9a4a" /></mesh>
        </group>
      ))}
      <mesh position={[0, 3.62, -4]}><boxGeometry args={[9.6, 0.5, 0.3]} /><meshLambertMaterial color="#ffffff" /></mesh>
      <mesh position={[-0.2, 3.05, -3.8]}><planeGeometry args={[2.7, 0.9]} /><meshLambertMaterial map={poster} /></mesh>
      <Instances items={columns}><cylinderGeometry args={[0.13, 0.15, 3.8, 18]} /><meshLambertMaterial color="#ffffff" /></Instances>
      <Instances items={beams}><boxGeometry /><meshLambertMaterial color="#d99a5b" /></Instances>
      <Instances items={rack}><icosahedronGeometry args={[1, 4]} /><meshPhongMaterial shininess={80} specular="#666666" /></Instances>
      <mesh position={[-2.85, 0.45, -3.55]}><boxGeometry args={[2.3, 0.07, 0.4]} /><meshLambertMaterial color="#d99a5b" /></mesh>
      <mesh position={[3.1, 0.4, -3.4]}><boxGeometry args={[1.6, 0.12, 0.5]} /><meshLambertMaterial color="#d99a5b" /></mesh>
    </>
  );
}

export function GymScene({ gym, session, onOver }: { gym: GymSession; session: Session; onOver: () => void }) {
  const { profile } = save.get();
  const voice = profile.settings.voice;
  const bag = useMemo(() => new Pendulum(1.7, 0.9, 0.8), []);
  const ball = useMemo(() => new Pendulum(0.22, 2.2, 1.35), []);
  const squash = useMemo(() => new Spring(320, 15), []);
  const debris = useMemo(() => new Debris(50), []);
  const impact = useMemo(() => new Impact(), []);
  const coach = useMemo(() => new BodyAnimator(0.12), []);
  const step = useMemo(() => ({ n: -1, t: 0 }), []);
  const refs = { bag: useRef<THREE.Group>(null), ball: useRef<THREE.Group>(null), pad: useRef<THREE.Group>(null), padMat: useRef<THREE.MeshLambertMaterial>(null), bagMesh: useRef<THREE.Group>(null) };
  const station = useRef({ bag: 1, ball: 0 });

  useEffect(() => {
    audio.play(gym.blocks[0].stage === 'calma' ? BACKGROUND.calm : BACKGROUND.gym);
  }, [gym]);
  useMoves((m) => {
    const before = gym.comboAt + gym.combosDone * 100;
    gym.move(m, input.body);
    // En la clase de fitboxing, el paso de la combinación dado con el compás suma.
    if (m.k !== 'punch' || !gym.block.round || before === gym.comboAt + gym.combosDone * 100) return;
    const beat = 60 / BACKGROUND.gym.bpm;
    const at = audio.position() - audio.lag - profile.settings.delayMs / 1000;
    const off = ((at % beat) + beat) % beat;
    if (Math.min(off, beat - off) < 0.13) gym.onBeat();
  });

  useGameLoop(session, (dt) => {
    gym.update(dt);
    for (const e of gym.drain()) {
      switch (e.e) {
        case 'block':
          if (e.block.stage === 'calma') audio.play(BACKGROUND.calm);
          audio.fx(e.block.kind === 'rest' ? 'bell' : 'go');
          say(e.block.kind === 'rest' ? `Descansa. Después, ${e.block.round ? `ronda ${e.block.round} de ${e.block.rounds}` : gym.exercise.name}` : e.block.round && e.block.exercise === 'combos' ? `Ronda ${e.block.round}. Combinaciones al ritmo de la música.` : `${gym.exercise.name}. ${gym.exercise.cue}`, voice);
          break;
        case 'impact': {
          audio.fx('hit', e.power);
          const side = e.hand === 'L' ? 1 : -1;
          bag.hit(-(0.35 + e.power * 1.1), side * (0.12 + e.power * 0.25));
          ball.hit(-(1.1 + e.power), side * 0.5);
          squash.kick(2 + e.power * 3);
          const t = gym.exercise.station === 'dianas' ? refs.pad.current!.position : null;
          impact.hit(t?.x ?? 0, t?.y ?? 1.15, (t?.z ?? -0.62) + 0.12, 0.45 + e.power * 0.45);
          debris.burst(t?.x ?? 0, t?.y ?? 1.15, t?.z ?? -0.62, 3 + Math.round(e.power * 5), 1.8, '#ffc531', 0.04);
          break;
        }
        case 'rep':
          if (gym.exercise.station === 'suelo' && gym.exercise.unit === 'reps') {
            audio.fx('rep');
            pop(String(e.n), 'good', 500);
          }
          break;
        case 'combo': audio.fx('perfect'); pop('¡Combinación!', 'great'); break;
        case 'beat': pop('¡A ritmo!', 'great', 380); break;
        case 'form': pop(FORM_TEXT[e.hint], 'bad', 2200); say(FORM_TEXT[e.hint], voice); break;
        case 'cheer': say(e.text, voice); pop(e.text, 'info', 1400); break;
        case 'tick': audio.fx('tick'); break;
        case 'over': onOver(); break;
      }
    }
    step.t += dt;
    driveCoach(coach, gym.block.kind === 'rest' ? 'descanso' : gym.block.exercise, step.t, step);
  });

  useFrame(({ camera }, raw) => {
    const dt = Math.min(raw, 0.05);
    bag.update(dt);
    ball.update(dt);
    const place = gym.exercise.station;
    const s = station.current;
    const k = 1 - Math.exp(-dt / 0.25);
    s.bag += ((place === 'saco' ? 1 : 0) - s.bag) * k;
    s.ball += ((place === 'pera' ? 1 : 0) - s.ball) * k;
    // El equipo que no toca se aparta a la derecha de la sala.
    refs.bag.current!.position.set((1 - s.bag) * 2.7, 3.1, -0.78 - (1 - s.bag) * 1.6);
    refs.bag.current!.rotation.set(-bag.ax, 0, bag.az);
    const q = squash.update(dt) * 0.12;
    refs.bagMesh.current!.scale.set(1 + q, 1, 1 - q);
    refs.ball.current!.position.set(-(1 - s.ball) * 2.9, 1.66, -0.62 - (1 - s.ball) * 2);
    refs.ball.current!.rotation.set(-ball.ax, 0, ball.az);

    const pad = refs.pad.current!;
    const target = gym.target;
    pad.visible = !!target;
    if (target) {
      pad.position.set(target.x, target.y, -0.72);
      pad.scale.setScalar(Math.min(1, (target.span - target.life) * 7) * (0.55 + 0.45 * (target.life / target.span)));
      refs.padMat.current!.color.set(target.hand === 'L' ? '#e5383b' : '#1f5fd6');
    }
    camera.position.set(1.15 + input.body.x * 0.08, 1.75, 2.95);
    camera.lookAt(-0.25, 1.05, -0.8);
  });

  return (
    <>
      <Sky />
      <fog attach="fog" args={[HAZE, 45, 260]} />
      <hemisphereLight args={['#fffaf0', '#d8c4a4', 1.8]} />
      <Sun position={[3, 6, 4]} intensity={1.65} area={4} />
      <Room />
      <Avatar look={profile.look} rotation={Math.PI} position={[0, 0.02, 0.35]} shadow
        onFrame={(rig) => { rig.group.position.x = -input.body.x * 0.4; }} />
      <Avatar look={COACH} animator={coach} rotation={0.35} position={[-1.75, 0.02, -1.35]} shadow
        onFrame={(rig) => { rig.group.position.x = -coach.state.x; }} />
      <group ref={refs.bag}>
        <mesh position-y={-0.5}><cylinderGeometry args={[0.015, 0.015, 1.1, 6]} /><meshLambertMaterial color="#8d949c" /></mesh>
        <group ref={refs.bagMesh} position-y={-1.75}>
          <mesh castShadow><capsuleGeometry args={[0.27, 0.95, 8, 22]} /><meshPhongMaterial color="#b3262b" shininess={30} /></mesh>
          {[-0.36, 0.36].map((y) => (
            <mesh key={y} position-y={y}><cylinderGeometry args={[0.278, 0.278, 0.09, 22]} /><meshLambertMaterial color="#f4ebdd" /></mesh>
          ))}
        </group>
      </group>
      <group ref={refs.ball}>
        <mesh position-y={0.05}><cylinderGeometry args={[0.36, 0.36, 0.06, 24]} /><meshLambertMaterial color="#5b4636" /></mesh>
        <mesh position-y={-0.27} scale={[1, 1.3, 1]} castShadow><sphereGeometry args={[0.14, 18, 14]} /><meshPhongMaterial color="#e5383b" shininess={60} /></mesh>
      </group>
      <group ref={refs.pad} visible={false}>
        <mesh rotation-x={Math.PI / 2}><cylinderGeometry args={[0.22, 0.22, 0.08, 28]} /><meshLambertMaterial ref={refs.padMat} /></mesh>
        <mesh position-z={0.045}><ringGeometry args={[0.09, 0.14, 28]} /><meshBasicMaterial color="#fffaf0" /></mesh>
      </group>
      <Air kind="polen" />
      <ImpactMesh impact={impact} />
      <DebrisMesh debris={debris} />
    </>
  );
}
