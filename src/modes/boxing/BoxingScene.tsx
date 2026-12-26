import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { audio, say } from '../../audio/audio';
import { BACKGROUND } from '../../audio/songs';
import { Avatar } from '../../characters/Avatar';
import type { Rig } from '../../characters/rig';
import { input } from '../../engine/input';
import { Debris, Spring } from '../../engine/physics';
import { FirstPersonGloves, fists, target } from '../../engine/firstperson';
import { DebrisMesh, Instances, Shake, Sun, useLabel, type Placement } from '../../engine/scene';
import { Air } from '../../engine/ambience';
import { Impact, ImpactMesh } from '../../engine/impact';
import { grain } from '../../engine/shading';
import { HAZE, Park, Sky } from '../../engine/park';
import { useStore } from '../../engine/store';
import { save, updateSettings } from '../../fitness/db';
import { BodyAnimator } from '../../pose/simulator';
import { useGameLoop, useMoves, type Session } from '../../tv/session';
import { pop } from '../../tv/stage';
import { BLOW_NAMES as NAMES } from '../blows';
import { attackKind, attackSide, LOW, type Match, type Plan } from './match';

const PAD = new RoundedBoxGeometry(1, 1, 1, 4, 0.22);
const CONFETTI = ['#e5383b', '#ffc531', '#3f9bf0', '#3ecf9b', '#ffffff'];

export function Ring() {
  const canvas = useLabel((c, w, h) => {
    // Lona con luz en el centro, trama de tela y esquinas de color.
    // Como bajo los focos de un pabellón: el centro brilla y hacia las cuerdas se apaga, para que la lona no se queme.
    const g = c.createRadialGradient(w / 2, h / 2, 60, w / 2, h / 2, w * 0.72);
    g.addColorStop(0, '#f6f9fc');
    g.addColorStop(0.55, '#dfe8f2');
    g.addColorStop(1, '#a9bdd3');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(70, 110, 150, .045)';
    for (let i = 0; i < w; i += 8) {
      c.fillRect(i, 0, 3, h);
      c.fillRect(0, i, w, 3);
    }
    for (const [x, y, tint] of [[0, 0, '#e5383b'], [w, h, '#1f5fd6'], [0, h, '#ffc531'], [w, 0, '#ffc531']] as [number, number, string][]) {
      c.fillStyle = tint;
      c.beginPath();
      c.arc(x, y, w * 0.17, 0, 7);
      c.fill();
    }
    c.strokeStyle = '#3b93ea';
    c.lineWidth = w / 40;
    c.strokeRect(w / 20, h / 20, w * 0.9, h * 0.9);
    c.fillStyle = '#e5383b';
    c.beginPath();
    c.arc(w / 2, h / 2, w * 0.23, 0, 7);
    c.fill();
    c.strokeStyle = '#ffffff';
    c.lineWidth = w / 90;
    c.beginPath();
    c.arc(w / 2, h / 2, w * 0.205, 0, 7);
    c.stroke();
    c.fillStyle = '#ffffff';
    c.font = '900 112px "Archivo Variable", sans-serif';
    c.textAlign = 'center';
    c.fillText('KHAME', w / 2, h / 2 - 8);
    c.fillText('BOX', w / 2, h / 2 + 102);
  }, 1024, 1024);
  // Faldón del ring: lona azul marino con el nombre repetido.
  const skirt = useLabel((c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#3f9bf0');
    g.addColorStop(1, '#1f6fd0');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#e5383b';
    c.fillRect(0, 0, w, 14);
    c.fillStyle = '#f4ebdd';
    c.font = '900 64px "Archivo Variable", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('KHAMEBOX', w * 0.25, h * 0.55);
    c.fillStyle = '#ffc531';
    c.fillText('FITNESS', w * 0.75, h * 0.55);
  }, 1024, 160);
  const items = useMemo(() => {
    const corners: [number, number, string][] = [[-3, -3, '#e5383b'], [3, 3, '#1f5fd6'], [-3, 3, '#f4ebdd'], [3, -3, '#f4ebdd']];
    const posts: Placement[] = corners.map(([x, z, c]) => ({ p: [x, 0.75, z], c }));
    // Cojines en cada esquina, a la altura de las cuerdas, del color del rincón.
    const pads: Placement[] = [];
    corners.forEach(([x, z, c]) => [0.5, 0.9, 1.3].forEach((y) => pads.push({ p: [x * 0.985, y, z * 0.985], s: [0.2, 0.24, 0.2], c })));
    const ropes: Placement[] = [];
    ['#e5383b', '#f4ebdd', '#1f5fd6'].forEach((c, i) => {
      const y = 0.5 + i * 0.4;
      ropes.push({ p: [0, y, -3], s: [1, 1, 6], r: Math.PI / 2, c }, { p: [-3, y, 0], s: [1, 1, 6], c }, { p: [3, y, 0], s: [1, 1, 6], c });
    });
    return { posts, pads, ropes };
  }, []);
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[6.6, 6.6]} />
        <meshPhongMaterial map={canvas} shininess={26} specular="#30363c" defines={grain(0.07)} />
      </mesh>
      {/* Faldón: una cara por lado, con el nombre. */}
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} rotation-y={(i * Math.PI) / 2} position={[Math.sin((i * Math.PI) / 2) * 3.33, -0.5, Math.cos((i * Math.PI) / 2) * 3.33]}>
          <planeGeometry args={[6.66, 1]} />
          <meshLambertMaterial map={skirt} />
        </mesh>
      ))}
      <mesh position-y={-0.51}>
        <boxGeometry args={[6.6, 1, 6.6]} />
        <meshLambertMaterial color="#1f6fd0" />
      </mesh>
      <Instances items={items.posts} shadow>
        <cylinderGeometry args={[0.09, 0.09, 1.6, 14]} />
        <meshPhongMaterial shininess={70} specular="#4a4a4a" />
      </Instances>
      <Instances items={items.pads} shadow>
        <primitive object={PAD} attach="geometry" dispose={null} />
        <meshPhongMaterial shininess={70} specular="#4a4a4a" />
      </Instances>
      <Instances items={items.ropes} shadow>
        <cylinderGeometry args={[0.032, 0.032, 1, 12]} onUpdate={(g) => { if (!g.userData.t) { g.rotateX(Math.PI / 2); g.userData.t = 1; } }} />
        <meshPhongMaterial shininess={70} specular="#4a4a4a" />
      </Instances>
    </>
  );
}

/** Público: cuerpo, cabeza y brazos por instancias. Con la emoción saltan y levantan los brazos. */
function Crowd({ excite }: { excite: { v: number } }) {
  const bodies = useRef<THREE.InstancedMesh>(null);
  const heads = useRef<THREE.InstancedMesh>(null);
  const arms = useRef<THREE.InstancedMesh>(null);
  const hairs = useRef<THREE.InstancedMesh>(null);
  const faces = useRef<THREE.InstancedMesh>(null);
  /** Dos ojos y una sonrisa en una sola pieza. */
  const face = useMemo(() => {
    const parts: THREE.BufferGeometry[] = [-0.055, 0.055].map((x) => new THREE.SphereGeometry(0.021, 8, 6).scale(1, 1.35, 0.6).translate(x, 0.015, 0.158));
    parts.push(new THREE.TorusGeometry(0.045, 0.009, 5, 10, Math.PI).rotateZ(Math.PI).translate(0, -0.045, 0.158));
    const g = mergeGeometries(parts)!;
    parts.forEach((p) => p.dispose());
    return g;
  }, []);
  useEffect(() => () => face.dispose(), [face]);
  const seats = useMemo(() => {
    const out: { x: number; y: number; z: number; f: number; fan: number }[] = [];
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 26; i++)
        out.push({ x: (i - 12.5) * 0.85 + (row % 2) * 0.4 + (Math.random() - 0.5) * 0.12, y: -0.5 + row * 0.55, z: -5.2 - row * 0.95, f: Math.random() * 7, fan: 0.4 + Math.random() * 0.6 });
    return out;
  }, []);
  const o = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    const tints = ['#ff6b6b', '#4aa3ff', '#ffd23f', '#3ecf9b', '#b07cf0', '#ff9a4a', '#ffffff', '#5fd0e6'];
    const skins = ['#f2c7a0', '#d9a37a', '#b27650', '#8a5434', '#5e3a24', '#f6d5b8'];
    const manes = ['#2b2024', '#5b3621', '#8a5228', '#e0b04c', '#c8452c', '#d9d9de'];
    seats.forEach((_, i) => {
      hairs.current!.setColorAt(i, new THREE.Color(manes[(i * 11 + (i >> 2)) % manes.length]));
      const shirt = new THREE.Color(tints[(i * 7) % tints.length]);
      bodies.current!.setColorAt(i, shirt);
      heads.current!.setColorAt(i, new THREE.Color(skins[(i * 5 + (i >> 3)) % skins.length]));
      arms.current!.setColorAt(i * 2, shirt);
      arms.current!.setColorAt(i * 2 + 1, shirt);
    });
    for (const m of [bodies, heads, hairs, arms]) m.current!.instanceColor!.needsUpdate = true;
  }, [seats]);
  useFrame(({ clock }) => {
    excite.v = Math.max(0.12, excite.v * 0.985);
    const t = clock.elapsedTime;
    seats.forEach((s, i) => {
      const hop = Math.abs(Math.sin(t * 5 + s.f)) * 0.3 * excite.v;
      const y = s.y + hop;
      o.rotation.set(0, 0, 0);
      o.position.set(s.x, y, s.z);
      o.updateMatrix();
      bodies.current!.setMatrixAt(i, o.matrix);
      o.position.set(s.x, y + 0.5, s.z);
      o.updateMatrix();
      heads.current!.setMatrixAt(i, o.matrix);
      faces.current!.setMatrixAt(i, o.matrix);
      o.position.set(s.x, y + 0.515, s.z - 0.03);
      o.rotation.set(-0.35, 0, 0);
      o.updateMatrix();
      hairs.current!.setMatrixAt(i, o.matrix);
      // Brazos: abajo en calma; arriba y agitándose cuando el público se emociona.
      const raise = Math.min(1, Math.max(0, (excite.v - 0.3) * 2.2 * s.fan));
      for (const side of [-1, 1]) {
        const wave = Math.sin(t * 9 + s.f + side) * 0.25 * raise;
        o.rotation.set(0, 0, side * (0.25 + raise * 2.4 + wave));
        o.position.set(s.x + side * 0.24, y + 0.2, s.z);
        o.translateY(-0.17);
        o.updateMatrix();
        arms.current!.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), o.matrix);
      }
    });
    for (const m of [bodies, heads, faces, hairs, arms]) m.current!.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <instancedMesh ref={bodies} args={[undefined, undefined, seats.length]} frustumCulled={false}>
        <capsuleGeometry args={[0.24, 0.36, 4, 10]} />
        <meshLambertMaterial />
      </instancedMesh>
      <instancedMesh ref={heads} args={[undefined, undefined, seats.length]} frustumCulled={false}>
        <sphereGeometry args={[0.17, 14, 10]} />
        <meshLambertMaterial />
      </instancedMesh>
      <instancedMesh ref={faces} args={[face, undefined, seats.length]} frustumCulled={false}>
        <meshBasicMaterial color="#2b1c1c" />
      </instancedMesh>
      <instancedMesh ref={hairs} args={[undefined, undefined, seats.length]} frustumCulled={false}>
        <sphereGeometry args={[0.187, 14, 7, 0, Math.PI * 2, 0, 1.5]} />
        <meshLambertMaterial />
      </instancedMesh>
      <instancedMesh ref={arms} args={[undefined, undefined, seats.length * 2]} frustumCulled={false}>
        <capsuleGeometry args={[0.06, 0.26, 3, 6]} />
        <meshLambertMaterial />
      </instancedMesh>
    </>
  );
}

const TURN = { pos: new THREE.Vector3(), look: new THREE.Vector3() };

/** Luz y paisaje de los sitios al aire libre: menú y combates. */
export function Outdoors() {
  return (
    <>
      <fog attach="fog" args={[HAZE, 45, 260]} />
      <Sky />
      <hemisphereLight args={['#eef7ff', '#c6dcae', 1.55]} />
      <Sun position={[4, 8, 5]} intensity={1.95} area={5} />
      <Park ring />
      <Air kind="polen" />
    </>
  );
}

const PLANS: Record<Plan, string> = {
  body: 'Te busca el cuerpo', head: 'Te busca la cara', upper: 'Si te agachas, te espera abajo', press: '¡Te ve cansado!', fury: '¡Va a por todas!', feint: '¡Era un amago!',
};

export function BoxingScene({ match, session, onOver }: { match: Match; session: Session; onOver: () => void }) {
  const { profile } = save.get();
  const { settings } = profile;
  const view = useStore(save, (s) => s.profile.settings.view);
  const inside = view === 'first';
  const foeAnim = useMemo(() => new BodyAnimator(0.08), []);
  const foeRig = useRef<Rig>(null);
  const myRig = useRef<Rig>(null);
  const recoil = useMemo(() => ({ foe: new Spring(150, 13), me: new Spring(150, 13), foeFall: 0, meFall: 0, cam: 0, lunge: 0 }), []);
  const debris = useMemo(() => new Debris(150), []);
  const shake = useMemo(() => new Shake(), []);
  const excite = useMemo(() => ({ v: 0.2 }), []);
  const impact = useMemo(() => new Impact(), []);
  /** Congelar unas centésimas al conectar: es lo que hace que un golpe pese. */
  const freeze = useRef(0);
  const launched = useRef(false);
  const flash = useRef<THREE.PointLight>(null);
  const warn = useRef<THREE.Mesh>(null);
  const spot = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    audio.play(BACKGROUND.fight);
    say(`${match.foeDef.name}, ${match.foeDef.nick}. ${match.foeDef.intro}`, settings.voice);
  }, [match]);

  useEffect(() => {
    const swap = (e: KeyboardEvent) => {
      if (e.code === 'KeyC' && !e.repeat && !e.ctrlKey && !e.metaKey) updateSettings({ view: save.get().profile.settings.view === 'first' ? 'third' : 'first' });
    };
    addEventListener('keydown', swap);
    return () => removeEventListener('keydown', swap);
  }, []);

  useMoves((m) => {
    if (m.k === 'kick') {
      if (match.phase === 'fight' && !settings.kicks) return pop('En boxeo solo valen los puños', 'info', 900);
      match.kick(m, input.body);
      if (match.phase === 'fight') audio.fx('whoosh');
    } else if (m.k === 'punch') {
      match.punch(m, input.body);
      if (match.phase === 'fight') audio.fx('whoosh');
    } else if (m.k === 'knee' || m.k === 'step') match.effort();
    if ((m.k === 'armsUp') && match.phase === 'rest') match.skipRest();
  });

  useGameLoop(session, (dt) => {
    freeze.current = Math.max(0, freeze.current - dt);
    // Con teclado los guantes siempre están arriba: ahí solo vale la tecla de guardia.
    match.update(freeze.current ? dt * 0.08 : dt, input.body, input.source === 'phone' ? input.world : undefined);
    const g = foeAnim.target;
    g.guard = match.foe === 'block' || match.foe === 'idle' ? 'high' : 'low';
    g.stance = match.foe === 'down' ? 0 : 1;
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
          const kick = e.type === 'front' || e.type === 'round';
          recoil.foe.kick((1.6 + e.power * 3) * (kick ? 1.45 : 1));
          shake.hit(e.power * (kick ? 0.22 : 0.12));
          freeze.current = kick || e.counter ? 0.09 : 0.03 + e.power * 0.04;
          if (!e.body) foeRig.current?.jolt(0.5 + e.power * 0.9, e.type === 'hook' || e.type === 'round' ? (e.hand === 'L' ? 1 : -1) : 0);
          excite.v = Math.min(1, excite.v + 0.15 + e.power * 0.2);
          foeRig.current?.group.getWorldPosition(spot);
          const y = e.body ? 0.82 : e.type === 'uppercut' ? 1.25 : 1.15;
          // De cerca el estallido llena la pantalla: en primera persona va a la mitad.
          impact.glow = view === 'first' ? 0.3 : 1;
          impact.hit(match.foeX * 0.5, y, -0.25, (view === 'first' ? 0.42 : 0.85) * ((kick ? 1.15 : 0.6) + e.power * 0.5 + (e.counter ? 0.3 : 0)), kick ? '#ff9a4a' : e.counter ? '#ffd23f' : '#ffe6a0');
          debris.burst(match.foeX * 0.5, y, -0.45, 4 + Math.round(e.power * 7), 1.6 + e.power * 2, e.counter ? '#ffc531' : '#fffaf0', 0.045);
          if (flash.current && settings.lights) flash.current.intensity = (4 + e.power * 8) * (view === 'first' ? 0.1 : 1);
          pop(e.counter ? `¡Contra! ${NAMES[e.type]}` : e.body && e.type !== 'front' ? `${NAMES[e.type]} al cuerpo` : NAMES[e.type], e.counter ? 'great' : 'good', 600);
          break;
        }
        case 'blocked':
          audio.fx('block');
          foeRig.current?.handPosition(Math.random() < 0.5 ? 'L' : 'R', spot);
          impact.glow = 0.3;
          impact.hit(spot.x, spot.y, spot.z + 0.12, inside ? 0.22 : 0.4, '#dff1ff');
          pop('Bloqueado', 'info', 500);
          break;
        case 'whiff': pop('Al aire', 'info', 450); break;
        case 'hurt':
          audio.fx('hurt');
          recoil.me.kick(3.5);
          if (!/^(body|front)/.test(e.attack)) myRig.current?.jolt(0.7, /^(hook|high)/.test(e.attack) ? (e.attack.endsWith('L') ? 1 : -1) : 0);
          shake.hit(0.55);
          pop(!e.half ? '¡Te ha dado!' : /^(body|front)/.test(e.attack) ? '¡Al cuerpo! Baja los codos' : '¡A la cara! Sube los guantes', 'bad');
          break;
        case 'plan': pop(PLANS[e.plan], 'info', 1500); break;
        case 'guarded': {
          // El choque se ve en el guante que lo ha parado.
          audio.fx('block');
          const hard = /^(hook|upper|high|front)/.test(e.attack) ? 1 : 0.65;
          if (inside) spot.copy(fists[e.hand]);
          else myRig.current?.handPosition(e.hand, spot);
          fists.knock(e.hand, hard);
          recoil.me.kick(0.9 * hard);
          shake.hit(0.12 * hard);
          impact.glow = 0.3;
          impact.hit(spot.x, spot.y, spot.z - 0.1, inside ? 0.2 : 0.45, '#dff1ff');
          pop('¡Parado con el guante!', 'good');
          break;
        }
        case 'evaded': audio.fx('whoosh'); pop('¡Esquivado! Contraataca', 'great'); break;
        case 'gassed':
          pop('¡Sin fuerza! Esquiva y respira', 'bad', 1400);
          say('Sin fuerza. Respira y elige el momento.', settings.voice);
          break;
        case 'bell': audio.fx('bell'); excite.v = 0.8; break;
        case 'down':
          audio.fx('crowd');
          excite.v = 1;
          pop(e.who === 'foe' ? '¡A la lona!' : '¡Has caído!', e.who === 'foe' ? 'great' : 'bad', 1500);
          if (e.who === 'player') say('¡Levántate! ¡Golpea rápido!', settings.voice);
          break;
        case 'count': audio.fx('tick'); break;
        case 'up': pop(e.who === 'player' ? '¡En pie!' : 'Se levanta…', e.who === 'player' ? 'great' : 'info', 1200); break;
        case 'over':
          if (match.winner === 'player') CONFETTI.forEach((c, i) => debris.burst((i - 2) * 0.6, 2.1, -0.4, 26, 3.4, c, 0.05));
          audio.fx('bell'); audio.fx('crowd'); excite.v = 1; break;
      }
    }
    if (match.phase === 'over' && match.timer <= 0) onOver();
  });

  const lastStrike = useRef(false);
  useFrame(({ camera }, raw) => {
    const dt = Math.min(raw, 0.05);
    const kind = match.attack ? attackKind(match.attack) : null;
    const kicking = kind === 'front' || kind === 'high';
    if (match.foe === 'telegraph' && match.attack && kicking) {
      if (match.foeT < 0.5) launched.current = false;
      // La rodilla arriba avisa; la pierna sale un poco antes para llegar justo al impacto.
      if (match.foeT < 0.86) foeAnim.knee(attackSide(match.attack));
      else if (!launched.current) {
        launched.current = true;
        foeAnim.kick(attackSide(match.attack), kind === 'high' ? 'round' : 'front', 1.6);
        foeRig.current?.kick(attackSide(match.attack), kind === 'high' ? 'round' : 'front');
      }
    }
    const striking = match.foe === 'strike';
    if (striking && !lastStrike.current && match.attack && !kicking) {
      const hand = attackSide(match.attack);
      const type = kind === 'hook' ? 'hook' : kind === 'upper' ? 'uppercut' : 'jab';
      foeAnim.punch(hand, type, 1.5);
      foeRig.current?.strike(hand, type);
    }
    lastStrike.current = striking;

    if (flash.current) flash.current.intensity *= Math.exp(-dt * 14);
    const mark = warn.current!;
    mark.visible = match.foe === 'telegraph';
    if (mark.visible && match.attack && foeRig.current) {
      foeRig.current[kicking ? 'footPosition' : 'handPosition'](attackSide(match.attack), mark.position);
      mark.scale.setScalar(0.7 + match.foeT * 0.9);
      mark.lookAt(camera.position);
    }

    const push = recoil.me.update(dt);
    const fallen = match.phase === 'playerDown' ? 1 : 0;
    recoil.meFall += (fallen - recoil.meFall) * (1 - Math.exp(-dt / 0.2));
    const lens = camera as THREE.PerspectiveCamera;
    const fov = inside ? 66 : 50;
    if (lens.fov !== fov) {
      lens.fov = fov;
      lens.updateProjectionMatrix();
    }
    if (inside) {
      // Los ojos del jugador: se agachan, se inclinan y caen a la lona con él.
      const { body } = input;
      // Si se aparta, el puño sigue recto y se ve pasar al lado.
      target.on = match.foe !== 'down' && Math.abs(match.foeX * 0.5 - body.x * 0.42) < 0.3;
      target.at.set(match.foeX * 0.5, (body.crouch > LOW ? 0.8 : 1.14) * match.foeDef.look.height, -0.42);
      const bob = Math.sin(performance.now() / 260) * 0.008;
      const fall = recoil.meFall;
      camera.position.set(body.x * 0.42 + body.lean * 0.22, 1.3 * profile.look.height - Math.min(body.crouch, 1.1) * 0.46 + bob - fall * 0.85, 0.86 + push * 0.35 + fall * 0.3);
      camera.rotation.set(-0.12 + Math.min(body.crouch, 1.1) * 0.2 + push * 0.35 + fall * 0.75, 0, -body.lean * 0.16 + fall * 0.35);
      shake.apply(camera, dt);
      return;
    }

    // Plano general en la presentación y sobre el hombro durante el combate.
    const wide = match.phase === 'intro' || match.phase === 'rest' || match.phase === 'over' ? 1 : 0;
    recoil.cam += (wide - recoil.cam) * (1 - Math.exp(-dt / 0.5));
    const w = recoil.cam;
    // De tres cuartos por la derecha: se ven los dos cuerpos enteros y se leen las patadas.
    TURN.pos.set(2.45 + input.body.x * 0.12, 1.85 + w * 0.02, 1.85 + w * 1.2);
    TURN.look.set(0.1 - w * 0.1, 0.88, -0.12 + w * 0.07);
    camera.position.copy(TURN.pos);
    camera.lookAt(TURN.look);
    shake.apply(camera, dt);
  });

  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useEffect(() => () => {
    target.on = false;
    camera.fov = 50; // el resto de pantallas usan el objetivo normal
    camera.updateProjectionMatrix();
  }, [camera]);

  return (
    <>
      <Outdoors />
      <pointLight ref={flash} position={[0, 1.3, 0.2]} intensity={0} color="#ffe2a0" distance={4} />
      <Ring />
      <Crowd excite={excite} />
      <Avatar look={match.foeDef.look} animator={foeAnim} rigRef={foeRig} shadow
        onFrame={(rig, dt) => {
          const down = match.foe === 'down';
          recoil.foeFall += ((down ? 1 : 0) - recoil.foeFall) * (1 - Math.exp(-dt / (down ? 0.16 : 0.3)));
          // Se echa atrás para cargar y entra con todo el peso al pegar.
          const step = match.foe === 'strike' ? 0.15 : match.foe === 'telegraph' ? -0.06 : 0;
          recoil.lunge += (step - recoil.lunge) * (1 - Math.exp(-dt / (step > 0 ? 0.05 : 0.14)));
          rig.effort = 1 - match.foeStamina / 100;
          rig.group.position.set(match.foeX * 0.5, recoil.foeFall * 0.12, -0.42 + recoil.lunge - recoil.foe.update(dt) * 0.35 - recoil.foeFall * 0.4);
          rig.group.rotation.set(-recoil.foe.x * 0.55 - recoil.foeFall * 1.45, 0, 0);
        }} />
      {inside ? <FirstPersonGloves legs /> : <Avatar look={profile.look} rigRef={myRig} rotation={Math.PI} position={[0, 0, 0.62]} shadow
        onFrame={(rig) => {
          rig.effort = 1 - match.stamina / 100;
          rig.group.position.set(-0.3 - input.body.x * 0.42, 0, -recoil.me.x * 0.3);
          rig.group.rotation.x = -recoil.me.x * 0.4 - recoil.meFall * 1.4;
        }} />}
      <ImpactMesh impact={impact} />
      <mesh ref={warn} visible={false}>
        <ringGeometry args={[0.17, 0.21, 28]} />
        <meshBasicMaterial color="#ffc531" transparent opacity={0.9} depthTest={false} />
      </mesh>
      <DebrisMesh debris={debris} />
    </>
  );
}
