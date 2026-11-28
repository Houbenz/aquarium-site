import * as THREE from 'three'

/** Procedural fish mesh: elongated body, dorsal/pectoral/tail fins. */
export function createFishGeometry(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(1, 16, 12)
  body.scale(1.6, 0.55, 0.85)

  const positions = body.attributes.position
  const colors = new Float32Array(positions.count * 3)
  const phases = new Float32Array(positions.count)

  const colorBody = new THREE.Color(0xffffff)
  const colorBelly = new THREE.Color(0xeeeeee)

  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i)
    const y = positions.getY(i)
    const z = positions.getZ(i)

    // Taper toward nose and tail
    const taper = 1 - Math.pow(Math.abs(x) / 1.6, 1.6) * 0.35
    positions.setY(i, y * taper)
    positions.setZ(i, z * taper * (x > 0.4 ? 0.7 : 1))

    // Belly lighter
    const t = THREE.MathUtils.clamp((-y + 0.3) / 0.8, 0, 1)
    const c = colorBody.clone().lerp(colorBelly, t)
    colors[i * 3] = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b

    // Wave phase along body (tail moves more)
    phases[i] = THREE.MathUtils.clamp((-x + 1.6) / 3.2, 0, 1)
  }

  body.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  body.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
  body.computeVertexNormals()

  // Merge simple fins as extra triangles via merging geometries
  const fins = buildFins()
  const merged = mergeGeometries(body, fins)
  return merged
}

function buildFins(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry()
  const verts: number[] = []
  const cols: number[] = []
  const phases: number[] = []
  const norms: number[] = []

  const pushTri = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    phase: number,
    shade: number,
  ) => {
    const n = new THREE.Vector3()
      .subVectors(b, a)
      .cross(new THREE.Vector3().subVectors(c, a))
      .normalize()
    for (const v of [a, b, c]) {
      verts.push(v.x, v.y, v.z)
      cols.push(shade, shade, shade)
      phases.push(phase)
      norms.push(n.x, n.y, n.z)
    }
  }

  // Dorsal
  pushTri(
    new THREE.Vector3(0.2, 0.45, 0),
    new THREE.Vector3(-0.4, 0.95, 0),
    new THREE.Vector3(-0.9, 0.35, 0),
    0.55,
    0.85,
  )
  // Tail
  pushTri(
    new THREE.Vector3(-1.4, 0, 0),
    new THREE.Vector3(-2.15, 0.65, 0),
    new THREE.Vector3(-2.15, -0.55, 0),
    1,
    0.9,
  )
  // Pectoral left/right
  pushTri(
    new THREE.Vector3(0.3, -0.05, 0.35),
    new THREE.Vector3(0.05, -0.15, 0.95),
    new THREE.Vector3(-0.2, -0.05, 0.4),
    0.35,
    0.8,
  )
  pushTri(
    new THREE.Vector3(0.3, -0.05, -0.35),
    new THREE.Vector3(-0.2, -0.05, -0.4),
    new THREE.Vector3(0.05, -0.15, -0.95),
    0.35,
    0.8,
  )

  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3))
  return geo
}

function mergeGeometries(
  a: THREE.BufferGeometry,
  b: THREE.BufferGeometry,
): THREE.BufferGeometry {
  const posA = a.attributes.position.array as Float32Array
  const posB = b.attributes.position.array as Float32Array
  const colA = a.attributes.color.array as Float32Array
  const colB = b.attributes.color.array as Float32Array
  const phA = a.attributes.aPhase.array as Float32Array
  const phB = b.attributes.aPhase.array as Float32Array
  const nA = a.attributes.normal.array as Float32Array
  const nB = b.attributes.normal.array as Float32Array

  const positions = new Float32Array(posA.length + posB.length)
  const colors = new Float32Array(colA.length + colB.length)
  const phases = new Float32Array(phA.length + phB.length)
  const normals = new Float32Array(nA.length + nB.length)

  positions.set(posA, 0)
  positions.set(posB, posA.length)
  colors.set(colA, 0)
  colors.set(colB, colA.length)
  phases.set(phA, 0)
  phases.set(phB, phA.length)
  normals.set(nA, 0)
  normals.set(nB, nA.length)

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  return geo
}
