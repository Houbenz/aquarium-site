import { chromium } from 'playwright'

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 3 })
page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`))
await page.goto('http://localhost:5199/?species=coral', { waitUntil: 'load' })
await page.waitForTimeout(3000)

console.log(
  JSON.stringify(
    await page.evaluate(() => {
      const m = globalThis.__fishMats?.()[1]
      if (!m) return 'no coral material'
      return {
        type: m.type,
        color: m.color?.getHexString(),
        hasMap: !!m.map,
        mapColorSpace: m.map?.colorSpace,
        mapFlipY: m.map?.flipY,
        hasNormalMap: !!m.normalMap,
        normalScale: m.normalScale ? [m.normalScale.x, m.normalScale.y] : null,
        normalMapColorSpace: m.normalMap?.colorSpace,
        roughness: m.roughness,
        metalness: m.metalness,
        alphaTest: m.alphaTest,
        transparent: m.transparent,
        opacity: m.opacity,
        side: m.side,
        envMapIntensity: m.envMapIntensity,
        aoMap: !!m.aoMap,
        lightMap: !!m.lightMap,
        emissive: m.emissive?.getHexString(),
        geomAttrs: Object.keys(globalThis.__fishMats ? {} : {}),
      }
    }),
    null,
    2,
  ),
)

const variants = {
  '0-baseline': () => {},
  '1-nonormal': (m) => {
    m.normalMap = null
    m.needsUpdate = true
  },
  '2-nomap': (m) => {
    m.map = null
    m.needsUpdate = true
  },
  '3-emissive': (m) => {
    m.map = m.userData.map
    m.emissive.set(0xffffff)
    m.emissiveIntensity = 1
    m.emissiveMap = m.map
    m.needsUpdate = true
  },
}

for (const key of Object.keys(variants)) {
  await page.evaluate((k) => {
    const m = globalThis.__fishMats()[1]
    m.userData.map ??= m.map
    const fns = {
      '0-baseline': () => {},
      '1-nonormal': () => {
        m.normalMap = null
        m.needsUpdate = true
      },
      '2-nomap': () => {
        m.map = null
        m.needsUpdate = true
      },
      '3-emissive': () => {
        m.map = m.userData.map
        m.emissive.set(0xffffff)
        m.emissiveIntensity = 1
        m.emissiveMap = m.userData.map
        m.needsUpdate = true
      },
    }
    fns[k]()
  }, key)

  await page.waitForTimeout(2500)
  const at = await page.evaluate(() => globalThis.__fishDebug())
  const [x, y, z] = at.coralAt
  const tan = Math.tan((55 / 2) * (Math.PI / 180))
  const halfH = tan * (10 - z)
  const halfW = halfH * (1280 / 720)
  const px = Math.round(((x + halfW) / (2 * halfW)) * 1280)
  const py = Math.round(((halfH - (y - 1.1)) / (2 * halfH)) * 720)
  const w = 240
  const h = 160
  console.log(key, 'fish', at.coralFish, 'px', px, py)
  await page.screenshot({
    path: `scripts/shots/mat-${key}.png`,
    clip: { x: 600, y: 150, width: 680, height: 300 },
  })
  void [w, h]
}
void variants
await browser.close()
