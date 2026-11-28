/** Tweak fish count, palette, and motion here — see README. */

import { assetUrl } from '../assetUrl.ts'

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
  modelUrl: assetUrl('models/fish/scene.gltf'),
  /** Nose-to-tail length in world units before per-instance scale. */
  targetLength: 1.15,
  /** Base scale per school — size is consistent inside one school. */
  scaleMin: 0.94,
  scaleMax: 1.12,
  /** Peak-to-peak size variation between fish of the same school. */
  sizeJitter: 0.09,
  /** How strongly palette.fish multiplies the base texture (0 = texture only). */
  tintStrength: 0.42,
  roughness: 0.46,
  metalness: 0.05,
  /** Per-fish cruise multiplier — small, so a school stays tight. */
  speedMin: 0.95,
  speedMax: 1.06,
  swimAmplitude: 0.13,
  /** Tail beats per second at cruise speed. */
  tailBeatHz: 1.5,
  /** Teal rim term so flanks read against the turquoise backdrop. */
  rimColor: 0x7fd6ea,
  rimStrength: 0.5,
  rimPower: 2.4,
  /** Spawn / despawn ramp in seconds (randomised per fish within ±15%). */
  fadeInSeconds: 1.1,
  fadeOutSeconds: 0.9,
  /** Scale at the dim end of the fade ramp. */
  fadeScale: 0.7,
  /** Stagger of the page-load fade-in across the school. */
  loadStagger: 0.55,
} as const

/**
 * Second species: the flat, angelfish-like "coral fish" (CC-BY-4.0, polyplant3d).
 * Its glTF is authored with the head at −X and the dorsal at +Y, and carries no
 * animation — the body wave in fishShader.ts is its only motion.
 */
export const coralFishVisual = {
  modelUrl: assetUrl('models/coral-fish/scene.gltf'),
  /** Share of schools made of coral fish (the rest are the default fish). */
  schoolChance: 1 / 3,
  /** [min, max] fish — coral fish travel in small groups. */
  count: [3, 6],
  /**
   * [min, max] nearness within the depth band, as used by `schoolSizes.classes`
   * (0 = back of the band, 1 = `schoolDepth.nearest`). A group this small keeps
   * its own range: at the back of the band four angelfish are a few fog-washed
   * specks, so they stay in the near half where the body pattern reads.
   */
  nearness: [0.55, 0.92],
  /** Travel speed relative to a default school at the same depth. */
  speedScale: 0.85,
  /**
   * Overall size next to the default fish. Both are normalised to the same
   * nose-to-tail length; the angelfish is drawn larger so its disc-shaped
   * body and spot pattern stay legible at swim-band depth.
   */
  scale: 1.35,
  /** Body-bend amplitude as a fraction of the default fish's swim wave. */
  swayAmplitude: 0.5,
  /** Body-bend rate as a fraction of the default tail beat. */
  beatScale: 0.6,
  roughness: 0.38,
  metalness: 0.02,
  /**
   * The baseColor texture is a dark navy, which the key light alone leaves
   * near-black underwater; re-using it as an emissive map lifts the body and
   * keeps the cyan spots readable.
   */
  emissiveIntensity: 0.42,
  /** Share of the water fog that is pulled back off this species (0 = full fog). */
  fogRelief: 0.35,
  /**
   * Yaw cap in radians, tighter than schoolPath.maxYaw: the angelfish is a
   * flat disc and only reads as a fish seen broadside, never edge-on.
   */
  maxYaw: 0.12,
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
  /**
   * Nearest a school's leader may be placed. Closer to the camera the frustum
   * is narrower than the spawn clearance, so a school would spend most of its
   * life waiting off-screen instead of crossing.
   */
  nearest: 3,
} as const

/**
 * Boids weights are steering gains in world units/s² (forces are integrated
 * with dt), tuned for cohesive schooling rather than scattered wandering.
 */
export const flock = {
  neighborRadius: 4.4,
  separationRadius: 1.05,
  alignmentWeight: 1.6,
  cohesionWeight: 1.15,
  separationWeight: 2.9,
  /** Pull toward the fish's slot in the school cloud. */
  targetWeight: 1.45,
  /** Push back into the swim band / depth slab. */
  boundsWeight: 2.6,
  /** Radius of the slot cloud each school keeps its fish in, before size scaling. */
  slotRadius: 2.5,
  /** Fish speeds as multiples of their school's travel speed. */
  cruiseRel: 1.35,
  minSpeedRel: 0.55,
  maxSpeedRel: 2.3,
  /** Steering acceleration cap. */
  maxForce: 4.2,
  /** Heading change cap in rad/s — keeps turns graceful. */
  maxTurnRate: 1.5,
  /** Amplitude of the smooth per-fish jitter (units/s²). */
  wanderStrength: 0.45,
} as const

/**
 * Right-to-left migration. Every school spawns off-screen right, crosses once
 * and is recycled off-screen left — it never turns back inside the frame.
 */
export const schoolPath = {
  /** Seconds to cross the visible width: nearest school → farthest school. */
  crossSecondsNear: 14,
  crossSecondsFar: 22,
  /** Per-school speed jitter (± fraction). */
  speedJitter: 0.2,
  /** Clearance past the right edge a school is spawned at. */
  edgeMargin: 2.2,
  /** Clearance past the left edge before a faded-out fish is recycled. */
  exitMargin: 1.2,
  /**
   * Seconds a new school is already on screen before the schools ahead of it
   * have left. Spawns are scheduled backwards from this rather than on a fixed
   * timer, which staggers them: with a 14-22 s crossing it works out to a new
   * school every 4-12 s, and the frame never runs empty.
   */
  overlap: [6, 14],
  /** Minimum seconds between two spawns. */
  spawnRetry: 1.2,
  /** Leader vertical drift, as a fraction of the viewport height. */
  driftAmplitude: [0.05, 0.1],
  /** Seconds per vertical drift cycle — long wavelength. */
  driftPeriod: [11, 19],
  /** Slow dive or rise over a whole crossing, as a fraction of the swim band. */
  climb: 0.3,
  /** Leader sway through the depth slab (0..1 of the half-extent). */
  zAmplitude: 0.2,
  /** Chance a school splits into two sub-groups and re-merges mid-screen. */
  splitChance: 0.45,
  /** Fraction of the crossing at which a split starts. */
  splitStart: [0.25, 0.45],
  /** Seconds a split is held before merging back. */
  splitHold: [5, 9],
  /** Peak separation of the two sub-groups. */
  splitDistance: 4.6,
  /** Largest yaw away from the direction of travel, in radians (±20°). */
  maxYaw: 0.35,
  /** How far across the screen the school present on page load already is. */
  openingProgress: 0.42,
} as const

/** School size classes and the depth each one swims at (0 = far, 1 = near). */
export const schoolSizes = {
  /** [min, max] fish, written for `referenceBudget`; smaller budgets scale down. */
  classes: [
    { count: [8, 12], depth: [0, 0.4] },
    { count: [15, 25], depth: [0.3, 0.75] },
    { count: [30, 40], depth: [0.6, 1] },
  ],
  referenceBudget: 85,
  /** Never spawn a school smaller than this. */
  minCount: 4,
  /**
   * Schools allowed to share the frame. One more than this may appear briefly
   * when everything on screen is leaving at once, so the view is never empty.
   */
  desktopSchools: 3,
  mobileSchools: 3,
  reducedMotionSchools: 2,
  /**
   * Extra slots beyond those. A school keeps its slot until its last fish is
   * recycled off-screen left, so without headroom a group of schools leaving
   * together would block the next spawn and leave the frame empty.
   */
  spareSlots: 2,
} as const

/** Vertical swim band, as fractions of the visible half-height. */
export const schoolBand = {
  /** Floor — keeps the school clear of the reef row at the bottom. */
  low: -0.5,
  /** Ceiling. */
  high: 0.62,
} as const

export const camera = {
  baseY: 1.2,
  depthPerScroll: 8,
  lookAhead: 2.5,
} as const

/**
 * Stylized clay reef pack under public/models/reef (CC0). Metres, +Y up.
 * The reef is pure background: two distant rows standing on the sand of
 * public/bg/seafloor.webp, always behind `schoolDepth.back`.
 */
export const reefVisual = {
  basePath: assetUrl('models/reef'),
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
