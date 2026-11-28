import { chromium } from 'playwright'

const which = process.argv[2] ?? 'coral'
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 3,
})
page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`))

await page.goto(`http://localhost:5199/?species=${which}`, { waitUntil: 'load' })

for (let n = 0; n < 8; n++) {
  await page.waitForTimeout(3500)
  const at = await page.evaluate(() => {
    const d = globalThis.__fishDebug?.()
    return d ? { at: d.coralAt, fish: d.coralFish } : null
  })
  if (!at || at.fish === 0) continue
  // Rough projection: camera at z=10, fov 55, so solve the screen x/y of the sample fish.
  const [x, y, z] = at.at
  const tan = Math.tan((55 / 2) * (Math.PI / 180))
  const halfH = tan * (10 - z)
  const halfW = halfH * (1280 / 720)
  const px = Math.round(((x + halfW) / (2 * halfW)) * 1280)
  const py = Math.round(((halfH - (y - 1.1)) / (2 * halfH)) * 720)
  const w = 260
  const h = 180
  const cx = Math.max(0, Math.min(1280 - w, px - w / 2))
  const cy = Math.max(0, Math.min(720 - h, py - h / 2))
  console.log(`${which} n=${n} world=${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)} px=${px},${py}`)
  await page.screenshot({
    path: `scripts/shots/zoom-${which}-${n}.png`,
    clip: { x: cx, y: cy, width: w, height: h },
  })
}
await browser.close()
