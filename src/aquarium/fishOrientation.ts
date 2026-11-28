import * as THREE from 'three'

/**
 * Shared orientation math for the school. Kept free of project imports so it can
 * be exercised headlessly (see scripts/verify-fish-orientation.ts).
 *
 * Canonical fish space used by the renderer: +X = head, +Y = dorsal, +Z = flank.
 */

/** Native axes of public/models/fish/scene.gltf after its node transforms bake out. */
export const FISH_MODEL_HEAD_AXIS = new THREE.Vector3(0, 0, 1)
export const FISH_MODEL_DORSAL_AXIS = new THREE.Vector3(0, 1, 0)

/**
 * Native axes of public/models/coral-fish/scene.gltf. Its two Sketchfab node
 * rotations cancel out, leaving the authored axes: long axis X with the face at
 * −X (the low-U end of the UV island) and the dorsal fin at +Y.
 */
export const CORAL_FISH_MODEL_HEAD_AXIS = new THREE.Vector3(-1, 0, 0)
export const CORAL_FISH_MODEL_DORSAL_AXIS = new THREE.Vector3(0, 1, 0)

/** Largest body pitch in radians; keeps the velocity basis away from vertical. */
export const FISH_MAX_PITCH = 0.6
/** Largest bank angle in radians. */
export const FISH_MAX_BANK = 0.42
/** Bank radians per radian/second of yaw rate. */
export const FISH_BANK_GAIN = 0.5
/** Exponential approach rate of the bank angle. */
export const FISH_BANK_DAMPING = 5

export type FishBasis = {
  /** Head direction. */
  x: THREE.Vector3
  /** Dorsal direction. */
  y: THREE.Vector3
  /** Flank direction. */
  z: THREE.Vector3
}

export function makeFishBasis(): FishBasis {
  return { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }
}

/**
 * Rotation taking the glTF's native axes to canonical fish space.
 * Built from an orthonormal basis and transposed, so it is a pure rotation
 * (determinant +1) and never mirrors the mesh.
 */
export function fishModelOrientation(
  headAxis = FISH_MODEL_HEAD_AXIS,
  dorsalAxis = FISH_MODEL_DORSAL_AXIS,
): THREE.Matrix4 {
  const head = headAxis.clone().normalize()
  const dorsal = dorsalAxis.clone().normalize()
  const flank = new THREE.Vector3().crossVectors(head, dorsal)
  return new THREE.Matrix4().makeBasis(head, dorsal, flank).transpose()
}

/**
 * Unit heading from a velocity, with pitch clamped to ±FISH_MAX_PITCH.
 * Degenerate or near-vertical velocity falls back to the previous heading, so a
 * fish driving straight up or down never loses its yaw and snaps over.
 */
export function resolveFishHeading(
  velocity: THREE.Vector3,
  fallback: THREE.Vector3,
  out: THREE.Vector3,
): THREE.Vector3 {
  let hx = velocity.x
  let hz = velocity.z
  let hl = Math.hypot(hx, hz)
  if (hl < 1e-5) {
    hx = fallback.x
    hz = fallback.z
    hl = Math.hypot(hx, hz)
  }
  if (hl < 1e-5) {
    hx = 1
    hz = 0
    hl = 1
  }
  hx /= hl
  hz /= hl

  const vy = Number.isFinite(velocity.y) ? velocity.y : 0
  const speedXZ = Math.hypot(velocity.x, velocity.z)
  const pitch = THREE.MathUtils.clamp(Math.atan2(vy, speedXZ), -FISH_MAX_PITCH, FISH_MAX_PITCH)
  const cp = Math.cos(pitch)
  return out.set(hx * cp, Math.sin(pitch), hz * cp)
}

/**
 * Orthonormal right-handed basis for a heading, rolled by `roll` about the head
 * axis. The flank axis is always horizontal (world up crossed into the heading),
 * so the dorsal axis keeps y = cos(pitch)·cos(roll) — strictly positive for the
 * clamped pitch and bank ranges, i.e. the fish can never end up belly-up.
 */
export function fishBasisFromHeading(
  heading: THREE.Vector3,
  roll: number,
  out: FishBasis,
): FishBasis {
  // flank = heading × worldUp, which is horizontal by construction
  const fx = heading.x
  const fy = heading.y
  const fz = heading.z
  const hl = Math.hypot(fx, fz) || 1

  out.x.set(fx, fy, fz)
  out.z.set(-fz / hl, 0, fx / hl)
  out.y.crossVectors(out.z, out.x)

  const r = THREE.MathUtils.clamp(roll, -FISH_MAX_BANK, FISH_MAX_BANK)
  if (r !== 0) {
    const c = Math.cos(r)
    const s = Math.sin(r)
    const yx = out.y.x * c + out.z.x * s
    const yy = out.y.y * c + out.z.y * s
    const yz = out.y.z * c + out.z.z * s
    const zx = out.z.x * c - out.y.x * s
    const zy = out.z.y * c - out.y.y * s
    const zz = out.z.z * c - out.y.z * s
    out.y.set(yx, yy, yz)
    out.z.set(zx, zy, zz)
  }
  return out
}

/** Shortest signed difference between two yaw angles, in (−π, π]. */
export function wrapAngle(delta: number): number {
  let d = delta
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return d
}
