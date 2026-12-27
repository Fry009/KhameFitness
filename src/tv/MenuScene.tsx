import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type { Group } from 'three';
import { audio } from '../audio/audio';
import { BACKGROUND } from '../audio/songs';
import { Avatar } from '../characters/Avatar';
import type { Look } from '../characters/looks';
import { useStore } from '../engine/store';
import { save } from '../fitness/db';
import { driveCoach, COACH } from '../modes/gym/GymScene';
import type { ExerciseId } from '../modes/gym/routine';
import { Outdoors, Ring } from '../modes/boxing/BoxingScene';
import { BodyAnimator } from '../pose/simulator';
import { useScene } from './stage';

/** El ring del menú, con tu personaje copiándote en directo. */
function MenuScene({ look, side, demo, turn }: { look?: Look; side: number; demo?: ExerciseId | null; turn?: boolean }) {
  const spin = useRef<Group>(null);
  const mine = useStore(save, (s) => s.profile.look);
  const coach = useMemo(() => new BodyAnimator(0.12), []);
  const step = useMemo(() => ({ n: -1, t: 0 }), []);
  useEffect(() => audio.play(BACKGROUND.menu), []);
  useFrame(({ camera }, dt) => {
    step.t += Math.min(dt, 0.05);
    if (demo) driveCoach(coach, demo, step.t, step);
    // Al vestir al personaje, gira despacio para que se vea también la espalda (coleta, capucha).
    if (spin.current) {
      const r = spin.current.rotation;
      r.y += ((turn ? Math.sin(step.t * 0.6) * 1.25 : 0) - r.y) * Math.min(1, dt * 3);
    }
    camera.position.set(side * 0.2, 1.25, 4.1);
    camera.lookAt(-side * 1.1, 0.88, 0);
  });
  return (
    <>
      <Outdoors />
      <Ring />
      {/* De frente y en espejo, como quien se mira al espejo. */}
      <group scale={[-1, 1, 1]}><group ref={spin} position={[demo ? 0.55 : 0, 0, 0.4]}><Avatar look={look ?? mine} shadow /></group></group>
      {demo && <group scale={[-1, 1, 1]}><Avatar look={COACH} animator={coach} position={[-0.85, 0, 0.1]} shadow /></group>}
    </>
  );
}
/** `side`: 1 deja el personaje a la derecha de la pantalla. */
export const useMenuScene = (opts: { look?: Look; side?: number; demo?: ExerciseId | null; turn?: boolean } = {}) =>
  useScene('menu', <MenuScene look={opts.look} side={opts.side ?? 1} demo={opts.demo} turn={opts.turn} />, [opts.look, opts.side, opts.demo, opts.turn]);
