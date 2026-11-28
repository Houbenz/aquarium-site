// Dev-only: drives the aquarium in headless Chromium with SwiftShader WebGL and
// reports whether the coral fish species actually renders. See ?species= in
// src/aquarium/fishSchool.ts.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const URL_BASE = process.env.CORAL_URL ?? 'http://localhost:5199/'
const QUERY = process.env.CORAL_QUERY ?? '?species=coral'

mkdirSync('scripts/shots', { recursive: true })

const browser = await chromium.launch({
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--ignore-gpu-blocklist',
  ],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })

page.on('console', (m) => console.log(`[${m.type()}] ${m.text()}`))
page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`))
page.on('requestfailed', (r) => console.log(`[reqfail] ${r.url()} ${r.failure()?.errorText}`))

await page.goto(URL_BASE + QUERY, { waitUntil: 'load' })

for (let t = 0; t <= 40; t += 4) {
  await page.waitForTimeout(4000)
  const snap = await page.evaluate(() => globalThis.__fishDebug?.() ?? null)
  console.log(`t=${t + 4}s`, JSON.stringify(snap))
  await page.screenshot({ path: `scripts/shots/coral-${String(t + 4).padStart(2, '0')}s.png` })
}

await browser.close()
