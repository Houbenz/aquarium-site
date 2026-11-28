/** Tweak fish count, palette, and motion here — see README. */

export const palette = {
  waterDeep: 0x021a2e,
  waterMid: 0x0a3d5c,
  waterShallow: 0x1a6b8a,
  /** Teal matched to seafloor.webp so distant fish fade into the photo. */
  fog: 0x0c5466,
  ray: 0x7ec8e3,
  caustic: 0xa8e6ff,
  particle: 0xb8e0f0,
  /** Soft multiply tint for reef GLBs to harmonize with the teal palette. */
  reefTint: 0xb8dce8,
  /** Per-instance tint multiply for the glTF school (and procedural fallback). */
  fish: [
    0xd4a574, // warm sand
    0xe8c4a0, // pale gold
    0x6bb3c7, // soft teal
    0xc97b63, // coral
    0x8fa9b8, // silver-blue
    0xe8d5a3, // cream
  ],
} as const

export const fishCounts = {
  desktop: 85,
  mobile: 28,
  reducedMotion: 12,
  /** Used when windows cover most of the desktop */
  covered: 30,
} as const

/** Visual tuning for the instanced glTF fish (and procedural stand-in). */
export const fishVisual = {
  modelUrl: '/models/fish/scene.gltf',
  /** Nose-to-tail length in world units before per-instance scale. */
  targetLength: 1.15,
  scaleMin: 0.85,
  scaleMax: 1.35,
  /** How strongly palette.fish multiplies the base texture (0 = texture only). */
  tintStrength: 0.42,
  roughness: 0.48,
  metalness: 0.04,
  speedMin: 0.82,
  speedMax: 1.22,
  swimAmplitude: 0.14,
} as const

export const aquariumBounds = {
  x: 22,
  y: 14,
  z: 18,
} as const

export const flock = {
  neighborRadius: 3.2,
  separationRadius: 1.1,
  alignmentWeight: 0.08,
  cohesionWeight: 0.04,
  separationWeight: 0.22,
  maxSpeed: 1.8,
  maxForce: 0.045,
  wanderStrength: 0.012,
} as const

export const camera = {
  baseY: 1.2,
  depthPerScroll: 8,
  mouseParallax: 1.4,
  lookAhead: 2.5,
} as const

/** Stylized clay reef pack under public/models/reef (CC0). Metres, +Y up. */
export const reefVisual = {
  basePath: '/models/reef',
  /** Soft multiply toward palette.reefTint (0 = texture only). */
  tintStrength: 0.28,
  swayAmplitude: 0.045,
  swaySpeed: 1.05,
  anemonePulse: 0.035,
  /** World-space Y band for the reef shelf (bottom ~25% of the view). */
  shelfY: -4.2,
  /** Horizontal half-span at reference aspect; scaled by aspect on resize. */
  halfWidth: 11,
} as const
