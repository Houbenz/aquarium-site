# Hocine Benzagouta — Portfolio

Personal portfolio for **Hocine Benzagouta**, Senior Software Engineer in Paris. The page sits over a living underwater aquarium: schooling fish, depth fog, caustics, light rays, and drifting particles—inspired by the feel of Blue Marine Foundation’s *The Sea We Breathe* fish backgrounds (original procedural assets; nothing copied from that site).

## Stack

- [Vite](https://vitejs.dev/) + TypeScript
- [three.js](https://threejs.org/) — WebGL scene, instanced procedural fish, custom shaders

## Run

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

```bash
npm run build    # production build → dist/
npm run preview  # preview the production build
```

## Tweak fish count & colors

Edit `src/aquarium/config.ts`:

| Export | What it controls |
|--------|------------------|
| `fishCounts.desktop` | Fish on desktop (default `85`) |
| `fishCounts.mobile` | Fish on narrow / touch devices (default `28`) |
| `fishCounts.reducedMotion` | Fish when `prefers-reduced-motion` is on (default `12`) |
| `palette.fish` | Array of hex colors for fish bodies |
| `palette.waterDeep` / `waterMid` / `waterShallow` | Background water gradient |
| `palette.fog` | Exponential fog tint |
| `palette.ray` / `caustic` / `particle` | Light rays, caustics, plankton |
| `flock.*` | Boids: neighbor radius, separation, speeds |
| `camera.depthPerScroll` | How far the camera dives as you scroll |
| `camera.mouseParallax` | Mouse parallax strength |

After changing config, restart or refresh the dev server.

## Project structure

```
index.html                 # Markup & content (from CV.txt)
src/main.ts                # Boot aquarium + scroll reveals
src/style.css              # Glass panels, typography, layout
src/aquarium/config.ts     # Tunables (counts, colors, flocking)
src/aquarium/Aquarium.ts   # Renderer, camera, scroll/mouse parallax
src/aquarium/fishSchool.ts # Instanced fish + boids + swim shader
src/aquarium/fishGeometry.ts # Procedural fish mesh
src/aquarium/environment.ts  # Water gradient, caustics, rays, particles
```

## Accessibility & performance

- Fewer fish on mobile; still fewer with `prefers-reduced-motion`
- Reduced motion also lowers swim amplitude and disables mouse parallax
- Content remains fully readable without relying on the WebGL scene

## License

Portfolio content © Hocine Benzagouta. Fish geometry and shaders are original to this project (procedural; no third-party glTF).
