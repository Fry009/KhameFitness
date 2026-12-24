import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { audio } from '../../audio/audio';
import type { Song } from '../../audio/songs';
import { input } from '../../engine/input';
import { Debris } from '../../engine/physics';
import { DebrisMesh, FirstPersonGloves, Shake } from '../../engine/scene';
import { save } from '../../fitness/db';
import { useGameLoop, useMoves, type Session } from '../../tv/session';
import { pop } from '../../tv/stage';
import { LEVELS, type NoteShape } from './chart';
import type { RhythmRun } from './run';

export const LEFT = '#ff4048';
export const RIGHT = '#2f8bff';
const TINT = { L: LEFT, R: RIGHT };
const HIT_Z = -1.05;
const POOL = 24;
const SHAPES: NoteShape[] = ['recto', 'gancho', 'uppercut'];

function chevron() {
  const s = new THREE.Shape();
  s.moveTo(-0.17, -0.08);
  s.lineTo(0, 0.13);
  s.lineTo(0.17, -0.08);
  s.lineTo(0.17, 0.05);
  s.lineTo(0, 0.24);
  s.lineTo(-0.17, 0.05);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false });
  g.translate(0, -0.06, 0.1);
  return g;
}

/** Fondo: pasillo de arcos que laten con el compás. */
function Tunnel({ song, lights }: { song: Song; lights: boolean }) {
  const arcs = useRef<THREE.InstancedMesh>(null);
  const floor = useRef<THREE.GridHelper>(null);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  const o = useMemo(() => new THREE.Object3D(), []);
  const tones = useMemo(() => ['#ff4fa0', '#38e1ff', '#ffd23f'].map((c) => new THREE.Color(c)), []);
  useFrame(() => {
    const t = Math.max(0, audio.position());
    const beat = (t * song.bpm) / 60;
    const z = (beat * 1.5) % 4;
    for (let i = 0; i < 14; i++) {
      o.position.set(0, 0.2, -i * 4 + z);
      o.rotation.set(0, 0, Math.PI / 4);
      o.scale.setScalar(1);
      o.updateMatrix();
      arcs.current!.setMatrixAt(i, o.matrix);
      arcs.current!.setColorAt(i, tones[(i - Math.floor((beat * 1.5) / 4) + 3000) % 3]);
    }
    arcs.current!.instanceMatrix.needsUpdate = true;
    arcs.current!.instanceColor!.needsUpdate = true;
    // Pulso suave, nunca un destello: como mucho un 25 % de variación por tiempo.
    mat.current!.opacity = lights ? 0.6 + 0.25 * (1 - (beat % 1)) : 0.55;
    floor.current!.position.z = -28 + ((beat * 1.5) % 2);
  });
  return (
    <>
      <instancedMesh ref={arcs} args={[undefined, undefined, 14]} frustumCulled={false}>
        <torusGeometry args={[5.4, 0.06, 6, 4]} />
        <meshBasicMaterial ref={mat} transparent opacity={0.6} />
      </instancedMesh>
      <gridHelper ref={floor} args={[70, 35, '#38e1ff', '#28407a']} position={[0, -0.02, -28]} />
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.05, -28]}>
        <planeGeometry args={[70, 70, 14, 14]} />
        <meshBasicMaterial color="#0d1030" />
      </mesh>
    </>
  );
}

export function RhythmScene({ run, song, speed, session, onOver }: {
  run: RhythmRun; song: Song; speed: number; session: Session; onOver: () => void;
}) {
  const { lights } = save.get().profile.settings;
  const balls = useRef<(THREE.InstancedMesh | null)[]>([]);
  const marks = useRef<(THREE.InstancedMesh | null)[]>([]);
  const walls = useRef<THREE.Group>(null);
  const debris = useMemo(() => new Debris(110, -0.5), []);
  const shake = useMemo(() => new Shake(), []);
  const o = useMemo(() => new THREE.Object3D(), []);
  const mark = useMemo(chevron, []);
  const from = useRef(0);
  const approach = LEVELS[run.level].approach / speed;
  const velocity = 17 / approach;

  useEffect(() => {
    audio.play(song, { loop: false, delay: 3 });
    return () => audio.stop();
  }, [song]);

  useMoves((m) => {
    if (m.k !== 'punch') return;
    run.punch(m.hand, m.type, audio.position());
  });

  useGameLoop(session, () => {
    const now = audio.position();
    run.update(now, input.body);
    for (const e of run.drain()) {
      if (e.e === 'judge') {
        if (e.judge === 'fallo') audio.fx('miss');
        else {
          audio.fx(e.judge === 'perfecto' ? 'perfect' : 'good');
          audio.fx('hit', 0.35);
          debris.burst(e.note.x, e.note.y, HIT_Z - 0.3, e.judge === 'perfecto' ? 12 : 6, 2.6, TINT[e.note.hand], 0.07);
        }
        pop(e.judge === 'perfecto' ? '¡Perfecto!' : e.judge === 'bien' ? 'Bien' : 'Fallo', e.judge === 'perfecto' ? 'great' : e.judge === 'bien' ? 'good' : 'bad', 420);
      } else if (e.ok) {
        audio.fx('coin');
        pop('¡Esquivado!', 'great', 600);
      } else {
        audio.fx('hurt');
        shake.hit(0.5);
        pop('¡Choque!', 'bad', 700);
      }
    }
    if (now > run.chart.duration + 1.2) onOver();
  });

  useFrame(({ camera }, raw) => {
    const dt = Math.min(raw, 0.05);
    const { body } = input;
    camera.position.set(body.x * 0.32, 1.55 - body.crouch * 0.5, 0.35);
    camera.rotation.set(-0.06, 0, -body.lean * 0.12);
    shake.apply(camera, dt);

    const now = audio.position();
    const { notes, obstacles } = run.chart;
    while (from.current < notes.length && notes[from.current].t < now - 0.3) from.current++;
    const n = [0, 0, 0, 0, 0, 0];
    for (let i = from.current; i < notes.length; i++) {
      const note = notes[i];
      if (note.t > now + approach) break;
      if (run.state[i] === 1) continue;
      const k = (note.hand === 'L' ? 0 : 3) + SHAPES.indexOf(note.shape);
      if (n[k] >= POOL) continue;
      const appear = Math.min(1, (now + approach - note.t) * 4);
      o.position.set(note.x, note.y, HIT_Z - (note.t - now) * velocity);
      // La flecha indica hacia dónde va el puño: arriba en uppercut, hacia dentro en gancho.
      o.rotation.set(0, 0, note.shape === 'gancho' ? (note.hand === 'L' ? -1 : 1) * (Math.PI / 2) : 0);
      o.scale.setScalar(appear * Math.min(1, Math.max(0, 1 + (note.t - now) * 3)));
      o.updateMatrix();
      balls.current[k]!.setMatrixAt(n[k], o.matrix);
      marks.current[k]!.setMatrixAt(n[k], o.matrix);
      n[k]++;
    }
    for (let k = 0; k < 6; k++) {
      for (const m of [balls.current[k]!, marks.current[k]!]) {
        m.count = n[k];
        m.instanceMatrix.needsUpdate = true;
      }
    }
    walls.current!.children.forEach((w, i) => {
      const ob = obstacles[i];
      const near = ob.t - now;
      w.visible = near < approach * 1.15 && near + ob.dur > -0.25;
      if (w.visible) w.position.z = HIT_Z - (near + ob.dur / 2) * velocity;
    });
  });

  return (
    <>
      <color attach="background" args={['#0a0c26']} />
      <fog attach="fog" args={['#0a0c26', 12, 42]} />
      <hemisphereLight args={['#cfd9ff', '#3a2a66', 2]} />
      <directionalLight position={[1, 3, 4]} intensity={1.6} />
      <Tunnel song={song} lights={lights} />
      {[0, 1, 2, 3, 4, 5].map((k) => (
        <group key={k}>
          <instancedMesh ref={(m) => { balls.current[k] = m; }} args={[undefined, undefined, POOL]} frustumCulled={false}>
            {k % 3 === 0 ? <icosahedronGeometry args={[0.2, 2]} /> : <cylinderGeometry args={[0.24, 0.24, 0.12, 24]} onUpdate={(g) => { if (!g.userData.t) { g.rotateX(Math.PI / 2); g.userData.t = 1; } }} />}
            <meshLambertMaterial color={k < 3 ? LEFT : RIGHT} emissive={k < 3 ? LEFT : RIGHT} emissiveIntensity={0.35} />
          </instancedMesh>
          <instancedMesh ref={(m) => { marks.current[k] = m; }} args={[undefined, undefined, POOL]} frustumCulled={false} visible={k % 3 !== 0}>
            <primitive object={mark} attach="geometry" />
            <meshBasicMaterial color="#fffaf0" />
          </instancedMesh>
        </group>
      ))}
      <group ref={walls}>
        {run.chart.obstacles.map((ob) => (
          <group key={ob.t} visible={false}>
            <mesh position={ob.kind === 'agachar' ? [0, 2.05, 0] : [ob.kind === 'izquierda' ? 0.95 : -0.95, 1.4, 0]}>
              <boxGeometry args={ob.kind === 'agachar' ? [4.2, 1.1, ob.dur * velocity] : [2, 3, ob.dur * velocity]} />
              <meshBasicMaterial color="#ffd23f" transparent opacity={0.3} depthWrite={false} />
            </mesh>
            <mesh position={ob.kind === 'agachar' ? [0, 1.5, (ob.dur * velocity) / 2] : [ob.kind === 'izquierda' ? -0.05 : 0.05, 1.4, (ob.dur * velocity) / 2]}>
              <boxGeometry args={ob.kind === 'agachar' ? [4.2, 0.07, 0.07] : [0.07, 3, 0.07]} />
              <meshBasicMaterial color="#ffd23f" />
            </mesh>
          </group>
        ))}
      </group>
      <DebrisMesh debris={debris} />
      <FirstPersonGloves tint={TINT} />
    </>
  );
}
