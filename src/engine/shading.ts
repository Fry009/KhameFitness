import * as THREE from 'three';
import { castPort, castTune } from '../cast/caster';

/**
 * Acabado común de todos los materiales con luz, en un solo sitio y sin texturas que descargar:
 * - borde de cielo que separa cada objeto del fondo;
 * - con `GRAIN`, manchas y veta suaves fijas al mundo, para suelos, troncos y rocas.
 * El personaje lleva su propio borde (KB_OWN_RIM) y no lo repite.
 */
const HEAD = /* glsl */`
#if defined( LAMBERT ) || defined( PHONG )
  float kbHash( vec3 p ) { p = fract( p * vec3( .1031, .1030, .0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
  float kbNoise( vec3 p ) {
    vec3 i = floor( p ), f = fract( p );
    f = f * f * ( 3. - 2. * f );
    return mix( mix( mix( kbHash( i ), kbHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( kbHash( i + vec3( 0, 1, 0 ) ), kbHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
      mix( mix( kbHash( i + vec3( 0, 0, 1 ) ), kbHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( kbHash( i + vec3( 0, 1, 1 ) ), kbHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
  }
#endif
`;
const BODY = /* glsl */`
#if defined( LAMBERT ) || defined( PHONG )
{
  vec3 kbUp = normalize( ( vec4( normal, 0. ) * viewMatrix ).xyz );
  #ifndef KB_OWN_RIM
    float kbEdge = pow( 1. - saturate( dot( normalize( vViewPosition ), normal ) ), 3. );
    // Un suelo visto de refilón es todo borde: ahí no se aplica.
    kbEdge *= ( .4 + .6 * saturate( kbUp.y * .5 + .5 ) ) * ( 1. - smoothstep( .75, .98, abs( kbUp.y ) ) );
    outgoingLight += mix( diffuseColor.rgb, vec3( .85, .95, 1. ), .4 ) * kbEdge * .32;
  #endif
  #ifdef GRAIN
    vec3 kbAt = ( vec4( - vViewPosition, 0. ) * viewMatrix ).xyz + cameraPosition + 400.;
    float kbNear = 1. - smoothstep( 6., 26., vViewPosition.z );
    float kbTone = kbNoise( kbAt * .42 ) * .6 + kbNoise( kbAt * 1.9 ) * .4;
    float kbFine = kbNoise( kbAt * vec3( 9., 5., 9. ) ) * .6 + kbNoise( kbAt * 27. ) * .4;
    outgoingLight *= 1. + ( kbTone - .5 ) * float( GRAIN ) + ( kbFine - .5 ) * float( GRAIN ) * .8 * kbNear;
  #endif
}
#endif
`;
/** Emitiendo a la tele, la veta fina se pierde al comprimir el vídeo y solo gasta gráfica. */
const body = castPort ? (castTune.rim ? '' : '#define KB_OWN_RIM\n') + BODY.replace(/float kbFine = .*/, 'float kbFine = .5;') : BODY;
let done = false;
/** Hay que llamarlo antes de compilar el primer material. */
export function installShading() {
  if (done) return;
  done = true;
  THREE.ShaderChunk.common += HEAD;
  THREE.ShaderChunk.opaque_fragment = body + THREE.ShaderChunk.opaque_fragment;
}
/** Intensidad de la veta, para `defines` de un material. */
export const grain = (amount: number) => ({ GRAIN: amount.toFixed(2) });
installShading();

/** Acabado de cada material del personaje, fijo a la pieza para que no resbale al moverse. */
const FINISH: Record<string, string> = {
  // Cuero: poro, arrugas suaves y el reflejo del cielo.
  gloves: `float kbPore = kbNoise( vKbAt * 150. ) - .5, kbFold = kbNoise( vKbAt * vec3( 22., 60., 22. ) ) - .5;
    outgoingLight *= 1. + kbFold * .2 + kbPore * .12;
    vec3 kbSky = ( vec4( reflect( - normalize( vViewPosition ), normal ), 0. ) * viewMatrix ).xyz;
    outgoingLight += vec3( .9, .96, 1. ) * smoothstep( .5, .95, kbSky.y + kbFold * .12 ) * .2;`,
  // Tela: pliegues anchos y trama.
  cloth: `float kbDrape = kbNoise( vKbAt * vec3( 16., 7., 16. ) ) - .5;
    outgoingLight *= 1. + kbDrape * .26 + ( kbNoise( vKbAt * 190. ) - .5 ) * .1;`,
  // Piel: los bordes se calientan, como si dejara pasar la luz.
  skin: `float kbWarm = 1. - saturate( dot( normalize( vViewPosition ), normal ) );
    outgoingLight += diffuseColor.rgb * vec3( .24, .05, .02 ) * kbWarm * kbWarm;`,
};
export function finish(m: THREE.MeshPhongMaterial, name: string) {
  const code = FINISH[name === 'shirt' || name === 'shorts' ? 'cloth' : name];
  if (!code) return;
  m.onBeforeCompile = (s) => {
    s.vertexShader = `varying vec3 vKbAt;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvKbAt = position;');
    s.fragmentShader = `varying vec3 vKbAt;\n${s.fragmentShader}`.replace('#include <opaque_fragment>', `{ ${code} }\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `finish-${name}`;
}
