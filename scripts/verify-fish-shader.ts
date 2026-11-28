/**
 * Headless check of the fish shader patches against three's physical shader:
 * every injection point must still exist, and the result must stay well-formed.
 * Run: node --experimental-strip-types --import ./scripts/ts-resolve.mjs scripts/verify-fish-shader.ts
 */
import * as THREE from 'three'
import { createFishShaderUniforms, injectFishShader } from '../src/aquarium/fishShader.ts'

let failures = 0
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(40)} ${detail}`)
}

function balance(src: string, open: string, close: string): number {
  let depth = 0
  for (const ch of src) {
    if (ch === open) depth++
    else if (ch === close) depth--
  }
  return depth
}

const lib = THREE.ShaderLib.physical
const shader = {
  uniforms: {} as Record<string, { value: unknown }>,
  vertexShader: lib.vertexShader,
  fragmentShader: lib.fragmentShader,
}
const uniforms = createFishShaderUniforms(false)

console.log('--- injection into THREE.ShaderLib.physical ---')
let threw: string | null = null
try {
  injectFishShader(shader, uniforms)
} catch (err) {
  threw = err instanceof Error ? err.message : String(err)
}
check('all patch targets found', threw === null, threw ?? 'no missing chunks')
if (threw !== null) {
  console.log('\n1 CHECK(S) FAILED')
  process.exit(1)
}

for (const name of ['uTime', 'uSwimAmp', 'uRimColor', 'uRimStrength', 'uRimPower']) {
  check(`uniform ${name} wired`, shader.uniforms[name] !== undefined, 'present')
}

const vert = shader.vertexShader
const frag = shader.fragmentShader

check(
  'instanced attributes declared once',
  ['aSwimPhase', 'aSwimAmp', 'aFade'].every(
    (a) => vert.split(`attribute float ${a};`).length === 2,
  ),
  'aSwimPhase, aSwimAmp, aFade',
)
check(
  'vFade declared in both stages',
  vert.split('varying float vFade;').length === 2 && frag.split('varying float vFade;').length === 2,
  'one declaration each',
)
check('body wave displaces the flank axis', vert.includes('transformed.z += sin(aSwimPhase'), 'transformed.z')
check('normal follows the wave', vert.includes('objectNormal.z += cos(aSwimPhase'), 'objectNormal.z')
check('rim light added to indirect diffuse', frag.includes('reflectedLight.indirectDiffuse += uRimColor'), 'reflectedLight')
check('per-instance alpha applied', frag.includes('gl_FragColor.a *= fishFade;'), 'gl_FragColor.a')
check('fade blends toward the fog colour', frag.includes('mix(fogColor, gl_FragColor.rgb'), 'fogColor mix')
check(
  'fogColor only read under USE_FOG',
  frag.indexOf('mix(fogColor, gl_FragColor.rgb') > frag.lastIndexOf('#ifdef USE_FOG'),
  'guarded',
)

for (const [name, src] of [
  ['vertex', vert],
  ['fragment', frag],
] as const) {
  check(`${name} braces balanced`, balance(src, '{', '}') === 0, `depth ${balance(src, '{', '}')}`)
  check(`${name} parens balanced`, balance(src, '(', ')') === 0, `depth ${balance(src, '(', ')')}`)
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`)
process.exit(failures === 0 ? 0 : 1)
