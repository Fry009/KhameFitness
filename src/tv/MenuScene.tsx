import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { audio } from '../audio/audio';
import { BACKGROUND } from '../audio/songs';
import { Avatar } from '../characters/Avatar';
import type { Look } from '../characters/looks';
import { useStore } from '../engine/store';
import { save } from '../fitness/db';
import { driveCoach, COACH } from '../modes/gym/GymScene';
import type { ExerciseId } from '../modes/gym/routine';
import { Ring } from '../modes/boxing/BoxingScene';
import { BodyAnimator } from '../pose/simulator';
import { Sun } from '../engine/scene';
import { useScene } from './stage';

/** El ring del menú, con tu personaje copiándote en directo. */
function MenuScene({ look, side, demo }: { look?: Look; side: number; demo?: ExerciseId | null }) {
  const mine = useStore(save, (s) => s.profile.look);
  const coach = useMemo(() => new BodyAnimator(0.12), []);
  const step = useMemo(() => ({ n: -1, t: 0 }), []);
  useEffect(() => audio.play(BACKGROUND.menu), []);
  useFrame(({ camera }, dt) => {
    step.t += Math.min(dt, 0.05);
    if (demo) driveCoach(coach, demo, step.t, step);
    camera.position.set(side * 0.2, 1.25, 4.1);
    camera.lookAt(-side * 1.1, 0.88, 0);
  });
  return (
    <>
      <color attach="background" args={['#1b2140']} />
      <fog attach="fog" args={['#1b2140', 6, 13]} />
      <hemisphereLight args={['#fff3dd', '#4a4f86', 1.8]} />
      <Sun position={[3, 6, 5]} intensity={2.2} area={3} />
      <Ring />
      {/* De frente y en espejo, como quien se mira al espejo. */}
      <group scale={[-1, 1, 1]}><Avatar look={look ?? mine} position={[demo ? 0.55 : 0, 0, 0.4]} shadow /></group>
      {demo && <group scale={[-1, 1, 1]}><Avatar look={COACH} animator={coach} position={[-0.85, 0, 0.1]} shadow /></group>}
    </>
  );
}
/** `side`: 1 deja el personaje a la derecha de la pantalla. */
export const useMenuScene = (opts: { look?: Look; side?: number; demo?: ExerciseId | null } = {}) =>
  useScene('menu', <MenuScene look={opts.look} side={opts.side ?? 1} demo={opts.demo} />, [opts.look, opts.side, opts.demo]);
