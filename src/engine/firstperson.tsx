import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFighter } from '../characters/Avatar';
import { save } from '../fitness/db';
import type { Hand } from '../pose/types';
import { input } from './input';
import { ARM, ArmPose, LEG, LegPose } from './limbs';
import { useStore } from './store';

/** Largo de cada hueso en el modelo: se estiran al largo de estos brazos y piernas. */
const MODEL = { upperArm: 0.2, foreArm: 0.19, thigh: 0.28, shin: 0.28 };
const GLOVE = 0.72;

/** Brazos en primera persona según los del jugador; con `legs`, también las patadas. */
export function FirstPersonGloves({ tint, legs }: { tint?: Record<Hand, string>; legs?: boolean }) {
  const template = useFighter();
  const camera = useThree((s) => s.camera);
  const look = useStore(save, (s) => s.profile.look);
  const { limbs, materials, root } = useMemo(() => {
    const root = new THREE.Group();
    const materials: THREE.Material[] = [];
    const part = (name: string, scale: [number, number, number], gloves?: string) => {
      const g = template.getObjectByName(name)!.clone(true);
      g.scale.set(...scale);
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.frustumCulled = false;
        const src = m.material as THREE.MeshStandardMaterial;
        const own = { gloves: gloves ?? look.gloves, skin: look.skin, shirt: look.shirt, shorts: look.shorts }[src.name];
        const shiny = src.name === 'gloves';
        m.material = new THREE.MeshPhongMaterial({ color: own ?? src.color, shininess: shiny ? 70 : 24, specular: shiny ? 0x555555 : 0x1c1c1c });
        materials.push(m.material);
      });
      root.add(g);
      return g;
    };
    const make = (hand: Hand) => ({
      hand,
      arm: new ArmPose(hand),
      upper: part('upperArm', [1, ARM.upper / MODEL.upperArm, 1]),
      fore: part('foreArm', [0.98, ARM.fore / MODEL.foreArm, 0.98]),
      glove: part('glove', [hand === 'L' ? -GLOVE : GLOVE, GLOVE, GLOVE], tint?.[hand]),
      leg: new LegPose(hand),
      thigh: part('thigh', [1.3, LEG.thigh / MODEL.thigh, 1.3]),
      shin: part('shin', [1.3, LEG.shin / MODEL.shin, 1.3]),
      shoe: part('shoe', [1.35, 1.35, 1.35]),
    });
    return { limbs: [make('L'), make('R')], materials, root };
  }, [template, look, tint]);
  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials]);

  useEffect(() => input.onMove((m) => {
    if (m.k === 'punch') limbs[m.hand === 'L' ? 0 : 1].arm.strike(m.type);
    else if (m.k === 'kick') limbs[m.side === 'L' ? 0 : 1].leg.strike(m.type);
    else if (m.k === 'wave') limbs.forEach((l) => l.arm.strike('wave'));
  }), [limbs]);

  const turns = useMemo(() => [0, 0], []);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    // Con el objetivo más cerrado de aventura y ritmo, un poco más lejos para no tapar el camino.
    root.position.set(0, (camera as THREE.PerspectiveCamera).fov < 60 ? -0.03 : 0, (camera as THREE.PerspectiveCamera).fov < 60 ? -0.17 : 0);
    // Al patear los brazos se abren para equilibrar y dejan ver la pierna.
    const away = legs ? Math.min(1, 1.5 * Math.max(limbs[0].leg.lift, limbs[1].leg.lift)) : 0;
    limbs.forEach((l, i) => {
      const { arm, leg } = l;
      turns[i] = arm.update(input.world, dt, turns[1 - i], away);
      l.upper.position.copy(arm.shoulder);
      l.upper.quaternion.copy(arm.upper);
      l.fore.position.copy(arm.elbow);
      l.fore.quaternion.copy(arm.fore);
      l.glove.position.copy(arm.wrist);
      l.glove.quaternion.copy(arm.glove);
      leg.update(dt);
      l.thigh.visible = l.shin.visible = l.shoe.visible = !!legs && leg.active;
      l.thigh.position.copy(leg.hip);
      l.thigh.quaternion.copy(leg.thigh);
      l.shin.position.copy(leg.knee);
      l.shin.quaternion.copy(leg.shin);
      l.shoe.position.copy(leg.ankle);
      l.shoe.quaternion.copy(leg.foot);
    });
  });
  return (
    // Cuelgan de la cámara para no quedarse un fotograma atrás al correr.
    <primitive object={camera}><primitive object={root} /></primitive>
  );
}
