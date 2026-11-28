import * as THREE from 'three'
import {
  camera as camConfig,
  coralFishVisual,
  fishCounts,
  fishVisual,
  flock,
  palette,
  schoolBand,
  schoolDepth,
  schoolPath,
  schoolSizes,
} from './config'
import { createFishGeometry } from './fishGeometry'
import {
  FISH_BANK_DAMPING,
  FISH_BANK_GAIN,
  FISH_MAX_BANK,
  fishBasisFromHeading,
  makeFishBasis,
  resolveFishHeading,
  wrapAngle,
} from './fishOrientation'
import { loadCoralFishModel, loadFishModel } from './fishModel'
import { createFishShaderUniforms, injectFishFogRelief, injectFishShader } from './fishShader'

const proceduralVertexShader = /* glsl */ `
  attribute float aPhase;
  attribute vec3 instanceColorAttr;
  attribute float aSwimPhase;
  attribute float aSwimAmp;
  attribute float aFade;
  varying vec3 vColor;
  varying vec3 vNormal;
  varying float vDepth;
  varying float vFade;
  uniform float uSwimAmp;

  void main() {
    vColor = instanceColorAttr * color;
    vNormal = normalize(normalMatrix * normal);
    vFade = aFade;

    float amp = aPhase * aPhase * uSwimAmp * aSwimAmp;
    vec3 transformed = position;
    transformed.z += sin(aSwimPhase + aPhase * 2.6) * amp * 3.0;
    transformed.y += cos(aSwimPhase + aPhase * 2.0) * amp * 0.5;

    vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(transformed, 1.0);
    vDepth = -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
  }
`

const proceduralFragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying vec3 vNormal;
  varying float vDepth;
  varying float vFade;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform vec3 uRimColor;

  void main() {
    vec3 n = normalize(vNormal);
    float light = 0.55 + 0.45 * max(dot(n, normalize(vec3(0.2, 0.8, 0.4))), 0.0);
    vec3 col = vColor * light;
    col += uRimColor * pow(1.0 - clamp(abs(n.z), 0.0, 1.0), 2.4) * 0.3;

    float fogFactor = smoothstep(uFogNear, uFogFar, vDepth);
    col = mix(col, uFogColor, fogFactor);

    float fade = clamp(vFade, 0.0, 1.0);
    col = mix(uFogColor, col, sqrt(fade));
    gl_FragColor = vec4(col, fade);
  }
`

type Boid = {
  position: THREE.Vector3
  velocity: THREE.Vector3
  acceleration: THREE.Vector3
}

/**
 * One migrating group. A school is spawned fully off-screen right, crosses the
 * frame once travelling -X behind a smoothly drifting leader, and is recycled
 * once its last fish is past the left edge. `split` ramps two sub-groups apart
 * and back together again mid-crossing.
 */
type School = {
  active: boolean
  /** Index into FishSchool's species slots — a school is never mixed. */
  species: number
  /** Fish currently assigned to this school. */
  members: number
  /** Leader position the fish steer their slots from. */
  target: THREE.Vector3
  /** Leader X; decreases monotonically across the whole crossing. */
  x: number
  /** Height as a fraction of the swim band, so it tracks camera dives. */
  bandFrac: number
  depth: number
  /** Travel speed in world units per second along -X. */
  speed: number
  /** Half-length of the fish cloud along X, used for the spawn edge. */
  radius: number
  /** Actual cloud extent ahead of / behind the leader, measured at spawn. */
  frontReach: number
  rearReach: number
  baseScale: number
  crossSeconds: number
  t: number
  driftAmp: number
  driftFreq: number
  driftPhase: number
  climbRate: number
  zFreq: number
  zPhase: number
  splitDir: THREE.Vector3
  split: number
  splitGoal: number
  splitAt: number
  mergeAt: number
  /** Safety valve: ends a crossing that somehow never reached the left edge. */
  forceEnd: boolean
}

type SwimUniforms = {
  uTime: { value: number }
  uSwimAmp: { value: number }
}

/**
 * One species: its own InstancedMesh over the same simulation. Every fish has an
 * instance in every mesh; the ones belonging to another species are collapsed to
 * HIDDEN_SCALE instead of being skipped, which keeps each instance matrix
 * well-formed (heading, dorsal and position all readable) while nothing of it
 * covers a pixel.
 */
type SpeciesSlot = {
  mesh: THREE.InstancedMesh
  material: THREE.Material
  uniforms: SwimUniforms | null
  /** Size multiplier of this species' geometry (procedural stand-in is smaller). */
  scaleMul: number
  /** Body-bend rate relative to fishVisual.tailBeatHz. */
  beatScale: number
  /** Yaw cone around the travel axis, in radians. */
  maxYaw: number
  /** Per-geometry copies of the swim/fade arrays. Three uploads by attribute identity. */
  dynamicAttrs: THREE.InstancedBufferAttribute[]
}

/** Sub-pixel scale used to park an instance that belongs to another species. */
const HIDDEN_SCALE = 1e-4

/** Fade state machine: ramping in, fully visible, or ramping out to recycling. */
const PHASE_IN = 0
const PHASE_HOLD = 1
const PHASE_OUT = 2
/** Ramping out of the fish budget: fades to nothing and is parked. */
const PHASE_RETIRE = 3

/** Fish index value meaning "parked in the pool, not in any school". */
const NO_SCHOOL = -1

/**
 * Swim pitch cap in radians — tighter than FISH_MAX_PITCH, so the heading the
 * orientation code derives is never near-vertical. A near-vertical velocity has
 * an ill-conditioned yaw, which used to make single-frame heading snaps.
 */
const SWIM_MAX_PITCH = 0.42

/** Where parked fish wait: far off-screen right, invisible and unsimulated. */
const PARK_X = 200

/** Half-length of a school's slot cloud along X, as a multiple of its radius. */
const SLOT_X_SPAN = 1.2

/**
 * Half-length assumed for a cloud before it is drawn. A handful of fish never
 * spans the full slot range, so the nominal width would over-state how long a
 * school covers the frame — which is exactly how a gap opens.
 */
const SLOT_X_REACH = SLOT_X_SPAN * 0.5

/**
 * Dev-only species override, read once from the query string:
 *   ?species=coral   — every school is coral fish
 *   ?species=default — no coral schools at all
 * Anything else (and any non-browser host, e.g. the headless verify scripts)
 * leaves the normal `coralFishVisual.schoolChance` mix in place.
 */
export type SpeciesOverride = 'coral' | 'default' | null

function readSpeciesOverride(): SpeciesOverride {
  if (typeof window === 'undefined') return null
  const value = new URLSearchParams(window.location.search).get('species')
  return value === 'coral' || value === 'default' ? value : null
}

/** Shape returned by `FishSchool.debugSnapshot()` — primitives only. */
export type FishSchoolDebug = {
  speciesLoaded: number
  speciesOverride: SpeciesOverride
  holdForModel: boolean
  activeSchools: number
  coralSchools: number
  /** Fish currently in a coral school. */
  coralFish: number
  /** Of those, how many have a non-zero fade. */
  coralVisible: number
  /** Largest fade value seen on a coral fish. */
  coralMaxFade: number
  /** World-space scale of the coral mesh's instance for one coral fish. */
  coralScale: number
  /** Position of that same fish. */
  coralAt: [number, number, number]
  /** Nose-to-tail extent of the coral geometry, after normalisation. */
  coralGeomSize: [number, number, number]
}

export type FishLifecycleEvent = 'spawn' | 'despawn'

/**
 * Test hook signature. Primitives only, so observing the migration costs no
 * allocation. `halfWidth` is the frustum half-width at the fish's own depth.
 */
export type FishLifecycleListener = (
  event: FishLifecycleEvent,
  fish: number,
  school: number,
  x: number,
  y: number,
  z: number,
  halfWidth: number,
) => void

export class FishSchool {
  /** Holds one InstancedMesh per species; parallax moves the whole group. */
  readonly group = new THREE.Group()
  private readonly species: SpeciesSlot[] = []
  private readonly boids: Boid[] = []
  private readonly schools: School[] = []
  /** School slot per fish, or NO_SCHOOL while parked in the pool. */
  private readonly schoolOf: Int8Array
  private readonly subGroup: Uint8Array
  /** Stable per-fish offset inside its school's cloud (3 floats each). */
  private readonly slot: Float32Array
  private readonly scales: Float32Array
  /** 0..1 factors so procedural → glTF swap keeps relative size variety. */
  private readonly sizeFactor: Float32Array
  private readonly speedMul: Float32Array
  /** Integrated tail-beat phase — synced to speed without phase jumps. */
  private readonly swimPhaseArr: Float32Array
  private readonly swimAmpArr: Float32Array
  /** Eased 0..1 opacity uploaded to the shader. */
  private readonly fadeArr: Float32Array
  private readonly fade: Float32Array
  private readonly fadePhase: Uint8Array
  private readonly fadeInRate: Float32Array
  private readonly fadeOutRate: Float32Array
  private readonly spawnDelay: Float32Array
  /** Phases of the smooth per-fish jitter (3 floats each). */
  private readonly wanderPhase: Float32Array
  /** Last usable unit heading per fish (3 floats each) — survives stalled velocity. */
  private readonly heading: Float32Array
  /** Smoothed bank angle per fish. */
  private readonly roll: Float32Array
  /** Previous yaw per fish, for the yaw-rate that drives the bank. */
  private readonly yaw: Float32Array
  private readonly basis = makeFishBasis()
  private readonly _heading = new THREE.Vector3()
  private readonly _fallback = new THREE.Vector3()
  private readonly _matrix = new THREE.Matrix4()
  private readonly _scale = new THREE.Vector3()
  private readonly _align = new THREE.Vector3()
  private readonly _cohesion = new THREE.Vector3()
  private readonly _separation = new THREE.Vector3()
  private readonly _target = new THREE.Vector3()
  private readonly _travel = new THREE.Vector3()
  private readonly _desiredVel = new THREE.Vector3()
  private readonly _newVel = new THREE.Vector3()
  private readonly _dirA = new THREE.Vector3()
  private readonly _dirB = new THREE.Vector3()
  private readonly desired = new THREE.Vector3()
  private readonly steer = new THREE.Vector3()
  /** Per-fish tint, shared by every species' color attribute. */
  private colors!: Float32Array
  private reducedMotion: boolean
  private activeCount: number
  /** Requested instance count; `activeCount` follows it once fades finish. */
  private pendingCount: number
  private updateStride = 1
  private strideOffset = 0
  private attractor: THREE.Vector3 | null = null
  private attractRadius = 0
  private attractRepel = false
  private disposed = false
  /** Frustum, kept as the raw terms so edges can be solved at any depth. */
  private tanHalfFov = Math.tan(THREE.MathUtils.degToRad(27.5))
  private aspect = 16 / 9
  private camZ = 10
  private viewHalfH = 5.2
  private bandMin = -1.6
  private bandMax = 4.4
  private yShift = 0
  /** Scales the size classes down when the fish budget is smaller than desktop. */
  private readonly sizeScale: number
  /** How many schools may share the frame; extra slots only cover exits. */
  private readonly concurrent: number
  /** Per-slot seconds until a school enters / leaves the frame (pacing scratch). */
  private readonly enterIn: Float32Array
  private readonly exitIn: Float32Array
  private readonly covered: Uint8Array
  /** Leading / trailing fish of each school, measured on the previous frame. */
  private readonly schoolMinX: Float32Array
  private readonly schoolMaxX: Float32Array
  /** Seconds a new school should already be on screen before the others leave. */
  private spawnOverlap: number = schoolPath.overlap[0]
  /** Minimum spacing between spawns. */
  private spawnCooldown = 0
  private lastClass = -1
  private openingDone = false
  private lifecycle: FishLifecycleListener | null = null
  /** Slow clock driving the per-fish jitter. */
  private wanderClock = 0
  /**
   * The school is held invisible until the glTF resolves, so the procedural
   * stand-in never shows and the geometry swap can't pop mid-fade.
   */
  private holdForModel = true
  private holdTimer = 0
  /** See readSpeciesOverride — dev-only `?species=` forcing. */
  private readonly speciesForce: SpeciesOverride = readSpeciesOverride()

  constructor(count: number, reducedMotion: boolean) {
    this.reducedMotion = reducedMotion
    this.activeCount = count
    this.pendingCount = count
    this.sizeScale = THREE.MathUtils.clamp(count / schoolSizes.referenceBudget, 0.2, 1)

    this.schoolOf = new Int8Array(count).fill(NO_SCHOOL)
    this.subGroup = new Uint8Array(count)
    this.slot = new Float32Array(count * 3)
    this.scales = new Float32Array(count)
    this.sizeFactor = new Float32Array(count)
    this.speedMul = new Float32Array(count)
    this.swimPhaseArr = new Float32Array(count)
    this.swimAmpArr = new Float32Array(count)
    this.fadeArr = new Float32Array(count)
    this.fade = new Float32Array(count)
    this.fadePhase = new Uint8Array(count)
    this.fadeInRate = new Float32Array(count)
    this.fadeOutRate = new Float32Array(count)
    this.spawnDelay = new Float32Array(count)
    this.wanderPhase = new Float32Array(count * 3)
    this.heading = new Float32Array(count * 3)
    this.roll = new Float32Array(count)
    this.yaw = new Float32Array(count)

    const concurrent = reducedMotion
      ? schoolSizes.reducedMotionSchools
      : count <= 40
        ? schoolSizes.mobileSchools
        : schoolSizes.desktopSchools
    this.concurrent = concurrent
    const slots = concurrent + (reducedMotion ? 1 : schoolSizes.spareSlots)
    for (let s = 0; s < slots; s++) this.schools.push(createIdleSchool())
    this.enterIn = new Float32Array(slots)
    this.exitIn = new Float32Array(slots)
    this.covered = new Uint8Array(slots)
    this.schoolMinX = new Float32Array(slots)
    this.schoolMaxX = new Float32Array(slots)

    const geometry = createFishGeometry()
    const proceduralMat = new THREE.ShaderMaterial({
      vertexShader: proceduralVertexShader,
      fragmentShader: proceduralFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uSwimAmp: { value: reducedMotion ? 0.07 : fishVisual.swimAmplitude },
        uFogColor: { value: new THREE.Color(palette.fog) },
        uFogNear: { value: 8 },
        uFogFar: { value: 28 },
        uRimColor: { value: new THREE.Color(fishVisual.rimColor) },
      },
      vertexColors: true,
      transparent: true,
    })
    const mesh = this.makeSpeciesMesh(geometry, proceduralMat, count)
    this.species.push({
      mesh,
      material: proceduralMat,
      uniforms: {
        uTime: proceduralMat.uniforms.uTime,
        uSwimAmp: proceduralMat.uniforms.uSwimAmp,
      },
      // Procedural body is ~3.7 units long; shrink it until the glTF lands
      scaleMul: 0.32,
      beatScale: 1,
      maxYaw: schoolPath.maxYaw,
      dynamicAttrs: [],
    })

    const colors = new Float32Array(count * 3)

    for (let i = 0; i < count; i++) {
      this.boids.push({
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        acceleration: new THREE.Vector3(),
      })

      this.speedMul[i] = THREE.MathUtils.lerp(
        fishVisual.speedMin,
        fishVisual.speedMax,
        Math.random(),
      )
      this.swimPhaseArr[i] = Math.random() * Math.PI * 2
      this.swimAmpArr[i] = 1
      this.wanderPhase[i * 3] = Math.random() * Math.PI * 2
      this.wanderPhase[i * 3 + 1] = Math.random() * Math.PI * 2
      this.wanderPhase[i * 3 + 2] = Math.random() * Math.PI * 2

      const fadeScale = reducedMotion ? 1.4 : 1
      this.fadeInRate[i] =
        1 / (fishVisual.fadeInSeconds * fadeScale * THREE.MathUtils.lerp(0.85, 1.15, Math.random()))
      this.fadeOutRate[i] =
        1 / (fishVisual.fadeOutSeconds * fadeScale * THREE.MathUtils.lerp(0.85, 1.15, Math.random()))

      this.sizeFactor[i] = Math.random()
      this.scales[i] = fishVisual.scaleMin * this.species[0].scaleMul

      const hex = palette.fish[i % palette.fish.length]
      const c = new THREE.Color(hex)
      c.offsetHSL((Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.06)
      // Soften toward white so texture/procedural base still reads
      c.lerp(new THREE.Color(0xffffff), 1 - fishVisual.tintStrength)
      colors[i * 3] = c.r
      colors[i * 3 + 1] = c.g
      colors[i * 3 + 2] = c.b

      // Nobody starts in a school: the pool is drained by the spawn scheduler,
      // which only ever releases fish from outside the right edge.
      this.park(i)
    }

    this.colors = colors
    this.species[0].dynamicAttrs = this.bindInstanced(geometry)
    this.mesh.instanceMatrix.needsUpdate = true

    void this.tryUpgradeToGltf()
    void this.tryAddCoralSpecies()
  }

  /** The first species' mesh — the default fish. */
  get mesh(): THREE.InstancedMesh {
    return this.species[0].mesh
  }

  private makeSpeciesMesh(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    count: number,
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, count)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.count = Math.min(count, this.activeCount)
    // Drawn after the reef rows so the school always reads as the nearer layer
    mesh.renderOrder = 1
    this.group.add(mesh)
    return mesh
  }

  /**
   * Every species reads the same per-instance arrays, but each geometry gets
   * its own attribute objects: three keys its GL buffers and vertex-array state
   * by attribute identity, so two geometries sharing one attribute end up
   * sharing — and fighting over — a single buffer. Returns the attributes whose
   * arrays change every frame, for the owning species slot to flag.
   */
  private bindInstanced(geometry: THREE.BufferGeometry): THREE.InstancedBufferAttribute[] {
    geometry.setAttribute(
      'instanceColorAttr',
      new THREE.InstancedBufferAttribute(this.colors, 3),
    )
    const dynamic: THREE.InstancedBufferAttribute[] = []
    for (const [name, array] of [
      ['aSwimPhase', this.swimPhaseArr],
      ['aSwimAmp', this.swimAmpArr],
      ['aFade', this.fadeArr],
    ] as const) {
      const attr = makeInstancedAttr(array)
      geometry.setAttribute(name, attr)
      dynamic.push(attr)
    }
    return dynamic
  }

  /** Size is consistent within a school: school base × a few percent of jitter. */
  private resolveScale(i: number, s: School): number {
    const jitter = 1 + (this.sizeFactor[i] - 0.5) * fishVisual.sizeJitter
    return s.baseScale * jitter * this.species[s.species].scaleMul
  }

  private randomizeSlot(i: number, radius: number): void {
    this.slot[i * 3] = (Math.random() - 0.5) * radius * SLOT_X_SPAN * 2
    this.slot[i * 3 + 1] = (Math.random() - 0.5) * radius * 0.9
    this.slot[i * 3 + 2] = (Math.random() - 0.5) * radius * 1.8
  }

  private async tryUpgradeToGltf(): Promise<void> {
    try {
      const prepared = await loadFishModel()
      if (this.disposed) {
        prepared.geometry.dispose()
        prepared.material.dispose()
        return
      }
      this.applyGltfModel(prepared.geometry, prepared.material)
    } catch (err) {
      console.warn('Fish glTF failed to load; keeping procedural fish.', err)
      this.holdForModel = false
    }
  }

  /**
   * Adds the coral fish as a second species once its glTF resolves. Until then
   * `spawnSchool` only has one species to choose from, so nothing is held back.
   */
  private async tryAddCoralSpecies(): Promise<void> {
    try {
      const prepared = await loadCoralFishModel()
      if (this.disposed) {
        prepared.geometry.dispose()
        prepared.material.dispose()
        return
      }
      this.addCoralSpecies(prepared.geometry, prepared.material)
    } catch (err) {
      console.warn('Coral fish glTF failed to load; keeping a single species.', err)
    }
  }

  private addCoralSpecies(
    geometry: THREE.BufferGeometry,
    material: THREE.MeshStandardMaterial,
  ): void {
    const dynamicAttrs = this.bindInstanced(geometry)

    const uniforms = createFishShaderUniforms(this.reducedMotion)
    // No animation in the model: the body bend is the only thing that keeps the
    // coral fish from looking rigid, so it is gentler but always on.
    uniforms.uSwimAmp.value *= coralFishVisual.swayAmplitude
    const fogRelief = { uFogRelief: { value: coralFishVisual.fogRelief } }

    material.transparent = true
    material.depthWrite = true
    material.onBeforeCompile = (shader) => {
      injectFishShader(shader, uniforms)
      injectFishFogRelief(shader, fogRelief)
    }
    material.customProgramCacheKey = () => 'coralFishSwim_v2'
    material.needsUpdate = true

    const count = this.boids.length
    const mesh = this.makeSpeciesMesh(geometry, material, count)
    this.species.push({
      mesh,
      material,
      uniforms,
      scaleMul: coralFishVisual.scale,
      beatScale: coralFishVisual.beatScale,
      maxYaw: coralFishVisual.maxYaw,
      dynamicAttrs,
    })

    for (let i = 0; i < count; i++) {
      mesh.setColorAt(i, this.instanceTint(i))
      // Seeds every instance matrix; without this the new mesh would draw a
      // stack of unit-scale fish at the origin on its first frame.
      this.writeInstance(i, this.boids[i])
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.instanceMatrix.needsUpdate = true
  }

  private instanceTint(i: number): THREE.Color {
    const o = i * 3
    return new THREE.Color(this.colors[o], this.colors[o + 1], this.colors[o + 2])
  }

  private applyGltfModel(
    geometry: THREE.BufferGeometry,
    material: THREE.MeshStandardMaterial,
  ): void {
    const slot = this.species[0]
    const oldGeo = slot.mesh.geometry
    const oldMat = slot.material

    const count = this.boids.length
    slot.dynamicAttrs = this.bindInstanced(geometry)

    const uniforms = createFishShaderUniforms(this.reducedMotion)

    // Per-instance opacity needs blending; depth is still written so the school
    // keeps sorting correctly against the reef and against itself.
    material.transparent = true
    material.depthWrite = true

    material.onBeforeCompile = (shader) => {
      injectFishShader(shader, uniforms)
    }
    material.customProgramCacheKey = () => 'gltfFishSwim_v2'
    material.needsUpdate = true

    slot.mesh.geometry = geometry
    slot.mesh.material = material
    slot.material = material
    slot.uniforms = uniforms

    // glTF is already targetLength units long — drop the procedural scale mul
    slot.scaleMul = 1
    for (let i = 0; i < count; i++) {
      const id = this.schoolOf[i]
      this.scales[i] =
        id === NO_SCHOOL ? fishVisual.scaleMin * slot.scaleMul : this.resolveScale(i, this.schools[id])
      slot.mesh.setColorAt(i, this.instanceTint(i))
      this.writeInstance(i, this.boids[i])
    }
    if (slot.mesh.instanceColor) slot.mesh.instanceColor.needsUpdate = true
    slot.mesh.instanceMatrix.needsUpdate = true

    if (this.holdForModel) {
      // Still invisible: release the hold and let the first school swim in as glTF
      this.holdForModel = false
    } else {
      // Arrived late (slow network): dissolve the stand-ins into the haze and
      // let the schools re-form as the real model instead of swapping in frame.
      for (let i = 0; i < count; i++) {
        if (this.schoolOf[i] !== NO_SCHOOL && this.fadePhase[i] !== PHASE_IN) {
          this.fadePhase[i] = PHASE_OUT
        }
      }
      for (const s of this.schools) s.forceEnd = true
    }

    oldGeo.dispose()
    oldMat.dispose()
  }

  /** Frustum terms, so spawn / exit edges follow resizes and portrait layouts. */
  setViewport(cam: THREE.PerspectiveCamera): void {
    this.tanHalfFov = Math.tan(THREE.MathUtils.degToRad(cam.fov * 0.5))
    this.aspect = Math.max(cam.aspect, 0.4)
    this.camZ = Math.max(cam.position.z, 4)
    this.viewHalfH = this.halfHeightAt(0)
    this.bandMin = camConfig.baseY + this.yShift + this.viewHalfH * schoolBand.low
    this.bandMax = camConfig.baseY + this.yShift + this.viewHalfH * schoolBand.high
  }

  /** Visible half-height of the frustum at world depth `z`. */
  halfHeightAt(z: number): number {
    return this.tanHalfFov * Math.max(this.camZ - z, 1)
  }

  /** Visible half-width of the frustum at world depth `z`. */
  halfWidthAt(z: number): number {
    return this.halfHeightAt(z) * this.aspect
  }

  /**
   * Distance a school travels while any part of it is on screen. Crossing times
   * are measured against this rather than the bare frustum width, so a narrow
   * portrait view does not leave schools crawling in from off-screen.
   */
  private visibleSpan(s: School): number {
    return 2 * this.halfWidthAt(s.depth) + s.frontReach + s.rearReach
  }

  /**
   * Seconds a freshly spawned school spends off-screen before entering frame,
   * taken at the slowest depth so the pacing guard is never caught short.
   */
  private estimateEntrySeconds(speedScale: number): number {
    return Math.max(
      this.entrySecondsAt(schoolDepth.back + 2.5, speedScale),
      this.entrySecondsAt(schoolDepth.nearest, speedScale),
    )
  }

  /**
   * Worst case for a school not spawned yet: slowest crossing, and a cloud so
   * tight that no fish reaches the frame ahead of its leader.
   */
  private entrySecondsAt(z: number, speedScale: number): number {
    const r = flock.slotRadius
    const cross = schoolPath.crossSecondsFar * (1 + schoolPath.speedJitter)
    const speed = ((2 * this.halfWidthAt(z)) / cross) * speedScale
    const spawnX = this.halfWidthAt(z - r) + r + schoolPath.edgeMargin
    return Math.max(spawnX - this.halfWidthAt(z), 0) / Math.max(speed, 0.05)
  }

  /** Dev-only state dump for the `?species=` harness (see readSpeciesOverride). */
  debugSnapshot(): FishSchoolDebug {
    const coralSlot = this.species[1]
    let coralSchools = 0
    for (const s of this.schools) if (s.active && s.species === 1) coralSchools++

    let coralFish = 0
    let coralVisible = 0
    let coralMaxFade = 0
    let sample = -1
    for (let i = 0; i < this.activeCount; i++) {
      if (this.speciesOf(i) !== 1 || this.schoolOf[i] === NO_SCHOOL) continue
      coralFish++
      if (this.fadeArr[i] > 0) coralVisible++
      if (this.fadeArr[i] > coralMaxFade) {
        coralMaxFade = this.fadeArr[i]
        sample = i
      }
      if (sample < 0) sample = i
    }

    const scale = new THREE.Vector3()
    const pos = new THREE.Vector3()
    if (coralSlot && sample >= 0) {
      const m = new THREE.Matrix4()
      coralSlot.mesh.getMatrixAt(sample, m)
      m.decompose(pos, new THREE.Quaternion(), scale)
    }

    const size = new THREE.Vector3()
    if (coralSlot) {
      coralSlot.mesh.geometry.computeBoundingBox()
      coralSlot.mesh.geometry.boundingBox?.getSize(size)
    }

    return {
      speciesLoaded: this.species.length,
      speciesOverride: this.speciesForce,
      holdForModel: this.holdForModel,
      activeSchools: this.activeSchools(),
      coralSchools,
      coralFish,
      coralVisible,
      coralMaxFade,
      coralScale: scale.x,
      coralAt: [pos.x, pos.y, pos.z],
      coralGeomSize: [size.x, size.y, size.z],
    }
  }

  /** TEMP probe */
  debugMaterials(): THREE.Material[] {
    return this.species.map((s) => s.material)
  }

  /** Observe spawn / despawn positions (headless checks). */
  setLifecycleListener(fn: FishLifecycleListener | null): void {
    this.lifecycle = fn
  }

  /** School slot a fish belongs to, or -1 while parked. */
  schoolIdOf(i: number): number {
    return this.schoolOf[i]
  }

  /** Schools currently crossing the frame. */
  activeSchools(): number {
    let n = 0
    for (const s of this.schools) if (s.active) n++
    return n
  }

  setActiveCount(count: number): void {
    const next = Math.max(1, Math.min(count, this.boids.length))
    if (next === this.pendingCount) return
    const prevPending = this.pendingCount
    this.pendingCount = next

    if (next < prevPending) {
      // Retire the surplus through the fade; mesh.count shrinks in update()
      // once they are invisible, so instances never blink out.
      for (let i = next; i < this.activeCount; i++) {
        if (this.schoolOf[i] !== NO_SCHOOL) this.fadePhase[i] = PHASE_RETIRE
      }
      return
    }

    // Growing again: revive whatever was still retiring inside a school
    for (let i = prevPending; i < Math.min(next, this.activeCount); i++) {
      if (this.schoolOf[i] !== NO_SCHOOL && this.fadePhase[i] === PHASE_RETIRE) {
        this.fadePhase[i] = PHASE_IN
      }
    }
    if (next > this.activeCount) {
      this.activeCount = next
      this.applyMeshCount()
    }
  }

  private applyMeshCount(): void {
    for (const slot of this.species) slot.mesh.count = this.activeCount
  }

  setUpdateStride(stride: number): void {
    this.updateStride = Math.max(1, stride)
  }

  setAttractor(pos: THREE.Vector3 | null, radius = 4, repel = false): void {
    this.attractor = pos
    this.attractRadius = radius
    this.attractRepel = repel
  }

  update(dt: number, time: number, depthBias: number): void {
    for (const slot of this.species) {
      if (slot.uniforms) slot.uniforms.uTime.value = time
    }
    const n = this.activeCount
    const speedScale = this.reducedMotion ? 0.45 : 1
    if (this.holdForModel) {
      this.holdTimer += dt
      // Don't stall forever if the model is slow or missing
      if (this.holdTimer > 1.5) this.holdForModel = false
      return
    }
    this.wanderClock = (this.wanderClock + dt) % 10000
    this.yShift = -depthBias
    this.bandMin = camConfig.baseY + this.yShift + this.viewHalfH * schoolBand.low
    this.bandMax = camConfig.baseY + this.yShift + this.viewHalfH * schoolBand.high

    this.updateSchools(dt, speedScale)
    this.strideOffset = (this.strideOffset + 1) % this.updateStride
    this.schoolMinX.fill(Infinity)
    this.schoolMaxX.fill(-Infinity)

    for (let i = 0; i < n; i++) {
      const id = this.schoolOf[i]
      if (id === NO_SCHOOL) continue
      const b = this.boids[i]
      if (this.advanceFade(i, dt)) {
        this.writeInstance(i, b)
        continue
      }
      if (this.schoolOf[i] === NO_SCHOOL) continue
      const skip = this.updateStride > 1 && i % this.updateStride !== this.strideOffset
      if (!skip) this.steerFish(i, dt, speedScale)
      b.position.addScaledVector(b.velocity, dt)
      this.advanceSwim(i, dt, speedScale)
      this.writeInstance(i, b, dt)
      if (b.position.x < this.schoolMinX[id]) this.schoolMinX[id] = b.position.x
      if (b.position.x > this.schoolMaxX[id]) this.schoolMaxX[id] = b.position.x
    }

    for (const slot of this.species) {
      slot.mesh.instanceMatrix.needsUpdate = true
      for (const attr of slot.dynamicAttrs) attr.needsUpdate = true
    }

    this.commitRetirements()
  }

  /** Drop the instance count only once the retiring fish have faded to nothing. */
  private commitRetirements(): void {
    if (this.pendingCount >= this.activeCount) return
    for (let i = this.pendingCount; i < this.activeCount; i++) {
      if (this.fade[i] > 0) return
    }
    this.activeCount = this.pendingCount
    this.applyMeshCount()
  }

  /**
   * Drives every leader from right to left and releases the next school.
   * Nothing here can reverse a school: `x` only ever decreases.
   */
  private updateSchools(dt: number, speedScale: number): void {
    const zMin = schoolDepth.back + 2.5
    const zMax = schoolDepth.front - 2.5
    const zHalf = (zMax - zMin) * 0.5
    const lo = this.bandMin + 0.6
    const hi = this.bandMax - 0.6
    /** Schools with fish on screen right now. */
    let onScreen = 0

    for (let k = 0; k < this.schools.length; k++) {
      const s = this.schools[k]
      this.exitIn[k] = -1
      if (!s.active) {
        this.schoolMinX[k] = Infinity
        this.schoolMaxX[k] = -Infinity
        continue
      }
      s.t += dt
      s.x -= s.speed * speedScale * dt

      const drift = Math.sin(s.t * s.driftFreq * Math.PI * 2 + s.driftPhase) * s.driftAmp
      const climb = s.climbRate * Math.min(s.t, s.crossSeconds)
      const y = THREE.MathUtils.clamp(THREE.MathUtils.lerp(lo, hi, s.bandFrac) + drift + climb, lo, hi)
      const z = THREE.MathUtils.clamp(
        s.depth + Math.sin(s.t * s.zFreq * Math.PI * 2 + s.zPhase) * zHalf * schoolPath.zAmplitude,
        zMin,
        zMax,
      )
      s.target.set(s.x, y, z)

      s.splitGoal = s.t >= s.splitAt && s.t < s.mergeAt ? 1 : 0
      // ~3 s ramp so the split and the merge both read as a slow drift
      s.split += (s.splitGoal - s.split) * (1 - Math.exp(-dt * 0.42))

      const speed = Math.max(s.speed * speedScale, 0.05)
      // The cloud covers the frame from when its leading fish crosses the right
      // edge until its rearmost fish clears the left one — both well inside the
      // spawn and recycle lines.
      // Measured from where the fish actually are, so drift inside the cloud
      // can't make a school leave earlier or arrive later than predicted.
      const halfW = this.halfWidthAt(z)
      const lead = Number.isFinite(this.schoolMinX[k]) ? this.schoolMinX[k] : s.x - s.frontReach
      const tail = Number.isFinite(this.schoolMaxX[k]) ? this.schoolMaxX[k] : s.x + s.rearReach
      this.enterIn[k] = (lead - halfW) / speed
      this.exitIn[k] = (tail + halfW) / speed
      if (this.enterIn[k] <= 0 && this.exitIn[k] > 0) onScreen++
      // Safety valve: a crossing can never outlive several times its budget
      if (s.t > (s.crossSeconds * 3 + 30) / speedScale) s.forceEnd = true
    }

    this.spawnCooldown -= dt
    if (this.spawnCooldown > 0) return

    // Spawn so the newcomer is on screen `spawnOverlap` seconds before the
    // schools already in flight have finished crossing. Only schools actually
    // on screen count toward the crowd limit: the ones still entering or
    // already leaving are what keep the frame populated.
    const due = this.coveredFor() - this.spawnOverlap - this.estimateEntrySeconds(speedScale)
    if (due > 0 || onScreen >= this.concurrent) return

    const opening = !this.openingDone
    if (this.spawnSchool(opening ? schoolPath.openingProgress : 0)) {
      this.openingDone = true
      this.spawnOverlap =
        THREE.MathUtils.lerp(schoolPath.overlap[0], schoolPath.overlap[1], Math.random()) / speedScale
    }
    this.spawnCooldown = schoolPath.spawnRetry
  }

  /**
   * Seconds the frame stays occupied by the schools already in flight. Unions
   * their visibility windows rather than taking the last exit, so a slow school
   * that has not entered yet can't hide an imminent gap.
   */
  private coveredFor(): number {
    this.covered.fill(0)
    let until = 0
    for (;;) {
      let extended = false
      for (let k = 0; k < this.schools.length; k++) {
        if (this.covered[k] === 1 || this.exitIn[k] <= until) continue
        if (this.enterIn[k] > until) continue
        until = this.exitIn[k]
        this.covered[k] = 1
        extended = true
      }
      if (!extended) return until
    }
  }

  /** Round-robin-ish class pick that avoids two identical schools in a row. */
  private pickSizeClass(): number {
    const n = schoolSizes.classes.length
    let k = Math.floor(Math.random() * n) % n
    if (k === this.lastClass) k = (k + 1 + Math.floor(Math.random() * (n - 1))) % n
    this.lastClass = k
    return k
  }

  /**
   * Fills a free slot with a new school, placed fully outside the right edge.
   * `progress` > 0 starts it partway across (used once, on page load).
   */
  private spawnSchool(progress: number): boolean {
    let slot = -1
    for (let k = 0; k < this.schools.length; k++) {
      if (!this.schools[k].active) {
        slot = k
        break
      }
    }
    if (slot < 0) return false

    // Single-species school: roughly one in three is coral fish, once loaded
    const wantsCoral =
      this.speciesForce === 'coral'
        ? true
        : this.speciesForce === 'default'
          ? false
          : Math.random() < coralFishVisual.schoolChance
    const species = this.species.length > 1 && wantsCoral ? 1 : 0
    const coral = species === 1

    const limit = Math.min(this.activeCount, this.pendingCount)
    let free = 0
    for (let i = 0; i < limit; i++) if (this.schoolOf[i] === NO_SCHOOL) free++
    // Coral fish travel in small groups, below the usual school floor
    const minSize = Math.min(coral ? coralFishVisual.count[0] : schoolSizes.minCount, limit)
    if (free < minSize) return false

    const cls = schoolSizes.classes[this.pickSizeClass()]
    const want = coral
      ? Math.round(
          THREE.MathUtils.lerp(coralFishVisual.count[0], coralFishVisual.count[1], Math.random()),
        )
      : Math.round(
          THREE.MathUtils.lerp(cls.count[0], cls.count[1], Math.random()) * this.sizeScale,
        )
    const size = Math.min(Math.max(want, minSize), free)

    const s = this.schools[slot]
    // Coral schools are far smaller than any size class, so the class depth
    // range would bury them in the fog — they pick their own nearness instead.
    const depthRange = coral ? coralFishVisual.nearness : cls.depth
    const nearness = THREE.MathUtils.lerp(depthRange[0], depthRange[1], Math.random())

    s.active = true
    s.species = species
    s.members = 0
    s.forceEnd = false
    s.depth = THREE.MathUtils.lerp(schoolDepth.back + 2.5, schoolDepth.nearest, nearness)
    s.radius = flock.slotRadius * (0.65 + 0.45 * Math.sqrt(size / 18))
    s.baseScale = THREE.MathUtils.lerp(fishVisual.scaleMin, fishVisual.scaleMax, nearness)
    // Nearer schools cross faster, farther ones linger — parallax by depth
    s.crossSeconds =
      (THREE.MathUtils.lerp(schoolPath.crossSecondsFar, schoolPath.crossSecondsNear, nearness) *
        (1 + (Math.random() - 0.5) * 2 * schoolPath.speedJitter)) /
      (coral ? coralFishVisual.speedScale : 1)
    // Provisional until the cloud is drawn and its real extent is known
    s.frontReach = SLOT_X_REACH * s.radius
    s.rearReach = s.frontReach
    s.speed = this.visibleSpan(s) / s.crossSeconds

    // Spawn edge: the whole cloud clears the right of the frustum, measured at
    // the back of the cloud where the frustum is at its widest.
    const spawnX = this.halfWidthAt(s.depth - s.radius) + s.radius + schoolPath.edgeMargin
    s.x = spawnX - 2 * spawnX * progress

    s.bandFrac = THREE.MathUtils.lerp(0.15, 0.85, Math.random())
    s.driftAmp =
      THREE.MathUtils.lerp(schoolPath.driftAmplitude[0], schoolPath.driftAmplitude[1], Math.random()) *
      this.viewHalfH *
      2
    s.driftFreq =
      1 / THREE.MathUtils.lerp(schoolPath.driftPeriod[0], schoolPath.driftPeriod[1], Math.random())
    s.driftPhase = Math.random() * Math.PI * 2
    // Optional slow dive or rise spread over the whole crossing
    const climbSpan = (Math.random() - 0.5) * 2 * schoolPath.climb * (this.bandMax - this.bandMin)
    s.climbRate = climbSpan / s.crossSeconds
    s.zFreq = THREE.MathUtils.lerp(0.04, 0.09, Math.random())
    s.zPhase = Math.random() * Math.PI * 2

    s.split = 0
    s.splitGoal = 0
    if (Math.random() < schoolPath.splitChance && size >= 8) {
      s.splitAt =
        s.crossSeconds *
        THREE.MathUtils.lerp(schoolPath.splitStart[0], schoolPath.splitStart[1], Math.random())
      s.mergeAt =
        s.splitAt + THREE.MathUtils.lerp(schoolPath.splitHold[0], schoolPath.splitHold[1], Math.random())
      // Mostly depth / a little height: the swim band is too shallow for the
      // sub-groups to separate vertically without leaving it.
      s.splitDir
        .set(
          (Math.random() - 0.5) * 0.5,
          (Math.random() - 0.5) * 0.6,
          (Math.random() < 0.5 ? -1 : 1) * THREE.MathUtils.lerp(0.7, 1, Math.random()),
        )
        .normalize()
    } else {
      s.splitAt = Infinity
      s.mergeAt = Infinity
    }

    s.target.set(s.x, THREE.MathUtils.lerp(this.bandMin + 0.6, this.bandMax - 0.6, s.bandFrac), s.depth)

    let taken = 0
    let front = 0
    let rear = 0
    for (let i = 0; i < limit && taken < size; i++) {
      if (this.schoolOf[i] !== NO_SCHOOL) continue
      this.recruit(i, slot, s)
      front = Math.max(front, -this.slot[i * 3])
      rear = Math.max(rear, this.slot[i * 3])
      taken++
    }
    s.members = taken
    if (taken === 0) {
      // Nothing left in the pool: give the slot straight back
      s.active = false
      return false
    }

    // Pace the crossing against the cloud that actually formed: a handful of
    // fish never spans the full slot range, and timing it as if they did would
    // leave the frame empty between schools.
    s.frontReach = front
    s.rearReach = rear
    s.speed = this.visibleSpan(s) / s.crossSeconds
    s.t = (spawnX - s.x) / s.speed
    return true
  }

  /** Place a pooled fish into a school's cloud, off-screen right. */
  private recruit(i: number, slot: number, s: School): void {
    this.schoolOf[i] = slot
    this.subGroup[i] = Math.random() < 0.5 ? 0 : 1
    this.randomizeSlot(i, s.radius)
    this.scales[i] = this.resolveScale(i, s)

    const b = this.boids[i]
    b.position.set(
      s.target.x + this.slot[i * 3],
      THREE.MathUtils.clamp(
        s.target.y + this.slot[i * 3 + 1],
        this.bandMin + 0.4,
        this.bandMax - 0.4,
      ),
      THREE.MathUtils.clamp(
        s.target.z + this.slot[i * 3 + 2],
        schoolDepth.back + 2.5,
        schoolDepth.front - 2.5,
      ),
    )
    b.velocity.set(-s.speed * flock.cruiseRel * this.speedMul[i], 0, 0)
    b.acceleration.set(0, 0, 0)
    this.heading[i * 3] = -1
    this.heading[i * 3 + 1] = 0
    this.heading[i * 3 + 2] = 0
    this.yaw[i] = Math.atan2(-1, 0)
    this.roll[i] = 0
    this.fade[i] = 0
    this.fadeArr[i] = 0
    this.fadePhase[i] = PHASE_IN
    this.spawnDelay[i] = Math.random() * fishVisual.loadStagger * 0.6
    this.writeInstance(i, b)

    if (this.lifecycle) {
      this.lifecycle('spawn', i, slot, b.position.x, b.position.y, b.position.z, this.halfWidthAt(b.position.z))
    }
  }

  /** Return a fish to the pool once it is invisible and past the left edge. */
  private release(i: number): void {
    const id = this.schoolOf[i]
    if (id !== NO_SCHOOL) {
      const b = this.boids[i]
      if (this.lifecycle) {
        this.lifecycle('despawn', i, id, b.position.x, b.position.y, b.position.z, this.halfWidthAt(b.position.z))
      }
      const s = this.schools[id]
      s.members--
      if (s.members <= 0) {
        s.active = false
        s.members = 0
        s.forceEnd = false
      }
    }
    this.park(i)
  }

  private park(i: number): void {
    const b = this.boids[i]
    this.schoolOf[i] = NO_SCHOOL
    this.fade[i] = 0
    this.fadeArr[i] = 0
    this.fadePhase[i] = PHASE_HOLD
    this.spawnDelay[i] = 0
    b.position.set(PARK_X, (this.bandMin + this.bandMax) * 0.5, 0)
    b.velocity.set(-1, 0, 0)
    b.acceleration.set(0, 0, 0)
    this.heading[i * 3] = -1
    this.heading[i * 3 + 1] = 0
    this.heading[i * 3 + 2] = 0
    this.yaw[i] = Math.atan2(-1, 0)
    this.roll[i] = 0
    this.writeInstance(i, b)
  }

  /**
   * Advances the spawn / despawn ramp. Returns true while the fish is still
   * waiting out its stagger delay (held invisible, no simulation).
   */
  private advanceFade(i: number, dt: number): boolean {
    if (this.spawnDelay[i] > 0) {
      this.spawnDelay[i] -= dt
      this.fade[i] = 0
      this.fadeArr[i] = 0
      return true
    }

    const s = this.schools[this.schoolOf[i]]
    const p = this.boids[i].position
    const halfW = this.halfWidthAt(p.z)
    const leaving = p.x < -halfW

    switch (this.fadePhase[i]) {
      case PHASE_IN: {
        this.fade[i] += this.fadeInRate[i] * dt
        if (leaving || s.forceEnd) {
          this.fadePhase[i] = PHASE_OUT
        } else if (this.fade[i] >= 1) {
          this.fade[i] = 1
          this.fadePhase[i] = PHASE_HOLD
        }
        break
      }
      case PHASE_HOLD: {
        if (leaving || s.forceEnd) this.fadePhase[i] = PHASE_OUT
        break
      }
      case PHASE_RETIRE: {
        this.fade[i] = Math.max(this.fade[i] - this.fadeOutRate[i] * dt, 0)
        if (this.fade[i] <= 0) {
          this.release(i)
          return true
        }
        break
      }
      default: {
        this.fade[i] -= this.fadeOutRate[i] * dt
        if (this.fade[i] <= 0) {
          this.fade[i] = 0
          // Only recycled once fully past the left edge — never on-screen
          if (s.forceEnd || p.x < -halfW - schoolPath.exitMargin) {
            this.release(i)
            return true
          }
        }
        break
      }
    }

    const f = THREE.MathUtils.clamp(this.fade[i], 0, 1)
    this.fadeArr[i] = f * f * (3 - 2 * f)
    return false
  }

  /** Tail beat integrated from the current speed — never jumps phase. */
  private advanceSwim(i: number, dt: number, speedScale: number): void {
    const s = this.schools[this.schoolOf[i]]
    const cruise = s.speed * speedScale * flock.cruiseRel * this.speedMul[i]
    const ratio = THREE.MathUtils.clamp(this.boids[i].velocity.length() / Math.max(cruise, 0.001), 0.25, 1.8)
    const hz = fishVisual.tailBeatHz * (0.55 + 0.55 * ratio) * this.species[s.species].beatScale
    this.swimPhaseArr[i] = (this.swimPhaseArr[i] + hz * Math.PI * 2 * dt) % (Math.PI * 2)
    this.swimAmpArr[i] += (ratio - this.swimAmpArr[i]) * (1 - Math.exp(-dt * 3))
  }

  private steerFish(i: number, dt: number, speedScale: number): void {
    const b = this.boids[i]
    const s = this.schools[this.schoolOf[i]]
    const travel = s.speed * speedScale
    const cruise = travel * flock.cruiseRel * this.speedMul[i]
    // Every desired velocity is expressed around the school's travel, so the
    // boids forces shape the group without ever braking the migration.
    this._travel.set(-travel, 0, 0)
    const acc = b.acceleration.set(0, 0, 0)

    this.applyFlocking(i, acc, cruise)
    this.applySchoolTarget(i, acc, cruise)
    this.applyBounds(b, acc, cruise)
    this.applyAttractor(b, acc)

    // Smooth, slowly varying jitter (no per-frame randomness → no twitching)
    const w = i * 3
    const t = this.wanderClock
    const jitter = flock.wanderStrength * speedScale
    acc.x += Math.sin(t * 0.47 + this.wanderPhase[w]) * jitter
    acc.y += Math.sin(t * 0.31 + this.wanderPhase[w + 1]) * jitter * 0.6
    acc.z += Math.sin(t * 0.23 + this.wanderPhase[w + 2]) * jitter

    acc.clampLength(0, flock.maxForce * 1.8)

    this._newVel.copy(b.velocity).addScaledVector(acc, dt)
    const speed = this._newVel.length()
    if (speed < 1e-4) {
      this._newVel.copy(b.velocity)
    } else {
      this.limitTurnRate(b.velocity, this._newVel, speed, flock.maxTurnRate * speedScale * dt)
    }

    const maxSpeed = travel * flock.maxSpeedRel * this.speedMul[i]
    const minSpeed = travel * flock.minSpeedRel * this.speedMul[i]
    const len = this._newVel.length()
    if (len > maxSpeed) this._newVel.setLength(maxSpeed)
    else if (len < minSpeed) this._newVel.setLength(minSpeed)
    this.limitPitch(i, this._newVel)
    this.limitTravelYaw(this._newVel, this.species[s.species].maxYaw)
    b.velocity.copy(this._newVel)
  }

  /** Keep the swim pitch shallow so fish glide rather than climb vertically. */
  private limitPitch(i: number, vel: THREE.Vector3): void {
    const speed = vel.length()
    if (speed < 1e-5) return
    let hx = vel.x
    let hz = vel.z
    let hl = Math.hypot(hx, hz)
    const degenerate = hl < 1e-3 * speed
    if (degenerate) {
      // Rebuild the horizontal part from the last good heading
      hx = this.heading[i * 3]
      hz = this.heading[i * 3 + 2]
      hl = Math.hypot(hx, hz)
      if (hl < 1e-4) {
        hx = -1
        hz = 0
        hl = 1
      }
    }
    const pitch = degenerate ? Math.sign(vel.y) * Math.PI * 0.5 : Math.atan2(vel.y, hl)
    if (!degenerate && Math.abs(pitch) <= SWIM_MAX_PITCH) return
    const clamped = THREE.MathUtils.clamp(pitch, -SWIM_MAX_PITCH, SWIM_MAX_PITCH)
    const cp = (Math.cos(clamped) * speed) / hl
    vel.set(hx * cp, Math.sin(clamped) * speed, hz * cp)
  }

  /**
   * Hard guarantee for the migration: the horizontal heading never leaves a
   * ±maxYaw cone around -X, so no fish ever turns back into the frame. Flat
   * species pass a tighter cone so they are always seen broadside.
   */
  private limitTravelYaw(vel: THREE.Vector3, maxYaw: number): void {
    const hl = Math.hypot(vel.x, vel.z)
    if (hl < 1e-5) {
      vel.set(-Math.max(Math.abs(vel.y), 1e-3), vel.y, 0)
      return
    }
    // Angle away from the -X travel axis, positive toward +Z
    const yaw = Math.atan2(vel.z, -vel.x)
    const clamped = THREE.MathUtils.clamp(yaw, -maxYaw, maxYaw)
    if (clamped === yaw) return
    vel.x = -Math.cos(clamped) * hl
    vel.z = Math.sin(clamped) * hl
  }

  /** Rotate `next` no more than `maxAngle` away from `current`'s direction. */
  private limitTurnRate(
    current: THREE.Vector3,
    next: THREE.Vector3,
    nextLength: number,
    maxAngle: number,
  ): void {
    const curLen = current.length()
    if (curLen < 1e-4 || maxAngle <= 0) return
    this._dirA.copy(current).multiplyScalar(1 / curLen)
    this._dirB.copy(next).multiplyScalar(1 / nextLength)
    const dot = THREE.MathUtils.clamp(this._dirA.dot(this._dirB), -1, 1)
    const angle = Math.acos(dot)
    if (angle <= maxAngle || angle < 1e-5) return
    this._dirA.lerp(this._dirB, maxAngle / angle).normalize()
    next.copy(this._dirA).multiplyScalar(nextLength)
  }

  /**
   * Build the instance matrix from velocity: head along the (pitch-clamped)
   * heading, dorsal derived from world up, plus a gentle bank into turns.
   * The fade ramp also trims the scale so spawns never pop in at full size.
   */
  private writeInstance(i: number, b: Boid, dt = 0): void {
    const h = i * 3
    this._fallback.set(this.heading[h], this.heading[h + 1], this.heading[h + 2])
    const heading = resolveFishHeading(b.velocity, this._fallback, this._heading)
    this.heading[h] = heading.x
    this.heading[h + 1] = heading.y
    this.heading[h + 2] = heading.z

    const yaw = Math.atan2(heading.x, heading.z)
    const yawRate = dt > 1e-5 ? wrapAngle(yaw - this.yaw[i]) / dt : 0
    this.yaw[i] = yaw
    const targetRoll = THREE.MathUtils.clamp(
      -yawRate * FISH_BANK_GAIN,
      -FISH_MAX_BANK,
      FISH_MAX_BANK,
    )
    const blend = dt > 0 ? 1 - Math.exp(-dt * FISH_BANK_DAMPING) : 1
    this.roll[i] += (targetRoll - this.roll[i]) * blend

    const basis = fishBasisFromHeading(heading, this.roll[i], this.basis)
    const ramp = fishVisual.fadeScale + (1 - fishVisual.fadeScale) * this.fadeArr[i]
    const s = this.scales[i] * ramp
    const mine = this.speciesOf(i)
    for (let k = 0; k < this.species.length; k++) {
      this._matrix.makeBasis(basis.x, basis.y, basis.z)
      this._matrix.scale(this._scale.setScalar(k === mine ? s : s * HIDDEN_SCALE))
      this._matrix.setPosition(b.position)
      this.species[k].mesh.setMatrixAt(i, this._matrix)
    }
  }

  /** Species of a fish — its school's, or the default one while it is parked. */
  private speciesOf(i: number): number {
    const id = this.schoolOf[i]
    return id === NO_SCHOOL ? 0 : this.schools[id].species
  }

  private applyAttractor(b: Boid, acc: THREE.Vector3): void {
    if (!this.attractor || this.reducedMotion) return
    const d = b.position.distanceTo(this.attractor)
    if (d > this.attractRadius || d < 0.001) return
    this.desired.subVectors(this.attractor, b.position).divideScalar(d)
    const strength = (1 - d / this.attractRadius) * (this.attractRepel ? -2.2 : -0.8)
    acc.addScaledVector(this.desired, strength)
  }

  /** Seek the fish's slot in its school (offset by the current split). */
  private applySchoolTarget(i: number, acc: THREE.Vector3, cruise: number): void {
    const s = this.schools[this.schoolOf[i]]
    const sign = this.subGroup[i] === 0 ? -1 : 1
    this._target
      .copy(s.target)
      .addScaledVector(s.splitDir, sign * s.split * schoolPath.splitDistance * 0.5)
    this._target.x += this.slot[i * 3]
    this._target.y += this.slot[i * 3 + 1]
    this._target.z += this.slot[i * 3 + 2]
    // The slot a fish steers for always sits inside the band and the depth
    // slab, so the group never has a reason to dive into the reef.
    this._target.y = THREE.MathUtils.clamp(this._target.y, this.bandMin + 0.4, this.bandMax - 0.4)
    this._target.z = THREE.MathUtils.clamp(
      this._target.z,
      schoolDepth.back + 2.5,
      schoolDepth.front - 2.5,
    )

    // Travel feed-forward plus an arrive correction: a fish sitting in its slot
    // simply matches the school's velocity instead of hunting around it.
    this._desiredVel.copy(this._travel)
    this.desired.subVectors(this._target, this.boids[i].position)
    const d = this.desired.length()
    if (d > 1e-4) {
      const correction = cruise * 0.8 * THREE.MathUtils.clamp(d / 3, 0, 1)
      this._desiredVel.addScaledVector(this.desired, correction / d)
    }
    this.addSteer(acc, this._desiredVel, this.boids[i].velocity, flock.targetWeight)
  }

  private addSteer(
    acc: THREE.Vector3,
    desiredVel: THREE.Vector3,
    velocity: THREE.Vector3,
    weight: number,
  ): void {
    this.steer.subVectors(desiredVel, velocity).clampLength(0, flock.maxForce)
    acc.addScaledVector(this.steer, weight)
  }

  private applyFlocking(index: number, acc: THREE.Vector3, cruise: number): void {
    const self = this.boids[index]
    const myShoal = this.schoolOf[index]
    const school = this.schools[myShoal]
    const splitActive = school.split > 0.35
    const mySub = this.subGroup[index]

    const align = this._align.set(0, 0, 0)
    const cohesion = this._cohesion.set(0, 0, 0)
    const separation = this._separation.set(0, 0, 0)
    let neighbors = 0
    let sepCount = 0

    const neighborR2 = flock.neighborRadius * flock.neighborRadius
    const sepR2 = flock.separationRadius * flock.separationRadius

    for (let j = 0; j < this.activeCount; j++) {
      if (j === index || this.schoolOf[j] === NO_SCHOOL) continue
      const other = this.boids[j]
      const dx = other.position.x - self.position.x
      const dy = other.position.y - self.position.y
      const dz = other.position.z - self.position.z
      const d2 = dx * dx + dy * dy + dz * dz
      if (d2 > neighborR2 || d2 < 1e-8) continue

      // Separation keeps fish of every school from interpenetrating
      if (d2 < sepR2) {
        const d = Math.sqrt(d2)
        separation.x -= dx / (d * d)
        separation.y -= dy / (d * d)
        separation.z -= dz / (d * d)
        sepCount++
      }

      // Alignment / cohesion only within the same school (and sub-group while
      // a split is in progress), so groups stay distinct instead of blending.
      if (this.schoolOf[j] !== myShoal) continue
      if (splitActive && this.subGroup[j] !== mySub) continue
      if (this.fadeArr[j] < 0.2) continue

      align.add(other.velocity)
      cohesion.x += dx
      cohesion.y += dy
      cohesion.z += dz
      neighbors++
    }

    if (neighbors > 0) {
      align.divideScalar(neighbors)
      this.addSteer(acc, align, self.velocity, flock.alignmentWeight)

      cohesion.divideScalar(neighbors)
      const cd = cohesion.length()
      if (cd > 1e-4) {
        this._desiredVel
          .copy(this._travel)
          .addScaledVector(cohesion, (cruise * 0.45 * THREE.MathUtils.clamp(cd / 2.5, 0.2, 1)) / cd)
        this.addSteer(acc, this._desiredVel, self.velocity, flock.cohesionWeight)
      }
    }

    if (sepCount > 0) {
      const sl = separation.length()
      if (sl > 1e-4) {
        this._desiredVel.copy(this._travel).addScaledVector(separation, (cruise * 0.7) / sl)
        this.addSteer(acc, this._desiredVel, self.velocity, flock.separationWeight)
      }
    }
  }

  /**
   * Keep the school inside the mid-view swim band (clear of the reef band at
   * the bottom) and inside the depth slab that sits in front of the reef rows.
   */
  private applyBounds(b: Boid, acc: THREE.Vector3, cruise: number): void {
    const zBack = schoolDepth.back + 2
    const zFront = schoolDepth.front - 2
    const outY =
      b.position.y < this.bandMin
        ? this.bandMin - b.position.y
        : b.position.y > this.bandMax
          ? this.bandMax - b.position.y
          : 0
    const outZ =
      b.position.z < zBack
        ? zBack - b.position.z
        : b.position.z > zFront
          ? zFront - b.position.z
          : 0

    if (outY !== 0 || outZ !== 0) {
      // Steer back as a velocity goal, not a raw shove, so the recovery is
      // speed-limited and turn-limited like every other force.
      const glide = cruise * 0.6
      this._desiredVel.copy(b.velocity)
      this._desiredVel.y = THREE.MathUtils.clamp(outY / 2, -1, 1) * glide
      this._desiredVel.z += THREE.MathUtils.clamp(outZ / 2, -1, 1) * glide
      this.addSteer(acc, this._desiredVel, b.velocity, flock.boundsWeight)
    }

    // Hard stops: the reef rows sit behind schoolDepth.back, and nothing may
    // wander out of the swim band — only the left edge ever ends a crossing.
    b.position.z = THREE.MathUtils.clamp(b.position.z, schoolDepth.back, schoolDepth.front)
    b.position.y = THREE.MathUtils.clamp(b.position.y, this.bandMin - 2, this.bandMax + 2)
  }

  dispose(): void {
    this.disposed = true
    for (const slot of this.species) {
      slot.mesh.geometry.dispose()
      disposeMaterial(slot.material)
      this.group.remove(slot.mesh)
    }
    this.species.length = 0
  }
}

function makeInstancedAttr(array: Float32Array): THREE.InstancedBufferAttribute {
  const attr = new THREE.InstancedBufferAttribute(array, 1)
  attr.setUsage(THREE.DynamicDrawUsage)
  return attr
}

function createIdleSchool(): School {
  return {
    active: false,
    species: 0,
    members: 0,
    target: new THREE.Vector3(),
    x: 0,
    bandFrac: 0.5,
    depth: 0,
    speed: 1,
    radius: flock.slotRadius,
    frontReach: 0,
    rearReach: 0,
    baseScale: fishVisual.scaleMin,
    crossSeconds: schoolPath.crossSecondsFar,
    t: 0,
    driftAmp: 0,
    driftFreq: 0.08,
    driftPhase: 0,
    climbRate: 0,
    zFreq: 0.06,
    zPhase: 0,
    splitDir: new THREE.Vector3(0, 0, 1),
    split: 0,
    splitGoal: 0,
    splitAt: Infinity,
    mergeAt: Infinity,
    forceEnd: false,
  }
}

function disposeMaterial(mat: THREE.Material): void {
  if (mat instanceof THREE.MeshStandardMaterial) {
    const textures = new Set(
      [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.aoMap].filter(
        (t): t is THREE.Texture => t != null,
      ),
    )
    for (const t of textures) t.dispose()
  }
  mat.dispose()
}

export function resolveFishCount(isMobile: boolean, reducedMotion: boolean): number {
  if (reducedMotion) return fishCounts.reducedMotion
  if (isMobile) return fishCounts.mobile
  return fishCounts.desktop
}
