import { chromium } from 'playwright'

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
page.on('console', (m) => console.log(`[${m.type()}] ${m.text()}`))

await page.goto('http://localhost:5199/?species=coral', { waitUntil: 'load' })

const stats = await page.evaluate(async () => {
  async function probe(url) {
    const img = new Image()
    img.src = url
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const d = ctx.getImageData(0, 0, c.width, c.height).data
    let minA = 255
    let lumSum = 0
    let lumOpaqueSum = 0
    let opaque = 0
    let bright = 0
    const hist = [0, 0, 0, 0, 0]
    for (let i = 0; i < d.length; i += 4) {
      const lum = Math.max(d[i], d[i + 1], d[i + 2]) / 255
      lumSum += lum
      if (d[i + 3] < minA) minA = d[i + 3]
      if (d[i + 3] > 250) {
        opaque++
        lumOpaqueSum += lum
      }
      if (lum > 0.5) bright++
      hist[Math.min(4, Math.floor(lum * 5))]++
    }
    const n = d.length / 4
    return {
      url,
      size: [img.width, img.height],
      minAlpha: minA,
      meanLum: +(lumSum / n).toFixed(4),
      meanLumOpaque: +(lumOpaqueSum / Math.max(opaque, 1)).toFixed(4),
      opaqueFrac: +(opaque / n).toFixed(3),
      brightFrac: +(bright / n).toFixed(4),
      lumHist5: hist.map((h) => +(h / n).toFixed(3)),
    }
  }
  return [
    await probe('/models/coral-fish/textures/texture_baseColor.png'),
    await probe('/models/fish/textures/Fish_baseColor.png'),
  ]
})
console.log(JSON.stringify(stats, null, 2))

await page.waitForTimeout(14000)
await page.screenshot({ path: 'scripts/shots/zoom-right.png', clip: { x: 700, y: 120, width: 560, height: 420 } })
await page.waitForTimeout(6000)
await page.screenshot({ path: 'scripts/shots/zoom-mid.png', clip: { x: 300, y: 120, width: 560, height: 420 } })
await browser.close()
