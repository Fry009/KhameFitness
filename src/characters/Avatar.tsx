import { useFrame, useLoader } from '@react-three/fiber';
import { useEffect, useMemo, type RefObject } from 'react';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { input } from '../engine/input';
import { useShadows } from '../engine/scene';
import { BodyAnimator } from '../pose/simulator';
import type { Look } from './looks';
import { Rig } from './rig';

const URL = '/models/fighter.glb';
export const useFighter = () => useLoader(GLTFLoader, URL).scene;

interface Props {
  look: Look;
  /** Anima el personaje; sin él, copia al jugador. */
  animator?: BodyAnimator;
  position?: [number, number, number];
  rotation?: number;
  scale?: number;
  ghost?: number;
  shadow?: boolean;
  rigRef?: RefObject<Rig | null>;
  onFrame?: (rig: Rig, dt: number) => void;
}

const idle = new BodyAnimator();
idle.target.stance = 0.7;

export function Avatar({ look, animator, position, rotation = 0, scale = 1, ghost, shadow, rigRef, onFrame }: Props) {
  const template = useFighter();
  // Solo proyecta sombra si el aparato las dibuja: si no, la de contacto hace todo el trabajo.
  const real = useShadows();
  // El aspecto se aplica aparte para no reconstruir el modelo al personalizarlo.
  const rig = useMemo(() => new Rig(template, look, { ghost, castShadow: shadow && real }), [template, ghost, shadow, real]);
  useEffect(() => rig.setLook(look), [rig, look]);
  useEffect(() => {
    if (rigRef) rigRef.current = rig;
    return () => {
      if (rigRef) rigRef.current = null;
      rig.dispose();
    };
  }, [rig, rigRef]);

  useEffect(() => {
    if (animator) return;
    return input.onMove((m) => {
      if (m.k === 'punch') rig.strike(m.hand, m.type, m);
      else if (m.k === 'kick') rig.kick(m.side, m.type);
    });
  }, [rig, animator]);

  useFrame(({ clock }, raw) => {
    const dt = Math.min(raw, 0.05);
    if (animator) rig.update(animator.update(dt), dt, 0.012);
    else {
      const live = performance.now() - input.lastPoseAt < 1200;
      if (!live) {
        idle.target.guard = 'low';
        idle.target.crouch = 0.05 + Math.sin(clock.elapsedTime * 2.2) * 0.04;
      }
      rig.update(live ? input.world : idle.update(dt), dt, live ? 0.035 : 0.1);
    }
    onFrame?.(rig, dt);
  });
  return (
    <group position={position} rotation-y={rotation} scale={scale}>
      <primitive object={rig.group} />
    </group>
  );
}
