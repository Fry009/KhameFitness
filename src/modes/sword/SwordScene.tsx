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
import { at, FLOOR, FRUIT_Z, GRAVITY, type Fruit, type FruitKind, type SwordRun } from './run';

export const LEFT = '#ff4d5a';
export const RIGHT = '#3d8bff';
const STEEL = '#eef6ff';
const FOG = '#e3efd9';
const SLOTS = 18;
const TRAIL = 18;
/** Cámara lenta tras un tajo espectacular: cuánto frena la fruta, cuánto dura (s) y cada cuánto puede salir. */
const SLOW = 0.3, SLOW_TIME = 0.55, SLOW_REST = 2.5;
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

/** Bambú quieto alrededor: decorado, no se mueve. */
function Grove({ texture }: { texture: THREE.Texture }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const COUNT = 150;
  const mat = useMemo(() => {
    const t = texture.clone();
    t.repeat.set(1, 18);
    t.needsUpdate = true;
    return new THREE.MeshLambertMaterial({ map: t });
  }, [texture]);
  useEffect(() => () => mat.dispose(), [mat]);
  useEffect(() => {
    const r = seeded(91);
    const o = new THREE.Object3D();
    for (let i = 0; i < COUNT; i++) {
      // En arco detrás y a los lados, dejando libre el sitio donde vuela la fruta.
      const a = (r() - 0.5) * Math.PI * 1.35;
      const d = 5 + r() ** 1.5 * 9;
      const h = 6 + r() * 7;
      const w = 0.6 + r() * 1.4;
      o.position.set(Math.sin(a) * d * 1.3, h / 2 - 0.05, -Math.cos(a) * d - 0.5);
      o.rotation.set((r() - 0.5) * 0.08, r() * 6, (r() - 0.5) * 0.06);
      o.scale.set(w, h, w);
      o.updateMatrix();
      ref.current!.setMatrixAt(i, o.matrix);
    }
    ref.current!.instanceMatrix.needsUpdate = true;
  }, []);
  return (
    <>
      <instancedMesh ref={ref} args={[undefined, undefined, COUNT]} frustumCulled={false} material={mat}>
        <cylinderGeometry args={[0.07, 0.08, 1, 10]} />
      </instancedMesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, -10]} receiveShadow>
        <planeGeometry args={[60, 40]} />
        <meshLambertMaterial color="#7f9d52" />
      </mesh>
      {/* Tarima de madera donde se planta el jugador */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.01, -0.6]}>
        <planeGeometry args={[3.4, 2.6]} />
        <meshLambertMaterial color="#b9926a" />
      </mesh>
    </>
  );
}

/** Piel y pulpa de cada pieza. */
const COLORS: Record<FruitKind, [string, string]> = {
  sandia: ['#2f8f3a', '#ff4d5e'], naranja: ['#ff9a1f', '#ffc061'], manzana: ['#e0303a', '#fff3c9'],
  limon: ['#f4e04d', '#fff8a8'], pina: ['#d9a12b', '#ffe066'], kiwi: ['#7a5a2e', '#8fd14f'], bomba: ['#24242b', '#ff7a1a'],
};
const GOLD = '#ffd84a';

/** Media fruta: casquete y su cara cortada. */
function Half({ skin, flesh, flip }: { skin: THREE.Material; flesh: THREE.Material; flip?: boolean }) {
  return (
    <group rotation-x={flip ? Math.PI : 0}>
      <mesh material={skin}><sphereGeometry args={[1, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
      <mesh material={flesh} rotation-x={Math.PI / 2}><circleGeometry args={[0.98, 22]} /></mesh>
    </group>
  );
}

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
  const edge = useRef<THREE.MeshPhongMaterial>(null);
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
    // La estela solo en pleno tajo: así se ve cuándo corta la espada.
    const want = s.on && s.slashing ? Math.min(0.9, 0.45 + s.speed / 10) : 0;
    trailMat.uniforms.strength.value += (want - trailMat.uniforms.strength.value) * (want > trailMat.uniforms.strength.value ? 0.6 : 0.25);
    edge.current!.emissiveIntensity = s.slashing ? 1.1 : 0.25;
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
          <meshPhongMaterial ref={edge} color={STEEL} emissive={color} emissiveIntensity={0.25} shininess={120} specular="#ffffff" />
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

/** Destello del tajo: una línea de luz que cruza la fruta en el sentido del corte. */
const FLASHES = 6, FLASH_TIME = 0.32;
class Flashes {
  items = Array.from({ length: FLASHES }, () => ({ x: 0, y: 0, a: 0, size: 1, life: 0, color: new THREE.Color() }));
  private next = 0;
  add(x: number, y: number, a: number, size: number, color: string) {
    const it = this.items[this.next];
    this.next = (this.next + 1) % FLASHES;
    Object.assign(it, { x, y, a, size, life: 1 });
    it.color.set(color);
  }
}

function FlashMesh({ flashes }: { flashes: Flashes }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const mats = useMemo(() => Array.from({ length: FLASHES }, () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false })), []);
  // Un rombo muy estirado: ancho en medio y en punta por los extremos.
  const geo = useMemo(() => new THREE.CircleGeometry(1, 4), []);
  useEffect(() => () => { mats.forEach((m) => m.dispose()); geo.dispose(); }, [mats, geo]);
  useFrame((_, raw) => {
    flashes.items.forEach((it, i) => {
      const m = refs.current[i]!;
      it.life = Math.max(0, it.life - Math.min(raw, 0.05) / FLASH_TIME);
      m.visible = it.life > 0;
      if (!m.visible) return;
      m.position.set(it.x, it.y, FRUIT_Z + 0.35);
      m.rotation.z = it.a;
      m.scale.set(it.size * (1.25 - it.life * 0.5), 0.035 * it.size * it.life, 1);
      mats[i].color.copy(it.color);
      mats[i].opacity = it.life;
    });
  });
  return <>{mats.map((m, i) => <mesh key={i} ref={(r) => { refs.current[i] = r; }} material={m} geometry={geo} visible={false} renderOrder={5} />)}</>;
}

/** Manchas de zumo en el fondo: salpican al cortar y se van borrando. */
const SPLATS = 14;
const SPLAT_Z = FRUIT_Z - 0.7;
class Splats {
  items = Array.from({ length: SPLATS }, () => ({ x: 0, y: 0, s: 0.4, a: 0, life: 0, color: new THREE.Color() }));
  private next = 0;
  add(x: number, y: number, color: string, size: number) {
    const it = this.items[this.next];
    this.next = (this.next + 1) % SPLATS;
    // Detrás de la fruta, un poco más abajo: el zumo cae.
    Object.assign(it, { x: x * 1.15, y: y * 1.05 - 0.05, s: size * (5 + Math.random() * 2.5), a: Math.random() * 6.3, life: 1 });
    it.color.set(color);
  }
}

/** Mancha blanca con gotas alrededor y algún chorreón; el color lo pone el material. */
function useSplatTexture() {
  return useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    const blob = (x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
    blob(64, 64, 30);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + Math.random() * 0.5;
      const d = 30 + Math.random() * 22;
      blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 4 + Math.random() * 7);
      blob(64 + Math.cos(a) * d * 0.7, 64 + Math.sin(a) * d * 0.7, 8 + Math.random() * 6);
    }
    for (let i = 0; i < 3; i++) g.fillRect(50 + Math.random() * 28, 64, 4 + Math.random() * 4, 30 + Math.random() * 30);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
}

function SplatMesh({ splats }: { splats: Splats }) {
  const tex = useSplatTexture();
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const mats = useMemo(() => Array.from({ length: SPLATS }, () => new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 })), [tex]);
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    splats.items.forEach((it, i) => {
      const m = refs.current[i]!;
      it.life = Math.max(0, it.life - dt / 3.5);
      m.visible = it.life > 0;
      if (!m.visible) return;
      m.position.set(it.x, it.y - (1 - it.life) * 0.08, SPLAT_Z - i * 0.002);
      m.rotation.z = it.a;
      m.scale.setScalar(it.s * (1 + (1 - it.life) * 0.06));
      mats[i].color.copy(it.color);
      mats[i].opacity = Math.min(1, it.life * 1.6) * 0.85;
    });
  });
  return <>{mats.map((m, i) => <mesh key={i} ref={(r) => { refs.current[i] = r; }} material={m} visible={false}><planeGeometry args={[1, 1]} /></mesh>)}</>;
}

export function SwordScene({ run, blades, session, onOver, clock }: { run: SwordRun; blades: Blades; session: Session; onOver: () => void; clock: { t: number } }) {
  const texture = useBambooTexture();
  const { lights, look } = { lights: save.get().profile.settings.lights, look: save.get().profile.look.gloves };
  const slots = useRef<(THREE.Group | null)[]>([]);
  const debris = useMemo(() => new Debris(160, 0.02), []);
  const impact = useMemo(() => new Impact(), []);
  const shake = useMemo(() => new Shake(), []);
  const swishAt = useRef([0, 0]);
  const overAt = useRef(Infinity);
  const splats = useMemo(() => new Splats(), []);
  const flashes = useMemo(() => new Flashes(), []);
  /** Cámara lenta: lo que queda, lo que falta para la siguiente y cuánto se acerca la cámara. */
  const slow = useRef({ left: 0, rest: 0, zoom: 0 });
  const mats = useMemo(() => Array.from({ length: SLOTS }, () => ({
    skin: new THREE.MeshPhongMaterial({ shininess: 70, side: THREE.DoubleSide }),
    flesh: new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }),
    stem: new THREE.MeshLambertMaterial(),
  })), []);
  useEffect(() => () => mats.forEach((m) => { m.skin.dispose(); m.flesh.dispose(); m.stem.dispose(); }), [mats]);

  useEffect(() => {
    input.free = true;
    audio.play(BACKGROUND.sword);
    return () => {
      input.free = false;
      audio.stop();
    };
  }, []);

  useGameLoop(session, (dt) => {
    const sl = slow.current;
    sl.left = Math.max(0, sl.left - dt);
    sl.rest = Math.max(0, sl.rest - dt);
    // La fruta se frena y vuelve a su ritmo poco a poco; la espada va siempre a tiempo real.
    clock.t += dt * (sl.left > 0 ? SLOW + (1 - SLOW) * (1 - Math.min(1, sl.left / 0.25)) : 1);
    const { body, world } = input;
    blades.update(world, dt, body.x, body.crouch);
    // Silbido al blandir, como mucho cada cuarto de segundo por espada.
    blades.swords.forEach((s, i) => {
      if (s.slashing && clock.t - swishAt.current[i] > 0.28) {
        swishAt.current[i] = clock.t;
        audio.fx('swish', Math.min(1, 0.4 + (s.speed - 2.5) / 7));
      }
    });
    run.update(clock.t, blades.swords);
    for (const e of run.drain()) {
      if (e.e === 'cut') {
        const { f } = e;
        audio.fx('slice', Math.min(1, e.speed / 5));
        if (f.gold) audio.fx('coin');
        const juice = f.gold ? GOLD : COLORS[f.kind][1];
        splats.add(f.cutX, f.cutY, juice, f.r);
        const epic = e.multi > 1 || f.gold;
        debris.burst(f.cutX, f.cutY, FRUIT_Z, Math.min(34, (epic ? 18 : 12) + Math.round(e.speed * 2)), 1.6 + Math.min(10, e.speed) * 0.3, juice, 0.06);
        flashes.add(f.cutX, f.cutY, f.cutAngle, epic ? 1.5 : e.perfect ? 1.15 : 0.8, f.gold ? GOLD : '#ffffff');
        // Dos o más de un tajo, o la dorada: cámara lenta para verlo.
        if (epic && sl.rest <= 0) {
          sl.left = SLOW_TIME;
          sl.rest = SLOW_REST;
        }
        impact.glow = lights ? 0.6 : 0.2;
        impact.hit(f.cutX, f.cutY, FRUIT_Z + 0.05, e.perfect ? 0.5 : 0.36, f.gold ? GOLD : '#ffffff');
        shake.hit(e.perfect ? 0.12 : 0.07);
        pop(e.multi > 1 ? `¡${e.multi} de un tajo! +${e.points}` : f.gold ? `¡Fruta dorada! +${e.points}` : e.perfect ? `¡Tajo limpio! +${e.points}` : `+${e.points}`, e.multi > 1 || f.gold || e.perfect ? 'great' : 'good', 520);
      } else if (e.e === 'bomb') {
        audio.fx('break');
        audio.fx('hurt');
        debris.burst(e.f.cutX, e.f.cutY, FRUIT_Z, 34, 3.4, '#ff8a2a', 0.06);
        debris.burst(e.f.cutX, e.f.cutY, FRUIT_Z, 16, 2.2, '#3a3a40', 0.05);
        impact.glow = 1;
        impact.hit(e.f.cutX, e.f.cutY, FRUIT_Z + 0.05, 0.9, '#ff9a3a');
        shake.hit(0.4);
        pop(e.lives > 0 ? `¡Bomba! Te quedan ${e.lives} ${e.lives === 1 ? 'vida' : 'vidas'}` : '¡Bomba! Sin vidas', 'bad', 900);
        if (e.lives <= 0) overAt.current = clock.t + 1.4;
      } else if (e.e === 'bounce') {
        audio.fx('tick', 0.6);
      } else if (e.f.kind !== 'bomba') {
        audio.fx('miss');
        pop('Se cayó', 'bad', 420);
      }
    }
    if (clock.t > run.duration || clock.t > overAt.current) onOver();
  });

  useFrame(({ camera }, raw) => {
    const dt = Math.min(raw, 0.05);
    // Cámara quieta: delante del jugador, mirando a donde vuela la fruta.
    const sl = slow.current;
    sl.zoom += ((sl.left > 0 ? 1 : 0) - sl.zoom) * (1 - Math.exp(-dt * 9));
    camera.position.set(0, 1.4, 0.9 - sl.zoom * 0.14);
    camera.rotation.set(-0.1, 0, 0);
    shake.apply(camera, dt);
    debris.update(dt);

    const now = clock.t;
    let n = 0;
    for (const f of run.fruits) {
      if (n >= SLOTS) break;
      if (f.t > now) break;
      // Las cortadas siguen a la vista un poco más: las dos mitades caen.
      if (f.state === 'miss' || (f.state === 'cut' && now - f.cutT > 1.6)) continue;
      placeFruit(slots.current[n]!, f, now, mats[n]);
      n++;
    }
    for (let i = n; i < SLOTS; i++) slots.current[i]!.visible = false;
  });

  return (
    <>
      <Sky top="#7fc3a4" mid="#d5ecc9" low={FOG} />
      <fog attach="fog" args={[FOG, 3.5, 14]} />
      <hemisphereLight args={['#fff6dc', '#4b6b2c', 1.7]} />
      <directionalLight position={[2, 6, 4]} intensity={1.8} color="#fff1cf" />
      <Grove texture={texture} />
      {Array.from({ length: SLOTS }, (_, i) => (
        <group key={i} ref={(g) => { slots.current[i] = g; }} visible={false}>
          <group><Half skin={mats[i].skin} flesh={mats[i].flesh} /></group>
          <group><Half skin={mats[i].skin} flesh={mats[i].flesh} flip /></group>
          {/* Rabito y hoja */}
          <mesh position={[0, 1.05, 0]} material={mats[i].stem}><cylinderGeometry args={[0.06, 0.08, 0.3, 6]} /></mesh>
        </group>
      ))}
      {blades.swords.map((_, i) => <SwordMesh key={i} index={i} blades={blades} look={look} />)}
      <Air kind="hojas" />
      <SplatMesh splats={splats} />
      <FlashMesh flashes={flashes} />
      <ImpactMesh impact={impact} />
      <DebrisMesh debris={debris} />
    </>
  );
}

/** Coloca una pieza: entera mientras vuela, o en dos mitades que se separan y caen. */
function placeFruit(g: THREE.Group, f: Fruit, now: number, m: { skin: THREE.MeshPhongMaterial; flesh: THREE.MeshLambertMaterial; stem: THREE.MeshLambertMaterial }) {
  g.visible = true;
  const [skin, flesh] = f.gold ? [GOLD, '#fff4b0'] : COLORS[f.kind];
  m.skin.color.set(skin);
  const bomb = f.kind === 'bomba';
  // La bomba parpadea en rojo y su mecha chisporrotea: se ve venir.
  const blink = bomb ? 0.5 + 0.5 * Math.sin(now * 14) : 0;
  m.skin.emissive.setRGB(f.gold ? 0.42 : blink * 0.55, f.gold ? 0.29 : 0, 0);
  m.flesh.color.set(flesh);
  m.stem.color.set(bomb ? '#ffd23a' : '#5b3a1e');
  m.stem.emissive.setRGB(bomb ? 0.6 + blink * 0.4 : 0, bomb ? 0.35 : 0, 0);
  g.scale.setScalar(f.r);
  const [a, b, stem] = g.children as THREE.Object3D[];
  stem.visible = f.state !== 'cut';
  if (f.state !== 'cut') {
    const [x, y] = at(f, now);
    g.position.set(x, y, FRUIT_Z);
    g.rotation.set(0.3, now * 0.8, f.spin * (now - f.t) * 0.4);
    a.position.set(0, 0, 0);
    b.position.set(0, 0, 0);
    return;
  }
  // Las mitades salen hacia los lados del corte y caen con la misma gravedad.
  const s = now - f.cutT;
  const x = f.cutX + f.vx * s * 0.5;
  const y = f.cutY + 0.6 * s - ((GRAVITY * 1.4) / 2) * s * s;
  g.position.set(x, Math.max(FLOOR - 0.2, y), FRUIT_Z);
  // El plano del corte sigue al tajo: el eje X local va en la dirección de la hoja.
  g.rotation.set(0, 0, f.cutAngle);
  const apart = Math.min(2.4, 0.15 + s * 3.2);
  a.position.set(0, apart, 0);
  b.position.set(0, -apart, 0);
  a.rotation.z = s * 2;
  b.rotation.z = -s * 2;
}
