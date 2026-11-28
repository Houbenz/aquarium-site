/**
 * Desktop / app icons: 3D webp from 3dicons.co (CC0) — see src/assets/icons/3d/LICENSE-3dicons.txt
 * Chrome-only glass SVGs (app-window) from withicons (MIT) — see LICENSE-withicons.txt
 */

import appWindowUrl from '../assets/icons/glass/app-window.svg'
import briefcaseUrl from '../assets/icons/3d/briefcase.webp'
import carUrl from '../assets/icons/3d/car.webp'
import clockUrl from '../assets/icons/3d/clock.webp'
import educationUrl from '../assets/icons/3d/education.webp'
import fileCodeUrl from '../assets/icons/3d/file-code.webp'
import fileTextUrl from '../assets/icons/3d/file-text.webp'
import folderUrl from '../assets/icons/3d/folder.webp'
import gamepadUrl from '../assets/icons/3d/gamepad.webp'
import homeUrl from '../assets/icons/3d/home.webp'
import mailUrl from '../assets/icons/3d/mail.webp'
import scanTextUrl from '../assets/icons/3d/scan-text.webp'
import searchUrl from '../assets/icons/3d/search.webp'
import shoppingBagUrl from '../assets/icons/3d/shopping-bag.webp'
import toolboxUrl from '../assets/icons/3d/toolbox.webp'
import trophyUrl from '../assets/icons/3d/trophy.webp'
import userUrl from '../assets/icons/3d/user.webp'

/**
 * Use <img> so each instance has its own asset document.
 * alt="" — parents carry accessible names (aria-label / visible text).
 */
function img(src: string): string {
  return `<img class="glass-icon" src="${src}" width="24" height="24" alt="" draggable="false" />`
}

export const iconUrls = {
  user: userUrl,
  briefcase: briefcaseUrl,
  toolbox: toolboxUrl,
  folder: folderUrl,
  folderOpen: folderUrl,
  education: educationUrl,
  mail: mailUrl,
  fileText: fileTextUrl,
  fileCode: fileCodeUrl,
  search: searchUrl,
  appWindow: appWindowUrl,
  home: homeUrl,
  clock: clockUrl,
  gamepad: gamepadUrl,
  car: carUrl,
  shoppingBag: shoppingBagUrl,
  scanText: scanTextUrl,
  trophy: trophyUrl,
} as const

export const icons = {
  home: img(homeUrl),
  about: img(userUrl),
  career: img(briefcaseUrl),
  skills: img(toolboxUrl),
  projects: img(folderUrl),
  projectsOpen: img(folderUrl),
  education: img(educationUrl),
  contact: img(mailUrl),
  cv: img(fileTextUrl),
  search: img(searchUrl),
  windows: img(appWindowUrl),
  welcome: img(homeUrl),
  file: img(fileCodeUrl),
  shortcuts: img(clockUrl),
} as const

export type IconName = keyof typeof icons

const projectIconBySlug: Record<string, string> = {
  'life-simulator': gamepadUrl,
  'win-your-car': carUrl,
  mkshop: shoppingBagUrl,
  'text-capture-ocr': scanTextUrl,
  'usm-annaba': trophyUrl,
}

export function projectIcon(slug: string): string {
  return img(projectIconBySlug[slug] ?? fileCodeUrl)
}
