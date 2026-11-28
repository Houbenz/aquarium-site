/**
 * Headless simulation check of the school: cohesion, alignment, the swim band,
 * the depth slab, smooth turning, and pop-free respawns.
 * Run: node --experimental-strip-types scripts/verify-fish-school.ts
 */
import * as THREE from 'three'
import { camera as camConfig, flock, schoolBand, schoolDepth } from '../src/aquarium/config.ts'
import { FishSchool } from '../src/aquarium/fishSchool.ts'

let failures = 0
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(38)} ${detail}`)
}

type Stats = {
  frames: number
  maxFadeStep: number
  minDorsalY: number
  maxCentroidDist: number
  meanCentroidDist: number
  meanAlignment: number
  maxTurn: number
  minY: number
  maxY: number
  minZ: number
  maxZ: number
  teleports: number
  visibleTeleports: number
  fadeCycles: number
  nonFinite: number
  samples: number
}

function simulate(label: string, count: number, reducedMotion: boolean, aspect: number): Stats {
  const cam = new THREE.PerspectiveCamera(55, aspect, 0.1, 100)
  cam.position.set(0, camConfig.baseY, 10)
  cam.updateProjectionMatrix()

  const school = new FishSchool(count, reducedMotion)
  school.setViewport(cam)

  const fade = school.mesh.geometry.getAttribute('aFade') as THREE.BufferAttribute
  const m = new THREE.Matrix4()
  const pos = new THREE.Vector3()
  const headAxis = new THREE.Vector3()
  const dorsal = new THREE.Vector3()

  const prevPos = new Float32Array(count * 3)
  const prevHead = new Float32Array(count * 3)
  const prevFade = new Float32Array(count)
  const centroid = new THREE.Vector3()
  const meanHead = new THREE.Vector3()

  const s: Stats = {
    frames: 0,
    maxFadeStep: 0,
    minDorsalY: 1,
    maxCentroidDist: 0,
    meanCentroidDist: 0,
    meanAlignment: 0,
    maxTurn: 0,
    minY: Infinity,
    maxY: -Infinity,
    minZ: Infinity,
    maxZ: -Infinity,
    teleports: 0,
    visibleTeleports: 0,
    fadeCycles: 0,
    nonFinite: 0,
    samples: 0,
  }

  const dt = 1 / 60
  const totalFrames = 60 * 150 // 150 simulated seconds
  // Fish are recruited into school slots as groups spawn, so membership is
  // read back from the school each frame rather than assumed.
  const schoolCount = 8
  const perSchool: THREE.Vector3[] = []
  const perSchoolHead: THREE.Vector3[] = []
  for (let k = 0; k < schoolCount; k++) {
    perSchool.push(new THREE.Vector3())
    perSchoolHead.push(new THREE.Vector3())
  }

  for (let f = 0; f < totalFrames; f++) {
    school.update(dt, f * dt, 0)
    s.frames++
    // Past the model hold, the load fade-in, and the first settling seconds
    const warm = f > 300

    for (let k = 0; k < schoolCount; k++) {
      perSchool[k].set(0, 0, 0)
      perSchoolHead[k].set(0, 0, 0)
    }
    const members = new Array<number>(schoolCount).fill(0)

    for (let i = 0; i < count; i++) {
      school.mesh.getMatrixAt(i, m)
      pos.setFromMatrixPosition(m)
      headAxis.set(m.elements[0], m.elements[1], m.elements[2]).normalize()
      dorsal.set(m.elements[4], m.elements[5], m.elements[6]).normalize()

      if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z)) {
        s.nonFinite++
      }
      s.minDorsalY = Math.min(s.minDorsalY, dorsal.y)

      const fv = fade.getX(i)
      const step = Math.abs(fv - prevFade[i])
      if (f > 0) s.maxFadeStep = Math.max(s.maxFadeStep, step)
      if (f > 0 && fv < prevFade[i] - 1e-4) s.fadeCycles++

      if (f > 0) {
        const dx = pos.x - prevPos[i * 3]
        const dy = pos.y - prevPos[i * 3 + 1]
        const dz = pos.z - prevPos[i * 3 + 2]
        const jump = Math.hypot(dx, dy, dz)
        if (jump > 1) {
          s.teleports++
          // A teleport is only acceptable while the fish is fully faded out
          if (fv > 0.02 && prevFade[i] > 0.02) s.visibleTeleports++
        } else if (warm) {
          const dot = THREE.MathUtils.clamp(
            headAxis.x * prevHead[i * 3] + headAxis.y * prevHead[i * 3 + 1] + headAxis.z * prevHead[i * 3 + 2],
            -1,
            1,
          )
          s.maxTurn = Math.max(s.maxTurn, Math.acos(dot) / dt)
        }
      }

      prevPos[i * 3] = pos.x
      prevPos[i * 3 + 1] = pos.y
      prevPos[i * 3 + 2] = pos.z
      prevHead[i * 3] = headAxis.x
      prevHead[i * 3 + 1] = headAxis.y
      prevHead[i * 3 + 2] = headAxis.z
      prevFade[i] = fv

      const k = school.schoolIdOf(i)
      if (warm && fv > 0.5 && k >= 0) {
        s.minY = Math.min(s.minY, pos.y)
        s.maxY = Math.max(s.maxY, pos.y)
        s.minZ = Math.min(s.minZ, pos.z)
        s.maxZ = Math.max(s.maxZ, pos.z)
        perSchool[k].add(pos)
        perSchoolHead[k].add(headAxis)
        members[k]++
      }
    }

    if (!warm) continue
    for (let k = 0; k < schoolCount; k++) {
      if (members[k] < 3) continue
      centroid.copy(perSchool[k]).divideScalar(members[k])
      meanHead.copy(perSchoolHead[k]).divideScalar(members[k])
      const alignment = meanHead.length() // 1 = all heading the same way
      for (let i = 0; i < count; i++) {
        if (school.schoolIdOf(i) !== k) continue
        school.mesh.getMatrixAt(i, m)
        pos.setFromMatrixPosition(m)
        if (fade.getX(i) <= 0.5) continue
        const d = pos.distanceTo(centroid)
        s.maxCentroidDist = Math.max(s.maxCentroidDist, d)
        s.meanCentroidDist += d
        s.meanAlignment += alignment
        s.samples++
      }
    }
  }

  s.meanCentroidDist /= Math.max(s.samples, 1)
  s.meanAlignment /= Math.max(s.samples, 1)
  school.dispose()
  console.log(`\n--- ${label} ---`)
  return s
}

function report(s: Stats, opts: { maxMeanDist: number; minAlignment: number; maxTurn: number }): void {
  const bandLow = camConfig.baseY + 5.2 * schoolBand.low
  check('no NaN / Inf in instance matrices', s.nonFinite === 0, `${s.nonFinite} bad samples`)
  check('dorsal stays up (never belly-up)', s.minDorsalY > 0.3, `min dorsal.y=${s.minDorsalY.toFixed(3)}`)
  check(
    'school stays cohesive',
    s.meanCentroidDist < opts.maxMeanDist,
    `mean dist to school centre=${s.meanCentroidDist.toFixed(2)} (max ${s.maxCentroidDist.toFixed(2)})`,
  )
  check(
    'school swims as one direction',
    s.meanAlignment > opts.minAlignment,
    `mean heading coherence=${s.meanAlignment.toFixed(3)}`,
  )
  check(
    'turn rate stays graceful',
    s.maxTurn < opts.maxTurn,
    `max ${s.maxTurn.toFixed(2)} rad/s (limit ${flock.maxTurnRate.toFixed(2)})`,
  )
  check(
    'clear of the reef band at the bottom',
    s.minY > bandLow - 1.5,
    `min y=${s.minY.toFixed(2)} (band floor ${bandLow.toFixed(2)})`,
  )
  check(
    'inside the depth slab (in front of the reef)',
    s.minZ >= schoolDepth.back && s.maxZ <= schoolDepth.front,
    `z ∈ [${s.minZ.toFixed(2)}, ${s.maxZ.toFixed(2)}] of [${schoolDepth.back}, ${schoolDepth.front}]`,
  )
  check(
    'respawns only happen while invisible',
    s.visibleTeleports === 0,
    `${s.teleports} respawns, ${s.visibleTeleports} visible`,
  )
  check(
    'fade ramps smoothly (no pop)',
    s.maxFadeStep < 0.05,
    `max opacity step/frame=${s.maxFadeStep.toFixed(4)}`,
  )
  check(
    'fish do recycle through the fade',
    s.fadeCycles > 0 && s.teleports > 0,
    `${s.teleports} respawns over ${s.fadeCycles} fade-out frames`,
  )
}

report(simulate('desktop 85 fish, 16:9', 85, false, 16 / 9), {
  maxMeanDist: 5,
  minAlignment: 0.8,
  maxTurn: flock.maxTurnRate * 3,
})
report(simulate('mobile 28 fish, portrait', 28, false, 9 / 19.5), {
  maxMeanDist: 5,
  minAlignment: 0.75,
  maxTurn: flock.maxTurnRate * 3,
})
report(simulate('reduced motion 12 fish', 12, true, 16 / 9), {
  maxMeanDist: 5,
  minAlignment: 0.75,
  maxTurn: flock.maxTurnRate * 3,
})

/** Quality drops shrink the budget: instances must fade out, never blink out. */
function simulateBudget(): void {
  const cam = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 100)
  cam.position.set(0, camConfig.baseY, 10)
  const school = new FishSchool(85, false)
  school.setViewport(cam)
  const fade = school.mesh.geometry.getAttribute('aFade') as THREE.BufferAttribute

  const dt = 1 / 60
  let prevCount = school.mesh.count
  let drops = 0
  let hardDrops = 0
  let grows = 0
  let maxDropFade = 0

  for (let f = 0; f < 60 * 40; f++) {
    if (f === 600) school.setActiveCount(30)
    if (f === 1200) school.setActiveCount(85)
    if (f === 1800) school.setActiveCount(12)
    school.update(dt, f * dt, 0)

    const count = school.mesh.count
    if (count < prevCount) {
      drops++
      for (let i = count; i < prevCount; i++) {
        maxDropFade = Math.max(maxDropFade, fade.getX(i))
        if (fade.getX(i) > 0.001) hardDrops++
      }
    } else if (count > prevCount) {
      grows++
    }
    prevCount = count
  }

  console.log('\n--- fish budget changes (quality switches) ---')
  check('budget shrinks took effect', drops > 0 && school.mesh.count === 12, `${drops} shrink steps, final ${school.mesh.count}`)
  check('budget grows took effect', grows > 0, `${grows} grow steps`)
  check(
    'instances only dropped when invisible',
    hardDrops === 0,
    `max fade at drop=${maxDropFade.toFixed(5)}`,
  )
  school.dispose()
}

simulateBudget()

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`)
process.exit(failures === 0 ? 0 : 1)
