import { Aquarium } from '../aquarium/Aquarium'
import { fishCounts } from '../aquarium/config'
import {
  career as careerRoles,
  projects as projectList,
  skillGroups as skillGroupList,
} from '../content/portfolio'
import { MENU_BAR_HEIGHT, WindowManager } from '../wm/WindowManager'
import type { AppId, DesktopBounds, WindowState } from '../wm/types'
import {
  apps,
  canNavigateInPlace,
  desktopIconOrder,
  documentTitleFor,
  iconFor,
  isFolderFamily,
  renderAppContent,
  resolveRoute,
  routeFor,
  titleFor,
} from './apps'
import { iconUrls, icons } from './icons'

const MOBILE_MQ = '(max-width: 767px)'
const REDUCED_MQ = '(prefers-reduced-motion: reduce)'

type IconPos = { x: number; y: number }

type NavEntry = {
  appId: AppId
  title: string
  route: string
  meta?: Record<string, string>
}

const NAV_BACK_SVG =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M9.8 3.2a.75.75 0 0 1 0 1.06L6.06 8l3.74 3.74a.75.75 0 1 1-1.06 1.06l-4.27-4.27a.75.75 0 0 1 0-1.06l4.27-4.27a.75.75 0 0 1 1.06 0Z"/></svg>'

export class Desktop {
  private readonly root: HTMLElement
  private readonly wm = new WindowManager()
  private aquarium: Aquarium | null = null
  private menuBar!: HTMLElement
  private desktopArea!: HTMLElement
  private iconLayer!: HTMLElement
  private windowLayer!: HTMLElement
  private sheetLayer!: HTMLElement
  private paletteEl: HTMLElement | null = null
  private contextEl: HTMLElement | null = null
  private taskListEl: HTMLElement | null = null
  private clockEl!: HTMLTimeElement
  private focusedTitleEl!: HTMLElement
  private trayEl!: HTMLElement
  private isMobile = false
  private reducedMotion = false
  private iconPositions = new Map<string, IconPos>()
  private windowEls = new Map<string, HTMLElement>()
  /** Per-window folder navigation stacks (previous locations). */
  private navHistory = new Map<string, NavEntry[]>()
  private sheetNavHistory: NavEntry[] = []
  private sheetCurrent: NavEntry | null = null
  private suppressRoute = false
  private qualityLow = false

  constructor(root: HTMLElement, aquariumContainer: HTMLElement) {
    this.root = root
    this.isMobile = window.matchMedia(MOBILE_MQ).matches
    this.reducedMotion = window.matchMedia(REDUCED_MQ).matches
    this.loadIconPositions()
    this.buildChrome()
    this.aquarium = new Aquarium(aquariumContainer, {
      onDesktop: true,
      reducedMotion: this.reducedMotion,
    })
    this.bindGlobal()
    this.wm.subscribe((windows, focusedId) => this.renderWindows(windows, focusedId))
    this.syncFromLocation(true)
    this.startClock()
    this.updateAquariumQuality()
  }

  private bounds(): DesktopBounds {
    return {
      top: MENU_BAR_HEIGHT,
      left: 0,
      right: 0,
      bottom: 0,
      width: window.innerWidth,
      height: window.innerHeight,
    }
  }

  private buildChrome(): void {
    this.root.replaceChildren()
    this.root.className = 'os-root' + (this.isMobile ? ' is-mobile' : '')

    this.menuBar = document.createElement('header')
    this.menuBar.className = 'menu-bar'
    this.menuBar.setAttribute('role', 'banner')

    const left = document.createElement('div')
    left.className = 'menu-bar-left'

    const logoBtn = document.createElement('button')
    logoBtn.type = 'button'
    logoBtn.className = 'menu-logo'
    logoBtn.setAttribute('aria-label', 'Home menu')
    logoBtn.setAttribute('aria-haspopup', 'true')
    logoBtn.innerHTML = `<span class="logo-mark" aria-hidden="true">◇</span><span class="logo-text">HB</span>`
    logoBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      this.toggleStartMenu(logoBtn)
    })
    left.append(logoBtn)

    const menus = document.createElement('nav')
    menus.className = 'menu-nav'
    menus.setAttribute('aria-label', 'Desktop menus')
    for (const [label, items] of [
      ['Portfolio', ['about', 'career', 'skills', 'education', 'contact', 'cv'] as AppId[]],
      ['Projects', ['projects'] as AppId[]],
      ['View', ['welcome'] as AppId[]],
      ['Help', ['shortcuts'] as AppId[]],
    ] as const) {
      const wrap = document.createElement('div')
      wrap.className = 'menu-item-wrap'
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'menu-item'
      btn.textContent = label
      btn.setAttribute('aria-haspopup', 'true')
      const dropdown = document.createElement('div')
      dropdown.className = 'menu-dropdown'
      dropdown.hidden = true
      for (const id of items) {
        const item = document.createElement('button')
        item.type = 'button'
        item.className = 'menu-dropdown-item'
        item.innerHTML = `${iconFor(id)}<span>${apps[id].title}</span>`
        item.addEventListener('click', () => {
          this.openApp(id, undefined, 'push')
          dropdown.hidden = true
          btn.setAttribute('aria-expanded', 'false')
        })
        dropdown.append(item)
      }
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        const open = dropdown.hidden
        this.closeAllMenus()
        dropdown.hidden = !open
        btn.setAttribute('aria-expanded', String(open))
      })
      btn.setAttribute('aria-expanded', 'false')
      wrap.append(btn, dropdown)
      menus.append(wrap)
    }
    left.append(menus)

    this.focusedTitleEl = document.createElement('div')
    this.focusedTitleEl.className = 'menu-focused-title'
    this.focusedTitleEl.setAttribute('aria-live', 'polite')

    const right = document.createElement('div')
    right.className = 'menu-bar-right'

    this.trayEl = document.createElement('div')
    this.trayEl.className = 'menu-tray'
    this.trayEl.setAttribute('aria-label', 'Open apps')

    const searchBtn = document.createElement('button')
    searchBtn.type = 'button'
    searchBtn.className = 'menu-icon-btn'
    searchBtn.setAttribute('aria-label', 'Search')
    searchBtn.innerHTML = icons.search
    searchBtn.addEventListener('click', () => this.openPalette())

    const winsBtn = document.createElement('button')
    winsBtn.type = 'button'
    winsBtn.className = 'menu-icon-btn'
    winsBtn.setAttribute('aria-label', 'Open windows')
    winsBtn.innerHTML = icons.windows
    winsBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      this.toggleTaskList(winsBtn)
    })

    this.clockEl = document.createElement('time')
    this.clockEl.className = 'menu-clock'
    this.clockEl.dateTime = ''

    right.append(this.trayEl, searchBtn, winsBtn, this.clockEl)
    this.menuBar.append(left, this.focusedTitleEl, right)

    this.desktopArea = document.createElement('div')
    this.desktopArea.className = 'desktop-area'
    this.desktopArea.setAttribute('role', 'main')

    this.iconLayer = document.createElement('div')
    this.iconLayer.className = 'icon-layer'
    this.iconLayer.setAttribute('role', 'list')
    this.iconLayer.setAttribute('aria-label', 'Desktop icons')

    this.windowLayer = document.createElement('div')
    this.windowLayer.className = 'window-layer'

    this.sheetLayer = document.createElement('div')
    this.sheetLayer.className = 'sheet-layer'
    this.sheetLayer.hidden = true

    this.desktopArea.append(this.iconLayer, this.windowLayer, this.sheetLayer)
    this.root.append(this.menuBar, this.desktopArea)

    this.renderIcons()

    this.desktopArea.addEventListener('contextmenu', (e) => {
      if ((e.target as HTMLElement).closest('.os-window, .sheet, .desktop-icon, .menu-bar')) return
      e.preventDefault()
      this.showContextMenu(e.clientX, e.clientY)
    })
  }

  private renderIcons(): void {
    this.iconLayer.replaceChildren()
    const startY = 16
    const gap = 96
    desktopIconOrder.forEach((appId, i) => {
      const def = apps[appId]
      if (!def.desktopIcon) return
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'desktop-icon'
      btn.setAttribute('role', 'listitem')
      btn.dataset.appId = appId
      const label = def.iconLabel ?? def.title
      btn.setAttribute('aria-label', label)
      btn.innerHTML = `<span class="desktop-icon-glyph" aria-hidden="true">${iconFor(appId)}</span><span class="desktop-icon-label">${label}</span>`

      if (appId === 'projects') {
        const glyph = btn.querySelector<HTMLImageElement>('.desktop-icon-glyph img')
        const setOpen = (open: boolean) => {
          if (glyph) glyph.src = open ? iconUrls.folderOpen : iconUrls.folder
        }
        btn.addEventListener('pointerenter', () => setOpen(true))
        btn.addEventListener('pointerleave', () => setOpen(false))
        btn.addEventListener('focus', () => setOpen(true))
        btn.addEventListener('blur', () => setOpen(false))
      }

      const saved = this.iconPositions.get(appId)
      if (!this.isMobile && saved) {
        btn.style.left = `${saved.x}px`
        btn.style.top = `${saved.y}px`
      } else if (!this.isMobile) {
        btn.style.left = '20px'
        btn.style.top = `${startY + i * gap}px`
      }

      btn.addEventListener('click', () => this.openApp(appId, undefined, 'push'))
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          this.openApp(appId, undefined, 'push')
        }
      })

      if (!this.isMobile) this.enableIconDrag(btn, appId)
      this.iconLayer.append(btn)
    })
  }

  private enableIconDrag(btn: HTMLElement, appId: string): void {
    let dragging = false
    let startX = 0
    let startY = 0
    let origX = 0
    let origY = 0
    let moved = false

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      dragging = true
      moved = false
      startX = e.clientX
      startY = e.clientY
      origX = parseFloat(btn.style.left || '20')
      origY = parseFloat(btn.style.top || '16')
      btn.setPointerCapture(e.pointerId)
      btn.classList.add('dragging')
    }
    const onMove = (e: PointerEvent) => {
      if (!dragging) return
      const dx = e.clientX - startX
      const dy = e.clientY - startY
      if (Math.abs(dx) + Math.abs(dy) > 4) moved = true
      if (!moved) return
      const x = Math.max(8, Math.min(window.innerWidth - 90, origX + dx))
      const y = Math.max(8, Math.min(window.innerHeight - MENU_BAR_HEIGHT - 90, origY + dy))
      btn.style.left = `${x}px`
      btn.style.top = `${y}px`
    }
    const onUp = (e: PointerEvent) => {
      if (!dragging) return
      dragging = false
      btn.classList.remove('dragging')
      btn.releasePointerCapture(e.pointerId)
      if (moved) {
        e.preventDefault()
        e.stopPropagation()
        const pos = { x: parseFloat(btn.style.left), y: parseFloat(btn.style.top) }
        this.iconPositions.set(appId, pos)
        this.saveIconPositions()
        // prevent click after drag
        const block = (ev: Event) => {
          ev.stopImmediatePropagation()
          btn.removeEventListener('click', block, true)
        }
        btn.addEventListener('click', block, true)
      }
    }
    btn.addEventListener('pointerdown', onDown)
    btn.addEventListener('pointermove', onMove)
    btn.addEventListener('pointerup', onUp)
    btn.addEventListener('pointercancel', onUp)
  }

  private loadIconPositions(): void {
    try {
      const raw = localStorage.getItem('hb-desktop-icons')
      if (!raw) return
      const data = JSON.parse(raw) as Record<string, IconPos>
      for (const [k, v] of Object.entries(data)) this.iconPositions.set(k, v)
    } catch {
      /* ignore */
    }
  }

  private saveIconPositions(): void {
    const obj: Record<string, IconPos> = {}
    for (const [k, v] of this.iconPositions) obj[k] = v
    try {
      localStorage.setItem('hb-desktop-icons', JSON.stringify(obj))
    } catch {
      /* ignore */
    }
  }

  openApp(appId: AppId, meta?: Record<string, string>, historyMode: 'push' | 'replace' = 'push'): void {
    const title = titleFor(appId, meta)
    const route = routeFor(appId, meta)
    const def = apps[appId]

    if (this.isMobile) {
      this.openSheet(appId, title, route, meta, historyMode)
      return
    }

    if (isFolderFamily(appId)) {
      const existing = this.wm.findFolderExplorer()
      if (existing) {
        const same =
          existing.appId === appId &&
          existing.route === route &&
          (appId !== 'project' || existing.meta?.slug === meta?.slug)
        if (same) {
          this.wm.focus(existing.id)
          if (existing.minimized) this.wm.restore(existing.id, this.bounds())
        } else if (appId === 'projects') {
          // Desktop / menu open of the folder resets to root
          this.navHistory.delete(existing.id)
          this.wm.navigate(existing.id, { appId, title, route, meta })
          this.mountWindowContent(existing.id, appId, meta)
          this.syncWindowNavBack(existing.id)
        } else {
          // Open a project into the existing explorer (keeps back stack)
          this.navigateInWindow(existing.id, appId, meta, historyMode, true)
          this.updateAquariumQuality()
          return
        }
        if (appId !== 'shortcuts') {
          this.setUrl(route, historyMode)
          document.title = documentTitleFor(appId, meta)
        }
        this.focusWindowContent(existing.id)
        this.updateAquariumQuality()
        return
      }
    }

    const win = this.wm.open({
      appId,
      title,
      route,
      meta,
      size: def.defaultSize,
      minSize: def.minSize,
      maxSize: def.maxSize,
      resizable: def.resizable,
      singleton: true,
      bounds: this.bounds(),
    })
    // Shortcuts is an overlay helper — don't clobber the URL.
    if (appId !== 'shortcuts') {
      this.setUrl(route, historyMode)
      document.title = documentTitleFor(appId, meta)
    }
    this.focusWindowContent(win.id)
    this.updateAquariumQuality()
  }

  /** Open from inside a window: folder children replace the view; others open normally. */
  private openFromWindow(windowId: string, appId: AppId, meta?: Record<string, string>): void {
    const win = this.wm.getWindows().find((w) => w.id === windowId)
    if (win && canNavigateInPlace(win.appId, appId)) {
      this.navigateInWindow(windowId, appId, meta, 'push', true)
      return
    }
    this.openApp(appId, meta, 'push')
  }

  private navigateInWindow(
    windowId: string,
    appId: AppId,
    meta: Record<string, string> | undefined,
    historyMode: 'push' | 'replace',
    recordHistory: boolean,
  ): void {
    const win = this.wm.getWindows().find((w) => w.id === windowId)
    if (!win) return

    if (recordHistory) {
      const stack = this.navHistory.get(windowId) ?? []
      stack.push({
        appId: win.appId,
        title: win.title,
        route: win.route,
        meta: win.meta ? { ...win.meta } : undefined,
      })
      this.navHistory.set(windowId, stack)
    }

    const title = titleFor(appId, meta)
    const route = routeFor(appId, meta)
    this.wm.navigate(windowId, { appId, title, route, meta })
    this.mountWindowContent(windowId, appId, meta)
    this.syncWindowNavBack(windowId)

    if (appId !== 'shortcuts') {
      this.setUrl(route, historyMode)
      document.title = documentTitleFor(appId, meta)
    }
    this.focusWindowContent(windowId)
  }

  private navigateWindowBack(windowId: string, historyMode: 'push' | 'replace' | 'none' = 'push'): void {
    const stack = this.navHistory.get(windowId)
    if (!stack?.length) return
    const prev = stack.pop()!
    if (!stack.length) this.navHistory.delete(windowId)
    else this.navHistory.set(windowId, stack)

    this.wm.navigate(windowId, {
      appId: prev.appId,
      title: prev.title,
      route: prev.route,
      meta: prev.meta,
    })
    this.mountWindowContent(windowId, prev.appId, prev.meta)
    this.syncWindowNavBack(windowId)

    if (historyMode !== 'none' && prev.appId !== 'shortcuts') {
      this.setUrl(prev.route, historyMode)
      document.title = documentTitleFor(prev.appId, prev.meta)
    }
    this.focusWindowContent(windowId)
  }

  private canGoBack(windowId: string): boolean {
    return (this.navHistory.get(windowId)?.length ?? 0) > 0
  }

  private mountWindowContent(windowId: string, appId: AppId, meta?: Record<string, string>): void {
    const el = this.windowEls.get(windowId)
    if (!el) return
    const body = el.querySelector<HTMLElement>('.window-body')
    if (!body) return
    renderAppContent(appId, body, (id, m) => this.openFromWindow(windowId, id, m), meta)
    const icon = el.querySelector('.window-title-icon')
    if (icon) icon.innerHTML = iconFor(appId, meta, appId === 'projects')
  }

  private syncWindowNavBack(windowId: string): void {
    const el = this.windowEls.get(windowId)
    const btn = el?.querySelector<HTMLButtonElement>('.window-nav-back')
    if (!btn) return
    btn.hidden = !this.canGoBack(windowId)
  }

  private openSheet(
    appId: AppId,
    title: string,
    route: string,
    meta: Record<string, string> | undefined,
    historyMode: 'push' | 'replace',
  ): void {
    const sheetOpen = !this.sheetLayer.hidden && this.sheetCurrent

    // In-place folder navigation inside an already-open sheet
    if (sheetOpen && this.sheetCurrent && canNavigateInPlace(this.sheetCurrent.appId, appId)) {
      const same =
        this.sheetCurrent.appId === appId &&
        (appId !== 'project' || this.sheetCurrent.meta?.slug === meta?.slug)
      if (!same) {
        this.sheetNavHistory.push({ ...this.sheetCurrent, meta: this.sheetCurrent.meta ? { ...this.sheetCurrent.meta } : undefined })
        this.renderSheetContent(appId, title, route, meta, historyMode)
      }
      return
    }

    this.sheetNavHistory = []
    this.renderSheetContent(appId, title, route, meta, historyMode)
  }

  private renderSheetContent(
    appId: AppId,
    title: string,
    route: string,
    meta: Record<string, string> | undefined,
    historyMode: 'push' | 'replace',
  ): void {
    this.sheetLayer.hidden = false
    this.sheetLayer.replaceChildren()
    this.sheetCurrent = { appId, title, route, meta: meta ? { ...meta } : undefined }

    const sheet = document.createElement('div')
    sheet.className = 'sheet' + (this.reducedMotion ? '' : ' sheet-enter')
    sheet.setAttribute('role', 'dialog')
    sheet.setAttribute('aria-modal', 'true')
    sheet.setAttribute('aria-label', title)

    const bar = document.createElement('div')
    bar.className = 'sheet-bar'
    const back = document.createElement('button')
    back.type = 'button'
    back.className = 'sheet-back'
    const hasNav = this.sheetNavHistory.length > 0
    back.textContent = hasNav ? 'Back' : 'Close'
    back.setAttribute('aria-label', hasNav ? 'Back' : 'Close')
    back.addEventListener('click', () => {
      if (this.sheetNavHistory.length > 0) history.back()
      else this.closeSheet()
    })
    const h = document.createElement('h1')
    h.className = 'sheet-title'
    h.textContent = title
    bar.append(back, h)

    const body = document.createElement('div')
    body.className = 'sheet-body'
    renderAppContent(appId, body, (id, m) => this.openApp(id, m, 'push'), meta)

    sheet.append(bar, body)
    this.sheetLayer.append(sheet)
    this.setUrl(route, historyMode)
    document.title = documentTitleFor(appId, meta)
    back.focus()
  }

  private navigateSheetBack(historyMode: 'push' | 'replace' | 'none' = 'push'): void {
    const prev = this.sheetNavHistory.pop()
    if (!prev) {
      this.closeSheet()
      return
    }
    this.renderSheetContent(prev.appId, prev.title, prev.route, prev.meta, historyMode === 'none' ? 'replace' : historyMode)
  }

  private closeSheet(): void {
    this.sheetLayer.hidden = true
    this.sheetLayer.replaceChildren()
    this.sheetNavHistory = []
    this.sheetCurrent = null
    this.setUrl('/', 'replace')
    document.title = documentTitleFor('welcome')
  }

  private focusWindowContent(id: string): void {
    requestAnimationFrame(() => {
      const el = this.windowEls.get(id)
      const focusable = el?.querySelector<HTMLElement>('.window-close, .window-body, .app-content')
      focusable?.focus()
    })
  }

  private setUrl(path: string, mode: 'push' | 'replace'): void {
    if (this.suppressRoute) return
    const url = path || '/'
    if (mode === 'push') history.pushState({ path: url }, '', url)
    else history.replaceState({ path: url }, '', url)
  }

  private syncFromLocation(isFirst: boolean): void {
    const path = location.pathname + (location.search || '')
    const resolved = resolveRoute(location.pathname)
    if (!resolved) {
      if (isFirst) this.openApp('welcome', undefined, 'replace')
      return
    }
    if (resolved.appId === 'welcome') {
      this.openApp('welcome', undefined, 'replace')
      return
    }
    this.openApp(resolved.appId, resolved.meta, 'replace')
    void path
  }

  private renderWindows(windows: readonly WindowState[], focusedId: string | null): void {
    if (this.isMobile) return

    const ids = new Set(windows.map((w) => w.id))
    for (const [id, el] of this.windowEls) {
      if (!ids.has(id)) {
        el.remove()
        this.windowEls.delete(id)
        this.navHistory.delete(id)
      }
    }

    for (const win of windows) {
      let el = this.windowEls.get(win.id)
      if (!el) {
        el = this.createWindowEl(win)
        this.windowEls.set(win.id, el)
        this.windowLayer.append(el)
      }
      this.applyWindowState(el, win, focusedId)
    }

    const focused = windows.find((w) => w.id === focusedId)
    this.focusedTitleEl.textContent = focused && !focused.minimized ? focused.title : ''
    this.renderTray(windows)
    this.updateAquariumQuality()
  }

  private createWindowEl(win: WindowState): HTMLElement {
    const el = document.createElement('div')
    el.className = 'os-window'
    el.dataset.windowId = win.id
    el.tabIndex = -1
    el.setAttribute('role', 'dialog')
    el.setAttribute('aria-label', win.title)

    const titleBar = document.createElement('div')
    titleBar.className = 'window-titlebar'
    titleBar.innerHTML = `
      <div class="traffic-lights">
        <button type="button" class="tl close window-close" aria-label="Close" title="Close"></button>
        <button type="button" class="tl minimize" aria-label="Minimize" title="Minimize"></button>
        <button type="button" class="tl maximize" aria-label="Maximize" title="Maximize"></button>
      </div>
      <button type="button" class="window-nav-back" aria-label="Back" title="Back" hidden>${NAV_BACK_SVG}</button>
      <div class="window-title"><span class="window-title-icon">${iconFor(win.appId, win.meta, win.appId === 'projects')}</span><span class="window-title-text"></span></div>
      <div class="window-titlebar-spacer"></div>
    `

    const body = document.createElement('div')
    body.className = 'window-body'
    body.tabIndex = 0
    renderAppContent(win.appId, body, (id, m) => this.openFromWindow(win.id, id, m), win.meta)

    el.append(titleBar, body)

    if (win.resizable) {
      for (const edge of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as const) {
        const handle = document.createElement('div')
        handle.className = `resize-handle resize-${edge}`
        handle.dataset.edge = edge
        el.append(handle)
        this.bindResize(el, handle, edge)
      }
    }

    titleBar.querySelector('.close')!.addEventListener('click', (e) => {
      e.stopPropagation()
      this.closeWindow(win.id)
    })
    titleBar.querySelector('.minimize')!.addEventListener('click', (e) => {
      e.stopPropagation()
      this.wm.minimize(win.id)
      this.syncUrlAfterCloseOrMin()
    })
    titleBar.querySelector('.maximize')!.addEventListener('click', (e) => {
      e.stopPropagation()
      this.wm.toggleMaximize(win.id, this.bounds())
    })
    titleBar.querySelector('.window-nav-back')!.addEventListener('click', (e) => {
      e.stopPropagation()
      if (!this.canGoBack(win.id)) return
      // Prefer browser back so the URL stack stays aligned with folder history
      history.back()
    })

    titleBar.addEventListener('dblclick', (e) => {
      if ((e.target as HTMLElement).closest('.traffic-lights, .window-nav-back')) return
      this.wm.toggleMaximize(win.id, this.bounds())
    })

    el.addEventListener('pointerdown', () => {
      this.wm.focus(win.id)
      const current = this.wm.getWindows().find((w) => w.id === win.id)
      if (current && current.appId !== 'shortcuts') {
        this.setUrl(current.route, 'replace')
        document.title = documentTitleFor(current.appId, current.meta)
      }
    })

    this.bindDrag(el, titleBar, win.id)
    this.syncWindowNavBack(win.id)
    return el
  }

  private applyWindowState(el: HTMLElement, win: WindowState, focusedId: string | null): void {
    el.style.display = win.minimized ? 'none' : 'flex'
    el.style.left = `${win.x}px`
    el.style.top = `${win.y}px`
    el.style.width = `${win.w}px`
    el.style.height = `${win.h}px`
    el.style.zIndex = String(win.zIndex)
    el.classList.toggle('focused', win.id === focusedId)
    el.classList.toggle('maximized', win.maximized)
    el.classList.toggle('snapped', !!win.snap)
    const titleText = el.querySelector('.window-title-text')
    if (titleText) titleText.textContent = win.title
    const icon = el.querySelector('.window-title-icon')
    if (icon) icon.innerHTML = iconFor(win.appId, win.meta, win.appId === 'projects')
    el.setAttribute('aria-label', win.title)
    this.syncWindowNavBack(win.id)
  }

  private bindDrag(el: HTMLElement, titleBar: HTMLElement, id: string): void {
    let dragging = false
    let ox = 0
    let oy = 0
    let startX = 0

    titleBar.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      if ((e.target as HTMLElement).closest('.traffic-lights, .window-nav-back')) return
      const win = this.wm.getWindows().find((w) => w.id === id)
      if (!win) return
      this.wm.focus(id)
      if (win.maximized) {
        this.wm.beginDragFromMaximized(id, e.clientX)
      }
      const current = this.wm.getWindows().find((w) => w.id === id)!
      dragging = true
      startX = e.clientX
      ox = e.clientX - current.x
      oy = e.clientY - current.y
      titleBar.setPointerCapture(e.pointerId)
      el.classList.add('dragging')
    })

    titleBar.addEventListener('pointermove', (e) => {
      if (!dragging) return
      const x = e.clientX - ox
      const y = e.clientY - oy
      this.wm.move(id, x, y, this.bounds())
      // snap preview
      const edge = 12
      el.classList.toggle('snap-preview-left', e.clientX <= edge)
      el.classList.toggle('snap-preview-right', e.clientX >= window.innerWidth - edge)
      void startX
      this.aquarium?.setDisturbance(e.clientX, e.clientY, 80)
    })

    const endDrag = (e: PointerEvent) => {
      if (!dragging) return
      dragging = false
      el.classList.remove('dragging', 'snap-preview-left', 'snap-preview-right')
      try {
        titleBar.releasePointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
      const edge = 12
      if (e.clientX <= edge) this.wm.snap(id, 'left', this.bounds())
      else if (e.clientX >= window.innerWidth - edge) this.wm.snap(id, 'right', this.bounds())
    }
    titleBar.addEventListener('pointerup', endDrag)
    titleBar.addEventListener('pointercancel', endDrag)
  }

  private bindResize(
    el: HTMLElement,
    handle: HTMLElement,
    edge: 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw',
  ): void {
    let resizing = false
    let start: { x: number; y: number; w: number; h: number; px: number; py: number } | null = null
    const id = () => el.dataset.windowId!

    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      e.stopPropagation()
      const win = this.wm.getWindows().find((w) => w.id === id())
      if (!win || win.maximized) return
      this.wm.focus(win.id)
      resizing = true
      start = { x: win.x, y: win.y, w: win.w, h: win.h, px: e.clientX, py: e.clientY }
      handle.setPointerCapture(e.pointerId)
    })

    handle.addEventListener('pointermove', (e) => {
      if (!resizing || !start) return
      const dx = e.clientX - start.px
      const dy = e.clientY - start.py
      let x = start.x
      let y = start.y
      let w = start.w
      let h = start.h
      if (edge.includes('e')) w = start.w + dx
      if (edge.includes('w')) {
        w = start.w - dx
        x = start.x + dx
      }
      if (edge.includes('s')) h = start.h + dy
      if (edge.includes('n')) {
        h = start.h - dy
        y = start.y + dy
      }
      this.wm.resize(id(), { x, y, w, h }, this.bounds())
    })

    const end = (e: PointerEvent) => {
      if (!resizing) return
      resizing = false
      start = null
      try {
        handle.releasePointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
    }
    handle.addEventListener('pointerup', end)
    handle.addEventListener('pointercancel', end)
  }

  private closeWindow(id: string): void {
    const win = this.wm.getWindows().find((w) => w.id === id)
    this.wm.close(id)
    this.navHistory.delete(id)
    if (win) {
      const focused = this.wm.getFocused()
      if (focused) {
        this.setUrl(focused.route, 'replace')
        document.title = documentTitleFor(focused.appId, focused.meta)
      } else {
        this.setUrl('/', 'replace')
        document.title = documentTitleFor('welcome')
      }
    }
    this.updateAquariumQuality()
  }

  private syncUrlAfterCloseOrMin(): void {
    const focused = this.wm.getFocused()
    if (focused) {
      this.setUrl(focused.route, 'replace')
      document.title = documentTitleFor(focused.appId, focused.meta)
    } else {
      this.setUrl('/', 'replace')
      document.title = documentTitleFor('welcome')
    }
  }

  private renderTray(windows: readonly WindowState[]): void {
    this.trayEl.replaceChildren()
    for (const win of windows) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'tray-item' + (win.minimized ? ' minimized' : '')
      btn.title = win.title
      btn.setAttribute('aria-label', win.minimized ? `Restore ${win.title}` : `Focus ${win.title}`)
      btn.innerHTML = iconFor(win.appId, win.meta, win.appId === 'projects')
      btn.addEventListener('click', () => {
        if (win.minimized) this.wm.restore(win.id, this.bounds())
        else this.wm.focus(win.id)
        if (win.appId !== 'shortcuts') {
          this.setUrl(win.route, 'replace')
          document.title = documentTitleFor(win.appId, win.meta)
        }
      })
      this.trayEl.append(btn)
    }
  }

  private updateAquariumQuality(): void {
    if (!this.aquarium) return
    const bounds = this.bounds()
    const low =
      this.wm.hasMaximized() ||
      (this.wm.visibleWindowCount() >= 3 && this.wm.coverageRatio(bounds) > 0.55)
    if (low !== this.qualityLow) {
      this.qualityLow = low
      this.aquarium.setQuality(low ? 'low' : 'high')
    }
  }

  private startClock(): void {
    const tick = () => {
      const now = new Date()
      this.clockEl.textContent = now.toLocaleTimeString('fr-FR', {
        timeZone: 'Europe/Paris',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
      this.clockEl.dateTime = now.toISOString()
    }
    tick()
    window.setInterval(tick, 1000 * 30)
  }

  private bindGlobal(): void {
    window.addEventListener('popstate', () => {
      this.suppressRoute = true
      const resolved = resolveRoute(location.pathname)
      if (this.isMobile) {
        if (!resolved || resolved.appId === 'welcome') {
          this.closeSheet()
        } else if (
          this.sheetCurrent &&
          isFolderFamily(this.sheetCurrent.appId) &&
          isFolderFamily(resolved.appId)
        ) {
          // Sync sheet to browser history without pushing another entry
          const stack = this.sheetNavHistory
          const idx = stack.findIndex(
            (e) =>
              e.appId === resolved.appId &&
              e.route === routeFor(resolved.appId, resolved.meta) &&
              (resolved.appId !== 'project' || e.meta?.slug === resolved.meta?.slug),
          )
          if (idx >= 0) {
            const prev = stack[idx]
            this.sheetNavHistory = stack.slice(0, idx)
            this.renderSheetContent(prev.appId, prev.title, prev.route, prev.meta, 'replace')
          } else if (this.sheetNavHistory.length > 0 && canNavigateInPlace(this.sheetCurrent.appId, resolved.appId)) {
            this.navigateSheetBack('none')
            // If still not matching after one step, force content
            if (
              this.sheetCurrent &&
              (this.sheetCurrent.appId !== resolved.appId ||
                this.sheetCurrent.meta?.slug !== resolved.meta?.slug)
            ) {
              this.sheetNavHistory = []
              this.renderSheetContent(
                resolved.appId,
                titleFor(resolved.appId, resolved.meta),
                routeFor(resolved.appId, resolved.meta),
                resolved.meta,
                'replace',
              )
            }
          } else {
            this.openApp(resolved.appId, resolved.meta, 'replace')
          }
        } else {
          this.openApp(resolved.appId, resolved.meta, 'replace')
        }
      } else if (!resolved || resolved.appId === 'welcome') {
        // keep desktop; focus welcome or open it
        const w = this.wm.findByApp('welcome')
        if (w) this.wm.focus(w.id)
        else this.openApp('welcome', undefined, 'replace')
      } else if (isFolderFamily(resolved.appId)) {
        this.syncFolderExplorerFromRoute(resolved.appId, resolved.meta)
      } else {
        this.openApp(resolved.appId, resolved.meta, 'replace')
      }
      this.suppressRoute = false
    })

    window.addEventListener('resize', () => {
      const mobile = window.matchMedia(MOBILE_MQ).matches
      if (mobile !== this.isMobile) {
        location.reload()
        return
      }
      this.wm.reflow(this.bounds())
      this.updateAquariumQuality()
    })

    document.addEventListener('visibilitychange', () => {
      this.aquarium?.setPaused(document.hidden)
    })

    window.addEventListener('pointermove', (e) => {
      if (this.reducedMotion) return
      const overChrome = (e.target as HTMLElement).closest('.os-window, .menu-bar, .sheet, .palette, .context-menu')
      if (!overChrome) this.aquarium?.setCursorAttract(e.clientX, e.clientY)
      else this.aquarium?.setCursorAttract(null, null)
    })

    document.addEventListener('keydown', (e) => this.onKeyDown(e))
    document.addEventListener('click', () => {
      this.closeAllMenus()
      this.hideContextMenu()
      this.hideTaskList()
    })
  }

  private isTypingTarget(t: EventTarget | null): boolean {
    if (!(t instanceof HTMLElement)) return false
    const tag = t.tagName
    return tag === 'INPUT' || tag === 'TEXTAREA' || t.isContentEditable
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (this.isTypingTarget(e.target)) {
      if (e.key === 'Escape') (e.target as HTMLElement).blur()
      return
    }

    const meta = e.metaKey || e.ctrlKey
    if ((meta && e.key.toLowerCase() === 'k') || e.key === '/') {
      e.preventDefault()
      this.openPalette()
      return
    }
    if (e.key === '?' || e.key === '.') {
      e.preventDefault()
      this.openApp('shortcuts', undefined, 'push')
      return
    }

    // Folder back: Backspace or Alt+Left when a window with history is focused
    const wantsBack = e.key === 'Backspace' || (e.altKey && e.key === 'ArrowLeft')
    if (wantsBack) {
      if (this.isMobile && !this.sheetLayer.hidden && this.sheetNavHistory.length > 0) {
        e.preventDefault()
        history.back()
        return
      }
      const focused = this.wm.getFocused()
      if (focused && !focused.minimized && this.canGoBack(focused.id)) {
        e.preventDefault()
        history.back()
        return
      }
    }

    if (e.key === 'Escape') {
      if (this.paletteEl) {
        this.closePalette()
        return
      }
      if (this.contextEl) {
        this.hideContextMenu()
        return
      }
      if (this.isMobile && !this.sheetLayer.hidden) {
        if (this.sheetNavHistory.length > 0) {
          history.back()
          return
        }
        this.closeSheet()
        return
      }
      const focused = this.wm.getFocused()
      if (focused && !focused.minimized) this.closeWindow(focused.id)
      return
    }
    if (e.shiftKey && e.key.toLowerCase() === 'w') {
      e.preventDefault()
      const focused = this.wm.getFocused()
      if (focused) this.closeWindow(focused.id)
      return
    }
    if (e.shiftKey && e.key.toLowerCase() === 'x') {
      e.preventDefault()
      this.wm.closeAll()
      this.navHistory.clear()
      this.setUrl('/', 'replace')
      document.title = documentTitleFor('welcome')
      return
    }
    if (e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault()
      const focused = this.wm.getFocused()
      if (focused) this.wm.snap(focused.id, e.key === 'ArrowLeft' ? 'left' : 'right', this.bounds())
    }
  }

  /** Align the Projects explorer window with the browser URL (popstate). */
  private syncFolderExplorerFromRoute(appId: AppId, meta?: Record<string, string>): void {
    const explorer = this.wm.findFolderExplorer()
    if (!explorer) {
      this.openApp(appId, meta, 'replace')
      return
    }

    const targetRoute = routeFor(appId, meta)
    const same =
      explorer.appId === appId &&
      explorer.route === targetRoute &&
      (appId !== 'project' || explorer.meta?.slug === meta?.slug)

    if (same) {
      this.wm.focus(explorer.id)
      if (explorer.minimized) this.wm.restore(explorer.id, this.bounds())
      return
    }

    const stack = this.navHistory.get(explorer.id) ?? []
    const idx = stack.findIndex(
      (e) =>
        e.appId === appId &&
        e.route === targetRoute &&
        (appId !== 'project' || e.meta?.slug === meta?.slug),
    )

    if (idx >= 0) {
      // Browser went back into a prior folder location — trim stack and restore
      const prev = stack[idx]
      this.navHistory.set(explorer.id, stack.slice(0, idx))
      if (!this.navHistory.get(explorer.id)?.length) this.navHistory.delete(explorer.id)
      this.wm.navigate(explorer.id, {
        appId: prev.appId,
        title: prev.title,
        route: prev.route,
        meta: prev.meta,
      })
      this.mountWindowContent(explorer.id, prev.appId, prev.meta)
      this.syncWindowNavBack(explorer.id)
      this.wm.focus(explorer.id)
      document.title = documentTitleFor(prev.appId, prev.meta)
      return
    }

    // Forward / unmatched — navigate in place without recording (URL already set)
    if (canNavigateInPlace(explorer.appId, appId) || isFolderFamily(explorer.appId)) {
      // If going "back" toward projects root, prefer popping one level when that matches
      if (stack.length > 0 && appId === 'projects') {
        this.navigateWindowBack(explorer.id, 'none')
        const now = this.wm.getWindows().find((w) => w.id === explorer.id)
        if (now?.appId === 'projects') {
          document.title = documentTitleFor('projects')
          return
        }
      }
      this.navigateInWindow(explorer.id, appId, meta, 'replace', false)
      return
    }

    this.openApp(appId, meta, 'replace')
  }

  private openPalette(): void {
    this.closePalette()
    const overlay = document.createElement('div')
    overlay.className = 'palette-overlay'
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.closePalette()
    })

    const box = document.createElement('div')
    box.className = 'palette'
    box.setAttribute('role', 'dialog')
    box.setAttribute('aria-label', 'Command palette')

    const input = document.createElement('input')
    input.type = 'search'
    input.className = 'palette-input'
    input.placeholder = 'Search apps, roles, skills…'
    input.setAttribute('aria-label', 'Search')

    const list = document.createElement('ul')
    list.className = 'palette-list'
    list.setAttribute('role', 'listbox')

    type Item = { label: string; hint: string; icon: string; run: () => void }
    const allItems = (): Item[] => {
      const items: Item[] = desktopIconOrder.map((id) => ({
        label: apps[id].iconLabel ?? apps[id].title,
        hint: 'App',
        icon: iconFor(id),
        run: () => this.openApp(id, undefined, 'push'),
      }))
      items.push({
        label: 'Welcome',
        hint: 'App',
        icon: iconFor('welcome'),
        run: () => this.openApp('welcome', undefined, 'push'),
      })
      items.push({
        label: 'Keyboard shortcuts',
        hint: 'Help',
        icon: iconFor('shortcuts'),
        run: () => this.openApp('shortcuts', undefined, 'push'),
      })
      for (const r of careerRoles) {
        items.push({
          label: `${r.role} @ ${r.company}`,
          hint: 'Career',
          icon: iconFor('career'),
          run: () => {
            this.openApp('career', undefined, 'push')
            requestAnimationFrame(() => {
              document.getElementById(`role-${r.id}`)?.scrollIntoView({ block: 'nearest' })
            })
          },
        })
      }
      for (const g of skillGroupList) {
        for (const s of g.items) {
          items.push({
            label: s,
            hint: 'Skill',
            icon: iconFor('skills'),
            run: () => {
              this.openApp('skills', undefined, 'push')
              requestAnimationFrame(() => {
                const id = `skill-${s.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
                document.getElementById(id)?.scrollIntoView({ block: 'nearest' })
              })
            },
          })
        }
      }
      for (const p of projectList) {
        items.push({
          label: p.name,
          hint: 'Project',
          icon: iconFor('project', { slug: p.slug }),
          run: () => this.openApp('project', { slug: p.slug }, 'push'),
        })
      }
      return items
    }

    let filtered = allItems()
    let active = 0

    const renderList = () => {
      list.replaceChildren()
      filtered.forEach((item, i) => {
        const li = document.createElement('li')
        li.className = 'palette-item' + (i === active ? ' active' : '')
        li.setAttribute('role', 'option')
        li.setAttribute('aria-selected', String(i === active))
        li.innerHTML = `<span class="palette-label">${item.icon}<span>${item.label}</span></span><span class="palette-hint">${item.hint}</span>`
        li.addEventListener('click', () => {
          item.run()
          this.closePalette()
        })
        list.append(li)
      })
    }

    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase()
      filtered = allItems().filter(
        (i) => i.label.toLowerCase().includes(q) || i.hint.toLowerCase().includes(q),
      )
      active = 0
      renderList()
    })

    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        active = Math.min(active + 1, filtered.length - 1)
        renderList()
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        active = Math.max(active - 1, 0)
        renderList()
      } else if (e.key === 'Enter') {
        e.preventDefault()
        filtered[active]?.run()
        this.closePalette()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        this.closePalette()
      }
    })

    box.append(input, list)
    overlay.append(box)
    document.body.append(overlay)
    this.paletteEl = overlay
    renderList()
    input.focus()
  }

  private closePalette(): void {
    this.paletteEl?.remove()
    this.paletteEl = null
  }

  private showContextMenu(x: number, y: number): void {
    this.hideContextMenu()
    const menu = document.createElement('div')
    menu.className = 'context-menu'
    menu.style.left = `${x}px`
    menu.style.top = `${y}px`
    menu.setAttribute('role', 'menu')

    const items: { label: string; action: () => void }[] = [
      { label: 'Open About', action: () => this.openApp('about', undefined, 'push') },
      { label: 'Cascade windows', action: () => this.wm.cascade(this.bounds()) },
      { label: 'Close all', action: () => this.wm.closeAll() },
      {
        label: 'Reduce fish count',
        action: () => {
          this.aquarium?.setFishBudget(fishCounts.mobile)
        },
      },
    ]
    for (const item of items) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'context-item'
      btn.setAttribute('role', 'menuitem')
      btn.textContent = item.label
      btn.addEventListener('click', () => {
        item.action()
        this.hideContextMenu()
      })
      menu.append(btn)
    }
    document.body.append(menu)
    this.contextEl = menu
  }

  private hideContextMenu(): void {
    this.contextEl?.remove()
    this.contextEl = null
  }

  private toggleStartMenu(anchor: HTMLElement): void {
    this.closeAllMenus()
    const existing = this.root.querySelector('.start-menu')
    if (existing) {
      existing.remove()
      return
    }
    const menu = document.createElement('div')
    menu.className = 'start-menu menu-dropdown'
    menu.style.left = '8px'
    menu.style.top = `${MENU_BAR_HEIGHT + 4}px`
    for (const id of ['welcome', ...desktopIconOrder] as AppId[]) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'menu-dropdown-item'
      btn.innerHTML = `${iconFor(id)}<span>${apps[id].iconLabel ?? apps[id].title}</span>`
      btn.addEventListener('click', () => {
        this.openApp(id, undefined, 'push')
        menu.remove()
      })
      menu.append(btn)
    }
    this.root.append(menu)
    void anchor
  }

  private toggleTaskList(anchor: HTMLElement): void {
    if (this.taskListEl) {
      this.hideTaskList()
      return
    }
    const list = document.createElement('div')
    list.className = 'task-list menu-dropdown'
    const rect = anchor.getBoundingClientRect()
    list.style.right = `${window.innerWidth - rect.right}px`
    list.style.top = `${MENU_BAR_HEIGHT + 4}px`
    const windows = this.wm.getWindows()
    if (!windows.length) {
      const empty = document.createElement('div')
      empty.className = 'menu-dropdown-item muted'
      empty.textContent = 'No open windows'
      list.append(empty)
    } else {
      for (const win of windows) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'menu-dropdown-item'
        const label = win.minimized ? `${win.title} (minimized)` : win.title
        btn.innerHTML = `${iconFor(win.appId, win.meta, win.appId === 'projects')}<span>${label}</span>`
        btn.addEventListener('click', () => {
          if (win.minimized) this.wm.restore(win.id, this.bounds())
          else this.wm.focus(win.id)
          this.hideTaskList()
        })
        list.append(btn)
      }
    }
    this.root.append(list)
    this.taskListEl = list
  }

  private hideTaskList(): void {
    this.taskListEl?.remove()
    this.taskListEl = null
  }

  private closeAllMenus(): void {
    this.root.querySelectorAll('.menu-dropdown').forEach((d) => {
      if (d.classList.contains('start-menu') || d.classList.contains('task-list')) d.remove()
      else {
        ;(d as HTMLElement).hidden = true
      }
    })
    this.root.querySelectorAll('.menu-item').forEach((b) => b.setAttribute('aria-expanded', 'false'))
    this.root.querySelector('.start-menu')?.remove()
  }

  dispose(): void {
    this.aquarium?.dispose()
    this.closePalette()
    this.hideContextMenu()
  }
}
