import type { AppId, DesktopBounds, Rect, SnapSide, WindowState } from './types'

export type WmListener = (windows: readonly WindowState[], focusedId: string | null) => void

const MENU_BAR = 44
const CASCADE_STEP = 28

let seq = 0
function nextId(appId: string): string {
  seq += 1
  return `${appId}-${seq}`
}

export class WindowManager {
  private windows: WindowState[] = []
  private focusedId: string | null = null
  private topZ = 10
  private listeners = new Set<WmListener>()
  private cascadeIndex = 0

  subscribe(fn: WmListener): () => void {
    this.listeners.add(fn)
    fn(this.windows, this.focusedId)
    return () => this.listeners.delete(fn)
  }

  private emit(): void {
    const snap = this.windows.map((w) => ({ ...w, previousRect: w.previousRect ? { ...w.previousRect } : null }))
    for (const fn of this.listeners) fn(snap, this.focusedId)
  }

  getWindows(): readonly WindowState[] {
    return this.windows
  }

  getFocusedId(): string | null {
    return this.focusedId
  }

  getFocused(): WindowState | null {
    return this.windows.find((w) => w.id === this.focusedId) ?? null
  }

  findByApp(appId: AppId, metaKey?: string, metaValue?: string): WindowState | undefined {
    return this.windows.find((w) => {
      if (w.appId !== appId) return false
      if (metaKey && metaValue) return w.meta?.[metaKey] === metaValue
      return true
    })
  }

  /** Single shared window for folder explorers (e.g. Projects ↔ project detail). */
  findFolderExplorer(): WindowState | undefined {
    return this.windows.find((w) => w.appId === 'projects' || w.appId === 'project')
  }

  findByRoute(route: string): WindowState | undefined {
    return this.windows.find((w) => w.route === route)
  }

  /** In-place content swap (folder navigation) without creating a new window. */
  navigate(
    id: string,
    opts: {
      appId: AppId
      title: string
      route: string
      meta?: Record<string, string>
    },
  ): WindowState | null {
    const win = this.windows.find((w) => w.id === id)
    if (!win) return null
    win.appId = opts.appId
    win.title = opts.title
    win.route = opts.route
    win.meta = opts.meta
    this.focus(id)
    return win
  }

  private desktopArea(bounds: DesktopBounds): { x: number; y: number; w: number; h: number } {
    return {
      x: bounds.left,
      y: bounds.top,
      w: Math.max(bounds.width - bounds.left - bounds.right, 200),
      h: Math.max(bounds.height - bounds.top - bounds.bottom, 160),
    }
  }

  open(opts: {
    appId: AppId
    title: string
    route: string
    meta?: Record<string, string>
    size: { w: number; h: number }
    minSize?: { w: number; h: number }
    maxSize?: { w: number; h: number }
    resizable?: boolean
    singleton?: boolean
    bounds: DesktopBounds
    preferred?: Partial<Rect>
  }): WindowState {
    if (opts.singleton !== false) {
      const isFolder = opts.appId === 'projects' || opts.appId === 'project'
      const existing = isFolder ? this.findFolderExplorer() : this.findByApp(opts.appId)
      if (existing) {
        this.focus(existing.id)
        if (existing.minimized) this.restore(existing.id, opts.bounds)
        return existing
      }
    }

    const area = this.desktopArea(opts.bounds)
    const w = Math.min(opts.size.w, area.w - 24)
    const h = Math.min(opts.size.h, area.h - 24)
    const offset = (this.cascadeIndex % 8) * CASCADE_STEP
    this.cascadeIndex += 1

    let x: number
    let y: number
    if (opts.preferred) {
      x = opts.preferred.x ?? area.x + Math.max((area.w - w) * 0.28, 40) + offset
      y = opts.preferred.y ?? area.y + Math.max((area.h - h) * 0.18, 24) + offset
    } else if (opts.appId === 'welcome') {
      x = area.x + Math.max((area.w - w) * 0.32, 48)
      y = area.y + Math.max((area.h - h) * 0.22, 36)
    } else {
      x = area.x + Math.max((area.w - w) * 0.22, 56) + offset
      y = area.y + Math.max((area.h - h) * 0.14, 28) + offset
    }

    const clamped = this.clampRect({ x, y, w, h }, opts.bounds, opts.minSize ?? { w: 280, h: 200 })

    this.topZ += 1
    const win: WindowState = {
      id: nextId(opts.appId),
      appId: opts.appId,
      title: opts.title,
      route: opts.route,
      meta: opts.meta,
      x: clamped.x,
      y: clamped.y,
      w: clamped.w,
      h: clamped.h,
      zIndex: this.topZ,
      minimized: false,
      maximized: false,
      previousRect: null,
      snap: null,
      minW: opts.minSize?.w ?? 280,
      minH: opts.minSize?.h ?? 200,
      maxW: opts.maxSize?.w ?? 1600,
      maxH: opts.maxSize?.h ?? 1200,
      resizable: opts.resizable !== false,
    }
    this.windows.push(win)
    this.focusedId = win.id
    this.emit()
    return win
  }

  focus(id: string): void {
    const win = this.windows.find((w) => w.id === id)
    if (!win) return
    this.topZ += 1
    win.zIndex = this.topZ
    this.focusedId = id
    this.emit()
  }

  close(id: string): void {
    const idx = this.windows.findIndex((w) => w.id === id)
    if (idx < 0) return
    const wasFocused = this.focusedId === id
    this.windows.splice(idx, 1)
    if (wasFocused) {
      const next = [...this.windows].filter((w) => !w.minimized).sort((a, b) => b.zIndex - a.zIndex)[0]
      this.focusedId = next?.id ?? null
    }
    this.emit()
  }

  closeAll(): void {
    this.windows = []
    this.focusedId = null
    this.emit()
  }

  minimize(id: string): void {
    const win = this.windows.find((w) => w.id === id)
    if (!win || win.minimized) return
    win.minimized = true
    if (this.focusedId === id) {
      const next = [...this.windows].filter((w) => !w.minimized && w.id !== id).sort((a, b) => b.zIndex - a.zIndex)[0]
      this.focusedId = next?.id ?? null
    }
    this.emit()
  }

  restore(id: string, bounds: DesktopBounds): void {
    const win = this.windows.find((w) => w.id === id)
    if (!win) return
    win.minimized = false
    if (win.maximized) this.applyMaximize(win, bounds)
    this.focus(id)
  }

  toggleMaximize(id: string, bounds: DesktopBounds): void {
    const win = this.windows.find((w) => w.id === id)
    if (!win) return
    if (win.maximized) {
      this.unmaximize(win)
    } else {
      win.previousRect = { x: win.x, y: win.y, w: win.w, h: win.h }
      win.maximized = true
      win.snap = null
      this.applyMaximize(win, bounds)
    }
    this.focus(id)
  }

  private applyMaximize(win: WindowState, bounds: DesktopBounds): void {
    const area = this.desktopArea(bounds)
    win.x = area.x
    win.y = area.y
    win.w = area.w
    win.h = area.h
  }

  private unmaximize(win: WindowState): void {
    win.maximized = false
    if (win.previousRect) {
      win.x = win.previousRect.x
      win.y = win.previousRect.y
      win.w = win.previousRect.w
      win.h = win.previousRect.h
      win.previousRect = null
    }
  }

  /** Called when starting a drag on a maximized window — restores then continues. */
  beginDragFromMaximized(id: string, pointerX: number): void {
    const win = this.windows.find((w) => w.id === id)
    if (!win || !win.maximized || !win.previousRect) return
    const prev = win.previousRect
    const ratio = Math.min(Math.max((pointerX - win.x) / win.w, 0.15), 0.85)
    win.maximized = false
    win.w = prev.w
    win.h = prev.h
    win.x = pointerX - prev.w * ratio
    win.y = MENU_BAR + 8
    win.previousRect = null
    win.snap = null
    this.emit()
  }

  move(id: string, x: number, y: number, bounds: DesktopBounds): void {
    const win = this.windows.find((w) => w.id === id)
    if (!win || win.maximized) return
    const clamped = this.clampRect({ x, y, w: win.w, h: win.h }, bounds, { w: win.minW, h: win.minH })
    win.x = clamped.x
    win.y = clamped.y
    this.emit()
  }

  resize(id: string, rect: Rect, bounds: DesktopBounds): void {
    const win = this.windows.find((w) => w.id === id)
    if (!win || win.maximized || !win.resizable) return
    const min = { w: win.minW, h: win.minH }
    let { x, y, w, h } = rect
    w = Math.min(Math.max(w, min.w), win.maxW)
    h = Math.min(Math.max(h, min.h), win.maxH)
    const clamped = this.clampRect({ x, y, w, h }, bounds, min)
    win.x = clamped.x
    win.y = clamped.y
    win.w = clamped.w
    win.h = clamped.h
    win.snap = null
    this.emit()
  }

  snap(id: string, side: SnapSide, bounds: DesktopBounds): void {
    const win = this.windows.find((w) => w.id === id)
    if (!win) return
    if (!side) {
      if (win.snap && win.previousRect) {
        win.x = win.previousRect.x
        win.y = win.previousRect.y
        win.w = win.previousRect.w
        win.h = win.previousRect.h
        win.previousRect = null
      }
      win.snap = null
      win.maximized = false
      this.emit()
      return
    }
    if (!win.previousRect && !win.maximized) {
      win.previousRect = { x: win.x, y: win.y, w: win.w, h: win.h }
    }
    const area = this.desktopArea(bounds)
    win.maximized = false
    win.snap = side
    win.y = area.y
    win.h = area.h
    win.w = Math.floor(area.w / 2)
    win.x = side === 'left' ? area.x : area.x + win.w
    this.focus(id)
  }

  cascade(bounds: DesktopBounds): void {
    const area = this.desktopArea(bounds)
    let i = 0
    for (const win of this.windows) {
      if (win.minimized) continue
      win.maximized = false
      win.snap = null
      win.previousRect = null
      const w = Math.min(win.w, area.w - 40)
      const h = Math.min(win.h, area.h - 40)
      win.w = w
      win.h = h
      win.x = area.x + 48 + i * CASCADE_STEP
      win.y = area.y + 24 + i * CASCADE_STEP
      i += 1
    }
    this.emit()
  }

  reflow(bounds: DesktopBounds): void {
    for (const win of this.windows) {
      if (win.maximized) this.applyMaximize(win, bounds)
      else if (win.snap) this.snap(win.id, win.snap, bounds)
      else {
        const c = this.clampRect(
          { x: win.x, y: win.y, w: win.w, h: win.h },
          bounds,
          { w: win.minW, h: win.minH },
        )
        win.x = c.x
        win.y = c.y
        win.w = c.w
        win.h = c.h
      }
    }
    this.emit()
  }

  coverageRatio(bounds: DesktopBounds): number {
    const area = this.desktopArea(bounds)
    const desktopArea = area.w * area.h
    if (desktopArea <= 0) return 0
    let covered = 0
    for (const win of this.windows) {
      if (win.minimized) continue
      covered += win.w * win.h
    }
    return Math.min(covered / desktopArea, 1)
  }

  hasMaximized(): boolean {
    return this.windows.some((w) => w.maximized && !w.minimized)
  }

  visibleWindowCount(): number {
    return this.windows.filter((w) => !w.minimized).length
  }

  private clampRect(rect: Rect, bounds: DesktopBounds, min: { w: number; h: number }): Rect {
    const area = this.desktopArea(bounds)
    let { x, y, w, h } = rect
    w = Math.min(Math.max(w, min.w), area.w)
    h = Math.min(Math.max(h, min.h), area.h)
    const titleVisible = 48
    x = Math.min(Math.max(x, area.x - w + titleVisible), area.x + area.w - titleVisible)
    y = Math.min(Math.max(y, area.y), area.y + area.h - titleVisible)
    return { x, y, w, h }
  }
}

export const MENU_BAR_HEIGHT = MENU_BAR
