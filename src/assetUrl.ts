/**
 * Resolve files served from public/ against Vite's base so the site also works
 * when deployed under a sub-path (GitHub Pages). `import.meta.env` is absent
 * when these modules are imported by the node verify scripts.
 */
export const basePath: string = (import.meta.env?.BASE_URL ?? '/').replace(/\/+$/, '')

export function assetUrl(path: string): string {
  return `${basePath}/${path.replace(/^\/+/, '')}`
}
