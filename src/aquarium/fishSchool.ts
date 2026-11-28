import * as THREE from 'three'
import { aquariumBounds, fishCounts, flock, palette } from './config'
import { createFishGeometry } from './fishGeometry'

const fishVertexShader = /* glsl */ `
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
    // Slight vertical undulation on tail
    transformed.y += sin(uTime * 3.1 + aPhase * 4.0) * aPhase * 0.08 * uSwimAmp;

    vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(transformed, 1.0);
    vDepth = -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
  }
`

const fishFragmentShader = /* glsl */ `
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

export class FishSchool {
  readonly mesh: THREE.InstancedMesh
  private readonly boids: Boid[]
  private readonly dummy = new THREE.Object3D()
  private readonly material: THREE.ShaderMaterial
  private readonly colorAttr: THREE.InstancedBufferAttribute
  private readonly tmp = new THREE.Vector3()
  private readonly desired = new THREE.Vector3()
  private readonly steer = new THREE.Vector3()
  private reducedMotion: boolean

  constructor(count: number, reducedMotion: boolean) {
    this.reducedMotion = reducedMotion
    const geometry = createFishGeometry()
    this.material = new THREE.ShaderMaterial({
      vertexShader: fishVertexShader,
      fragmentShader: fishFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uSwimAmp: { value: reducedMotion ? 0.15 : 1 },
        uFogColor: { value: new THREE.Color(palette.fog) },
        uFogNear: { value: 8 },
        uFogFar: { value: 28 },
      },
      vertexColors: true,
    })

    this.mesh = new THREE.InstancedMesh(geometry, this.material, count)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false

    const colors = new Float32Array(count * 3)
    this.boids = []

    for (let i = 0; i < count; i++) {
      const pos = new THREE.Vector3(
        (Math.random() - 0.5) * aquariumBounds.x * 1.6,
        (Math.random() - 0.5) * aquariumBounds.y,
        (Math.random() - 0.5) * aquariumBounds.z * 1.4,
      )
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 0.6,
        (Math.random() - 0.5) * 0.2,
        (Math.random() - 0.5) * 0.6,
      )
      this.boids.push({
        position: pos,
        velocity: vel,
        acceleration: new THREE.Vector3(),
      })

      const hex = palette.fish[i % palette.fish.length]
      const c = new THREE.Color(hex)
      // slight variation
      c.offsetHSL((Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.06)
      colors[i * 3] = c.r
      colors[i * 3 + 1] = c.g
      colors[i * 3 + 2] = c.b

      const scale = 0.28 + Math.random() * 0.22
      this.dummy.position.copy(pos)
      this.dummy.scale.setScalar(scale)
      this.dummy.lookAt(pos.clone().add(vel))
      this.dummy.updateMatrix()
      this.mesh.setMatrixAt(i, this.dummy.matrix)
    }

    this.colorAttr = new THREE.InstancedBufferAttribute(colors, 3)
    this.mesh.geometry.setAttribute('instanceColorAttr', this.colorAttr)
    this.mesh.instanceMatrix.needsUpdate = true
  }

  update(dt: number, time: number, depthBias: number): void {
    this.material.uniforms.uTime.value = time
    const n = this.boids.length
    const speedScale = this.reducedMotion ? 0.25 : 1

    for (let i = 0; i < n; i++) {
      const b = this.boids[i]
      b.acceleration.set(0, 0, 0)
      this.applyFlocking(i)
      this.applyBounds(b, depthBias)
      // gentle wander
      b.acceleration.x += (Math.random() - 0.5) * flock.wanderStrength
      b.acceleration.y += (Math.random() - 0.5) * flock.wanderStrength * 0.5
      b.acceleration.z += (Math.random() - 0.5) * flock.wanderStrength

      b.velocity.addScaledVector(b.acceleration, 1)
      if (b.velocity.length() > flock.maxSpeed * speedScale) {
        b.velocity.setLength(flock.maxSpeed * speedScale)
      }
      b.position.addScaledVector(b.velocity, dt)

      this.dummy.position.copy(b.position)
      this.tmp.copy(b.position).add(b.velocity)
      this.dummy.lookAt(this.tmp)
      // Fish geometry faces +X; lookAt aligns -Z, so rotate
      this.dummy.rotateY(Math.PI / 2)
      this.dummy.updateMatrix()
      this.mesh.setMatrixAt(i, this.dummy.matrix)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }

  private applyFlocking(index: number): void {
    const self = this.boids[index]
    const align = this.tmp.set(0, 0, 0)
    const cohesion = new THREE.Vector3()
    const separation = new THREE.Vector3()
    let neighbors = 0
    let sepCount = 0

    for (let j = 0; j < this.boids.length; j++) {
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
    const bz = aquariumBounds.z
    const force = 0.08
    const yOffset = -depthBias * 0.35

    if (b.position.x > bx - margin) b.acceleration.x -= force
    if (b.position.x < -bx + margin) b.acceleration.x += force
    if (b.position.y > by - margin + yOffset) b.acceleration.y -= force
    if (b.position.y < -by + margin + yOffset) b.acceleration.y += force
    if (b.position.z > bz - margin) b.acceleration.z -= force
    if (b.position.z < -bz + margin) b.acceleration.z += force
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    this.material.dispose()
  }
}

export function resolveFishCount(isMobile: boolean, reducedMotion: boolean): number {
  if (reducedMotion) return fishCounts.reducedMotion
  if (isMobile) return fishCounts.mobile
  return fishCounts.desktop
}
