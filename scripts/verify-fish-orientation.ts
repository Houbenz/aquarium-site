/**
 * Headless check of the fish orientation math.
 * Run: node --experimental-strip-types scripts/verify-fish-orientation.ts
 */
import * as THREE from 'three'
import {
  FISH_MAX_BANK,
  FISH_MODEL_DORSAL_AXIS,
  FISH_MODEL_HEAD_AXIS,
  fishBasisFromHeading,
  fishModelOrientation,
  makeFishBasis,
  resolveFishHeading,
} from '../src/aquarium/fishOrientation.ts'

let failures = 0
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(34)} ${detail}`)
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const fmt = (a: THREE.Vector3) => `(${a.x.toFixed(3)}, ${a.y.toFixed(3)}, ${a.z.toFixed(3)})`

console.log('--- base rotation for the glTF native axes ---')
const orient = fishModelOrientation()
const head = FISH_MODEL_HEAD_AXIS.clone().applyMatrix4(orient)
const dorsal = FISH_MODEL_DORSAL_AXIS.clone().applyMatrix4(orient)
check('native head -> +X', head.distanceTo(v(1, 0, 0)) < 1e-6, fmt(head))
check('native dorsal -> +Y', dorsal.distanceTo(v(0, 1, 0)) < 1e-6, fmt(dorsal))
check('no mirror (det = +1)', Math.abs(orient.determinant() - 1) < 1e-6, `det=${orient.determinant().toFixed(6)}`)

console.log('\n--- dorsal axis for a spread of velocities (banked hard both ways) ---')
const cases: Array<[string, THREE.Vector3]> = [
  ['left', v(-1.6, 0, 0)],
  ['right', v(1.6, 0, 0)],
  ['toward camera', v(0, 0, 1.8)],
  ['away from camera', v(0, 0, -1.8)],
  ['up-diagonal', v(1.0, 1.0, 0.4)],
  ['down-diagonal', v(-0.7, -1.3, 0.9)],
  ['straight up', v(0, 1.8, 0)],
  ['straight down', v(0, -1.8, 0)],
  ['near zero', v(1e-9, 0, 1e-9)],
]

const basis = makeFishBasis()
const heading = new THREE.Vector3()
const fallback = v(0, 0, 1)

for (const [label, vel] of cases) {
  let worstUpY = Infinity
  let worstHeadErr = 0
  let worstOrtho = 0
  for (const roll of [-FISH_MAX_BANK, -0.2, 0, 0.2, FISH_MAX_BANK]) {
    resolveFishHeading(vel, fallback, heading)
    fishBasisFromHeading(heading, roll, basis)
    worstUpY = Math.min(worstUpY, basis.y.y)
    // head axis must track the horizontal direction of travel
    const flat = v(vel.x, 0, vel.z)
    if (flat.lengthSq() > 1e-6) {
      flat.normalize()
      const h = v(basis.x.x, 0, basis.x.z).normalize()
      worstHeadErr = Math.max(worstHeadErr, h.distanceTo(flat))
    }
    worstOrtho = Math.max(
      worstOrtho,
      Math.abs(basis.x.dot(basis.y)),
      Math.abs(basis.y.dot(basis.z)),
      Math.abs(basis.x.dot(basis.z)),
      Math.abs(basis.x.length() - 1),
      Math.abs(basis.y.length() - 1),
      Math.abs(basis.z.length() - 1),
      v(0, 0, 0).crossVectors(basis.x, basis.y).distanceTo(basis.z),
    )
  }
  check(
    `${label}: up.y > 0`,
    worstUpY > 0,
    `min up.y=${worstUpY.toFixed(4)}  headErr=${worstHeadErr.toFixed(4)}  orthoErr=${worstOrtho.toExponential(1)}`,
  )
  if (worstOrtho > 1e-6) {
    check(`${label}: basis orthonormal`, false, `err=${worstOrtho}`)
  }
}

console.log('\n--- continuity through a vertical velocity (no flip) ---')
// Mirrors FishSchool: the previous heading is the fallback, so a momentarily
// vertical velocity keeps the yaw it had instead of snapping to a default.
const prevHeading = v(1, 0, 0)
let prevUp: THREE.Vector3 | null = null
let minUpY = Infinity
let maxJump = 0
for (let i = 0; i <= 80; i++) {
  const a = (i / 80) * Math.PI - Math.PI / 2 // pitch sweeps −90° → +90°
  resolveFishHeading(v(Math.cos(a) * 1.5, Math.sin(a) * 1.5, 0), prevHeading, heading)
  prevHeading.copy(heading)
  fishBasisFromHeading(heading, 0, basis)
  minUpY = Math.min(minUpY, basis.y.y)
  if (prevUp) maxJump = Math.max(maxJump, prevUp.distanceTo(basis.y))
  prevUp = basis.y.clone()
}
check(
  'pitch sweep stays upright',
  minUpY > 0 && maxJump < 0.1,
  `min up.y=${minUpY.toFixed(4)}  max step in up=${maxJump.toFixed(4)}`,
)

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`)
process.exit(failures === 0 ? 0 : 1)
