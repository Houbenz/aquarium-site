/**
 * Headless check of the right-to-left migration: schools spawn off-screen
 * right, every fish heads left, and schools are only recycled once they are
 * fully past the left edge. Also covers pacing, parallax and resize.
 * Run: node --experimental-strip-types --import ./scripts/ts-resolve.mjs scripts/verify-fish-migration.ts
 */
import * as THREE from 'three'
import { camera as camConfig, schoolPath, schoolSizes } from '../src/aquarium/config.ts'
import { FishSchool } from '../src/aquarium/fishSchool.ts'

let failures = 0
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(44)} ${detail}`)
}

/** Crossing time is the stretch over which any part of the school is on screen. */
type Crossing = {
  /** Fish currently alive in this slot. */
  members: number
  firstSeen: number
  lastSeen: number
  /** Mean depth while visible, used to split near from far crossings. */
  zAcc: number
  zN: number
}

type Stats = {
  /** Smallest clearance between a spawned fish and the right edge. */
  minSpawnClearance: number
  /** Smallest clearance between a despawned fish and the left edge. */
  minDespawnClearance: number
  spawns: number
  despawns: number
  openingOnScreen: boolean
  openingFade: number
  meanHeadingX: number
  worstHeadingX: number
  maxYaw: number
  maxRightwardStep: number
  longestEmpty: number
  maxVisibleSchools: number
  minVisibleSchools: number
  maxFadeStep: number
  crossSeconds: number[]
  crossNearness: number[]
  samples: number
}

function simulate(label: string, count: number, reducedMotion: boolean, aspect: number, seconds: number): Stats {
  const cam = new THREE.PerspectiveCamera(55, aspect, 0.1, 100)
  cam.position.set(0, camConfig.baseY, 10)
  cam.updateProjectionMatrix()

  const school = new FishSchool(count, reducedMotion)
  school.setViewport(cam)

  const s: Stats = {
    minSpawnClearance: Infinity,
    minDespawnClearance: Infinity,
    spawns: 0,
    despawns: 0,
    openingOnScreen: false,
    openingFade: 1,
    meanHeadingX: 0,
    worstHeadingX: -1,
    maxYaw: 0,
    maxRightwardStep: 0,
    longestEmpty: 0,
    maxVisibleSchools: 0,
    minVisibleSchools: Infinity,
    maxFadeStep: 0,
    crossSeconds: [],
    crossNearness: [],
    samples: 0,
  }

  const fadeAttr = school.mesh.geometry.getAttribute('aFade') as THREE.BufferAttribute
  const m = new THREE.Matrix4()
  const pos = new THREE.Vector3()
  const head = new THREE.Vector3()
  const prevX = new Float32Array(count)
  const prevFade = new Float32Array(count)
  const tracked = new Uint8Array(count)
  const dt = 1 / 60
  const totalFrames = Math.round(seconds * 60)

  const crossings: Crossing[] = []
  /** Slot holding the school that was already partway across on page load. */
  let openingSlot = -1
  let openingDone = false
  let frame = 0
  let emptyRun = 0

  school.setLifecycleListener((event, fish, slot, x, y, z, halfWidth) => {
    while (crossings.length <= slot) {
      crossings.push({ members: 0, firstSeen: NaN, lastSeen: 0, zAcc: 0, zN: 0 })
    }
    const c = crossings[slot]
    void y
    void z
    if (event === 'spawn') {
      if (c.members === 0) {
        c.firstSeen = NaN
        c.zAcc = 0
        c.zN = 0
        if (openingSlot === -1) {
          // The page-load school deliberately starts partway across, fading in
          openingSlot = slot
          s.openingFade = fadeAttr.getX(fish)
        }
      }
      if (slot === openingSlot && !openingDone && x < halfWidth) s.openingOnScreen = true
      c.members++
      // Every school but the page-load one has to appear off-screen right
      if (slot !== openingSlot || openingDone) {
        s.spawns++
        s.minSpawnClearance = Math.min(s.minSpawnClearance, x - halfWidth)
      }
      tracked[fish] = 1
      prevX[fish] = x
      return
    }

    s.despawns++
    s.minDespawnClearance = Math.min(s.minDespawnClearance, -halfWidth - x)
    tracked[fish] = 0
    c.members--
    if (c.members <= 0) {
      c.members = 0
      // The page-load school starts partway across, so it never shows a full
      // crossing — skip it rather than report a short one.
      const partial = slot === openingSlot && !openingDone
      if (!partial && Number.isFinite(c.firstSeen) && c.zN > 0) {
        s.crossSeconds.push(c.lastSeen - c.firstSeen)
        s.crossNearness.push(c.zAcc / c.zN)
      }
      if (slot === openingSlot) openingDone = true
    }
  })

  for (frame = 0; frame < totalFrames; frame++) {
    school.update(dt, frame * dt, 0)

    let visible = 0
    const seen = new Set<number>()
    for (let i = 0; i < count; i++) {
      const fv = fadeAttr.getX(i)
      if (frame > 0 && tracked[i] === 1) {
        s.maxFadeStep = Math.max(s.maxFadeStep, Math.abs(fv - prevFade[i]))
      }
      prevFade[i] = fv

      const id = school.schoolIdOf(i)
      if (id < 0) {
        tracked[i] = 0
        continue
      }

      school.mesh.getMatrixAt(i, m)
      pos.setFromMatrixPosition(m)
      head.set(m.elements[0], m.elements[1], m.elements[2]).normalize()

      if (tracked[i] === 1) {
        s.maxRightwardStep = Math.max(s.maxRightwardStep, pos.x - prevX[i])
      }
      prevX[i] = pos.x
      tracked[i] = 1

      if (fv > 0.3) {
        s.meanHeadingX += head.x
        s.worstHeadingX = Math.max(s.worstHeadingX, head.x)
        s.maxYaw = Math.max(s.maxYaw, Math.abs(Math.atan2(head.z, -head.x)))
        s.samples++
      }
      if (fv > 0.05 && Math.abs(pos.x) < school.halfWidthAt(pos.z)) {
        visible++
        seen.add(id)
        const c = crossings[id]
        if (c !== undefined) {
          if (!Number.isFinite(c.firstSeen)) c.firstSeen = frame * dt
          c.lastSeen = frame * dt
          c.zAcc += pos.z
          c.zN++
        }
      }
    }

    // Pacing only counts once the opening school has had time to fade in
    if (frame * dt > 4) {
      emptyRun = visible === 0 ? emptyRun + dt : 0
      s.longestEmpty = Math.max(s.longestEmpty, emptyRun)
      s.maxVisibleSchools = Math.max(s.maxVisibleSchools, seen.size)
      s.minVisibleSchools = Math.min(s.minVisibleSchools, seen.size)
    }
  }

  s.meanHeadingX /= Math.max(s.samples, 1)
  school.dispose()
  console.log(`\n--- ${label} ---`)
  return s
}

function report(s: Stats, opts: { minCross: number; maxCross: number; maxSchools: number }): void {
  check(
    'schools spawn fully off-screen right',
    s.spawns > 0 && s.minSpawnClearance > 0,
    `${s.spawns} spawns, min clearance past the right edge=${s.minSpawnClearance.toFixed(2)}`,
  )
  check(
    'page-load school starts partway across',
    s.openingOnScreen && s.openingFade < 0.05,
    `on-screen=${s.openingOnScreen}, opacity at spawn=${s.openingFade.toFixed(3)}`,
  )
  check(
    'fish despawn fully off-screen left',
    s.despawns > 0 && s.minDespawnClearance >= schoolPath.exitMargin - 1e-3,
    `${s.despawns} despawns, min clearance past the left edge=${s.minDespawnClearance.toFixed(2)}`,
  )
  check('mean heading points left', s.meanHeadingX < 0, `mean head.x=${s.meanHeadingX.toFixed(3)}`)
  check(
    'no fish ever faces right',
    s.worstHeadingX < 0,
    `worst head.x=${s.worstHeadingX.toFixed(3)} over ${s.samples} samples`,
  )
  check(
    'yaw stays inside the ±20° travel cone',
    // Tolerance covers the float32 round-trip through the instance matrix
    s.maxYaw <= schoolPath.maxYaw + 0.01,
    `max yaw=${((s.maxYaw * 180) / Math.PI).toFixed(1)}° (limit ${((schoolPath.maxYaw * 180) / Math.PI).toFixed(0)}°)`,
  )
  check(
    'nothing ever drifts back to the right',
    s.maxRightwardStep <= 0,
    `largest +X step=${s.maxRightwardStep.toExponential(2)} units/frame`,
  )
  check(
    'screen is never empty for long',
    s.longestEmpty < 3,
    `longest empty stretch=${s.longestEmpty.toFixed(2)} s`,
  )
  check(
    'visible schools stay in range',
    s.maxVisibleSchools <= opts.maxSchools,
    `${s.minVisibleSchools}–${s.maxVisibleSchools} schools on screen`,
  )
  check('fade ramps smoothly (no pop)', s.maxFadeStep < 0.05, `max opacity step/frame=${s.maxFadeStep.toFixed(4)}`)

  const crossings = s.crossSeconds
  const lo = Math.min(...crossings)
  const hi = Math.max(...crossings)
  check(
    'crossing time is in the intended range',
    crossings.length > 0 && lo >= opts.minCross && hi <= opts.maxCross,
    `${crossings.length} crossings on screen for ${lo.toFixed(1)}–${hi.toFixed(1)} s ` +
      `(want ${opts.minCross.toFixed(1)}–${opts.maxCross.toFixed(1)})`,
  )

  // Parallax: nearer schools (larger z) should cross faster than far ones
  let nearSum = 0
  let nearN = 0
  let farSum = 0
  let farN = 0
  for (let i = 0; i < crossings.length; i++) {
    if (s.crossNearness[i] > 0) {
      nearSum += crossings[i]
      nearN++
    } else {
      farSum += crossings[i]
      farN++
    }
  }
  const nearMean = nearSum / Math.max(nearN, 1)
  const farMean = farSum / Math.max(farN, 1)
  check(
    'nearer schools cross faster (parallax)',
    nearN === 0 || farN === 0 || nearMean < farMean,
    `near ${nearMean.toFixed(1)} s (${nearN}) vs far ${farMean.toFixed(1)} s (${farN})`,
  )
}

const jitter = 1 + schoolPath.speedJitter
const minCross = schoolPath.crossSecondsNear / jitter
const maxCross = schoolPath.crossSecondsFar * jitter
// One school over the concurrency target is allowed while a full frame leaves
report(simulate('desktop 85 fish, 16:9', 85, false, 16 / 9, 180), {
  minCross,
  maxCross,
  maxSchools: schoolSizes.desktopSchools + 1,
})
report(simulate('mobile 28 fish, portrait', 28, false, 9 / 19.5, 180), {
  minCross,
  maxCross,
  maxSchools: schoolSizes.mobileSchools + 1,
})
report(simulate('ultrawide 85 fish, 21:9', 85, false, 21 / 9, 180), {
  minCross,
  maxCross,
  maxSchools: schoolSizes.desktopSchools + 1,
})
report(simulate('reduced motion 12 fish', 12, true, 16 / 9, 300), {
  // Reduced motion runs everything at 45% speed
  minCross: minCross / 0.45,
  maxCross: maxCross / 0.45,
  maxSchools: schoolSizes.reducedMotionSchools + 1,
})

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`)
process.exit(failures === 0 ? 0 : 1)
