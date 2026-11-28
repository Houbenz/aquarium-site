import * as THREE from 'three'
import { camera as camConfig, palette } from './config'
import { UnderwaterEnvironment } from './environment'
import { FishSchool, resolveFishCount } from './fishSchool'

export class Aquarium {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly clock = new THREE.Clock()
  private readonly school: FishSchool
  private readonly environment: UnderwaterEnvironment
  private readonly mouse = new THREE.Vector2(0, 0)
  private readonly targetMouse = new THREE.Vector2(0, 0)
  private scrollProgress = 0
  private targetScroll = 0
  private raf = 0
  private readonly reducedMotion: boolean
  private readonly container: HTMLElement
  private disposed = false

  constructor(container: HTMLElement) {
    this.container = container
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const isMobile = window.matchMedia('(max-width: 768px)').matches || navigator.maxTouchPoints > 1

    this.renderer = new THREE.WebGLRenderer({
      antialias: !isMobile,
      alpha: false,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2))
    this.renderer.setSize(container.clientWidth, container.clientHeight)
    this.renderer.setClearColor(palette.waterDeep, 1)
    container.appendChild(this.renderer.domElement)

    this.camera = new THREE.PerspectiveCamera(
      55,
      container.clientWidth / Math.max(container.clientHeight, 1),
      0.1,
      100,
    )
    this.camera.position.set(0, camConfig.baseY, 10)

    this.scene.fog = new THREE.FogExp2(palette.fog, 0.045)

    const ambient = new THREE.AmbientLight(0x4a7a9a, 0.7)
    const key = new THREE.DirectionalLight(0xb8dce8, 1.1)
    key.position.set(2, 12, 4)
    const fill = new THREE.DirectionalLight(0x1a4a6a, 0.35)
    fill.position.set(-4, -2, -3)
    this.scene.add(ambient, key, fill)

    this.environment = new UnderwaterEnvironment(this.reducedMotion)
    this.scene.add(this.environment.group)

    const count = resolveFishCount(isMobile, this.reducedMotion)
    this.school = new FishSchool(count, this.reducedMotion)
    this.scene.add(this.school.mesh)

    this.onResize = this.onResize.bind(this)
    this.onPointerMove = this.onPointerMove.bind(this)
    this.onScroll = this.onScroll.bind(this)
    window.addEventListener('resize', this.onResize)
    window.addEventListener('pointermove', this.onPointerMove, { passive: true })
    window.addEventListener('scroll', this.onScroll, { passive: true })
    this.onScroll()

    this.tick = this.tick.bind(this)
    this.raf = requestAnimationFrame(this.tick)
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.reducedMotion) return
    const x = (e.clientX / window.innerWidth) * 2 - 1
    const y = (e.clientY / window.innerHeight) * 2 - 1
    this.targetMouse.set(x, y)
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
  }

  private tick(): void {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.tick)

    const dt = Math.min(this.clock.getDelta(), 0.05)
    const time = this.clock.elapsedTime

    this.mouse.lerp(this.targetMouse, 0.04)
    this.scrollProgress += (this.targetScroll - this.scrollProgress) * 0.06

    const depth = this.scrollProgress * camConfig.depthPerScroll
    const parallax = this.reducedMotion ? 0 : camConfig.mouseParallax

    this.camera.position.x = this.mouse.x * parallax
    this.camera.position.y = camConfig.baseY - depth + this.mouse.y * parallax * 0.35
    this.camera.position.z = 10 + this.scrollProgress * 1.5
    this.camera.lookAt(
      this.mouse.x * parallax * 0.3,
      camConfig.baseY - depth - 0.5,
      -camConfig.lookAhead,
    )

    // Deepen fog as we dive
    const fog = this.scene.fog as THREE.FogExp2
    fog.density = 0.038 + this.scrollProgress * 0.035

    this.environment.update(time, dt, depth)
    this.school.update(dt, time, depth)

    this.renderer.render(this.scene, this.camera)
  }

  dispose(): void {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    window.removeEventListener('resize', this.onResize)
    window.removeEventListener('pointermove', this.onPointerMove)
    window.removeEventListener('scroll', this.onScroll)
    this.school.dispose()
    this.environment.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
