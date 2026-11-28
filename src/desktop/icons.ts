/** Glass-style icons from with icons (MIT) — see LICENSE-withicons.txt */

import appWindowUrl from '../assets/icons/glass/app-window.svg'
import briefcaseUrl from '../assets/icons/glass/briefcase.svg'
import carUrl from '../assets/icons/glass/car.svg'
import codeUrl from '../assets/icons/glass/code.svg'
import fileCodeUrl from '../assets/icons/glass/file-code.svg'
import fileTextUrl from '../assets/icons/glass/file-text.svg'
import folderOpenUrl from '../assets/icons/glass/folder-open.svg'
import folderUrl from '../assets/icons/glass/folder.svg'
import gamepadUrl from '../assets/icons/glass/gamepad.svg'
import graduationCapUrl from '../assets/icons/glass/graduation-cap.svg'
import homeUrl from '../assets/icons/glass/home.svg'
import keyboardUrl from '../assets/icons/glass/keyboard.svg'
import mailUrl from '../assets/icons/glass/mail.svg'
import scanTextUrl from '../assets/icons/glass/scan-text.svg'
import searchUrl from '../assets/icons/glass/search.svg'
import shoppingBagUrl from '../assets/icons/glass/shopping-bag.svg'
import toolboxUrl from '../assets/icons/glass/toolbox.svg'
import trophyUrl from '../assets/icons/glass/trophy.svg'
import userUrl from '../assets/icons/glass/user.svg'

/**
 * Use <img> so each instance has its own SVG document (gradient ids stay unique).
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
  folderOpen: folderOpenUrl,
  graduationCap: graduationCapUrl,
  mail: mailUrl,
  fileText: fileTextUrl,
  fileCode: fileCodeUrl,
  search: searchUrl,
  appWindow: appWindowUrl,
  home: homeUrl,
  keyboard: keyboardUrl,
  code: codeUrl,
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
  projectsOpen: img(folderOpenUrl),
  education: img(graduationCapUrl),
  contact: img(mailUrl),
  cv: img(fileTextUrl),
  search: img(searchUrl),
  windows: img(appWindowUrl),
  welcome: img(homeUrl),
  file: img(fileCodeUrl),
  shortcuts: img(keyboardUrl),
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
  return img(projectIconBySlug[slug] ?? codeUrl)
}
