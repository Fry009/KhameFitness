import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/** Golpe de cámara: 0 en calma, sube con los impactos fuertes y se apaga solo. */
export const punchy = { v: 0 };

const GRADE = {
  uniforms: { tDiffuse: { value: null }, hit: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float hit; varying vec2 vUv;
    void main() {
      vec2 c = vUv - .5;
      float r = dot( c, c );
      vec3 col = texture2D( tDiffuse, vUv ).rgb;
      if ( hit > .01 ) {
        // Desenfoque hacia los bordes: el centro, donde está la acción, queda siempre nítido.
        vec3 sum = col;
        for ( int i = 1; i < 6; i ++ ) sum += texture2D( tDiffuse, vUv - c * r * hit * .05 * float( i ) ).rgb;
        col = sum / 6.;
      }
      float l = dot( col, vec3( .2126, .7152, .0722 ) );
      col = max( vec3( 0. ), mix( vec3( l ), col, 1.1 ) );
      col = mix( col, col * col * ( 3. - 2. * min( col, 1. ) ), .16 * step( l, 1. ) );
      col *= 1. - r * .38;
      gl_FragColor = vec4( col, 1. );
    }`,
};

/** Posproceso para PC: brillo en lo que emite luz, contraste suave y viñeta. En la TV no se monta. */
export default function Cinema() {
  const { gl, scene, camera, size } = useThree();
  const dpr = useThree((s) => s.viewport.dpr);
  const fx = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    const composer = new EffectComposer(gl, target);
    const render = new RenderPass(scene, camera);
    // Umbral por encima del blanco iluminado: solo brillan chispas, monedas y luces.
    const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.3, 0.5, 1.3);
    const grade = new ShaderPass(GRADE);
    const output = new OutputPass();
    for (const p of [render, bloom, grade, output]) composer.addPass(p);
    return { composer, render, bloom, grade, output };
  }, [gl, scene, camera]);
  useEffect(() => () => {
    fx.bloom.dispose();
    fx.grade.dispose();
    fx.output.dispose();
    fx.composer.dispose();
  }, [fx]);
  useEffect(() => {
    fx.composer.setPixelRatio(dpr);
    fx.composer.setSize(size.width, size.height);
  }, [fx, size, dpr]);
  // Prioridad 1: a partir de aquí dibuja el compositor y no r3f.
  useFrame((_, dt) => {
    fx.grade.uniforms.hit.value = punchy.v;
    punchy.v *= Math.exp(-dt * 9);
    fx.composer.render(dt);
  }, 1);
  return null;
}
