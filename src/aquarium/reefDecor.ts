import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { palette, reefVisual } from './config'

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
  baseScaleY: number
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

function depthToY(depth: number, lift = 0): number {
  // Slightly lower farther out so decor stays in the bottom band
  return reefVisual.shelfY - depth * 1.4 + lift
}

function layerIndex(depth: number): number {
  if (depth < 0.28) return 0
  if (depth < 0.62) return 1
  return 2
}

export class ReefDecor {
  readonly group = new THREE.Group()
  private readonly layers: Layer[] = []
  private readonly swayTargets: SwayTarget[] = []
  private readonly templates = new Map<ReefKind, THREE.Object3D>()
  private readonly reducedMotion: boolean
  private disposed = false
  private halfWidth: number = reefVisual.halfWidth
  private readonly parallax = new THREE.Vector2(0, 0)
  private readonly targetParallax = new THREE.Vector2(0, 0)
  private idlePhase = Math.random() * Math.PI * 2
  private loaded = false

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
          // Ground the model: pivot at bottom of bounds
          const box = new THREE.Box3().setFromObject(root)
          const size = new THREE.Vector3()
          box.getSize(size)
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

  private populate(): void {
    for (const place of PLACEMENTS) {
      const template = this.templates.get(place.kind)
      if (!template) continue
      const clone = template.clone(true)
      // Unique materials so tint/disposal stay safe across clones
      clone.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map((m) => m.clone())
        } else {
          obj.material = obj.material.clone()
        }
      })

      const z = depthToZ(place.depth)
      const y = depthToY(place.depth, place.yLift ?? 0)
      const x = place.nx * this.halfWidth
      // Far pieces slightly smaller so they sit in the fog
      const depthScale = THREE.MathUtils.lerp(1, 0.72, place.depth)
      clone.scale.setScalar(place.scale * depthScale)
      clone.rotation.y = place.yaw
      clone.position.set(x, y, z)
      clone.frustumCulled = true

      const layer = this.layers[layerIndex(place.depth)]!
      layer.group.add(clone)

      if (place.sway !== 'none' && !this.reducedMotion) {
        this.swayTargets.push({
          object: clone,
          mode: place.sway,
          phase: Math.random() * Math.PI * 2,
          baseRotZ: clone.rotation.z,
          baseRotX: clone.rotation.x,
          baseScaleY: clone.scale.y,
        })
      }
    }
  }

  setAspect(aspect: number): void {
    // Wider viewports need a wider shelf so decor fills the bottom edge
    this.halfWidth = reefVisual.halfWidth * THREE.MathUtils.clamp(aspect / 1.6, 0.75, 1.45)
    if (!this.loaded) return
    // Reposition existing placements by nx stored in position via rebuild is heavy;
    // scale layer groups horizontally instead for a cheap responsive adjust.
    const sx = this.halfWidth / reefVisual.halfWidth
    for (const layer of this.layers) {
      layer.group.scale.x = sx
    }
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
    const idleX = Math.sin(this.idlePhase) * 0.18
    const idleY = Math.cos(this.idlePhase * 0.7) * 0.08
    this.parallax.lerp(
      new THREE.Vector2(this.targetParallax.x + idleX, this.targetParallax.y + idleY),
      1 - Math.exp(-dt * 3.2),
    )

    for (const layer of this.layers) {
      layer.group.position.x = layer.baseX + this.parallax.x * 1.35 * layer.factor
      layer.group.position.y = layer.baseY + this.parallax.y * 0.55 * layer.factor
    }

    const amp = reefVisual.swayAmplitude
    const speed = reefVisual.swaySpeed
    for (const t of this.swayTargets) {
      if (t.mode === 'bend') {
        const s = Math.sin(time * speed + t.phase)
        const c = Math.cos(time * speed * 0.85 + t.phase * 1.3)
        t.object.rotation.z = t.baseRotZ + s * amp
        t.object.rotation.x = t.baseRotX + c * amp * 0.35
      } else if (t.mode === 'pulse') {
        const p = 1 + Math.sin(time * 1.6 + t.phase) * reefVisual.anemonePulse
        t.object.scale.y = t.baseScaleY * p
        t.object.rotation.z = t.baseRotZ + Math.sin(time * 0.9 + t.phase) * amp * 0.4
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
  }
}
