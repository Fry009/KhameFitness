import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { castPort, castTune } from '../cast/caster';
import { save } from '../fitness/db';
import { punchy } from './cinema';
import { Debris, Spring } from './physics';
import { Store, useStore } from './store';

/** Se apaga solo si el equipo no llega: antes se pierde el posproceso que la nitidez. */
export const cinema = new Store<{ ok: boolean }>({ ok: true });

/** Resolución del lienzo. Va como propiedad del Canvas: si se cambia por dentro, React la deshace al repintar. */
export const resolution = new Store<{ dpr: number }>({ dpr: 1 });
/** Emitiendo se dibuja a 768x432 y no se cambia en marcha: los marcadores van aparte, nítidos, y a algunas teles les sienta mal que cambie el vídeo. */
const CAST_DPR = castTune.dpr;

/** Emitiendo, el juego va a un ritmo fijo: dibujar de más le quita la gráfica al detector y el muñeco te sigue tarde. */
export function CastPace() {
  const advance = useThree((s) => s.advance);
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const step = 1000 / castTune.fps;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (t - last < step - 3) return;
      last = t;
      advance(t / 1000);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [advance]);
  return null;
}

/** Baja la resolución si la TV no llega a ~50 fps y la recupera si sobra margen. */
export function AdaptiveQuality() {
  const setDpr = (dpr: number) => resolution.set({ dpr });
  const quality = useStore(save, (s) => s.profile.settings.quality);
  const state = useRef({ dpr: 1, t: 0, n: 0, calm: 0 });
  useEffect(() => {
    // Una TV 4K declara DPR 2: 1.5 ya se ve nítido a distancia de sofá.
    const max = Math.min(window.devicePixelRatio || 1, 1.5);
    state.current.dpr = castPort ? (quality === 'alta' ? 1 : CAST_DPR) : quality === 'alta' ? max : quality === 'baja' ? 0.6 : Math.min(1, max);
    setDpr(state.current.dpr);
  }, [quality]);
  useFrame((_, dt) => {
    const s = state.current;
    if (castPort || quality !== 'auto' || dt > 0.5) return;
    s.t += dt;
    if (++s.n < 90) return;
    const fps = s.n / s.t;
    s.t = s.n = 0;
    if (fps < 45 && cinema.get().ok) cinema.set({ ok: false });
    else if (fps < 45 && s.dpr > 0.4) {
      s.dpr = Math.max(0.4, s.dpr - 0.15);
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
