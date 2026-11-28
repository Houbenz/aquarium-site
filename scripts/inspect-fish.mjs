import { readFileSync } from 'node:fs'

const gltf = JSON.parse(readFileSync('public/models/fish/scene.gltf', 'utf8'))
const bin = readFileSync('public/models/fish/scene.bin')

function readAccessor(i) {
  const acc = gltf.accessors[i]
  const bv = gltf.bufferViews[acc.bufferView]
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type]
  const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0)
  const out = []
  for (let k = 0; k < acc.count; k++) {
    const row = []
    for (let c = 0; c < comps; c++) {
      const off = base + k * (bv.byteStride ?? comps * (acc.componentType === 5125 ? 4 : 4)) + c * 4
      row.push(acc.componentType === 5125 ? bin.readUInt32LE(off) : bin.readFloatLE(off))
    }
    out.push(comps === 1 ? row[0] : row)
  }
  return out
}

const prim = gltf.meshes[0].primitives[0]
const pos = readAccessor(prim.attributes.POSITION)
const idx = readAccessor(prim.indices)

const min = [Infinity, Infinity, Infinity]
const max = [-Infinity, -Infinity, -Infinity]
for (const p of pos) for (let c = 0; c < 3; c++) { min[c] = Math.min(min[c], p[c]); max[c] = Math.max(max[c], p[c]) }
console.log('bbox min', min.map(v => v.toFixed(3)).join(' '), 'max', max.map(v => v.toFixed(3)).join(' '))
const center = min.map((v, c) => (v + max[c]) / 2)
console.log('center', center.map(v => v.toFixed(3)).join(' '))

// Slice along Z: report X half-width and Y extent per slice
const zMin = min[2], zMax = max[2]
const N = 12
console.log('\n z-slice |   zRange        | xHalfWidth | yMin   yMax  | yCentroid | nVerts')
for (let s = 0; s < N; s++) {
  const a = zMin + (zMax - zMin) * (s / N)
  const b = zMin + (zMax - zMin) * ((s + 1) / N)
  const inSlice = pos.filter(p => p[2] >= a && p[2] <= b)
  if (!inSlice.length) { console.log(`${s} empty`); continue }
  const xw = Math.max(...inSlice.map(p => Math.abs(p[0])))
  const ymin = Math.min(...inSlice.map(p => p[1]))
  const ymax = Math.max(...inSlice.map(p => p[1]))
  const yc = inSlice.reduce((t, p) => t + p[1], 0) / inSlice.length
  console.log(
    `${String(s).padStart(7)} | ${a.toFixed(1).padStart(6)}..${b.toFixed(1).padEnd(6)} | ${xw.toFixed(2).padStart(10)} | ${ymin.toFixed(1).padStart(5)} ${ymax.toFixed(1).padStart(5)} | ${yc.toFixed(2).padStart(9)} | ${inSlice.length}`,
  )
}

// Slice along Y: how wide (X) and long (Z) is the body at each height?
console.log('\n y-slice |   yRange        | xHalfWidth | zMin    zMax   | nVerts')
const yMin = min[1], yMax = max[1]
for (let s = 0; s < N; s++) {
  const a = yMin + (yMax - yMin) * (s / N)
  const b = yMin + (yMax - yMin) * ((s + 1) / N)
  const inSlice = pos.filter(p => p[1] >= a && p[1] <= b)
  if (!inSlice.length) { console.log(`${String(s).padStart(7)} | ${a.toFixed(1).padStart(6)}..${b.toFixed(1).padEnd(6)} | empty`); continue }
  const xw = Math.max(...inSlice.map(p => Math.abs(p[0])))
  const zmin = Math.min(...inSlice.map(p => p[2]))
  const zmax = Math.max(...inSlice.map(p => p[2]))
  console.log(
    `${String(s).padStart(7)} | ${a.toFixed(1).padStart(6)}..${b.toFixed(1).padEnd(6)} | ${xw.toFixed(2).padStart(10)} | ${zmin.toFixed(1).padStart(6)} ${zmax.toFixed(1).padStart(6)} | ${inSlice.length}`,
  )
}

// Signed volume / centroid of the solid: head end is bulkier than tail end
let vol = 0
const cen = [0, 0, 0]
for (let t = 0; t < idx.length; t += 3) {
  const [a, b, c] = [pos[idx[t]], pos[idx[t + 1]], pos[idx[t + 2]]]
  const v = (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
  vol += v
  for (let k = 0; k < 3; k++) cen[k] += v * (a[k] + b[k] + c[k]) / 4
}
console.log('\nsigned volume', vol.toFixed(2), 'volume centroid', cen.map(v => (v / vol).toFixed(2)).join(' '))
console.log('bbox center  ', center.map(v => v.toFixed(2)).join(' '))
