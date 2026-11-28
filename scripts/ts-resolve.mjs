/** Preload entry: node --import ./scripts/ts-resolve.mjs <script.ts> */
import { register } from 'node:module'

register('./ts-resolve-hooks.mjs', import.meta.url)
