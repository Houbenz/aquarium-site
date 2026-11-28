// GitHub Pages has no SPA rewrite: serve index.html for deep links via 404.html.
import { copyFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const dist = fileURLToPath(new URL('../dist/', import.meta.url))
await copyFile(`${dist}index.html`, `${dist}404.html`)
console.log('spa-fallback: dist/404.html written')
