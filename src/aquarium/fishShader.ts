import * as THREE from 'three'
import { fishVisual } from './config'

/**
 * GLSL patches for the instanced glTF school, injected into MeshStandardMaterial:
 *  - body/tail wave driven by a per-instance integrated phase (synced to speed)
 *  - teal rim term so flanks read against the turquoise backdrop
 *  - per-instance opacity that blends toward the fog colour (pop-free spawns)
 *
 * Kept out of fishSchool.ts so it can be exercised headlessly against
 * THREE.ShaderLib.physical (see scripts/verify-fish-shader.ts).
 */
export type FishShaderUniforms = {
  uTime: { value: number }
  uSwimAmp: { value: number }
  uRimColor: { value: THREE.Color }
  uRimStrength: { value: number }
  uRimPower: { value: number }
}

/** Minimal shape of the object three hands to `onBeforeCompile`. */
export type ShaderPatchTarget = {
  uniforms: Record<string, { value: unknown }>
  vertexShader: string
  fragmentShader: string
}

export function createFishShaderUniforms(reducedMotion: boolean): FishShaderUniforms {
  return {
    uTime: { value: 0 },
    uSwimAmp: { value: reducedMotion ? fishVisual.swimAmplitude * 0.45 : fishVisual.swimAmplitude },
    uRimColor: { value: new THREE.Color(fishVisual.rimColor) },
    uRimStrength: { value: reducedMotion ? fishVisual.rimStrength * 0.8 : fishVisual.rimStrength },
    uRimPower: { value: fishVisual.rimPower },
  }
}

/** Replace exactly one occurrence, loudly, so a renamed chunk can't fail silently. */
function replaceOnce(source: string, token: string, replacement: string): string {
  const at = source.indexOf(token)
  if (at < 0) throw new Error(`Fish shader patch target not found: ${token}`)
  return source.slice(0, at) + replacement + source.slice(at + token.length)
}

const VERTEX_DECLARATIONS = /* glsl */ `
attribute float aSwimPhase;
attribute float aSwimAmp;
attribute float aFade;
attribute float aPhase;
varying float vFade;
uniform float uSwimAmp;
`

const VERTEX_BODY_WAVE = /* glsl */ `
{
  vFade = aFade;
  // Lateral wave travelling head (+X) → tail (−X); the flank axis is Z, and
  // aPhase² keeps the nose steady while the caudal fin does the work.
  float swimAmp = aPhase * aPhase * uSwimAmp * aSwimAmp;
  transformed.z += sin(aSwimPhase + aPhase * 2.6) * swimAmp;
  transformed.y += cos(aSwimPhase + aPhase * 2.0) * swimAmp * 0.18;
}
`

const VERTEX_NORMAL_TILT = /* glsl */ `
{
  // Tilt the normal with the wave slope so the lighting stays lively
  float swimAmp = aPhase * aPhase * uSwimAmp * aSwimAmp;
  objectNormal.z += cos(aSwimPhase + aPhase * 2.6) * swimAmp * 2.2;
  objectNormal = normalize(objectNormal);
}
`

const FRAGMENT_DECLARATIONS = /* glsl */ `
varying float vFade;
uniform vec3 uRimColor;
uniform float uRimStrength;
uniform float uRimPower;
`

const FRAGMENT_RIM = /* glsl */ `
{
  float rimFacing = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
  reflectedLight.indirectDiffuse += uRimColor * pow(rimFacing, uRimPower) * uRimStrength;
}
`

const FRAGMENT_FADE = /* glsl */ `
{
  // Spawn / despawn ramp: dissolve into the water haze, then out of alpha
  float fishFade = clamp(vFade, 0.0, 1.0);
  #ifdef USE_FOG
    gl_FragColor.rgb = mix(fogColor, gl_FragColor.rgb, sqrt(fishFade));
  #endif
  gl_FragColor.a *= fishFade;
}
`

/**
 * Luminance cutout for a baseColor texture that has no alpha channel: the black
 * area outside the UV island becomes alpha 0 and is dropped by alphaTest, so the
 * border can never bleed onto a silhouette. The window is deliberately tiny, so
 * the dark (but not black) flanks of the fish itself stay opaque.
 */
export type FishCutoutUniforms = {
  uCutoutLow: { value: number }
  uCutoutHigh: { value: number }
}

const FRAGMENT_CUTOUT_DECLARATIONS = /* glsl */ `
uniform float uCutoutLow;
uniform float uCutoutHigh;
`

const FRAGMENT_CUTOUT = /* glsl */ `
{
  float texLum = max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b);
  diffuseColor.a *= smoothstep(uCutoutLow, uCutoutHigh, texLum);
}
`

export function injectFishCutout(
  shader: ShaderPatchTarget,
  uniforms: FishCutoutUniforms,
): void {
  shader.uniforms.uCutoutLow = uniforms.uCutoutLow
  shader.uniforms.uCutoutHigh = uniforms.uCutoutHigh

  let frag = shader.fragmentShader
  frag = replaceOnce(frag, '#include <common>', `#include <common>${FRAGMENT_CUTOUT_DECLARATIONS}`)
  // Right before <alphatest_fragment>, with the map already folded into diffuseColor
  frag = replaceOnce(
    frag,
    '#include <alphamap_fragment>',
    `#include <alphamap_fragment>${FRAGMENT_CUTOUT}`,
  )
  shader.fragmentShader = frag
}

export function injectFishShader(shader: ShaderPatchTarget, uniforms: FishShaderUniforms): void {
  shader.uniforms.uTime = uniforms.uTime
  shader.uniforms.uSwimAmp = uniforms.uSwimAmp
  shader.uniforms.uRimColor = uniforms.uRimColor
  shader.uniforms.uRimStrength = uniforms.uRimStrength
  shader.uniforms.uRimPower = uniforms.uRimPower

  let vert = shader.vertexShader
  vert = replaceOnce(vert, '#include <common>', `#include <common>${VERTEX_DECLARATIONS}`)
  vert = replaceOnce(vert, '#include <begin_vertex>', `#include <begin_vertex>${VERTEX_BODY_WAVE}`)
  vert = replaceOnce(
    vert,
    '#include <beginnormal_vertex>',
    `#include <beginnormal_vertex>${VERTEX_NORMAL_TILT}`,
  )
  shader.vertexShader = vert

  let frag = shader.fragmentShader
  frag = replaceOnce(frag, '#include <common>', `#include <common>${FRAGMENT_DECLARATIONS}`)
  frag = replaceOnce(
    frag,
    '#include <lights_fragment_end>',
    `#include <lights_fragment_end>${FRAGMENT_RIM}`,
  )
  frag = replaceOnce(frag, '#include <fog_fragment>', `#include <fog_fragment>${FRAGMENT_FADE}`)
  shader.fragmentShader = frag
}
