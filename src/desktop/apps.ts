import { basePath } from '../assetUrl'
import {
  career,
  education,
  findProject,
  person,
  projects,
  skillGroups,
} from '../content/portfolio'
import type { AppDefinition, AppId } from '../wm/types'
import { icons, projectIcon } from './icons'

export const apps: Record<Exclude<AppId, 'project'>, AppDefinition> & { project: AppDefinition } = {
  welcome: {
    id: 'welcome',
    title: 'Welcome',
    icon: icons.welcome,
    route: '/',
    documentTitle: `${person.name} — Desktop`,
    defaultSize: { w: 480, h: 360 },
    minSize: { w: 320, h: 280 },
    desktopIcon: true,
    iconLabel: 'Welcome',
    menuGroup: 'view',
  },
  about: {
    id: 'about',
    title: 'About.txt',
    icon: icons.about,
    route: '/about',
    documentTitle: `About — ${person.name}`,
    defaultSize: { w: 520, h: 420 },
    minSize: { w: 300, h: 240 },
    desktopIcon: true,
    iconLabel: 'About.txt',
    menuGroup: 'portfolio',
  },
  career: {
    id: 'career',
    title: 'Career',
    icon: icons.career,
    route: '/career',
    documentTitle: `Career — ${person.name}`,
    defaultSize: { w: 560, h: 520 },
    minSize: { w: 340, h: 300 },
    desktopIcon: true,
    iconLabel: 'Career',
    menuGroup: 'portfolio',
  },
  skills: {
    id: 'skills',
    title: 'Skills',
    icon: icons.skills,
    route: '/skills',
    documentTitle: `Skills — ${person.name}`,
    defaultSize: { w: 480, h: 440 },
    minSize: { w: 300, h: 280 },
    desktopIcon: true,
    iconLabel: 'Skills',
    menuGroup: 'portfolio',
  },
  projects: {
    id: 'projects',
    title: 'Projects',
    icon: icons.projects,
    route: '/projects',
    documentTitle: `Projects — ${person.name}`,
    defaultSize: { w: 560, h: 420 },
    minSize: { w: 340, h: 280 },
    desktopIcon: true,
    iconLabel: 'Projects',
    menuGroup: 'projects',
  },
  project: {
    id: 'project',
    title: 'Project',
    icon: icons.file,
    route: (meta) => `/projects/${meta?.slug ?? ''}`,
    documentTitle: (meta) => {
      const p = meta?.slug ? findProject(meta.slug) : undefined
      return p ? `${p.name} — ${person.name}` : `Project — ${person.name}`
    },
    defaultSize: { w: 480, h: 380 },
    minSize: { w: 300, h: 240 },
    desktopIcon: false,
    menuGroup: 'projects',
  },
  education: {
    id: 'education',
    title: 'Education',
    icon: icons.education,
    route: '/education',
    documentTitle: `Education — ${person.name}`,
    defaultSize: { w: 500, h: 380 },
    minSize: { w: 300, h: 240 },
    desktopIcon: true,
    iconLabel: 'Education',
    menuGroup: 'portfolio',
  },
  contact: {
    id: 'contact',
    title: 'Mail',
    icon: icons.contact,
    route: '/contact',
    documentTitle: `Contact — ${person.name}`,
    defaultSize: { w: 440, h: 480 },
    minSize: { w: 320, h: 360 },
    maxSize: { w: 560, h: 640 },
    resizable: true,
    desktopIcon: true,
    iconLabel: 'Mail',
    menuGroup: 'portfolio',
  },
  cv: {
    id: 'cv',
    title: 'README.md',
    icon: icons.cv,
    route: '/cv',
    documentTitle: `CV — ${person.name}`,
    defaultSize: { w: 560, h: 560 },
    minSize: { w: 340, h: 320 },
    desktopIcon: true,
    iconLabel: 'README.md',
    menuGroup: 'portfolio',
  },
  shortcuts: {
    id: 'shortcuts',
    title: 'Keyboard Shortcuts',
    icon: icons.shortcuts,
    route: '/',
    documentTitle: `Shortcuts — ${person.name}`,
    defaultSize: { w: 420, h: 400 },
    minSize: { w: 300, h: 280 },
    desktopIcon: false,
    menuGroup: 'help',
  },
}

export const desktopIconOrder: AppId[] = [
  'welcome',
  'about',
  'career',
  'skills',
  'projects',
  'education',
  'contact',
  'cv',
]

export type OpenAppFn = (appId: AppId, meta?: Record<string, string>) => void

/** Structural scroll-container classes that must survive content swaps. */
const SCROLL_HOST_CLASSES = ['window-body', 'sheet-body'] as const

export function renderAppContent(
  appId: AppId,
  host: HTMLElement,
  openApp: OpenAppFn,
  meta?: Record<string, string>,
): void {
  host.replaceChildren()
  const preserved = SCROLL_HOST_CLASSES.filter((c) => host.classList.contains(c))
  host.className = [...preserved, 'app-content', `app-${appId}`].join(' ')

  switch (appId) {
    case 'welcome':
      host.append(renderWelcome(openApp))
      break
    case 'about':
      host.append(renderAbout())
      break
    case 'career':
      host.append(renderCareer(openApp))
      break
    case 'skills':
      host.append(renderSkills())
      break
    case 'projects':
      host.append(renderProjects(openApp))
      break
    case 'project':
      host.append(renderProjectDetail(meta?.slug ?? '', openApp))
      break
    case 'education':
      host.append(renderEducation())
      break
    case 'contact':
      host.append(renderContact())
      break
    case 'cv':
      host.append(renderCv())
      break
    case 'shortcuts':
      host.append(renderShortcuts())
      break
  }
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function renderWelcome(openApp: OpenAppFn): HTMLElement {
  const root = el('div', 'welcome-app')
  root.append(el('p', 'welcome-eyebrow', person.location))
  root.append(el('h1', 'welcome-name', person.name))
  root.append(el('p', 'welcome-title', person.title))
  root.append(el('p', 'welcome-pitch', person.pitch))
  const actions = el('div', 'welcome-actions')
  const btns: { label: string; app: AppId }[] = [
    { label: 'About', app: 'about' },
    { label: 'Career', app: 'career' },
    { label: 'Projects', app: 'projects' },
  ]
  for (const b of btns) {
    const btn = el('button', 'os-btn', b.label)
    btn.type = 'button'
    btn.addEventListener('click', () => openApp(b.app))
    actions.append(btn)
  }
  root.append(actions)
  return root
}

function renderAbout(): HTMLElement {
  const root = el('div', 'doc-app')
  const pre = el('pre', 'doc-body')
  pre.textContent = `About.txt — ${person.name}\n${'─'.repeat(40)}\n\n${person.about}\n\n— ${person.title}\n  ${person.location}\n\nCredits\n${'─'.repeat(40)}\nSmall 3D fish model by RBG_illustrations (CC BY 4.0)\nhttps://sketchfab.com/3d-models/lowpoly-fish-846b8fd265ce418787e10dcd98423c0e\n\ncoral fish by polyplant3d (Sketchfab), CC-BY-4.0\nhttps://sketchfab.com/3d-models/coral-fish-ea8d002da75a4dd09658b962722279c5\n\nReef models: Coral Reef and Underwater Scenery pack from 3dassets.dev (CC0 1.0)\nhttps://3dassets.dev/packs/underwater-reef-worlds\n\nSeafloor photo by Jess Loiterton on Pexels (Pexels License)\nhttps://www.pexels.com/photo/clear-blue-ocean-underwater-5231680/\n\n3D icons from 3dicons.co by Vijay Verma (CC0 1.0)\nhttps://3dicons.co`
  root.append(pre)
  return root
}

function renderCareer(openApp: OpenAppFn): HTMLElement {
  const root = el('div', 'career-app')
  root.append(el('h2', 'app-heading', 'Career'))
  const list = el('ol', 'timeline')
  for (const role of career) {
    const item = el('li', 'timeline-item')
    item.id = `role-${role.id}`
    const meta = el('div', 'timeline-meta')
    meta.append(el('h3', undefined, role.company))
    meta.append(el('span', 'role', role.role))
    const time = el('time', undefined, role.period)
    meta.append(time)
    item.append(meta)
    const ul = el('ul')
    for (const b of role.bullets) {
      ul.append(el('li', undefined, b))
    }
    item.append(ul)
    if (role.projects?.length) {
      item.append(el('p', 'notable-label', 'Notable applications'))
      const notable = el('ul', 'notable')
      for (const p of role.projects) {
        const li = el('li')
        const btn = el('button', 'linkish', p.name)
        btn.type = 'button'
        const slug = projects.find((x) => x.name === p.name)?.slug
        if (slug) btn.addEventListener('click', () => openApp('project', { slug }))
        li.append(btn)
        li.append(document.createTextNode(` — ${p.blurb}`))
        notable.append(li)
      }
      item.append(notable)
    }
    list.append(item)
  }
  root.append(list)
  return root
}

function renderSkills(): HTMLElement {
  const root = el('div', 'skills-app')
  root.append(el('h2', 'app-heading', 'System toolkit'))
  root.append(el('p', 'app-lede', 'Languages, frameworks, and delivery tools in active use.'))
  for (const group of skillGroups) {
    const section = el('section', 'skill-group')
    section.append(el('h3', undefined, group.title))
    const ul = el('ul', 'skills')
    for (const s of group.items) {
      const li = el('li')
      li.id = `skill-${s.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
      li.textContent = s
      ul.append(li)
    }
    section.append(ul)
    root.append(section)
  }
  return root
}

function renderProjects(openApp: OpenAppFn): HTMLElement {
  const root = el('div', 'projects-app')
  root.append(el('h2', 'app-heading', 'Projects'))
  root.append(el('p', 'app-lede', 'Freelance applications from 2018–2022.'))
  const grid = el('div', 'file-grid')
  for (const p of projects) {
    const btn = el('button', 'file-card')
    btn.type = 'button'
    btn.innerHTML = `${projectIcon(p.slug)}<span class="file-name">${p.name}</span><span class="file-blurb">${p.blurb}</span>`
    btn.addEventListener('click', () => openApp('project', { slug: p.slug }))
    grid.append(btn)
  }
  root.append(grid)
  return root
}

function renderProjectDetail(slug: string, openApp: OpenAppFn): HTMLElement {
  const root = el('div', 'project-app')
  const p = findProject(slug)
  if (!p) {
    root.append(el('p', undefined, 'Project not found.'))
    const back = el('button', 'os-btn', 'Back to Projects')
    back.type = 'button'
    back.addEventListener('click', () => openApp('projects'))
    root.append(back)
    return root
  }
  root.append(el('h2', 'app-heading', p.name))
  root.append(el('p', 'app-lede', p.blurb))
  root.append(el('p', 'project-context', p.context))
  const stack = el('ul', 'skills')
  for (const s of p.stack) stack.append(el('li', undefined, s))
  root.append(el('h3', undefined, 'Stack'))
  root.append(stack)
  return root
}

function renderEducation(): HTMLElement {
  const root = el('div', 'edu-app')
  root.append(el('h2', 'app-heading', 'Education'))
  const ul = el('ul', 'edu-list')
  for (const e of education) {
    const li = el('li')
    li.append(el('h3', undefined, e.school))
    const p = el('p')
    p.append(document.createTextNode(e.degree + ' '))
    p.append(el('span', 'edu-dates', e.dates))
    li.append(p)
    ul.append(li)
  }
  root.append(ul)
  return root
}

function renderContact(): HTMLElement {
  const root = el('div', 'contact-app')
  root.append(el('h2', 'app-heading', 'New message'))
  root.append(
    el(
      'p',
      'app-lede',
      'No mail server on this desktop — sending opens your email client via mailto:.',
    ),
  )
  const links = el('ul', 'contact-links')
  const mail = el('li')
  const mailA = el('a', undefined, person.email)
  mailA.href = `mailto:${person.email}`
  mail.append(mailA)
  links.append(mail)
  const li = el('li')
  const a = el('a', undefined, 'LinkedIn')
  a.href = person.linkedin
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  li.append(a)
  links.append(li)
  root.append(links)

  const form = el('form', 'mail-form')
  form.setAttribute('novalidate', '')

  const nameLabel = el('label', undefined, 'Name')
  const nameInput = el('input')
  nameInput.type = 'text'
  nameInput.name = 'name'
  nameInput.required = true
  nameInput.autocomplete = 'name'
  nameLabel.append(nameInput)

  const emailLabel = el('label', undefined, 'Email')
  const emailInput = el('input')
  emailInput.type = 'email'
  emailInput.name = 'email'
  emailInput.required = true
  emailInput.autocomplete = 'email'
  emailLabel.append(emailInput)

  const msgLabel = el('label', undefined, 'Message')
  const msgInput = el('textarea')
  msgInput.name = 'message'
  msgInput.rows = 5
  msgInput.required = true
  msgLabel.append(msgInput)

  const submit = el('button', 'os-btn', 'Open in mail app')
  submit.type = 'submit'

  form.append(nameLabel, emailLabel, msgLabel, submit)
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    const name = nameInput.value.trim()
    const email = emailInput.value.trim()
    const message = msgInput.value.trim()
    if (!name || !email || !message) return
    const subject = encodeURIComponent(`Portfolio contact from ${name}`)
    const body = encodeURIComponent(`${message}\n\n— ${name}\n${email}`)
    window.location.href = `mailto:${person.email}?subject=${subject}&body=${body}`
  })
  root.append(form)
  return root
}

function renderCv(): HTMLElement {
  const root = el('div', 'cv-app')
  const pre = el('article', 'cv-doc')
  const h1 = el('h1', undefined, person.name)
  pre.append(h1)
  pre.append(el('p', 'cv-title', `${person.title} · ${person.location}`))
  pre.append(el('p', undefined, person.email))
  pre.append(el('h2', undefined, 'About'))
  pre.append(el('p', undefined, person.about))
  pre.append(el('h2', undefined, 'Experience'))
  for (const role of career) {
    const block = el('section', 'cv-role')
    block.append(el('h3', undefined, `${role.role} — ${role.company}`))
    block.append(el('p', 'cv-period', role.period))
    const ul = el('ul')
    for (const b of role.bullets) ul.append(el('li', undefined, b))
    block.append(ul)
    if (role.projects) {
      const pl = el('ul', 'notable')
      for (const p of role.projects) {
        pl.append(el('li', undefined, `${p.name} — ${p.blurb}`))
      }
      block.append(pl)
    }
    pre.append(block)
  }
  pre.append(el('h2', undefined, 'Skills'))
  pre.append(el('p', undefined, skillGroups.flatMap((g) => g.items).join(' · ')))
  pre.append(el('h2', undefined, 'Education'))
  for (const e of education) {
    const block = el('section')
    block.append(el('h3', undefined, e.school))
    block.append(el('p', undefined, `${e.degree} (${e.dates})`))
    pre.append(block)
  }
  pre.append(el('h2', undefined, 'Credits'))
  const credit = el('p')
  credit.append(document.createTextNode('Small 3D fish model by '))
  const author = el('a')
  author.href = 'https://sketchfab.com/RBG_illustrations'
  author.target = '_blank'
  author.rel = 'noopener noreferrer'
  author.textContent = 'RBG_illustrations'
  credit.append(author)
  credit.append(document.createTextNode(' — '))
  const model = el('a')
  model.href = 'https://sketchfab.com/3d-models/lowpoly-fish-846b8fd265ce418787e10dcd98423c0e'
  model.target = '_blank'
  model.rel = 'noopener noreferrer'
  model.textContent = 'Lowpoly Fish'
  credit.append(model)
  credit.append(document.createTextNode(' — '))
  const license = el('a')
  license.href = 'https://creativecommons.org/licenses/by/4.0/'
  license.target = '_blank'
  license.rel = 'noopener noreferrer'
  license.textContent = 'CC BY 4.0'
  credit.append(license)
  pre.append(credit)

  const coralCredit = el('p')
  const coralModel = el('a')
  coralModel.href = 'https://sketchfab.com/3d-models/coral-fish-ea8d002da75a4dd09658b962722279c5'
  coralModel.target = '_blank'
  coralModel.rel = 'noopener noreferrer'
  coralModel.textContent = 'coral fish'
  coralCredit.append(coralModel)
  coralCredit.append(document.createTextNode(' by '))
  const coralAuthor = el('a')
  coralAuthor.href = 'https://sketchfab.com/polyplant3d'
  coralAuthor.target = '_blank'
  coralAuthor.rel = 'noopener noreferrer'
  coralAuthor.textContent = 'polyplant3d'
  coralCredit.append(coralAuthor)
  coralCredit.append(document.createTextNode(' (Sketchfab) — '))
  const coralLicense = el('a')
  coralLicense.href = 'https://creativecommons.org/licenses/by/4.0/'
  coralLicense.target = '_blank'
  coralLicense.rel = 'noopener noreferrer'
  coralLicense.textContent = 'CC-BY-4.0'
  coralCredit.append(coralLicense)
  pre.append(coralCredit)

  const reefCredit = el('p')
  reefCredit.append(document.createTextNode('Reef models: '))
  const reefPack = el('a')
  reefPack.href = 'https://3dassets.dev/packs/underwater-reef-worlds'
  reefPack.target = '_blank'
  reefPack.rel = 'noopener noreferrer'
  reefPack.textContent = 'Coral Reef and Underwater Scenery'
  reefCredit.append(reefPack)
  reefCredit.append(document.createTextNode(' from 3dassets.dev — '))
  const reefLicense = el('a')
  reefLicense.href = 'https://creativecommons.org/publicdomain/zero/1.0/'
  reefLicense.target = '_blank'
  reefLicense.rel = 'noopener noreferrer'
  reefLicense.textContent = 'CC0 1.0'
  reefCredit.append(reefLicense)
  pre.append(reefCredit)

  const seafloorCredit = el('p')
  seafloorCredit.append(document.createTextNode('Seafloor photo by Jess Loiterton on '))
  const pexels = el('a')
  pexels.href = 'https://www.pexels.com/photo/clear-blue-ocean-underwater-5231680/'
  pexels.target = '_blank'
  pexels.rel = 'noopener noreferrer'
  pexels.textContent = 'Pexels'
  seafloorCredit.append(pexels)
  seafloorCredit.append(document.createTextNode(' — Pexels License'))
  pre.append(seafloorCredit)

  const iconsCredit = el('p')
  iconsCredit.append(document.createTextNode('3D icons from '))
  const iconsSite = el('a')
  iconsSite.href = 'https://3dicons.co'
  iconsSite.target = '_blank'
  iconsSite.rel = 'noopener noreferrer'
  iconsSite.textContent = '3dicons.co'
  iconsCredit.append(iconsSite)
  iconsCredit.append(document.createTextNode(' by Vijay Verma — '))
  const iconsLicense = el('a')
  iconsLicense.href = 'https://creativecommons.org/publicdomain/zero/1.0/'
  iconsLicense.target = '_blank'
  iconsLicense.rel = 'noopener noreferrer'
  iconsLicense.textContent = 'CC0 1.0'
  iconsCredit.append(iconsLicense)
  pre.append(iconsCredit)
  root.append(pre)
  return root
}

function renderShortcuts(): HTMLElement {
  const root = el('div', 'shortcuts-app')
  root.append(el('h2', 'app-heading', 'Keyboard shortcuts'))
  const table = el('table', 'shortcut-table')
  const rows: [string, string][] = [
    ['⌘/Ctrl + K  or  /', 'Command palette'],
    ['?  or  .', 'This shortcuts window'],
    ['Backspace  or  Alt + ←', 'Back in folder window'],
    ['Shift + W', 'Close focused window'],
    ['Shift + X', 'Close all windows'],
    ['Shift + ← / →', 'Snap window left / right'],
    ['Esc', 'Close palette, then focused window'],
    ['Enter / Space', 'Activate focused icon'],
  ]
  for (const [keys, desc] of rows) {
    const tr = el('tr')
    const kd = el('td', 'keys', keys)
    const dd = el('td', undefined, desc)
    tr.append(kd, dd)
    table.append(tr)
  }
  root.append(table)
  return root
}

/** Drop Vite's base so routes stay base-agnostic when hosted under a sub-path. */
function stripBase(pathname: string): string {
  if (!basePath) return pathname
  if (pathname === basePath) return '/'
  return pathname.startsWith(`${basePath}/`) ? pathname.slice(basePath.length) : pathname
}

/** Turn an in-app route into a browser URL under Vite's base. */
export function urlForRoute(path: string): string {
  return `${basePath}${path || '/'}`
}

export function resolveRoute(pathname: string): { appId: AppId; meta?: Record<string, string> } | null {
  const path = stripBase(pathname).replace(/\/+$/, '') || '/'
  if (path === '/' || path === '') return { appId: 'welcome' }
  if (path === '/about') return { appId: 'about' }
  if (path === '/career') return { appId: 'career' }
  if (path === '/skills') return { appId: 'skills' }
  if (path === '/projects') return { appId: 'projects' }
  if (path === '/education') return { appId: 'education' }
  if (path === '/contact') return { appId: 'contact' }
  if (path === '/cv') return { appId: 'cv' }
  const projectMatch = path.match(/^\/projects\/([a-z0-9-]+)$/)
  if (projectMatch) {
    const slug = projectMatch[1]
    if (findProject(slug)) return { appId: 'project', meta: { slug } }
  }
  return null
}

export function routeFor(appId: AppId, meta?: Record<string, string>): string {
  const def = apps[appId]
  return typeof def.route === 'function' ? def.route(meta) : def.route
}

export function documentTitleFor(appId: AppId, meta?: Record<string, string>): string {
  const def = apps[appId]
  return typeof def.documentTitle === 'function' ? def.documentTitle(meta) : def.documentTitle
}

export function titleFor(appId: AppId, meta?: Record<string, string>): string {
  if (appId === 'project' && meta?.slug) {
    return findProject(meta.slug)?.name ?? apps.project.title
  }
  return apps[appId].title
}

/** Resolve icon markup for an app (project windows use per-slug icons). */
export function iconFor(appId: AppId, meta?: Record<string, string>, open = false): string {
  if (appId === 'project' && meta?.slug) return projectIcon(meta.slug)
  if (appId === 'projects' && open) return icons.projectsOpen
  return apps[appId].icon
}

/** Apps that share one explorer window (folder → child navigates in place). */
export function isFolderFamily(appId: AppId): boolean {
  return appId === 'projects' || appId === 'project'
}

export function canNavigateInPlace(from: AppId, to: AppId): boolean {
  return isFolderFamily(from) && isFolderFamily(to)
}
