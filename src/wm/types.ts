export type AppId =
  | 'welcome'
  | 'about'
  | 'career'
  | 'skills'
  | 'projects'
  | 'project'
  | 'education'
  | 'contact'
  | 'cv'
  | 'shortcuts'

export type Rect = { x: number; y: number; w: number; h: number }

export type SnapSide = 'left' | 'right' | null

export type WindowState = {
  id: string
  appId: AppId
  title: string
  route: string
  /** Extra payload e.g. project slug */
  meta?: Record<string, string>
  x: number
  y: number
  w: number
  h: number
  zIndex: number
  minimized: boolean
  maximized: boolean
  previousRect: Rect | null
  snap: SnapSide
  minW: number
  minH: number
  maxW: number
  maxH: number
  resizable: boolean
}

export type AppDefinition = {
  id: AppId
  title: string
  icon: string
  route: string | ((meta?: Record<string, string>) => string)
  documentTitle: string | ((meta?: Record<string, string>) => string)
  defaultSize: { w: number; h: number }
  minSize?: { w: number; h: number }
  maxSize?: { w: number; h: number }
  resizable?: boolean
  singleton?: boolean
  desktopIcon?: boolean
  iconLabel?: string
  menuGroup?: 'portfolio' | 'projects' | 'view' | 'help'
}

export type DesktopBounds = {
  top: number
  left: number
  right: number
  bottom: number
  width: number
  height: number
}
