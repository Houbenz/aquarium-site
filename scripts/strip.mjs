import { chromium } from 'playwright'

const which = process.argv[2] ?? 'default'
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 })
page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`))
await page.goto(`http://localhost:5199/?species=${which}`, { waitUntil: 'load' })
for (let n = 0; n < 6; n++) {
  await page.waitForTimeout(4000)
  await page.screenshot({
    path: `scripts/shots/strip-${which}-${n}.png`,
    clip: { x: 600, y: 150, width: 680, height: 300 },
  })
}
await browser.close()
