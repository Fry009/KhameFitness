import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { audio, say } from '../../audio/audio';
import { BACKGROUND } from '../../audio/songs';
import { Avatar } from '../../characters/Avatar';
import type { Rig } from '../../characters/rig';
import { input } from '../../engine/input';
import { Debris, Spring } from '../../engine/physics';
import { DebrisMesh, Instances, Shake, Sun, useLabel, type Placement } from '../../engine/scene';
import { save } from '../../fitness/db';
import { BodyAnimator } from '../../pose/simulator';
import type { PunchType } from '../../pose/types';
import { useGameLoop, useMoves, type Session } from '../../tv/session';
import { pop } from '../../tv/stage';
import { attackKind, attackSide, type Match } from './match';

const NAMES: Record<PunchType, string> = { jab: 'Jab', cross: 'Directo', hook: 'Gancho', uppercut: 'Uppercut' };

export function Ring() {
  const canvas = useLabel((c, w, h) => {
    c.fillStyle = '#efe4d2';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#1f5fd6';
    c.lineWidth = 16;
    c.strokeRect(26, 26, w - 52, h - 52);
    c.fillStyle = '#e5383b';
    c.beginPath();
    c.arc(w / 2, h / 2, 118, 0, 7);
    c.fill();
    c.fillStyle = '#efe4d2';
    c.font = '900 58px "Archivo Variable", sans-serif';
    c.textAlign = 'center';
    c.fillText('KHAME', w / 2, h / 2 - 4);
    c.fillText('BOX', w / 2, h / 2 + 52);
  }, 512, 512);
  const posts: Placement[] = [[-3, -3, '#e5383b'], [3, 3, '#1f5fd6'], [-3, 3, '#f4ebdd'], [3, -3, '#f4ebdd']].map(([x, z, c]) => ({ p: [x as number, 0.75, z as number], c: c as string }));
  const ropes: Placement[] = [];
  ['#e5383b', '#f4ebdd', '#1f5fd6'].forEach((c, i) => {
    const y = 0.5 + i * 0.4;
    ropes.push({ p: [0, y, -3], s: [6, 0.045, 0.045], c }, { p: [-3, y, 0], s: [0.045, 0.045, 6], c }, { p: [3, y, 0], s: [0.045, 0.045, 6], c });
  });
  const items = useMemo(() => ({ posts, ropes }), []);
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[6.6, 6.6]} />
        <meshLambertMaterial map={canvas} />
      </mesh>
      <mesh position-y={-0.51}>
        <boxGeometry args={[6.7, 1, 6.7]} />
        <meshLambertMaterial color="#1b2340" />
      </mesh>
      <Instances items={items.posts}>
        <cylinderGeometry args={[0.09, 0.09, 1.6, 12]} />
        <meshLambertMaterial />
      </Instances>
      <Instances items={items.ropes}>
        <boxGeometry />
        <meshLambertMaterial />
      </Instances>
    </>
  );
}

function Crowd({ excite }: { excite: { v: number } }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const seats = useMemo(() => {
    const out: { x: number; y: number; z: number; f: number }[] = [];
    for (let row = 0; row < 5; row++)
      for (let i = 0; i < 26; i++)
        out.push({ x: (i - 12.5) * 0.85 + (row % 2) * 0.4, y: -0.5 + row * 0.55, z: -5.2 - row * 0.95, f: Math.random() * 7 });
    return out;
  }, []);
  const o = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    const tints = ['#7a3b52', '#36558f', '#8a6a3c', '#3d7269', '#6b4a86', '#99584a'];
    seats.forEach((_, i) => ref.current!.setColorAt(i, new THREE.Color(tints[(i * 7) % tints.length])));
    ref.current!.instanceColor!.needsUpdate = true;
  }, [seats]);
  useFrame(({ clock }) => {
    excite.v = Math.max(0.12, excite.v * 0.985);
    seats.forEach((s, i) => {
      o.position.set(s.x, s.y + Math.abs(Math.sin(clock.elapsedTime * 5 + s.f)) * 0.3 * excite.v, s.z);
      o.updateMatrix();
      ref.current!.setMatrixAt(i, o.matrix);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, seats.length]} frustumCulled={false}>
      <capsuleGeometry args={[0.27, 0.5, 4, 10]} />
      <meshLambertMaterial />
    </instancedMesh>
  );
}

const TURN = { pos: new THREE.Vector3(), look: new THREE.Vector3() };

export function BoxingScene({ match, session, onOver }: { match: Match; session: Session; onOver: () => void }) {
  const { profile } = save.get();
  const { settings } = profile;
  const foeAnim = useMemo(() => new BodyAnimator(0.08), []);
  const foeRig = useRef<Rig>(null);
  const recoil = useMemo(() => ({ foe: new Spring(150, 13), me: new Spring(150, 13), foeFall: 0, meFall: 0, cam: 0 }), []);
  const debris = useMemo(() => new Debris(70), []);
  const shake = useMemo(() => new Shake(), []);
  const excite = useMemo(() => ({ v: 0.2 }), []);
  const flash = useRef<THREE.PointLight>(null);
  const warn = useRef<THREE.Mesh>(null);
  const spot = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    audio.play(BACKGROUND.fight);
    say(`${match.foeDef.name}, ${match.foeDef.nick}. ${match.foeDef.intro}`, settings.voice);
  }, [match]);

  useMoves((m) => {
    if (m.k === 'punch') {
      match.punch(m, input.body);
      if (match.phase === 'fight') audio.fx('whoosh');
    } else if (m.k === 'knee' || m.k === 'step') match.effort();
    if ((m.k === 'armsUp') && match.phase === 'rest') match.skipRest();
  });

  useGameLoop(session, (dt) => {
    match.update(dt, input.body);
    const g = foeAnim.target;
    g.guard = match.foe === 'block' || match.foe === 'idle' ? 'high' : 'low';
    g.x = match.foeX * -0.5;
    g.lean = match.foe === 'dodge' ? -Math.sign(match.foeX) * 0.5 : 0;
    g.crouch = 0.08 + Math.sin(performance.now() / 210) * 0.05 + (match.attack && attackKind(match.attack) === 'body' ? 0.35 : 0);
    g.bend = match.foe === 'stunned' ? 0.35 + Math.sin(performance.now() / 120) * 0.08 : match.foe === 'block' ? 0.12 : 0.04;
    // El aviso es un giro amplio hacia el lado del brazo que va a pegar.
    g.twist = match.foe === 'telegraph' && match.attack ? (attackSide(match.attack) === 'L' ? 0.75 : -0.75) : 0;

    for (const e of match.drain()) {
      switch (e.e) {
        case 'hit': {
          audio.fx('hit', e.power);
          recoil.foe.kick(1.6 + e.power * 3);
          shake.hit(e.power * 0.12);
          excite.v = Math.min(1, excite.v + 0.15 + e.power * 0.2);
          foeRig.current?.group.getWorldPosition(spot);
          const y = e.type === 'uppercut' ? 1.25 : 1.15;
          debris.burst(match.foeX * 0.5, y, -0.45, 4 + Math.round(e.power * 7), 1.6 + e.power * 2, e.counter ? '#ffc531' : '#fffaf0', 0.045);
          if (flash.current && settings.lights) flash.current.intensity = 4 + e.power * 8;
          pop(e.counter ? `¡Contra! ${NAMES[e.type]}` : NAMES[e.type], e.counter ? 'great' : 'good', 600);
          break;
        }
        case 'blocked': audio.fx('block'); pop('Bloqueado', 'info', 500); break;
        case 'whiff': pop('Al aire', 'info', 450); break;
        case 'hurt':
          audio.fx('hurt');
          recoil.me.kick(3.5);
          shake.hit(0.55);
          pop('¡Te ha dado!', 'bad');
          break;
        case 'guarded': audio.fx('block'); pop('¡Buena guardia!', 'good'); break;
        case 'evaded': audio.fx('whoosh'); pop('¡Esquivado! Contraataca', 'great'); break;
        case 'bell': audio.fx('bell'); excite.v = 0.8; break;
        case 'down':
          audio.fx('crowd');
          excite.v = 1;
          pop(e.who === 'foe' ? '¡A la lona!' : '¡Has caído!', e.who === 'foe' ? 'great' : 'bad', 1500);
          if (e.who === 'player') say('¡Levántate! ¡Golpea rápido!', settings.voice);
          break;
        case 'count': audio.fx('tick'); break;
        case 'up': pop(e.who === 'player' ? '¡En pie!' : 'Se levanta…', e.who === 'player' ? 'great' : 'info', 1200); break;
        case 'over': audio.fx('bell'); audio.fx('crowd'); excite.v = 1; break;
      }
    }
    if (match.phase === 'over' && match.timer <= 0) onOver();
  });

  const lastStrike = useRef(false);
  useFrame(({ camera }, raw) => {
    const dt = Math.min(raw, 0.05);
    const striking = match.foe === 'strike';
    if (striking && !lastStrike.current && match.attack) {
      const kind = attackKind(match.attack);
      const hand = attackSide(match.attack);
      foeAnim.punch(hand, kind === 'hook' ? 'hook' : kind === 'upper' ? 'uppercut' : 'jab', 1.5);
      foeRig.current?.strike(hand);
    }
    lastStrike.current = striking;

    if (flash.current) flash.current.intensity *= Math.exp(-dt * 14);
    const mark = warn.current!;
    mark.visible = match.foe === 'telegraph';
    if (mark.visible && match.attack && foeRig.current) {
      foeRig.current.handPosition(attackSide(match.attack), mark.position);
      mark.scale.setScalar(0.7 + match.foeT * 0.9);
      mark.lookAt(camera.position);
    }

    // Plano general en la presentación y sobre el hombro durante el combate.
    const wide = match.phase === 'intro' || match.phase === 'rest' || match.phase === 'over' ? 1 : 0;
    recoil.cam += (wide - recoil.cam) * (1 - Math.exp(-dt / 0.5));
    const w = recoil.cam;
    TURN.pos.set(1.3 + w * 1.15 + input.body.x * 0.12, 1.95 - w * 0.08, 2.35 + w * 0.7);
    TURN.look.set(0.05 - w * 0.05, 0.95 - w * 0.07, -0.3 + w * 0.25);
    camera.position.copy(TURN.pos);
    camera.lookAt(TURN.look);
    shake.apply(camera, dt);
  });

  return (
    <>
      <color attach="background" args={['#131a30']} />
      <fog attach="fog" args={['#131a30', 7, 15]} />
      <hemisphereLight args={['#dfe8ff', '#6a5140', 1.5]} />
      <Sun position={[2, 6, 3]} intensity={2.1} area={3.5} />
      <pointLight ref={flash} position={[0, 1.3, 0.2]} intensity={0} color="#ffe2a0" distance={4} />
      <Ring />
      <Crowd excite={excite} />
      <Avatar look={match.foeDef.look} animator={foeAnim} rigRef={foeRig} shadow
        onFrame={(rig, dt) => {
          const down = match.foe === 'down';
          recoil.foeFall += ((down ? 1 : 0) - recoil.foeFall) * (1 - Math.exp(-dt / (down ? 0.16 : 0.3)));
          rig.group.position.set(match.foeX * 0.5, recoil.foeFall * 0.12, -0.42 - recoil.foe.update(dt) * 0.35 - recoil.foeFall * 0.4);
          rig.group.rotation.set(-recoil.foe.x * 0.55 - recoil.foeFall * 1.45, 0, 0);
        }} />
      <Avatar look={profile.look} rotation={Math.PI} position={[0, 0, 0.62]} shadow
        onFrame={(rig, dt) => {
          const down = match.phase === 'playerDown';
          recoil.meFall += ((down ? 1 : 0) - recoil.meFall) * (1 - Math.exp(-dt / 0.2));
          rig.group.position.set(-input.body.x * 0.42, 0, -recoil.me.update(dt) * 0.3);
          rig.group.rotation.x = -recoil.me.x * 0.4 - recoil.meFall * 1.4;
        }} />
      <mesh ref={warn} visible={false}>
        <ringGeometry args={[0.17, 0.21, 28]} />
        <meshBasicMaterial color="#ffc531" transparent opacity={0.9} depthTest={false} />
      </mesh>
      <DebrisMesh debris={debris} />
    </>
  );
}
