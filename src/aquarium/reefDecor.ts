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
  /** Normalized x across the visible width of its row (−1 … 1). */
  nx: number
  /** 0 = near background row, 1 = far background row. */
  row: 0 | 1
  /** Apparent size as a fraction of the viewport height at that row's depth. */
  sizeFrac: number
  yaw: number
  sway: SwayMode
}

type Row = {
  group: THREE.Group
  /** Parallax multiplier (near > far). */
  factor: number
}

type SwayTarget = {
  object: THREE.Object3D
  mode: SwayMode
  phase: number
  baseRotZ: number
  baseRotX: number
  /** Refreshed on every relayout, since scale is derived from the viewport. */
  baseScale: number
}

type Template = {
  /** Wrapper whose largest dimension is 1, base at y = 0, centred in XZ. */
  object: THREE.Object3D
  /** Widest horizontal extent at unit size, for the contact shadow. */
  footprint: number
  /** Height at unit size, for the sink into the sand. */
  heightRatio: number
}

type PlacedDecor = {
  place: Placement
  root: THREE.Group
  model: THREE.Object3D
  shadow: THREE.Mesh | null
  sway: SwayTarget | null
  footprint: number
  heightRatio: number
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

/** Horizontal world units the reef slides across the full parallax range. */
const PARALLAX_SPAN = 1.2

/**
 * Sparse background scenery. `sizeFrac` is the piece's apparent size as a
 * fraction of viewport height: ~5–12% for rock/coral, up to ~20% for tall kelp.
 * The rows interleave in x so silhouettes never stack up.
 */
const PLACEMENTS: Placement[] = [
  // Far row first — drawn behind, smaller and hazier
  { kind: 'boulder-cluster', nx: -0.93, row: 1, sizeFrac: 0.085, yaw: 0.3, sway: 'none' },
  { kind: 'kelp-tall', nx: -0.78, row: 1, sizeFrac: 0.19, yaw: -0.7, sway: 'bend' },
  { kind: 'rock-outcrop', nx: -0.52, row: 1, sizeFrac: 0.1, yaw: 1.2, sway: 'none' },
  { kind: 'seagrass', nx: -0.22, row: 1, sizeFrac: 0.08, yaw: 0.4, sway: 'bend' },
  { kind: 'kelp-clump', nx: 0.02, row: 1, sizeFrac: 0.125, yaw: 0.6, sway: 'bend' },
  { kind: 'rock-outcrop', nx: 0.34, row: 1, sizeFrac: 0.095, yaw: -1.1, sway: 'none' },
  { kind: 'sea-fan', nx: 0.62, row: 1, sizeFrac: 0.09, yaw: -0.2, sway: 'bend' },
  { kind: 'staghorn-coral', nx: 0.8, row: 1, sizeFrac: 0.07, yaw: 0.9, sway: 'none' },
  { kind: 'kelp-tall', nx: 0.95, row: 1, sizeFrac: 0.18, yaw: 1.0, sway: 'bend' },

  // Near background row
  { kind: 'rock-outcrop', nx: -0.86, row: 0, sizeFrac: 0.095, yaw: 0.4, sway: 'none' },
  { kind: 'seagrass', nx: -0.72, row: 0, sizeFrac: 0.075, yaw: 1.4, sway: 'bend' },
  { kind: 'kelp-tall', nx: -0.6, row: 0, sizeFrac: 0.19, yaw: 0.2, sway: 'bend' },
  { kind: 'boulder-cluster', nx: -0.44, row: 0, sizeFrac: 0.07, yaw: -0.6, sway: 'none' },
  { kind: 'staghorn-coral', nx: -0.3, row: 0, sizeFrac: 0.075, yaw: -0.4, sway: 'none' },
  { kind: 'anemone', nx: -0.12, row: 0, sizeFrac: 0.05, yaw: 0.3, sway: 'pulse' },
  { kind: 'brain-coral', nx: 0.06, row: 0, sizeFrac: 0.06, yaw: -1.2, sway: 'none' },
  { kind: 'kelp-clump', nx: 0.24, row: 0, sizeFrac: 0.12, yaw: 1.1, sway: 'bend' },
  { kind: 'sea-fan', nx: 0.42, row: 0, sizeFrac: 0.09, yaw: 0.5, sway: 'bend' },
  { kind: 'starfish', nx: 0.56, row: 0, sizeFrac: 0.05, yaw: 1.8, sway: 'none' },
  { kind: 'boulder-cluster', nx: 0.7, row: 0, sizeFrac: 0.08, yaw: 0.9, sway: 'none' },
  { kind: 'kelp-tall', nx: 0.88, row: 0, sizeFrac: 0.175, yaw: -0.3, sway: 'bend' },
]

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

function makeContactShadow(row: number): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: row === 0 ? 0.55 : 0.35,
    fog: true,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat)
  mesh.rotation.x = -Math.PI / 2
  mesh.renderOrder = -1
  return mesh
}

export class ReefDecor {
  readonly group = new THREE.Group()
  private readonly rows: Row[] = []
  private readonly placed: PlacedDecor[] = []
  private readonly templates = new Map<ReefKind, Template>()
  private readonly reducedMotion: boolean
  private disposed = false
  private readonly parallax = new THREE.Vector2(0, 0)
  private readonly targetParallax = new THREE.Vector2(0, 0)
  private idlePhase = Math.random() * Math.PI * 2
  private loaded = false
  private camera: THREE.PerspectiveCamera | null = null
  private readonly layoutCam = new THREE.PerspectiveCamera()
  private readonly _ndc = new THREE.Vector3()
  private readonly _dir = new THREE.Vector3()
  private readonly _camDir = new THREE.Vector3()
  private readonly _point = new THREE.Vector3()

  constructor(reducedMotion: boolean) {
    this.reducedMotion = reducedMotion
    for (let i = 0; i < reefVisual.rowZ.length; i++) {
      const g = new THREE.Group()
      this.group.add(g)
      this.rows.push({ group: g, factor: reefVisual.rowParallax[i] ?? 0.05 })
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
          this.templates.set(kind, normalizeTemplate(root))
        } catch (err) {
          console.warn(`Reef model failed to load (${kind}); skipping.`, err)
        }
      }),
    )
    if (this.disposed) return
    this.populate()
    this.loaded = true
    this.relayout()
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
   * Atmospheric perspective: pull the row toward the water fog colour and lift
   * its blacks, so the far row sits flatter and bluer against the photo.
   */
  private applyRowAtmosphere(model: THREE.Object3D, row: number): void {
    const haze = new THREE.Color(palette.fog)
    const hazeAmount = reefVisual.rowHaze[row] ?? 0.4
    const lift = reefVisual.rowLift[row] ?? 0.1
    model.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return
      obj.renderOrder = -3 + row * -1
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const m of mats) {
        if ('color' in m && m.color instanceof THREE.Color) m.color.lerp(haze, hazeAmount)
        if (m instanceof THREE.MeshStandardMaterial) {
          m.emissive.copy(haze)
          m.emissiveIntensity = lift
          m.roughness = Math.min(1, m.roughness + 0.15)
          m.metalness = 0
          m.envMapIntensity = 0.4
        }
      }
    })
  }

  private populate(): void {
    for (const place of PLACEMENTS) {
      const template = this.templates.get(place.kind)
      if (!template) continue
      const model = template.object.clone(true)
      // Unique materials so per-row tint / disposal stay safe across clones
      model.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return
        obj.material = Array.isArray(obj.material)
          ? obj.material.map((m) => m.clone())
          : obj.material.clone()
      })
      this.applyRowAtmosphere(model, place.row)
      model.rotation.y = place.yaw

      const root = new THREE.Group()
      root.add(model)

      let shadow: THREE.Mesh | null = null
      if (ROCK_KINDS.has(place.kind) || place.kind === 'brain-coral') {
        shadow = makeContactShadow(place.row)
        root.add(shadow)
      }

      this.rows[place.row]!.group.add(root)

      const sway =
        place.sway !== 'none' && !this.reducedMotion
          ? {
              object: model,
              mode: place.sway,
              phase: Math.random() * Math.PI * 2,
              baseRotZ: model.rotation.z,
              baseRotX: model.rotation.x,
              baseScale: 1,
            }
          : null

      this.placed.push({
        place,
        root,
        model,
        shadow,
        sway,
        footprint: template.footprint,
        heightRatio: template.heightRatio,
      })
    }
  }

  /**
   * Stable layout camera: the backdrop photo is fixed, so the reef must be laid
   * out against the camera's base pose rather than its parallax/scroll offset.
   */
  private syncLayoutCamera(): THREE.PerspectiveCamera | null {
    if (!this.camera) return null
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
    return layout
  }

  /** World Y at depth `worldZ` that projects to `ndcY` on screen. */
  private floorYAtWorldZ(layout: THREE.PerspectiveCamera, worldZ: number, ndcY: number): number {
    this._ndc.set(0, ndcY, 0.5).unproject(layout)
    this._dir.copy(this._ndc).sub(layout.position)
    if (Math.abs(this._dir.z) < 1e-6) return -11
    const t = (worldZ - layout.position.z) / this._dir.z
    return layout.position.y + this._dir.y * t
  }

  /**
   * Re-derive every piece's world size and position from the current frustum.
   * Apparent size stays a fixed fraction of the viewport height (which is
   * aspect-independent), so 16:9 and portrait read the same; the horizontal
   * spread follows the viewport width.
   */
  private relayout(): void {
    const layout = this.syncLayoutCamera()
    if (!layout) return

    // One flat seafloor plane for both rows: anchored to the sand line of the
    // backdrop at the near row, which puts the far row slightly higher on screen.
    const floorY = this.floorYAtWorldZ(layout, reefVisual.rowZ[0]!, reefVisual.floorNdcY)
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(layout.fov * 0.5))
    layout.getWorldDirection(this._camDir)

    for (const entry of this.placed) {
      const { place, root, model, shadow } = entry
      const z = reefVisual.rowZ[place.row]!
      const dist = this._point.set(0, floorY, z).sub(layout.position).dot(this._camDir)
      const viewHeight = 2 * tanHalfFov * Math.max(dist, 0.1)
      const halfWidth = viewHeight * 0.5 * layout.aspect

      const rowScale = place.row === 0 ? 1 : reefVisual.farRowScale
      const size = place.sizeFrac * viewHeight * rowScale

      root.position.set(place.nx * halfWidth * reefVisual.spread, floorY, z)
      // Template's largest dimension is 1 with its base at y = 0
      model.scale.setScalar(size)
      model.position.y = -size * entry.heightRatio * reefVisual.floorSink

      if (entry.sway) entry.sway.baseScale = size

      if (shadow) {
        const radius = entry.footprint * size * 0.62
        shadow.scale.set(radius * 2, radius * 2, 1)
        shadow.position.set(0, size * 0.004, 0)
      }
    }
  }

  /** Sync the reef layout to the active camera; call on init and on resize. */
  setViewport(camera: THREE.PerspectiveCamera): void {
    this.camera = camera
    if (this.loaded) this.relayout()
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

    for (const row of this.rows) {
      // Distant scenery barely shifts; the school moves several times as much
      row.group.position.x = this.parallax.x * PARALLAX_SPAN * row.factor
    }

    const amp = reefVisual.swayAmplitude
    const speed = reefVisual.swaySpeed
    for (const entry of this.placed) {
      const t = entry.sway
      if (!t) continue
      if (t.mode === 'bend') {
        const s = Math.sin(time * speed + t.phase)
        const c = Math.cos(time * speed * 0.85 + t.phase * 1.3)
        // Pivot is the grounded base, so bending never lifts the piece
        t.object.rotation.z = t.baseRotZ + s * amp
        t.object.rotation.x = t.baseRotX + c * amp * 0.35
      } else if (t.mode === 'pulse') {
        const s = Math.sin(time * 1.6 + t.phase)
        // Breathe in XZ only; never scale Y (avoids vertical bob)
        const p = 1 + s * reefVisual.anemonePulse
        t.object.scale.x = t.baseScale * p
        t.object.scale.z = t.baseScale * p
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
    this.placed.length = 0
  }
}

/**
 * Wrap a loaded GLB so its largest dimension is exactly 1 unit, it is centred
 * in XZ and its base sits at y = 0. Placement can then set the wrapper's scale
 * straight from the wanted apparent size instead of guessing at authored units.
 * Normalizing on the largest dimension rather than height keeps flat pieces
 * (starfish, sea fan) from blowing up sideways.
 */
function normalizeTemplate(root: THREE.Object3D): Template {
  const box = new THREE.Box3().setFromObject(root)
  const size = new THREE.Vector3()
  box.getSize(size)
  const unit = Math.max(size.x, size.y, size.z, 1e-4)
  const inv = 1 / unit

  // World point w maps to p + inv * (w − root.position) once the root is rescaled
  const p0 = root.position
  root.scale.multiplyScalar(inv)
  root.position.set(
    -inv * ((box.min.x + box.max.x) * 0.5 - p0.x),
    -inv * (box.min.y - p0.y),
    -inv * ((box.min.z + box.max.z) * 0.5 - p0.z),
  )

  const wrapper = new THREE.Group()
  wrapper.add(root)
  return {
    object: wrapper,
    footprint: Math.max(size.x, size.z) * inv,
    heightRatio: size.y * inv,
  }
}
