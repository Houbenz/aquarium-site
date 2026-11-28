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

/**
 * Depth band (world Z) the school is confined to. The reef rows live behind
 * `back`, so every fish always swims in front of the background scenery.
 */
export const schoolDepth = {
  front: 9,
  back: -9,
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

/**
 * Stylized clay reef pack under public/models/reef (CC0). Metres, +Y up.
 * The reef is pure background: two distant rows standing on the sand of
 * public/bg/seafloor.webp, always behind `schoolDepth.back`.
 */
export const reefVisual = {
  basePath: '/models/reef',
  /** Soft multiply toward palette.reefTint (0 = texture only). */
  tintStrength: 0.28,
  swayAmplitude: 0.045,
  swaySpeed: 1.05,
  anemonePulse: 0.035,
  /** World Z of the two background rows (both behind the school). */
  rowZ: [-15, -21],
  /** Apparent-size multiplier of the far row relative to the near one. */
  farRowScale: 0.74,
  /** How far each row's colour is pulled toward the water fog. */
  rowHaze: [0.32, 0.6],
  /** Black-lift per row — flattens contrast with distance. */
  rowLift: [0.1, 0.2],
  /** Parallax multiplier per row; tiny, because the reef is far away. */
  rowParallax: [0.1, 0.05],
  /** NDC y the near row's bases rest on — the sand line of the backdrop photo. */
  floorNdcY: -0.86,
  /** Fraction of the visible width the rows span at their own depth. */
  spread: 0.94,
  /** Fraction of a piece's height buried in the sand. */
  floorSink: 0.05,
} as const
