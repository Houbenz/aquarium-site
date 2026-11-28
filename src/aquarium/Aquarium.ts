import * as THREE from 'three'
import { camera as camConfig, fishCounts, palette } from './config'
import { UnderwaterEnvironment } from './environment'
import { FishSchool, resolveFishCount } from './fishSchool'
import { ReefDecor } from './reefDecor'

export type AquariumQuality = 'high' | 'low'

export type AquariumOptions = {
  onDesktop?: boolean
  reducedMotion?: boolean
}

export class Aquarium {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly clock = new THREE.Clock()
  private readonly school: FishSchool
  private readonly environment: UnderwaterEnvironment
  private readonly reef: ReefDecor
  private readonly mouse = new THREE.Vector2(0, 0)
  private readonly targetMouse = new THREE.Vector2(0, 0)
  private scrollProgress = 0
  private targetScroll = 0
  private raf = 0
  private readonly reducedMotion: boolean
  private readonly onDesktop: boolean
  private readonly container: HTMLElement
  private disposed = false
  private paused = false
  private quality: AquariumQuality = 'high'
  private readonly isMobile: boolean
  private attractNdc: THREE.Vector2 | null = null
  private disturbNdc: THREE.Vector2 | null = null
  private disturbRadius = 0
  private frameSkip = 0
  private readonly fishParallaxBase = new THREE.Vector3()

  constructor(container: HTMLElement, options: AquariumOptions = {}) {
    this.container = container
    this.onDesktop = options.onDesktop ?? false
    this.reducedMotion = options.reducedMotion ?? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    this.isMobile = window.matchMedia('(max-width: 768px)').matches || navigator.maxTouchPoints > 1

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isMobile,
      alpha: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.isMobile ? 1.5 : 2))
    this.renderer.setSize(container.clientWidth, container.clientHeight)
    this.renderer.setClearColor(palette.fog, 0)
    this.renderer.domElement.style.background = 'transparent'
    container.appendChild(this.renderer.domElement)

    this.camera = new THREE.PerspectiveCamera(
      55,
      container.clientWidth / Math.max(container.clientHeight, 1),
      0.1,
      100,
    )
    this.camera.position.set(0, camConfig.baseY, 10)

    this.scene.fog = new THREE.FogExp2(palette.fog, 0.038)

    const ambient = new THREE.AmbientLight(0x4a8aaa, 0.75)
    const key = new THREE.DirectionalLight(0xb8dce8, 1.05)
    key.position.set(2, 12, 4)
    const fill = new THREE.DirectionalLight(0x1a5a6a, 0.4)
    fill.position.set(-4, -2, -3)
    this.scene.add(ambient, key, fill)

    this.environment = new UnderwaterEnvironment(this.reducedMotion)
    this.scene.add(this.environment.group)

    this.reef = new ReefDecor(this.reducedMotion)
    this.scene.add(this.reef.group)
    this.reef.setViewport(this.camera)

    const count = resolveFishCount(this.isMobile, this.reducedMotion)
    this.school = new FishSchool(count, this.reducedMotion)
    this.school.setViewport(this.camera)
    this.scene.add(this.school.group)
    this.fishParallaxBase.copy(this.school.group.position)

    this.onResize = this.onResize.bind(this)
    this.onPointerMove = this.onPointerMove.bind(this)
    this.onScroll = this.onScroll.bind(this)
    this.onDeviceOrientation = this.onDeviceOrientation.bind(this)
    window.addEventListener('resize', this.onResize)
    window.addEventListener('pointermove', this.onPointerMove, { passive: true })
    if (!this.onDesktop) {
      window.addEventListener('scroll', this.onScroll, { passive: true })
      this.onScroll()
    }
    if (!this.reducedMotion && window.DeviceOrientationEvent) {
      window.addEventListener('deviceorientation', this.onDeviceOrientation, { passive: true })
    }

    // Dev-only inspection hook, enabled by the same `?species=` query param that
    // forces the school mix (see readSpeciesOverride in fishSchool.ts).
    if (new URLSearchParams(window.location.search).has('species')) {
      ;(window as unknown as { __fishDebug?: () => unknown }).__fishDebug = () =>
        this.school.debugSnapshot()
      ;(window as unknown as { __fishMats?: () => unknown }).__fishMats = () =>
        this.school.debugMaterials()
    }

    this.tick = this.tick.bind(this)
    this.raf = requestAnimationFrame(this.tick)
  }

  setPaused(paused: boolean): void {
    this.paused = paused
    if (!paused && !this.disposed) {
      this.clock.getDelta()
      cancelAnimationFrame(this.raf)
      this.raf = requestAnimationFrame(this.tick)
    }
  }

  setQuality(quality: AquariumQuality): void {
    if (this.quality === quality) return
    this.quality = quality
    if (quality === 'low') {
      this.renderer.setPixelRatio(1)
      const budget = this.reducedMotion ? fishCounts.reducedMotion : fishCounts.covered
      this.school.setActiveCount(budget)
      this.school.setUpdateStride(2)
      this.environment.setLowPower(true)
    } else {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.isMobile ? 1.5 : 2))
      this.school.setActiveCount(resolveFishCount(this.isMobile, this.reducedMotion))
      this.school.setUpdateStride(1)
      this.environment.setLowPower(false)
    }
    this.onResize()
  }

  setFishBudget(count: number): void {
    this.school.setActiveCount(count)
  }

  /** Soft attraction / parting near cursor over empty desktop (NDC-ish screen space). */
  setCursorAttract(clientX: number | null, clientY: number | null): void {
    if (clientX === null || clientY === null) {
      this.attractNdc = null
      this.school.setAttractor(null)
      return
    }
    const x = (clientX / window.innerWidth) * 2 - 1
    const y = -(clientY / window.innerHeight) * 2 + 1
    this.attractNdc = new THREE.Vector2(x, y)
    this.school.setAttractor(this.screenToWorld(x, y), 4.5)
  }

  setDisturbance(clientX: number, clientY: number, radiusPx: number): void {
    const x = (clientX / window.innerWidth) * 2 - 1
    const y = -(clientY / window.innerHeight) * 2 + 1
    this.disturbNdc = new THREE.Vector2(x, y)
    this.disturbRadius = radiusPx
    this.school.setAttractor(this.screenToWorld(x, y), 6, true)
  }

  private screenToWorld(ndcX: number, ndcY: number): THREE.Vector3 {
    const v = new THREE.Vector3(ndcX, ndcY, 0.5)
    v.unproject(this.camera)
    const dir = v.sub(this.camera.position).normalize()
    const dist = -this.camera.position.z / dir.z
    return this.camera.position.clone().add(dir.multiplyScalar(dist))
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.reducedMotion) return
    const x = (e.clientX / window.innerWidth) * 2 - 1
    const y = (e.clientY / window.innerHeight) * 2 - 1
    this.targetMouse.set(x, y)
  }

  private onDeviceOrientation(e: DeviceOrientationEvent): void {
    if (this.reducedMotion || e.beta == null || e.gamma == null) return
    // Gentle tilt contribution (phones); pointer still dominates when present
    const nx = THREE.MathUtils.clamp((e.gamma ?? 0) / 30, -1, 1)
    const ny = THREE.MathUtils.clamp(((e.beta ?? 45) - 45) / 30, -1, 1)
    this.targetMouse.lerp(new THREE.Vector2(nx, ny), 0.35)
  }

  private onScroll(): void {
    const max = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1)
    this.targetScroll = window.scrollY / max
  }

  private onResize(): void {
    const w = this.container.clientWidth
    const h = this.container.clientHeight
    this.camera.aspect = w / Math.max(h, 1)
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h)
    this.reef.setViewport(this.camera)
    this.school.setViewport(this.camera)
  }

  private tick(): void {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.tick)
    if (this.paused || document.hidden) return

    if (this.quality === 'low') {
      this.frameSkip = (this.frameSkip + 1) % 2
      if (this.frameSkip !== 0) return
    }

    const dt = Math.min(this.clock.getDelta(), 0.05) * (this.quality === 'low' ? 2 : 1)
    const time = this.clock.elapsedTime

    this.mouse.lerp(this.targetMouse, 0.04)
    if (!this.onDesktop) {
      this.scrollProgress += (this.targetScroll - this.scrollProgress) * 0.06
    } else {
      // Subtle idle drift instead of scroll-dive
      this.scrollProgress += (0.08 - this.scrollProgress) * 0.02
    }

    const depth = this.scrollProgress * camConfig.depthPerScroll * (this.onDesktop ? 0.25 : 1)
    // Camera parallax kept mild — depth layers do most of the motion against fixed CSS bg
    const parallax = this.reducedMotion ? 0 : camConfig.mouseParallax * (this.onDesktop ? 0.28 : 0.55)

    this.camera.position.x = this.mouse.x * parallax
    this.camera.position.y = camConfig.baseY - depth + this.mouse.y * parallax * 0.35
    this.camera.position.z = 10 + this.scrollProgress * (this.onDesktop ? 0.4 : 1.5)
    this.camera.lookAt(
      this.mouse.x * parallax * 0.3,
      camConfig.baseY - depth - 0.5,
      -camConfig.lookAhead,
    )

    const fog = this.scene.fog as THREE.FogExp2
    fog.color.set(palette.fog)
    fog.density = 0.032 + this.scrollProgress * 0.028

    this.reef.setParallaxTarget(this.mouse.x, this.mouse.y)
    this.reef.update(time, dt)

    // Mid-depth fish shift with reef parallax (less than near reef, more than far)
    const fp = this.reef.getFishParallax()
    this.school.group.position.set(
      this.fishParallaxBase.x + fp.x * 0.7,
      this.fishParallaxBase.y + fp.y * 0.35,
      this.fishParallaxBase.z,
    )

    this.environment.update(time, dt, depth)
    this.school.update(dt, time, depth)

    this.renderer.render(this.scene, this.camera)
    void this.attractNdc
    void this.disturbNdc
    void this.disturbRadius
  }

  dispose(): void {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    window.removeEventListener('resize', this.onResize)
    window.removeEventListener('pointermove', this.onPointerMove)
    window.removeEventListener('scroll', this.onScroll)
    window.removeEventListener('deviceorientation', this.onDeviceOrientation)
    this.school.dispose()
    this.reef.dispose()
    this.environment.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
