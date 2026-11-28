import * as THREE from 'three'
import { aquariumBounds, palette } from './config'

const causticVertex = /* glsl */ `
  varying vec2 vUv;
  varying float vDepth;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`

const causticFragment = /* glsl */ `
  varying vec2 vUv;
  varying float vDepth;
  uniform float uTime;
  uniform vec3 uColor;
  uniform vec3 uFogColor;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
  }

  void main() {
    vec2 uv = vUv * 6.0;
    float t = uTime * 0.15;
    float n =
      noise(uv + vec2(t, -t * 0.7)) *
      noise(uv * 1.7 + vec2(-t * 0.5, t * 0.9));
    float caustic = smoothstep(0.28, 0.55, n);
    float fade = smoothstep(0.0, 0.15, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
    float alpha = caustic * 0.18 * fade;
    float fog = smoothstep(10.0, 30.0, vDepth);
    vec3 col = mix(uColor, uFogColor, fog * 0.6);
    gl_FragColor = vec4(col, alpha);
  }
`

const rayVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const rayFragment = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform vec3 uColor;

  void main() {
    float shaft = pow(1.0 - abs(vUv.x - 0.5) * 2.0, 2.2);
    float fall = pow(1.0 - vUv.y, 1.4);
    float shimmer = 0.85 + 0.15 * sin(uTime * 0.7 + vUv.y * 8.0 + vUv.x * 3.0);
    float alpha = shaft * fall * 0.12 * shimmer;
    gl_FragColor = vec4(uColor, alpha);
  }
`

export class UnderwaterEnvironment {
  readonly group = new THREE.Group()
  private readonly causticMat: THREE.ShaderMaterial
  private readonly rayMats: THREE.ShaderMaterial[] = []
  private readonly effectMeshes: THREE.Object3D[] = []
  private readonly particles: THREE.Points
  private readonly particleVel: Float32Array
  private readonly particleGeo: THREE.BufferGeometry
  private lowPower = false
  private particleStep = 1

  constructor(reducedMotion: boolean) {
    // Soft atmospheric haze only — opaque backdrop removed so the fixed
    // CSS seafloor.webp shows through the transparent WebGL canvas.
    const hazeGeo = new THREE.SphereGeometry(55, 24, 16)
    const hazeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uDeep: { value: new THREE.Color(palette.waterDeep) },
        uMid: { value: new THREE.Color(palette.fog) },
        uShallow: { value: new THREE.Color(palette.waterShallow) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vPos;
        uniform vec3 uDeep;
        uniform vec3 uMid;
        uniform vec3 uShallow;
        void main() {
          float h = normalize(vPos).y * 0.5 + 0.5;
          vec3 col = mix(uDeep, uMid, smoothstep(0.0, 0.5, h));
          col = mix(col, uShallow, smoothstep(0.6, 1.0, h));
          // Keep mostly transparent so the photo backdrop reads; tint edges/top
          float a = mix(0.22, 0.08, smoothstep(0.15, 0.85, h));
          gl_FragColor = vec4(col, a);
        }
      `,
    })
    this.group.add(new THREE.Mesh(hazeGeo, hazeMat))

    // Caustic floor plane
    this.causticMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(palette.caustic) },
        uFogColor: { value: new THREE.Color(palette.fog) },
      },
      vertexShader: causticVertex,
      fragmentShader: causticFragment,
    })
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(aquariumBounds.x * 3, aquariumBounds.z * 3, 1, 1),
      this.causticMat,
    )
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -aquariumBounds.y * 0.85
    this.group.add(floor)
    this.effectMeshes.push(floor)

    // Surface shimmer plane
    const surface = new THREE.Mesh(
      new THREE.PlaneGeometry(aquariumBounds.x * 3, aquariumBounds.z * 3),
      this.causticMat.clone(),
    )
    surface.rotation.x = Math.PI / 2
    surface.position.y = aquariumBounds.y * 0.95
    this.group.add(surface)
    this.rayMats.push(surface.material as THREE.ShaderMaterial)
    this.effectMeshes.push(surface)

    // Light rays
    const rayCount = reducedMotion ? 3 : 7
    for (let i = 0; i < rayCount; i++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color(palette.ray) },
        },
        vertexShader: rayVertex,
        fragmentShader: rayFragment,
      })
      const ray = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 22), mat)
      const x = (Math.random() - 0.5) * aquariumBounds.x * 1.4
      const z = (Math.random() - 0.5) * aquariumBounds.z * 1.2
      ray.position.set(x, 2, z)
      ray.rotation.z = (Math.random() - 0.5) * 0.25
      ray.rotation.y = Math.random() * Math.PI
      this.group.add(ray)
      this.rayMats.push(mat)
      this.effectMeshes.push(ray)
    }

    // Drifting particles / plankton
    const pCount = reducedMotion ? 80 : 220
    const positions = new Float32Array(pCount * 3)
    this.particleVel = new Float32Array(pCount * 3)
    for (let i = 0; i < pCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * aquariumBounds.x * 2.2
      positions[i * 3 + 1] = (Math.random() - 0.5) * aquariumBounds.y * 2
      positions[i * 3 + 2] = (Math.random() - 0.5) * aquariumBounds.z * 2
      this.particleVel[i * 3] = (Math.random() - 0.5) * 0.15
      this.particleVel[i * 3 + 1] = 0.05 + Math.random() * 0.12
      this.particleVel[i * 3 + 2] = (Math.random() - 0.5) * 0.15
    }
    this.particleGeo = new THREE.BufferGeometry()
    this.particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    const pMat = new THREE.PointsMaterial({
      color: palette.particle,
      size: 0.06,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    })
    this.particles = new THREE.Points(this.particleGeo, pMat)
    this.group.add(this.particles)
  }

  setLowPower(enabled: boolean): void {
    this.lowPower = enabled
    this.particleStep = enabled ? 3 : 1
    this.effectMeshes.forEach((mesh, i) => {
      mesh.visible = !enabled || i < 2
    })
    const pMat = this.particles.material as THREE.PointsMaterial
    pMat.opacity = enabled ? 0.2 : 0.45
  }

  update(time: number, dt: number, depthBias: number): void {
    if (!this.lowPower) {
      this.causticMat.uniforms.uTime.value = time
    }
    for (let i = 0; i < this.rayMats.length; i++) {
      const mat = this.rayMats[i]
      if (this.effectMeshes[i + 1]?.visible && mat.uniforms.uTime) {
        mat.uniforms.uTime.value = time
      }
    }

    const pos = this.particleGeo.attributes.position as THREE.BufferAttribute
    const arr = pos.array as Float32Array
    const n = arr.length / 3
    const yShift = -depthBias * 0.4
    for (let i = 0; i < n; i += this.particleStep) {
      arr[i * 3] += this.particleVel[i * 3] * dt
      arr[i * 3 + 1] += this.particleVel[i * 3 + 1] * dt
      arr[i * 3 + 2] += this.particleVel[i * 3 + 2] * dt

      if (arr[i * 3 + 1] > aquariumBounds.y + yShift) {
        arr[i * 3 + 1] = -aquariumBounds.y + yShift
        arr[i * 3] = (Math.random() - 0.5) * aquariumBounds.x * 2.2
        arr[i * 3 + 2] = (Math.random() - 0.5) * aquariumBounds.z * 2
      }
    }
    pos.needsUpdate = true
  }

  dispose(): void {
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
        obj.geometry.dispose()
        const mat = obj.material
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
        else mat.dispose()
      }
    })
  }
}
