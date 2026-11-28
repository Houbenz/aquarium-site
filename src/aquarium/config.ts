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

/**
 * Boids weights are steering gains in world units/s² (forces are integrated
 * with dt), tuned for cohesive schooling rather than scattered wandering.
 */
export const flock = {
  /** Schools on a wide desktop view; mobile uses two, reduced motion one. */
  schools: 3,
  neighborRadius: 4.4,
  separationRadius: 1.05,
  alignmentWeight: 1.6,
  cohesionWeight: 1.15,
  separationWeight: 2.9,
  /** Pull toward the fish's slot in the school cloud. */
  targetWeight: 1.45,
  /** Push back into the swim band / depth slab. */
  boundsWeight: 2.6,
  /** Radius of the slot cloud each school keeps its fish in. */
  slotRadius: 2.5,
  cruiseSpeed: 2,
  maxSpeed: 3.3,
  /** Steering acceleration cap. */
  maxForce: 4.2,
  /** Heading change cap in rad/s — keeps turns graceful. */
  maxTurnRate: 1.5,
  /** Amplitude of the smooth per-fish jitter (units/s²). */
  wanderStrength: 0.55,
} as const

/** Motion of the shared school leader each school's fish steer toward. */
export const schoolPath = {
  /** Leader cruise along X in units/s. */
  speed: 1.3,
  /** Patrol limit as a fraction of the visible half-width. */
  travelMargin: 1.15,
  /** X beyond which a fish is recycled, as a fraction of the half-width. */
  exitMargin: 2.1,
  /** Leader sway across the swim band / depth slab (0..1 of the half-extent). */
  yAmplitude: 0.52,
  zAmplitude: 0.6,
  /** Seconds a school swims together before considering a split. */
  mergedHold: [15, 28],
  /** Seconds a split is held before merging back. */
  splitHold: [6, 12],
  /** Peak separation of the two sub-groups. */
  splitDistance: 5.6,
  /** Chance the leader wraps to the far edge instead of turning around. */
  wrapChance: 0.35,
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
