/**
 * Headless check of the reef background layout.
 * Run: node --experimental-strip-types scripts/verify-reef-layout.ts
 */
import * as THREE from 'three'
import { camera as camConfig, reefVisual, schoolDepth } from '../src/aquarium/config.ts'

let failures = 0
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(42)} ${detail}`)
}

function layoutCamera(aspect: number): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(55, aspect, 0.1, 100)
  cam.position.set(0, camConfig.baseY, 10)
  cam.up.set(0, 1, 0)
  cam.lookAt(0, camConfig.baseY - 0.5, -camConfig.lookAhead)
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld(true)
  return cam
}

function floorYAtWorldZ(cam: THREE.PerspectiveCamera, worldZ: number, ndcY: number): number {
  const p = new THREE.Vector3(0, ndcY, 0.5).unproject(cam)
  const dir = p.sub(cam.position)
  const t = (worldZ - cam.position.z) / dir.z
  return cam.position.y + dir.y * t
}

console.log('--- reef sits behind the whole school ---')
for (const z of reefVisual.rowZ) {
  check(`row z=${z} behind schoolDepth.back`, z < schoolDepth.back, `clearance ${(schoolDepth.back - z).toFixed(1)} units`)
}

const sizes: Array<[string, number]> = [
  ['anemone / starfish', 0.05],
  ['rock-outcrop', 0.095],
  ['kelp-clump', 0.125],
  ['kelp-tall', 0.19],
]

for (const [label, aspect] of [
  ['16:9 landscape', 16 / 9],
  ['portrait 9:19.5', 9 / 19.5],
] as Array<[string, number]>) {
  console.log(`\n--- ${label} (aspect ${aspect.toFixed(3)}) ---`)
  const cam = layoutCamera(aspect)
  const camDir = new THREE.Vector3()
  cam.getWorldDirection(camDir)
  const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(cam.fov * 0.5))
  const floorY = floorYAtWorldZ(cam, reefVisual.rowZ[0], reefVisual.floorNdcY)

  for (let row = 0; row < reefVisual.rowZ.length; row++) {
    const z = reefVisual.rowZ[row]
    const dist = new THREE.Vector3(0, floorY, z).sub(cam.position).dot(camDir)
    const viewHeight = 2 * tanHalfFov * dist
    const halfWidth = viewHeight * 0.5 * aspect
    const rowScale = row === 0 ? 1 : reefVisual.farRowScale

    const base = new THREE.Vector3(0, floorY, z).project(cam)
    check(
      `row ${row} base on the sand (lower viewport)`,
      base.y > -1 && base.y < -0.5,
      `base NDC y=${base.y.toFixed(3)}, floorY=${floorY.toFixed(2)}, dist=${dist.toFixed(1)}`,
    )

    const edge = new THREE.Vector3(halfWidth * reefVisual.spread, floorY, z).project(cam)
    check(
      `row ${row} outermost piece stays on screen`,
      Math.abs(edge.x) <= 1.001,
      `|ndc x|=${Math.abs(edge.x).toFixed(3)}`,
    )

    for (const [name, frac] of sizes) {
      const size = frac * viewHeight * rowScale
      const top = new THREE.Vector3(0, floorY + size, z).project(cam)
      // NDC spans 2 units over the viewport height
      const screenFrac = (top.y - base.y) / 2
      const ok = screenFrac > 0.03 && screenFrac < 0.23
      check(
        `row ${row} ${name}`,
        ok,
        `${(screenFrac * 100).toFixed(1)}% of viewport height (world ${size.toFixed(2)}u)`,
      )
    }
  }
}

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`)
process.exit(failures === 0 ? 0 : 1)
