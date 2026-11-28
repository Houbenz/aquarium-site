import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { camera as camConfig, palette, reefVisual } from './config'

type ReefKind =
  | 'rock-outcrop'
  | 'boulder-cluster'
  | 'kelp-clump'
  | 'kelp-tall'
  | 'seagrass'
  | 'sea-fan'
  | 'staghorn-coral'
  | 'brain-coral'
  | 'anemone'
  | 'starfish'

type SwayMode = 'bend' | 'pulse' | 'none'

type Placement = {
  kind: ReefKind
  /** Normalized x across shelf (−1 … 1). */
  nx: number
  /** 0 = near, 1 = far. */
  depth: number
  scale: number
  yaw: number
  sway: SwayMode
  /** Optional local offset on top of shelf (e.g. starfish on a rock). */
  yLift?: number
}

type Layer = {
  group: THREE.Group
  /** Parallax multiplier (near > far). */
  factor: number
  baseX: number
  baseY: number
}

type SwayTarget = {
  object: THREE.Object3D
  mode: SwayMode
  phase: number
  baseRotZ: number
  baseRotX: number
  baseScaleX: number
  baseScaleZ: number
}

type PlacedDecor = {
  place: Placement
  root: THREE.Group
  model: THREE.Object3D
  shadow: THREE.Mesh | null
}

const MODEL_FILES: ReefKind[] = [
  'rock-outcrop',
  'boulder-cluster',
  'kelp-clump',
  'kelp-tall',
  'seagrass',
  'sea-fan',
  'staghorn-coral',
  'brain-coral',
  'anemone',
  'starfish',
]

const ROCK_KINDS = new Set<ReefKind>(['rock-outcrop', 'boulder-cluster'])

/** Fraction of model height to bury below the floor plane. */
const FLOOR_SINK = 0.08
/** Push the floor slightly below the viewport bottom edge. */
const FLOOR_BELOW_VIEW = 0.06

/** Sparse layout spanning the shelf — clones fill width without heavy draw cost. */
const PLACEMENTS: Placement[] = [
  // Near anchors
  { kind: 'rock-outcrop', nx: -0.82, depth: 0.08, scale: 1.35, yaw: 0.4, sway: 'none' },
  { kind: 'boulder-cluster', nx: -0.55, depth: 0.12, scale: 1.1, yaw: -0.6, sway: 'none' },
  { kind: 'kelp-tall', nx: -0.68, depth: 0.1, scale: 1.45, yaw: 0.2, sway: 'bend' },
  { kind: 'kelp-clump', nx: -0.42, depth: 0.15, scale: 1.2, yaw: 1.1, sway: 'bend' },
  { kind: 'anemone', nx: -0.5, depth: 0.11, scale: 0.85, yaw: 0.3, sway: 'pulse', yLift: 0.35 },
  { kind: 'starfish', nx: -0.58, depth: 0.1, scale: 0.55, yaw: 1.8, sway: 'none', yLift: 0.55 },
  { kind: 'staghorn-coral', nx: -0.28, depth: 0.18, scale: 1.05, yaw: -0.4, sway: 'none' },
  { kind: 'seagrass', nx: -0.18, depth: 0.14, scale: 1.15, yaw: 0.7, sway: 'bend' },

  { kind: 'boulder-cluster', nx: 0.05, depth: 0.1, scale: 1.25, yaw: 0.9, sway: 'none' },
  { kind: 'brain-coral', nx: 0.18, depth: 0.12, scale: 0.95, yaw: -1.2, sway: 'none', yLift: 0.15 },
  { kind: 'kelp-tall', nx: 0.32, depth: 0.08, scale: 1.55, yaw: -0.3, sway: 'bend' },
  { kind: 'sea-fan', nx: 0.42, depth: 0.16, scale: 1.1, yaw: 0.5, sway: 'bend' },
  { kind: 'anemone', nx: 0.12, depth: 0.09, scale: 0.75, yaw: 2.1, sway: 'pulse', yLift: 0.4 },
  { kind: 'kelp-clump', nx: 0.58, depth: 0.13, scale: 1.3, yaw: -0.8, sway: 'bend' },
  { kind: 'rock-outcrop', nx: 0.78, depth: 0.1, scale: 1.4, yaw: -0.5, sway: 'none' },
  { kind: 'seagrass', nx: 0.68, depth: 0.15, scale: 1.05, yaw: 1.4, sway: 'bend' },
  { kind: 'starfish', nx: 0.72, depth: 0.09, scale: 0.5, yaw: 0.6, sway: 'none', yLift: 0.6 },

  // Midground
  { kind: 'rock-outcrop', nx: -0.95, depth: 0.42, scale: 1.6, yaw: 1.2, sway: 'none' },
  { kind: 'kelp-tall', nx: -0.72, depth: 0.38, scale: 1.7, yaw: -0.9, sway: 'bend' },
  { kind: 'kelp-clump', nx: -0.35, depth: 0.45, scale: 1.35, yaw: 0.4, sway: 'bend' },
  { kind: 'boulder-cluster', nx: -0.08, depth: 0.4, scale: 1.4, yaw: -1.4, sway: 'none' },
  { kind: 'staghorn-coral', nx: 0.22, depth: 0.48, scale: 1.2, yaw: 0.8, sway: 'none' },
  { kind: 'sea-fan', nx: 0.48, depth: 0.44, scale: 1.25, yaw: -0.2, sway: 'bend' },
  { kind: 'kelp-tall', nx: 0.7, depth: 0.4, scale: 1.65, yaw: 1.0, sway: 'bend' },
  { kind: 'seagrass', nx: 0.9, depth: 0.46, scale: 1.2, yaw: -0.5, sway: 'bend' },
  { kind: 'brain-coral', nx: -0.5, depth: 0.5, scale: 1.05, yaw: 0.2, sway: 'none' },
  { kind: 'anemone', nx: 0.35, depth: 0.42, scale: 0.9, yaw: -1.0, sway: 'pulse', yLift: 0.25 },

  // Far / soft silhouettes
  { kind: 'boulder-cluster', nx: -0.88, depth: 0.78, scale: 1.8, yaw: 0.3, sway: 'none' },
  { kind: 'kelp-tall', nx: -0.4, depth: 0.82, scale: 1.9, yaw: -0.7, sway: 'bend' },
  { kind: 'rock-outcrop', nx: 0.15, depth: 0.75, scale: 1.7, yaw: 1.5, sway: 'none' },
  { kind: 'kelp-clump', nx: 0.55, depth: 0.85, scale: 1.5, yaw: 0.6, sway: 'bend' },
  { kind: 'sea-fan', nx: 0.88, depth: 0.8, scale: 1.35, yaw: -1.1, sway: 'bend' },
  { kind: 'staghorn-coral', nx: -0.15, depth: 0.88, scale: 1.3, yaw: 0.9, sway: 'none' },
]

function depthToZ(depth: number): number {
  // Near (toward camera) → far (into scene)
  return THREE.MathUtils.lerp(5.2, -7.5, depth)
}

function layerIndex(depth: number): number {
  if (depth < 0.28) return 0
  if (depth < 0.62) return 1
  return 2
}

let shadowTexture: THREE.CanvasTexture | null = null

function getContactShadowTexture(): THREE.CanvasTexture {
  if (shadowTexture) return shadowTexture
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.05, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(8, 18, 22, 0.55)')
  g.addColorStop(0.35, 'rgba(8, 18, 22, 0.28)')
  g.addColorStop(0.7, 'rgba(8, 18, 22, 0.08)')
  g.addColorStop(1, 'rgba(8, 18, 22, 0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  shadowTexture = new THREE.CanvasTexture(canvas)
  shadowTexture.colorSpace = THREE.SRGBColorSpace
  return shadowTexture
}

function makeContactShadow(radius: number): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.7,
    fog: true,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat)
  mesh.rotation.x = -Math.PI / 2
  mesh.renderOrder = -1
  mesh.frustumCulled = true
  return mesh
}

export class ReefDecor {
  readonly group = new THREE.Group()
  private readonly layers: Layer[] = []
  private readonly swayTargets: SwayTarget[] = []
  private readonly placed: PlacedDecor[] = []
  private readonly templates = new Map<ReefKind, THREE.Object3D>()
  private readonly reducedMotion: boolean
  private disposed = false
  private halfWidth: number = reefVisual.halfWidth
  private readonly parallax = new THREE.Vector2(0, 0)
  private readonly targetParallax = new THREE.Vector2(0, 0)
  private idlePhase = Math.random() * Math.PI * 2
  private loaded = false
  private camera: THREE.PerspectiveCamera | null = null
  private readonly layoutCam = new THREE.PerspectiveCamera()
  private readonly _ndc = new THREE.Vector3()
  private readonly _dir = new THREE.Vector3()
  private readonly _box = new THREE.Box3()
  private readonly _size = new THREE.Vector3()

  constructor(reducedMotion: boolean) {
    this.reducedMotion = reducedMotion
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group()
      this.group.add(g)
      this.layers.push({
        group: g,
        factor: i === 0 ? 1 : i === 1 ? 0.45 : 0.18,
        baseX: 0,
        baseY: 0,
      })
    }
    void this.loadAll()
  }

  private async loadAll(): Promise<void> {
    const loader = new GLTFLoader()
    await Promise.all(
      MODEL_FILES.map(async (kind) => {
        try {
          const gltf = await loader.loadAsync(`${reefVisual.basePath}/${kind}.glb`)
          if (this.disposed) return
          const root = gltf.scene
          root.traverse((obj) => {
            if (!(obj instanceof THREE.Mesh)) return
            obj.castShadow = false
            obj.receiveShadow = false
            obj.frustumCulled = true
            this.harmonizeMaterial(obj)
          })
          // Center XZ; leave Y as-authored — final grounding uses Box3 after place scale/rot
          const box = new THREE.Box3().setFromObject(root)
          const center = new THREE.Vector3()
          box.getCenter(center)
          root.position.x -= center.x
          root.position.z -= center.z
          root.position.y -= box.min.y
          this.templates.set(kind, root)
        } catch (err) {
          console.warn(`Reef model failed to load (${kind}); skipping.`, err)
        }
      }),
    )
    if (this.disposed) return
    this.populate()
    this.loaded = true
    if (this.camera) this.relayout()
  }

  private harmonizeMaterial(mesh: THREE.Mesh): void {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const next = mats.map((mat) => {
      const m =
        mat instanceof THREE.MeshStandardMaterial
          ? mat.clone()
          : mat instanceof THREE.MeshBasicMaterial
            ? mat.clone()
            : new THREE.MeshStandardMaterial({ color: 0x889988 })

      if ('map' in m && m.map) {
        m.map.colorSpace = THREE.SRGBColorSpace
        m.map.needsUpdate = true
      }
      if ('color' in m && m.color instanceof THREE.Color) {
        m.color.lerp(new THREE.Color(palette.reefTint), reefVisual.tintStrength)
      }
      if ('fog' in m) m.fog = true
      if ('roughness' in m && typeof m.roughness === 'number') {
        m.roughness = Math.min(1, m.roughness + 0.08)
      }
      if ('metalness' in m && typeof m.metalness === 'number') {
        m.metalness = Math.min(m.metalness, 0.08)
      }
      m.side = THREE.FrontSide
      return m
    })
    mesh.material = next.length === 1 ? next[0]! : next
  }

  /**
   * World Y of the viewport bottom edge at a given world Z, using a stable
   * layout camera (base pose + current aspect/fov) so mouse/scroll don't move the shelf.
   */
  private floorYAtWorldZ(worldZ: number): number {
    if (!this.camera) return reefVisual.shelfY

    const layout = this.layoutCam
    layout.fov = this.camera.fov
    layout.aspect = this.camera.aspect
    layout.near = this.camera.near
    layout.far = this.camera.far
    layout.position.set(0, camConfig.baseY, 10)
    layout.up.set(0, 1, 0)
    layout.lookAt(0, camConfig.baseY - 0.5, -camConfig.lookAhead)
    layout.updateProjectionMatrix()
    layout.updateMatrixWorld(true)

    // NDC y = -1 is the bottom edge of the viewport
    this._ndc.set(0, -1, 0.5).unproject(layout)
    this._dir.copy(this._ndc).sub(layout.position)
    if (Math.abs(this._dir.z) < 1e-6) return reefVisual.shelfY
    const t = (worldZ - layout.position.z) / this._dir.z
    return layout.position.y + this._dir.y * t - FLOOR_BELOW_VIEW
  }

  private populate(): void {
    for (const place of PLACEMENTS) {
      const template = this.templates.get(place.kind)
      if (!template) continue
      const model = template.clone(true)
      // Unique materials so tint/disposal stay safe across clones
      model.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map((m) => m.clone())
        } else {
          obj.material = obj.material.clone()
        }
      })

      const depthScale = THREE.MathUtils.lerp(1, 0.72, place.depth)
      model.scale.setScalar(place.scale * depthScale)
      model.rotation.y = place.yaw
      model.position.set(0, 0, 0)
      model.frustumCulled = true

      const root = new THREE.Group()
      root.add(model)

      let shadow: THREE.Mesh | null = null
      if (ROCK_KINDS.has(place.kind)) {
        // Radius tuned after first layout via bbox; placeholder until groundToFloor
        shadow = makeContactShadow(1.2 * place.scale * depthScale)
        root.add(shadow)
      }

      const layer = this.layers[layerIndex(place.depth)]!
      layer.group.add(root)

      this.placed.push({ place, root, model, shadow })

      if (place.sway !== 'none' && !this.reducedMotion) {
        this.swayTargets.push({
          object: model,
          mode: place.sway,
          phase: Math.random() * Math.PI * 2,
          baseRotZ: model.rotation.z,
          baseRotX: model.rotation.x,
          baseScaleX: model.scale.x,
          baseScaleZ: model.scale.z,
        })
      }
    }

    this.relayout()
  }

  /** Place each decor piece so its bbox min sits on the frustum floor (slightly sunk). */
  private groundToFloor(entry: PlacedDecor): void {
    const { place, root, model, shadow } = entry
    const z = depthToZ(place.depth)
    const x = place.nx * this.halfWidth
    const floorY = this.floorYAtWorldZ(z)

    // Reset model local Y before measuring
    model.position.set(0, 0, 0)
    root.position.set(x, floorY, z)
    root.updateMatrixWorld(true)

    this._box.setFromObject(model)
    this._box.getSize(this._size)
    const height = Math.max(this._size.y, 0.01)
    const sink = height * FLOOR_SINK
    // Lowest point → floorY - sink; optional yLift for pieces planted on rocks
    model.position.y += floorY - sink - this._box.min.y + (place.yLift ?? 0)

    if (shadow) {
      const radius = Math.max(this._size.x, this._size.z) * 0.55
      shadow.geometry.dispose()
      shadow.geometry = new THREE.PlaneGeometry(radius * 2, radius * 2)
      // Sit on the floor plane (root is at floorY); keep above sand to avoid z-fight
      shadow.position.set(0, 0.02, 0)
    }
  }

  private relayout(): void {
    for (const entry of this.placed) {
      this.groundToFloor(entry)
    }
  }

  /**
   * Sync shelf width + frustum floor to the active camera.
   * Call on init and whenever the viewport resizes.
   */
  setViewport(camera: THREE.PerspectiveCamera): void {
    this.camera = camera
    this.halfWidth = reefVisual.halfWidth * THREE.MathUtils.clamp(camera.aspect / 1.6, 0.75, 1.45)
    // Keep layer X scale neutral — width is applied via halfWidth in groundToFloor
    for (const layer of this.layers) {
      layer.group.scale.x = 1
    }
    if (this.loaded) this.relayout()
  }

  /** @deprecated Prefer setViewport(camera) so floor Y tracks the frustum. */
  setAspect(aspect: number): void {
    this.halfWidth = reefVisual.halfWidth * THREE.MathUtils.clamp(aspect / 1.6, 0.75, 1.45)
    if (this.camera) {
      this.camera.aspect = aspect
      this.setViewport(this.camera)
      return
    }
    if (!this.loaded) return
    this.relayout()
  }

  setParallaxTarget(nx: number, ny: number): void {
    if (this.reducedMotion) {
      this.targetParallax.set(0, 0)
      return
    }
    this.targetParallax.set(nx, ny)
  }

  update(time: number, dt: number): void {
    if (this.reducedMotion) return

    this.idlePhase += dt * 0.22
    // Horizontal idle only — vertical drift would lift decor off the floor
    const idleX = Math.sin(this.idlePhase) * 0.18
    this.parallax.lerp(
      new THREE.Vector2(this.targetParallax.x + idleX, this.targetParallax.y),
      1 - Math.exp(-dt * 3.2),
    )

    for (const layer of this.layers) {
      // Reef layers shift horizontally only so they stay glued to the floor
      layer.group.position.x = layer.baseX + this.parallax.x * 1.35 * layer.factor
      layer.group.position.y = layer.baseY
    }

    const amp = reefVisual.swayAmplitude
    const speed = reefVisual.swaySpeed
    for (const t of this.swayTargets) {
      if (t.mode === 'bend') {
        const s = Math.sin(time * speed + t.phase)
        const c = Math.cos(time * speed * 0.85 + t.phase * 1.3)
        // Rotate around base (model pivot grounded at floor) — no vertical translation
        t.object.rotation.z = t.baseRotZ + s * amp
        t.object.rotation.x = t.baseRotX + c * amp * 0.35
      } else if (t.mode === 'pulse') {
        const s = Math.sin(time * 1.6 + t.phase)
        // Breathe in XZ only; never scale Y (avoids vertical bob)
        const p = 1 + s * reefVisual.anemonePulse
        t.object.scale.x = t.baseScaleX * p
        t.object.scale.z = t.baseScaleZ * p
        t.object.rotation.z = t.baseRotZ + s * amp * 0.4
      }
    }
  }

  /** Extra world offset for fish / particles to share the same parallax feel. */
  getFishParallax(): THREE.Vector2 {
    return this.parallax
  }

  dispose(): void {
    this.disposed = true
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose()
        const mat = obj.material
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
        else mat.dispose()
      }
    })
    this.templates.clear()
    this.swayTargets.length = 0
    this.placed.length = 0
  }
}
