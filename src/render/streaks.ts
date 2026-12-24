import * as THREE from 'three';

/**
 * Shots in the air and lightning: strips of light that face the camera, white in the middle with a
 * glow round them. Each lies along the first axis of its instance's matrix; the second is its width.
 */

const VERTEX = /* glsl */ `
varying vec2 vAt;
varying vec3 vTint;
void main() {
  vec4 mid = viewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
  vec3 way = (viewMatrix * vec4(instanceMatrix[0].xyz, 0.0)).xyz;
  float wide = length(instanceMatrix[1].xyz);
  float flat2 = length(way.xy) + 1e-4;
  vec2 dir = way.xy / flat2;
  // The glow reaches past the ends as well.
  float along = position.x * (1.0 + wide * 2.0 / max(length(way), 1e-3));
  mid.xyz += way * along;
  mid.xy += vec2(-dir.y, dir.x) * position.y * wide * 4.0;
  gl_Position = projectionMatrix * mid;
  vAt = uv;
  #ifdef USE_INSTANCING_COLOR
    vTint = instanceColor;
  #else
    vTint = vec3(1.0);
  #endif
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uColour;
uniform float uTail;
varying vec2 vAt;
varying vec3 vTint;
void main() {
  float v = abs(vAt.y * 2.0 - 1.0);
  // Brightest at its head; a shot has a tail that thins out.
  float ends = smoothstep(1.0, 0.88, vAt.x) * smoothstep(0.0, mix(0.1, 0.85, uTail), vAt.x);
  float narrow = mix(1.0, 0.45 + 0.55 * vAt.x, uTail);
  float core = smoothstep(0.34 * narrow, 0.12 * narrow, v);
  float glow = (1.0 - v) * (1.0 - v);
  vec3 c = uColour * vTint;
  float a = ends * max(core, glow * 0.6);
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(c, vec3(1.0), core * 0.75), 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb *= a;
  // Partly covering, so that it still shows over bright sand and snow.
  gl_FragColor.a = a * 0.45;
}
`;

export const streakShape = (): THREE.BufferGeometry => new THREE.PlaneGeometry(1, 1);

/** `tail`: 1 for a shot that leaves one behind it, 0 for lightning, which is even from end to end. */
export function streaks(colour: number, tail: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { uColour: { value: new THREE.Color(colour) }, uTail: { value: tail } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}
