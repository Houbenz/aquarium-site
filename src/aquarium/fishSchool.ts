import * as THREE from 'three'
import {
  aquariumBounds,
  camera as camConfig,
  fishCounts,
  fishVisual,
  flock,
  palette,
  schoolBand,
  schoolDepth,
  schoolPath,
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
import { loadFishModel } from './fishModel'
import { createFishShaderUniforms, injectFishShader } from './fishShader'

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
 * A school steers toward one slowly moving leader target, so the whole group
 * sweeps the scene together. `split` ramps the two sub-groups apart and back.
 */
type School = {
  target: THREE.Vector3
  splitDir: THREE.Vector3
  /** Patrol coordinate along X; the sine sway is added on top. */
  x: number
  dirX: number
  speed: number
  t: number
  freqY: number
  freqZ: number
  phaseX: number
  phaseY: number
  phaseZ: number
  baseScale: number
  split: number
  splitGoal: number
  splitTimer: number
}

type SwimUniforms = {
  uTime: { value: number }
  uSwimAmp: { value: number }
}

/** Fade state machine: ramping in, fully visible, or ramping out to a respawn. */
const PHASE_IN = 0
const PHASE_HOLD = 1
const PHASE_OUT = 2
/** Ramping out of the fish budget: fades to nothing and stays there. */
const PHASE_RETIRE = 3

/**
 * Swim pitch cap in radians — tighter than FISH_MAX_PITCH, so the heading the
 * orientation code derives is never near-vertical. A near-vertical velocity has
 * an ill-conditioned yaw, which used to make single-frame heading snaps.
 */
const SWIM_MAX_PITCH = 0.42

export class FishSchool {
  readonly mesh: THREE.InstancedMesh
  private readonly boids: Boid[] = []
  private readonly schools: School[] = []
  private readonly schoolOf: Uint8Array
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
  private readonly _desiredVel = new THREE.Vector3()
  private readonly _newVel = new THREE.Vector3()
  private readonly _dirA = new THREE.Vector3()
  private readonly _dirB = new THREE.Vector3()
  private readonly desired = new THREE.Vector3()
  private readonly steer = new THREE.Vector3()
  private material: THREE.Material
  private swimUniforms: SwimUniforms | null = null
  private readonly colorAttr: THREE.InstancedBufferAttribute
  private swimPhaseAttr: THREE.InstancedBufferAttribute
  private swimAmpAttr: THREE.InstancedBufferAttribute
  private fadeAttr: THREE.InstancedBufferAttribute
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
  private pbrMaterial: THREE.MeshStandardMaterial | null = null
  /** Procedural body is ~3.7 units long; shrink it until the unit-length glTF lands. */
  private scaleMul = 0.32
  private viewHalfW = 9.4
  private viewHalfH = 5.2
  private travelX = 10.8
  private exitX = 19
  private bandMin = -1.6
  private bandMax = 4.4
  private yShift = 0
  /** Slow clock driving the per-fish jitter. */
  private wanderClock = 0
  /**
   * The school is held invisible until the glTF resolves, so the procedural
   * stand-in never shows and the geometry swap can't pop mid-fade.
   */
  private holdForModel = true
  private holdTimer = 0

  constructor(count: number, reducedMotion: boolean) {
    this.reducedMotion = reducedMotion
    this.activeCount = count
    this.pendingCount = count

    this.schoolOf = new Uint8Array(count)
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

    const schoolCount = reducedMotion ? 1 : count >= 55 ? flock.schools : 2
    for (let s = 0; s < schoolCount; s++) {
      this.schools.push(this.createSchool(s, schoolCount))
    }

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
    this.material = proceduralMat
    this.swimUniforms = {
      uTime: proceduralMat.uniforms.uTime,
      uSwimAmp: proceduralMat.uniforms.uSwimAmp,
    }

    this.mesh = new THREE.InstancedMesh(geometry, this.material, count)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.count = count
    // Drawn after the reef rows so the school always reads as the nearer layer
    this.mesh.renderOrder = 1

    const colors = new Float32Array(count * 3)

    for (let i = 0; i < count; i++) {
      const school = this.schools[i % schoolCount]
      this.schoolOf[i] = i % schoolCount
      this.subGroup[i] = Math.random() < 0.5 ? 0 : 1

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

      this.randomizeSlot(i)
      this.sizeFactor[i] = Math.random()
      this.scales[i] = this.resolveScale(i)

      const hex = palette.fish[i % palette.fish.length]
      const c = new THREE.Color(hex)
      c.offsetHSL((Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.06)
      // Soften toward white so texture/procedural base still reads
      c.lerp(new THREE.Color(0xffffff), 1 - fishVisual.tintStrength)
      colors[i * 3] = c.r
      colors[i * 3 + 1] = c.g
      colors[i * 3 + 2] = c.b

      // Page load: everyone starts invisible inside the school cloud and the
      // whole group ramps in, staggered, instead of popping into frame.
      this.placeInCloud(i, school)
      this.fade[i] = 0
      this.fadeArr[i] = 0
      this.fadePhase[i] = PHASE_IN
      this.spawnDelay[i] = Math.random() * fishVisual.loadStagger
      this.writeInstance(i, this.boids[i])
    }

    this.colorAttr = new THREE.InstancedBufferAttribute(colors, 3)
    this.mesh.geometry.setAttribute('instanceColorAttr', this.colorAttr)
    this.swimPhaseAttr = this.bindInstanced(geometry, 'aSwimPhase', this.swimPhaseArr)
    this.swimAmpAttr = this.bindInstanced(geometry, 'aSwimAmp', this.swimAmpArr)
    this.fadeAttr = this.bindInstanced(geometry, 'aFade', this.fadeArr)
    this.mesh.instanceMatrix.needsUpdate = true

    void this.tryUpgradeToGltf()
  }

  private bindInstanced(
    geometry: THREE.BufferGeometry,
    name: string,
    array: Float32Array,
  ): THREE.InstancedBufferAttribute {
    const attr = new THREE.InstancedBufferAttribute(array, 1)
    attr.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute(name, attr)
    return attr
  }

  private createSchool(index: number, total: number): School {
    const dirX = index % 2 === 0 ? 1 : -1
    const spread = total > 1 ? (index / (total - 1) - 0.5) * 1.6 : 0
    return {
      target: new THREE.Vector3(spread * 8, camConfig.baseY, (index - (total - 1) / 2) * 3),
      splitDir: new THREE.Vector3(0, 1, 0),
      x: spread * 8,
      dirX,
      speed: schoolPath.speed * THREE.MathUtils.lerp(0.85, 1.15, Math.random()),
      t: Math.random() * 40,
      freqY: THREE.MathUtils.lerp(0.11, 0.19, Math.random()),
      freqZ: THREE.MathUtils.lerp(0.07, 0.13, Math.random()),
      phaseX: Math.random() * Math.PI * 2,
      phaseY: Math.random() * Math.PI * 2,
      phaseZ: Math.random() * Math.PI * 2,
      baseScale: THREE.MathUtils.lerp(fishVisual.scaleMin, fishVisual.scaleMax, Math.random()),
      split: 0,
      splitGoal: 0,
      splitTimer: THREE.MathUtils.lerp(schoolPath.mergedHold[0], schoolPath.mergedHold[1], Math.random()),
    }
  }

  /** Size is consistent within a school: school base × a few percent of jitter. */
  private resolveScale(i: number): number {
    const school = this.schools[this.schoolOf[i]]
    const jitter = 1 + (this.sizeFactor[i] - 0.5) * fishVisual.sizeJitter
    return school.baseScale * jitter * this.scaleMul
  }

  private randomizeSlot(i: number): void {
    const r = flock.slotRadius
    this.slot[i * 3] = (Math.random() - 0.5) * r * 2.4
    this.slot[i * 3 + 1] = (Math.random() - 0.5) * r * 0.9
    this.slot[i * 3 + 2] = (Math.random() - 0.5) * r * 1.8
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

  private applyGltfModel(
    geometry: THREE.BufferGeometry,
    material: THREE.MeshStandardMaterial,
  ): void {
    const oldGeo = this.mesh.geometry
    const oldMat = this.material

    const count = this.boids.length
    this.swimPhaseAttr = this.bindInstanced(geometry, 'aSwimPhase', this.swimPhaseArr)
    this.swimAmpAttr = this.bindInstanced(geometry, 'aSwimAmp', this.swimAmpArr)
    this.fadeAttr = this.bindInstanced(geometry, 'aFade', this.fadeArr)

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

    this.mesh.geometry = geometry
    this.mesh.material = material
    this.material = material
    this.pbrMaterial = material
    this.swimUniforms = uniforms

    // glTF is already targetLength units long — drop the procedural scale mul
    this.scaleMul = 1
    for (let i = 0; i < count; i++) {
      this.scales[i] = this.resolveScale(i)
      const c = new THREE.Color(
        this.colorAttr.getX(i),
        this.colorAttr.getY(i),
        this.colorAttr.getZ(i),
      )
      this.mesh.setColorAt(i, c)
      this.writeInstance(i, this.boids[i])
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
    this.mesh.instanceMatrix.needsUpdate = true

    if (this.holdForModel) {
      // Still invisible: release the hold and let the school fade in as glTF
      this.holdForModel = false
    } else {
      // Arrived late (slow network): dissolve the stand-ins into the haze and
      // let them swim back in as the real model instead of swapping in frame.
      for (let i = 0; i < count; i++) {
        if (this.fadePhase[i] !== PHASE_IN) this.fadePhase[i] = PHASE_OUT
      }
    }

    oldGeo.dispose()
    oldMat.dispose()
  }

  /** Visible extents at the school's depth, so bands scale with the viewport. */
  setViewport(cam: THREE.PerspectiveCamera): void {
    const dist = Math.max(cam.position.z, 4)
    const halfH = Math.tan(THREE.MathUtils.degToRad(cam.fov * 0.5)) * dist
    this.viewHalfH = halfH
    this.viewHalfW = halfH * Math.max(cam.aspect, 0.4)
    this.travelX = Math.min(this.viewHalfW * schoolPath.travelMargin, aquariumBounds.x * 0.8)
    this.exitX = Math.max(
      this.travelX + 5,
      Math.min(this.viewHalfW * schoolPath.exitMargin, aquariumBounds.x * 1.2),
    )
    this.bandMin = camConfig.baseY + this.yShift + halfH * schoolBand.low
    this.bandMax = camConfig.baseY + this.yShift + halfH * schoolBand.high
  }

  setActiveCount(count: number): void {
    const next = Math.max(1, Math.min(count, this.boids.length))
    if (next === this.pendingCount) return
    const prevPending = this.pendingCount
    this.pendingCount = next

    if (next < prevPending) {
      // Retire the surplus through the fade; mesh.count shrinks in update()
      // once they are invisible, so instances never blink out.
      for (let i = next; i < this.activeCount; i++) this.fadePhase[i] = PHASE_RETIRE
      return
    }

    // Growing again: revive whatever was still retiring, then bring in the rest
    for (let i = prevPending; i < Math.min(next, this.activeCount); i++) {
      if (this.fadePhase[i] !== PHASE_RETIRE) continue
      if (this.fade[i] > 0.05) this.fadePhase[i] = PHASE_IN
      else this.respawn(i)
    }
    for (let i = this.activeCount; i < next; i++) {
      this.respawn(i)
      this.spawnDelay[i] = Math.random() * fishVisual.loadStagger * 0.5
    }
    if (next > this.activeCount) {
      this.activeCount = next
      this.mesh.count = next
    }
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
    if (this.swimUniforms) {
      this.swimUniforms.uTime.value = time
    }
    const n = this.activeCount
    const speedScale = this.reducedMotion ? 0.45 : 1
    if (this.holdForModel) {
      this.holdTimer += dt
      // Don't stall forever if the model is slow or missing
      if (this.holdTimer > 1.5) this.holdForModel = false
    }
    this.wanderClock = (this.wanderClock + dt) % 10000
    this.yShift = -depthBias
    this.bandMin = camConfig.baseY + this.yShift + this.viewHalfH * schoolBand.low
    this.bandMax = camConfig.baseY + this.yShift + this.viewHalfH * schoolBand.high

    this.updateSchools(dt, speedScale)
    this.strideOffset = (this.strideOffset + 1) % this.updateStride

    for (let i = 0; i < n; i++) {
      const b = this.boids[i]
      if (this.advanceFade(i, dt)) {
        this.writeInstance(i, b)
        continue
      }
      const skip = this.updateStride > 1 && i % this.updateStride !== this.strideOffset
      if (!skip) this.steerFish(i, dt, speedScale)
      b.position.addScaledVector(b.velocity, dt)
      this.advanceSwim(i, dt, speedScale)
      this.writeInstance(i, b, dt)
    }

    this.mesh.instanceMatrix.needsUpdate = true
    this.swimPhaseAttr.needsUpdate = true
    this.swimAmpAttr.needsUpdate = true
    this.fadeAttr.needsUpdate = true

    this.commitRetirements()
  }

  /** Drop the instance count only once the retiring fish have faded to nothing. */
  private commitRetirements(): void {
    if (this.pendingCount >= this.activeCount) return
    for (let i = this.pendingCount; i < this.activeCount; i++) {
      if (this.fade[i] > 0) return
    }
    this.activeCount = this.pendingCount
    this.mesh.count = this.activeCount
  }

  /** Move each leader along its smooth path and schedule splits / merges. */
  private updateSchools(dt: number, speedScale: number): void {
    const zMid = (schoolDepth.front + schoolDepth.back) * 0.5
    const zHalf = (schoolDepth.front - schoolDepth.back) * 0.5 - 2.5
    const bandMid = (this.bandMin + this.bandMax) * 0.5
    const bandHalf = (this.bandMax - this.bandMin) * 0.5

    for (const s of this.schools) {
      s.t += dt
      s.x += s.dirX * s.speed * speedScale * dt

      if (s.dirX > 0 ? s.x > this.travelX : s.x < -this.travelX) {
        if (Math.random() < schoolPath.wrapChance) {
          // Cross-screen loop: the school dissolves into the haze and swims
          // back in from the opposite edge, same direction of travel.
          s.x = -s.dirX * this.travelX
          this.recycleSchool(s)
        } else {
          // Graceful group U-turn, just outside the frame
          s.dirX *= -1
        }
      }

      s.target.set(
        s.x + Math.sin(s.t * 0.23 + s.phaseX) * 1.6,
        bandMid + Math.sin(s.t * s.freqY * Math.PI * 2 + s.phaseY) * bandHalf * schoolPath.yAmplitude,
        zMid + Math.sin(s.t * s.freqZ * Math.PI * 2 + s.phaseZ) * zHalf * schoolPath.zAmplitude,
      )

      s.splitTimer -= dt
      if (s.splitTimer <= 0) {
        const splitting = s.splitGoal < 0.5
        s.splitGoal = splitting ? 1 : 0
        const range = splitting ? schoolPath.splitHold : schoolPath.mergedHold
        s.splitTimer = THREE.MathUtils.lerp(range[0], range[1], Math.random())
        if (splitting) {
          // Mostly sideways / in depth: the swim band is too shallow for the
          // sub-groups to separate vertically without leaving it.
          s.splitDir
            .set(
              (Math.random() - 0.5) * 1.6,
              (Math.random() - 0.5) * 0.45,
              (Math.random() < 0.5 ? -1 : 1) * THREE.MathUtils.lerp(0.5, 1, Math.random()),
            )
            .normalize()
        }
      }
      // ~3 s ramp so the split and the merge both read as a slow drift
      s.split += (s.splitGoal - s.split) * (1 - Math.exp(-dt * 0.42))
    }
  }

  private recycleSchool(s: School): void {
    const id = this.schools.indexOf(s)
    for (let i = 0; i < this.activeCount; i++) {
      if (this.schoolOf[i] !== id) continue
      if (this.fadePhase[i] !== PHASE_OUT) this.fadePhase[i] = PHASE_OUT
    }
  }

  /**
   * Advances the spawn / despawn ramp. Returns true while the fish is still
   * waiting out its stagger delay (held invisible, no simulation).
   */
  private advanceFade(i: number, dt: number): boolean {
    if (this.holdForModel) {
      this.fade[i] = 0
      this.fadeArr[i] = 0
      return true
    }
    if (this.spawnDelay[i] > 0) {
      this.spawnDelay[i] -= dt
      this.fade[i] = 0
      this.fadeArr[i] = 0
      return true
    }

    switch (this.fadePhase[i]) {
      case PHASE_IN: {
        this.fade[i] += this.fadeInRate[i] * dt
        if (this.fade[i] >= 1) {
          this.fade[i] = 1
          this.fadePhase[i] = PHASE_HOLD
        }
        break
      }
      case PHASE_HOLD: {
        if (this.isOutside(i)) this.fadePhase[i] = PHASE_OUT
        break
      }
      case PHASE_RETIRE: {
        this.fade[i] = Math.max(this.fade[i] - this.fadeOutRate[i] * dt, 0)
        break
      }
      default: {
        this.fade[i] -= this.fadeOutRate[i] * dt
        if (this.fade[i] <= 0) {
          this.respawn(i)
        }
        break
      }
    }

    const f = THREE.MathUtils.clamp(this.fade[i], 0, 1)
    this.fadeArr[i] = f * f * (3 - 2 * f)
    return false
  }

  private isOutside(i: number): boolean {
    const p = this.boids[i].position
    return (
      Math.abs(p.x) > this.exitX ||
      p.y < this.bandMin - 4.5 ||
      p.y > this.bandMax + 4.5
    )
  }

  /** Re-enter from the trailing screen edge or out of the depth haze. */
  private respawn(i: number): void {
    const s = this.schools[this.schoolOf[i]]
    const b = this.boids[i]
    this.randomizeSlot(i)

    // Entry X always sits outside the frame but inside the recycle envelope,
    // so a fresh fish never immediately qualifies as "gone" again.
    const maxEntry = Math.max(this.exitX - 1.5, this.viewHalfW + 0.5)
    if (Math.random() < 0.6) {
      b.position.set(
        -s.dirX * Math.min(this.viewHalfW + 2 + Math.random() * 4, maxEntry),
        THREE.MathUtils.lerp(this.bandMin + 0.6, this.bandMax - 0.6, Math.random()),
        THREE.MathUtils.lerp(schoolDepth.back + 2, schoolDepth.front - 2, Math.random()),
      )
    } else {
      // Out of the depth haze, trailing the group
      b.position.set(
        THREE.MathUtils.clamp(s.target.x - s.dirX * (1.5 + Math.random() * 6), -maxEntry, maxEntry),
        THREE.MathUtils.lerp(this.bandMin + 0.6, this.bandMax - 0.6, Math.random()),
        schoolDepth.back + Math.random() * 1.6,
      )
    }

    b.velocity.set(s.dirX * flock.cruiseSpeed * this.speedMul[i], 0, 0)
    b.acceleration.set(0, 0, 0)
    this.heading[i * 3] = b.velocity.x
    this.heading[i * 3 + 1] = 0
    this.heading[i * 3 + 2] = 0
    this.yaw[i] = Math.atan2(b.velocity.x, b.velocity.z)
    this.roll[i] = 0
    this.fade[i] = 0
    this.fadeArr[i] = 0
    this.fadePhase[i] = PHASE_IN
  }

  private placeInCloud(i: number, s: School): void {
    const b = this.boids[i]
    b.position.set(
      s.target.x + this.slot[i * 3] * 1.4,
      THREE.MathUtils.clamp(s.target.y + this.slot[i * 3 + 1] * 1.4, this.bandMin + 0.5, this.bandMax - 0.5),
      THREE.MathUtils.clamp(s.target.z + this.slot[i * 3 + 2] * 1.4, schoolDepth.back + 1, schoolDepth.front - 1),
    )
    b.velocity.set(s.dirX * flock.cruiseSpeed * this.speedMul[i], 0, 0)
    this.heading[i * 3] = b.velocity.x
    this.heading[i * 3 + 1] = 0
    this.heading[i * 3 + 2] = 0
    this.yaw[i] = Math.atan2(b.velocity.x, b.velocity.z)
  }

  /** Tail beat integrated from the current speed — never jumps phase. */
  private advanceSwim(i: number, dt: number, speedScale: number): void {
    const cruise = flock.cruiseSpeed * speedScale * this.speedMul[i]
    const ratio = THREE.MathUtils.clamp(this.boids[i].velocity.length() / Math.max(cruise, 0.001), 0.25, 1.8)
    const hz = fishVisual.tailBeatHz * (0.55 + 0.55 * ratio)
    this.swimPhaseArr[i] = (this.swimPhaseArr[i] + hz * Math.PI * 2 * dt) % (Math.PI * 2)
    this.swimAmpArr[i] += (ratio - this.swimAmpArr[i]) * (1 - Math.exp(-dt * 3))
  }

  private steerFish(i: number, dt: number, speedScale: number): void {
    const b = this.boids[i]
    const acc = b.acceleration.set(0, 0, 0)

    this.applyFlocking(i, acc)
    this.applySchoolTarget(i, acc, speedScale)
    this.applyBounds(b, acc)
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

    const maxSpeed = flock.maxSpeed * speedScale * this.speedMul[i]
    const minSpeed = flock.cruiseSpeed * 0.5 * speedScale * this.speedMul[i]
    const len = this._newVel.length()
    if (len > maxSpeed) this._newVel.setLength(maxSpeed)
    else if (len < minSpeed) this._newVel.setLength(minSpeed)
    this.limitPitch(i, this._newVel)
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
        hx = 1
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
    this._matrix.makeBasis(basis.x, basis.y, basis.z)
    this._matrix.scale(this._scale.setScalar(s))
    this._matrix.setPosition(b.position)
    this.mesh.setMatrixAt(i, this._matrix)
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
  private applySchoolTarget(i: number, acc: THREE.Vector3, speedScale: number): void {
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

    this.desired.subVectors(this._target, this.boids[i].position)
    const d = this.desired.length()
    if (d < 1e-4) return
    // Arrive: ease off inside 3 units so fish settle into the cloud, and allow
    // a faster catch-up when a straggler is far behind the group.
    const cruise = flock.cruiseSpeed * speedScale * this.speedMul[i]
    const want = cruise * THREE.MathUtils.clamp(d / 3, 0.25, 1.6)
    this._desiredVel.copy(this.desired).multiplyScalar(want / d)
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

  private applyFlocking(index: number, acc: THREE.Vector3): void {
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
      if (j === index) continue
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
          .copy(cohesion)
          .multiplyScalar((flock.cruiseSpeed * THREE.MathUtils.clamp(cd / 2.5, 0.2, 1)) / cd)
        this.addSteer(acc, this._desiredVel, self.velocity, flock.cohesionWeight)
      }
    }

    if (sepCount > 0) {
      const sl = separation.length()
      if (sl > 1e-4) {
        this._desiredVel.copy(separation).multiplyScalar(flock.cruiseSpeed / sl)
        this.addSteer(acc, this._desiredVel, self.velocity, flock.separationWeight)
      }
    }
  }

  /**
   * Keep the school inside the mid-view swim band (clear of the reef band at
   * the bottom) and inside the depth slab that sits in front of the reef rows.
   */
  private applyBounds(b: Boid, acc: THREE.Vector3): void {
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
      const glide = flock.cruiseSpeed * 0.6
      this._desiredVel.copy(b.velocity)
      this._desiredVel.y = THREE.MathUtils.clamp(outY / 2, -1, 1) * glide
      this._desiredVel.z += THREE.MathUtils.clamp(outZ / 2, -1, 1) * glide
      this.addSteer(acc, this._desiredVel, b.velocity, flock.boundsWeight)
    }

    // Hard stop: the reef rows sit behind schoolDepth.back, so no fish may
    // overshoot past them and break the background read.
    b.position.z = THREE.MathUtils.clamp(b.position.z, schoolDepth.back, schoolDepth.front)
  }

  dispose(): void {
    this.disposed = true
    this.mesh.geometry.dispose()
    disposeMaterial(this.material)
    if (this.pbrMaterial && this.pbrMaterial !== this.material) {
      disposeMaterial(this.pbrMaterial)
    }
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
