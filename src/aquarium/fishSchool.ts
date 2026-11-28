import * as THREE from 'three'
import { aquariumBounds, fishCounts, fishVisual, flock, palette, schoolDepth } from './config'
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

const proceduralVertexShader = /* glsl */ `
  attribute float aPhase;
  attribute vec3 instanceColorAttr;
  varying vec3 vColor;
  varying vec3 vNormal;
  varying float vDepth;
  uniform float uTime;
  uniform float uSwimAmp;

  void main() {
    vColor = instanceColorAttr * color;
    vNormal = normalize(normalMatrix * normal);

    float wave = sin(uTime * 4.2 + aPhase * 6.2831 + instanceMatrix[3].x * 0.15)
      * aPhase * aPhase * uSwimAmp;
    vec3 transformed = position;
    transformed.z += wave * 0.55;
    transformed.y += sin(uTime * 3.1 + aPhase * 4.0) * aPhase * 0.08 * uSwimAmp;

    vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(transformed, 1.0);
    vDepth = -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
  }
`

const proceduralFragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying vec3 vNormal;
  varying float vDepth;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  void main() {
    float light = 0.55 + 0.45 * max(dot(normalize(vNormal), normalize(vec3(0.2, 0.8, 0.4))), 0.0);
    vec3 col = vColor * light;
    float fogFactor = smoothstep(uFogNear, uFogFar, vDepth);
    col = mix(col, uFogColor, fogFactor);
    gl_FragColor = vec4(col, 1.0);
  }
`

type Boid = {
  position: THREE.Vector3
  velocity: THREE.Vector3
  acceleration: THREE.Vector3
}

type SwimUniforms = {
  uTime: { value: number }
  uSwimAmp: { value: number }
}

export class FishSchool {
  readonly mesh: THREE.InstancedMesh
  private readonly boids: Boid[]
  private readonly scales: number[]
  /** 0..1 factors so procedural → glTF swap keeps relative size variety. */
  private readonly scaleFactors: number[]
  private readonly speedMul: number[]
  private readonly swimPhase: Float32Array
  private readonly swimSpeed: Float32Array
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
  private material: THREE.Material
  private swimUniforms: SwimUniforms | null = null
  private readonly colorAttr: THREE.InstancedBufferAttribute
  private readonly tmp = new THREE.Vector3()
  private readonly desired = new THREE.Vector3()
  private readonly steer = new THREE.Vector3()
  private reducedMotion: boolean
  private activeCount: number
  private updateStride = 1
  private strideOffset = 0
  private attractor: THREE.Vector3 | null = null
  private attractRadius = 0
  private attractRepel = false
  private disposed = false
  private pbrMaterial: THREE.MeshStandardMaterial | null = null

  constructor(count: number, reducedMotion: boolean) {
    this.reducedMotion = reducedMotion
    this.activeCount = count

    const geometry = createFishGeometry()
    const proceduralMat = new THREE.ShaderMaterial({
      vertexShader: proceduralVertexShader,
      fragmentShader: proceduralFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uSwimAmp: { value: reducedMotion ? 0.15 : 1 },
        uFogColor: { value: new THREE.Color(palette.fog) },
        uFogNear: { value: 8 },
        uFogFar: { value: 28 },
      },
      vertexColors: true,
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
    this.boids = []
    this.scales = []
    this.scaleFactors = []
    this.speedMul = []
    this.swimPhase = new Float32Array(count)
    this.swimSpeed = new Float32Array(count)
    this.heading = new Float32Array(count * 3)
    this.roll = new Float32Array(count)
    this.yaw = new Float32Array(count)
    /** Procedural body is ~3.7 units long; scale down until the unit-length glTF loads. */
    const proceduralScaleMul = 0.32

    for (let i = 0; i < count; i++) {
      const pos = new THREE.Vector3(
        (Math.random() - 0.5) * aquariumBounds.x * 1.6,
        (Math.random() - 0.5) * aquariumBounds.y,
        THREE.MathUtils.lerp(schoolDepth.back + 1, schoolDepth.front - 1, Math.random()),
      )
      const speed = THREE.MathUtils.lerp(fishVisual.speedMin, fishVisual.speedMax, Math.random())
      this.speedMul.push(speed)
      this.swimPhase[i] = Math.random()
      this.swimSpeed[i] = speed

      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 0.6,
        (Math.random() - 0.5) * 0.2,
        (Math.random() - 0.5) * 0.6,
      )
      vel.multiplyScalar(speed)
      this.boids.push({
        position: pos,
        velocity: vel,
        acceleration: new THREE.Vector3(),
      })

      const hex = palette.fish[i % palette.fish.length]
      const c = new THREE.Color(hex)
      c.offsetHSL((Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.06)
      // Soften toward white so texture/procedural base still reads
      c.lerp(new THREE.Color(0xffffff), 1 - fishVisual.tintStrength)
      colors[i * 3] = c.r
      colors[i * 3 + 1] = c.g
      colors[i * 3 + 2] = c.b

      const factor = Math.random()
      this.scaleFactors.push(factor)
      const scale = THREE.MathUtils.lerp(fishVisual.scaleMin, fishVisual.scaleMax, factor)
      this.scales.push(scale * proceduralScaleMul)

      this.heading[i * 3] = vel.x
      this.heading[i * 3 + 1] = vel.y
      this.heading[i * 3 + 2] = vel.z
      this.yaw[i] = Math.atan2(vel.x, vel.z)
      this.writeInstance(i, this.boids[i])
    }

    this.colorAttr = new THREE.InstancedBufferAttribute(colors, 3)
    this.mesh.geometry.setAttribute('instanceColorAttr', this.colorAttr)
    this.mesh.instanceMatrix.needsUpdate = true

    void this.tryUpgradeToGltf()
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
    }
  }

  private applyGltfModel(
    geometry: THREE.BufferGeometry,
    material: THREE.MeshStandardMaterial,
  ): void {
    const oldGeo = this.mesh.geometry
    const oldMat = this.material

    const count = this.boids.length
    geometry.setAttribute(
      'aSwimPhase',
      new THREE.InstancedBufferAttribute(this.swimPhase, 1),
    )
    geometry.setAttribute(
      'aSwimSpeed',
      new THREE.InstancedBufferAttribute(this.swimSpeed, 1),
    )

    const uniforms: SwimUniforms = {
      uTime: { value: 0 },
      uSwimAmp: {
        value: this.reducedMotion ? 0.12 : fishVisual.swimAmplitude,
      },
    }

    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uniforms.uTime
      shader.uniforms.uSwimAmp = uniforms.uSwimAmp

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
attribute float aSwimPhase;
attribute float aSwimSpeed;
attribute float aPhase;
uniform float uTime;
uniform float uSwimAmp;
`,
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `#include <begin_vertex>
{
  float phase = aPhase;
  float freq = 3.6 + aSwimSpeed * 2.4;
  float wave = sin(uTime * freq + aSwimPhase * 6.2831853 + transformed.x * 1.1)
    * phase * phase * uSwimAmp;
  // Lateral body wave (model +X = head → tail toward −X)
  transformed.z += wave;
  transformed.y += sin(uTime * (freq * 0.72) + aSwimPhase * 4.0) * phase * uSwimAmp * 0.22;
}
`,
        )
        .replace(
          '#include <begin_normal>',
          /* glsl */ `#include <begin_normal>
{
  // Approximate normal tilt from the lateral wave so lighting stays lively
  float phase = aPhase;
  float freq = 3.6 + aSwimSpeed * 2.4;
  float dWave = cos(uTime * freq + aSwimPhase * 6.2831853 + position.x * 1.1)
    * phase * phase * uSwimAmp * 1.1;
  objectNormal.z += dWave * 0.35;
  objectNormal = normalize(objectNormal);
}
`,
        )
    }
    material.customProgramCacheKey = () => 'gltfFishSwim_v1'
    material.needsUpdate = true

    this.mesh.geometry = geometry
    this.mesh.material = material
    this.material = material
    this.pbrMaterial = material
    this.swimUniforms = uniforms

    // glTF is already targetLength units long — drop the procedural scale mul
    for (let i = 0; i < count; i++) {
      this.scales[i] = THREE.MathUtils.lerp(
        fishVisual.scaleMin,
        fishVisual.scaleMax,
        this.scaleFactors[i],
      )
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

    oldGeo.dispose()
    oldMat.dispose()
  }

  setActiveCount(count: number): void {
    this.activeCount = Math.max(1, Math.min(count, this.boids.length))
    this.mesh.count = this.activeCount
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
    const speedScale = this.reducedMotion ? 0.25 : 1
    this.strideOffset = (this.strideOffset + 1) % this.updateStride

    for (let i = 0; i < n; i++) {
      if (this.updateStride > 1 && i % this.updateStride !== this.strideOffset) {
        const bSkip = this.boids[i]
        bSkip.position.addScaledVector(bSkip.velocity, dt * 0.5)
        this.writeInstance(i, bSkip, dt)
        continue
      }

      const b = this.boids[i]
      b.acceleration.set(0, 0, 0)
      this.applyFlocking(i)
      this.applyBounds(b, depthBias)
      this.applyAttractor(b)
      b.acceleration.x += (Math.random() - 0.5) * flock.wanderStrength
      b.acceleration.y += (Math.random() - 0.5) * flock.wanderStrength * 0.5
      b.acceleration.z += (Math.random() - 0.5) * flock.wanderStrength

      b.velocity.addScaledVector(b.acceleration, 1)
      const maxSpeed = flock.maxSpeed * speedScale * this.speedMul[i]
      if (b.velocity.length() > maxSpeed) {
        b.velocity.setLength(maxSpeed)
      }
      b.position.addScaledVector(b.velocity, dt)
      this.writeInstance(i, b, dt)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }

  /**
   * Build the instance matrix from velocity: head along the (pitch-clamped)
   * heading, dorsal derived from world up, plus a gentle bank into turns.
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
    const s = this.scales[i]
    this._matrix.makeBasis(basis.x, basis.y, basis.z)
    this._matrix.scale(this._scale.setScalar(s))
    this._matrix.setPosition(b.position)
    this.mesh.setMatrixAt(i, this._matrix)
  }

  private applyAttractor(b: Boid): void {
    if (!this.attractor || this.reducedMotion) return
    const d = b.position.distanceTo(this.attractor)
    if (d > this.attractRadius || d < 0.001) return
    this.desired.subVectors(this.attractor, b.position).normalize()
    const strength = (1 - d / this.attractRadius) * 0.04
    if (this.attractRepel) {
      b.acceleration.addScaledVector(this.desired, -strength * 1.6)
    } else {
      b.acceleration.addScaledVector(this.desired, -strength * 0.55)
    }
  }

  private applyFlocking(index: number): void {
    const self = this.boids[index]
    const align = this.tmp.set(0, 0, 0)
    const cohesion = new THREE.Vector3()
    const separation = new THREE.Vector3()
    let neighbors = 0
    let sepCount = 0

    for (let j = 0; j < this.activeCount; j++) {
      if (j === index) continue
      const other = this.boids[j]
      const d = self.position.distanceTo(other.position)
      if (d < flock.neighborRadius && d > 0) {
        align.add(other.velocity)
        cohesion.add(other.position)
        neighbors++
        if (d < flock.separationRadius) {
          this.desired.subVectors(self.position, other.position).divideScalar(d)
          separation.add(this.desired)
          sepCount++
        }
      }
    }

    if (neighbors > 0) {
      align.divideScalar(neighbors).normalize().multiplyScalar(flock.maxSpeed)
      this.steer.subVectors(align, self.velocity).clampLength(0, flock.maxForce)
      self.acceleration.addScaledVector(this.steer, flock.alignmentWeight)

      cohesion.divideScalar(neighbors).sub(self.position)
      cohesion.normalize().multiplyScalar(flock.maxSpeed)
      this.steer.subVectors(cohesion, self.velocity).clampLength(0, flock.maxForce)
      self.acceleration.addScaledVector(this.steer, flock.cohesionWeight)
    }
    if (sepCount > 0) {
      separation.divideScalar(sepCount).normalize().multiplyScalar(flock.maxSpeed)
      this.steer.subVectors(separation, self.velocity).clampLength(0, flock.maxForce)
      self.acceleration.addScaledVector(this.steer, flock.separationWeight)
    }
  }

  private applyBounds(b: Boid, depthBias: number): void {
    const margin = 2
    const bx = aquariumBounds.x
    const by = aquariumBounds.y
    const force = 0.08
    const yOffset = -depthBias * 0.35

    if (b.position.x > bx - margin) b.acceleration.x -= force
    if (b.position.x < -bx + margin) b.acceleration.x += force
    if (b.position.y > by - margin + yOffset) b.acceleration.y -= force
    if (b.position.y < -by + margin + yOffset) b.acceleration.y += force
    if (b.position.z > schoolDepth.front - margin) b.acceleration.z -= force
    if (b.position.z < schoolDepth.back + margin) b.acceleration.z += force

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
