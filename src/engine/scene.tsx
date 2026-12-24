import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFighter } from '../characters/Avatar';
import { save } from '../fitness/db';
import { LM, type Hand } from '../pose/types';
import { punchy } from './cinema';
import { input } from './input';
import { Debris, Spring } from './physics';
import { Store, useStore } from './store';

/** Se apaga solo si el equipo no llega: antes se pierde el posproceso que la nitidez. */
export const cinema = new Store<{ ok: boolean }>({ ok: true });

/** Baja la resolución si la TV no llega a ~50 fps y la recupera si sobra margen. */
export function AdaptiveQuality() {
  const setDpr = useThree((s) => s.setDpr);
  const quality = useStore(save, (s) => s.profile.settings.quality);
  const state = useRef({ dpr: 1, t: 0, n: 0, calm: 0 });
  useEffect(() => {
    // Una TV 4K declara DPR 2: 1.5 ya se ve nítido a distancia de sofá.
    const max = Math.min(window.devicePixelRatio || 1, 1.5);
    state.current.dpr = quality === 'alta' ? max : quality === 'baja' ? 0.6 : Math.min(1, max);
    setDpr(state.current.dpr);
  }, [quality, setDpr]);
  useFrame((_, dt) => {
    const s = state.current;
    if (quality !== 'auto' || dt > 0.5) return;
    s.t += dt;
    if (++s.n < 90) return;
    const fps = s.n / s.t;
    s.t = s.n = 0;
    if (fps < 45 && cinema.get().ok) cinema.set({ ok: false });
    else if (fps < 45 && s.dpr > 0.5) {
      s.dpr = Math.max(0.5, s.dpr - 0.15);
      s.calm = 0;
      setDpr(s.dpr);
    } else if (fps > 57 && s.dpr < 1 && ++s.calm > 6) {
      s.dpr = Math.min(1, s.dpr + 0.1);
      s.calm = 0;
      setDpr(s.dpr);
    }
  });
  return null;
}

/** Las sombras las aguanta un PC; en teles y móviles solo si se pide calidad alta. */
const roomy = !/Android|TV|Tizen|Web0S|webOS|AFT|iPhone|iPad/i.test(navigator.userAgent);
export const useShadows = () => useStore(save, (s) => {
  const { quality } = s.profile.settings;
  return quality === 'alta' || (quality === 'auto' && roomy);
});

const dummy = new THREE.Object3D();
const color = new THREE.Color();

export function DebrisMesh({ debris }: { debris: Debris }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useFrame((_, dt) => {
    const mesh = ref.current;
    if (!mesh) return;
    debris.update(Math.min(dt, 0.05));
    debris.items.forEach((c, i) => {
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(c.rx, c.ry, 0);
      dummy.scale.setScalar(c.life > 0 ? c.size * Math.min(1, c.life * 3) : 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.set(c.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, debris.capacity]} frustumCulled={false}>
      <boxGeometry />
      <meshLambertMaterial />
    </instancedMesh>
  );
}

export interface Placement { p: [number, number, number]; s?: number | [number, number, number]; r?: number; c?: string }
/** Muchas copias de una forma con una sola llamada de dibujo. */
export function Instances({ items, shadow, children }: { items: Placement[]; shadow?: boolean; children: React.ReactNode }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current!;
    items.forEach((it, i) => {
      dummy.position.set(...it.p);
      dummy.rotation.set(0, it.r ?? 0, 0);
      if (Array.isArray(it.s)) dummy.scale.set(...it.s);
      else dummy.scale.setScalar(it.s ?? 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (it.c) mesh.setColorAt(i, color.set(it.c));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [items]);
  return (
    <instancedMesh key={items.length} ref={ref} args={[undefined, undefined, items.length]} frustumCulled={false} castShadow={shadow}>
      {children}
    </instancedMesh>
  );
}

/** Sacudida de cámara compartida; se apaga desde los ajustes. */
export class Shake {
  private spring = new Spring(260, 16);
  private side = 1;
  hit(power: number) {
    if (!save.get().profile.settings.shake) return;
    this.side *= -1;
    punchy.v = Math.min(1, Math.max(punchy.v, power * 2.2));
    this.spring.kick(power * 1.6 * this.side);
  }
  apply(camera: THREE.Camera, dt: number) {
    const x = this.spring.update(dt);
    camera.position.x += x * 0.6;
    camera.position.y += Math.abs(x) * 0.4;
    camera.rotation.z += x * 0.12;
  }
}

/** Brazos en primera persona según las manos reales del jugador; con `legs`, también las patadas. */
export function FirstPersonGloves({ tint, legs }: { tint?: Record<Hand, string>; legs?: boolean }) {
  const template = useFighter();
  const camera = useThree((s) => s.camera);
  const look = useStore(save, (s) => s.profile.look);
  const hands = useMemo(() => {
    const part = (name: string, gloves?: string) => {
      const g = template.getObjectByName(name)!.clone(true);
      g.position.set(0, 0, 0);
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const src = m.material as THREE.MeshStandardMaterial;
        const own = { gloves: gloves ?? look.gloves, skin: look.skin, shirt: look.shirt, shorts: look.shorts }[src.name];
        m.material = new THREE.MeshPhongMaterial({ color: own ?? src.color, shininess: 60, specular: 0x444444 });
      });
      return g;
    };
    const make = (hand: Hand) => {
      const g = part('glove', tint?.[hand]);
      // El antebrazo cuelga del guante: así se ve un brazo y no una mano flotando.
      const arm = part('foreArm');
      arm.position.y = -0.19;
      g.add(arm);
      const leg = new THREE.Group();
      const shin = part('shin');
      const shoe = part('shoe');
      shoe.position.y = 0.32;
      shoe.rotation.z = Math.PI; // la suela mira al rival y la punta hacia arriba
      leg.add(shin, shoe);
      leg.visible = false;
      return { g, leg, pos: new THREE.Vector3(), pulse: 0, kick: 0, round: false, hand };
    };
    return [make('L'), make('R')];
  }, [template, look, tint]);

  useEffect(() => input.onMove((m) => {
    if (m.k === 'punch') hands[m.hand === 'L' ? 0 : 1].pulse = 1;
    else if (m.k === 'kick') {
      const h = hands[m.side === 'L' ? 0 : 1];
      h.kick = 1;
      h.round = m.type === 'round';
    }
  }), [hands]);

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    const w = input.world;
    const cx = (w[LM.shoulderL * 4] + w[LM.shoulderR * 4]) / 2;
    const cy = (w[LM.shoulderL * 4 + 1] + w[LM.shoulderR * 4 + 1]) / 2;
    hands.forEach((h, i) => {
      const o = (LM.wristL + i) * 4;
      h.pulse = Math.max(0, h.pulse - dt / 0.22);
      const reach = Math.sin(Math.PI * h.pulse);
      const side = h.hand === 'L' ? -1 : 1;
      const x = -(w[o] - cx) * 1.15 + side * 0.1;
      const y = -(w[o + 1] - cy) * 0.9 - 0.3;
      const z = w[o + 2] * 0.9 - 0.42 - reach * 0.5;
      h.pos.set(x * (1 - reach * 0.45), y + reach * 0.16, Math.min(-0.45, z));
      h.g.position.lerp(h.pos, 1 - Math.exp(-dt / 0.03));
      h.g.rotation.set(-1.15 - reach * 0.4, 0, side * -0.25);
      h.g.scale.set(h.hand === 'L' ? -0.8 : 0.8, 0.8, 0.8);
      h.kick = Math.max(0, h.kick - dt / 0.45);
      h.leg.visible = !!legs && h.kick > 0;
      if (h.leg.visible) {
        const out = Math.sin(Math.PI * h.kick);
        const sweep = h.round ? side * (h.kick - 0.45) * 1.3 : 0;
        h.leg.position.set(side * 0.12 + sweep, -0.95 + out * 0.42, -0.4 - out * 0.35);
        h.leg.rotation.set(-0.5 - out * 0.75, 0, h.round ? side * (0.5 - h.kick) * 0.9 : 0);
        h.leg.scale.setScalar(1.25);
      }
    });
  });
  return (
    // Cuelgan de la cámara para no quedarse un fotograma atrás al correr.
    <primitive object={camera}>
      {hands.map((h) => <primitive key={h.hand} object={h.g} />)}
      {hands.map((h) => <primitive key={`leg${h.hand}`} object={h.leg} />)}
    </primitive>
  );
}

export function Sun({ position = [4, 8, 5] as [number, number, number], intensity = 2, tint = '#fff4e0', area = 6 }) {
  const shadows = useShadows();
  return (
    <directionalLight position={position} intensity={intensity} color={tint} castShadow={shadows}
      shadow-mapSize={[1024, 1024]} shadow-camera-left={-area} shadow-camera-right={area}
      shadow-camera-top={area} shadow-camera-bottom={-area} shadow-bias={-0.0006} />
  );
}

/** Textura de texto dibujada una vez, para carteles y lonas. */
export function useLabel(draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, w = 512, h = 512) {
  return useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    draw(canvas.getContext('2d')!, w, h);
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, []);
}
