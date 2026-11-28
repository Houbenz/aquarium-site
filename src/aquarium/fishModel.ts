import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { coralFishVisual, fishVisual } from './config'
import {
  CORAL_FISH_MODEL_DORSAL_AXIS,
  CORAL_FISH_MODEL_HEAD_AXIS,
  FISH_MODEL_DORSAL_AXIS,
  FISH_MODEL_HEAD_AXIS,
  fishModelOrientation,
} from './fishOrientation'

export type PreparedFishModel = {
  geometry: THREE.BufferGeometry
  material: THREE.MeshStandardMaterial
}

type SpeciesModel = {
  url: string
  headAxis: THREE.Vector3
  dorsalAxis: THREE.Vector3
  roughness: number
  metalness: number
  /** Re-use the baseColor map as an emissive map at this strength, or 0 for none. */
  emissiveIntensity: number
}

/**
 * Load a Sketchfab fish, bake node transforms, center/scale/orient so the head
 * points along +X and the dorsal along +Y (the basis FishSchool builds from
 * velocity), and return geometry + PBR material ready for InstancedMesh.
 */
export function loadFishModel(url = fishVisual.modelUrl): Promise<PreparedFishModel> {
  return loadSpecies({
    url,
    headAxis: FISH_MODEL_HEAD_AXIS,
    dorsalAxis: FISH_MODEL_DORSAL_AXIS,
    roughness: fishVisual.roughness,
    metalness: fishVisual.metalness,
    emissiveIntensity: 0,
  })
}

/** Second species — flat coral fish, normalised to the same length as the first. */
export function loadCoralFishModel(
  url = coralFishVisual.modelUrl,
): Promise<PreparedFishModel> {
  return loadSpecies({
    url,
    headAxis: CORAL_FISH_MODEL_HEAD_AXIS,
    dorsalAxis: CORAL_FISH_MODEL_DORSAL_AXIS,
    roughness: coralFishVisual.roughness,
    metalness: coralFishVisual.metalness,
    emissiveIntensity: coralFishVisual.emissiveIntensity,
  })
}

function loadSpecies(species: SpeciesModel): Promise<PreparedFishModel> {
  const loader = new GLTFLoader()
  return loader.loadAsync(species.url).then((gltf) => {
    const source = findFishMesh(gltf.scene)
    if (!source) {
      throw new Error(`Fish glTF contains no mesh: ${species.url}`)
    }

    gltf.scene.updateMatrixWorld(true)

    const geometry = source.geometry.clone()
    geometry.applyMatrix4(source.matrixWorld)
    normalizeFishGeometry(geometry, species)

    const material = buildFishMaterial(source.material, species)
    return { geometry, material }
  })
}

function findFishMesh(root: THREE.Object3D): THREE.Mesh | null {
  let found: THREE.Mesh | null = null
  root.traverse((obj) => {
    if (found || !(obj instanceof THREE.Mesh)) return
    found = obj
  })
  return found
}

/**
 * Map the authored axes (see fishOrientation.ts for each species) to the
 * renderer's canonical head +X, dorsal +Y, flank ±Z, then normalise the
 * nose-to-tail length so every species reads at the same on-screen size.
 */
function normalizeFishGeometry(
  geometry: THREE.BufferGeometry,
  species: SpeciesModel,
): void {
  geometry.computeBoundingBox()
  const box = geometry.boundingBox
  if (!box) throw new Error('Fish geometry has no bounding box')

  const center = new THREE.Vector3()
  box.getCenter(center)
  geometry.translate(-center.x, -center.y, -center.z)

  geometry.applyMatrix4(fishModelOrientation(species.headAxis, species.dorsalAxis))

  geometry.computeBoundingBox()
  const sized = geometry.boundingBox
  if (!sized) throw new Error('Fish geometry lost bounding box after orient')
  const size = new THREE.Vector3()
  sized.getSize(size)
  const length = Math.max(size.x, size.y, size.z)
  const s = fishVisual.targetLength / length
  geometry.scale(s, s, s)

  // Re-center after scale (numerical hygiene)
  geometry.computeBoundingBox()
  const box2 = geometry.boundingBox!
  const c2 = new THREE.Vector3()
  box2.getCenter(c2)
  geometry.translate(-c2.x, -c2.y, -c2.z)

  applySwimPhaseAttribute(geometry)

  // Node bake + orient invalidate authored tangents; rebuild for the normal map
  if (geometry.attributes.normal && geometry.attributes.uv && geometry.index) {
    geometry.deleteAttribute('tangent')
    geometry.computeTangents()
  }

  geometry.computeBoundingSphere()
}

/** aPhase: 0 at head (+X), 1 at tail (−X) — drives lateral wave amplitude. */
function applySwimPhaseAttribute(geometry: THREE.BufferGeometry): void {
  geometry.computeBoundingBox()
  const box = geometry.boundingBox!
  const xMin = box.min.x
  const xMax = box.max.x
  const span = Math.max(xMax - xMin, 1e-5)
  const pos = geometry.attributes.position
  const phases = new Float32Array(pos.count)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    phases[i] = THREE.MathUtils.clamp((xMax - x) / span, 0, 1)
  }
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
}

function buildFishMaterial(
  source: THREE.Material | THREE.Material[],
  species: SpeciesModel,
): THREE.MeshStandardMaterial {
  const src = Array.isArray(source) ? source[0] : source
  const base =
    src instanceof THREE.MeshStandardMaterial
      ? src.clone()
      : new THREE.MeshStandardMaterial()

  if (base.map) {
    base.map.colorSpace = THREE.SRGBColorSpace
    base.map.needsUpdate = true
  }

  base.metalness = species.metalness
  base.roughness = species.roughness
  base.side = THREE.DoubleSide
  base.flatShading = false
  base.fog = true
  // instanceColor multiplies into diffuse; keep base white so tints read cleanly
  base.color.set(0xffffff)
  base.vertexColors = false

  // The mesh already defines the silhouette, so nothing is keyed out of the
  // texture — the smeared regions of the atlas are UV padding off the mesh.
  base.alphaTest = 0

  if (species.emissiveIntensity > 0 && base.map) {
    base.emissiveMap = base.map
    base.emissive.set(0xffffff)
    base.emissiveIntensity = species.emissiveIntensity
  }

  // Slight env response so caustic / key light catch the flanks
  base.envMapIntensity = 0.85

  return base
}
