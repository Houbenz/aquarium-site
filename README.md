# Hocine Benzagouta — Portfolio (Underwater Desktop)

Personal portfolio for **Hocine Benzagouta**, Senior Software Engineer in Paris. The site is a glassy underwater OS desktop: a live three.js aquarium as wallpaper, desktop icons, a top menu bar, and portfolio content in overlapping windows (sheets on mobile).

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

## Stack

- [Vite](https://vitejs.dev/) + TypeScript
- [three.js](https://threejs.org/) — WebGL aquarium wallpaper (instanced fish, reef decor, caustics, rays over a fixed seafloor photo)
- Vanilla DOM window manager (drag, resize, snap, minimize, maximize)

## Desktop shortcuts

| Shortcut | Action |
|----------|--------|
| `⌘/Ctrl+K` or `/` | Command palette |
| `?` or `.` | Keyboard shortcuts window |
| `Shift+W` | Close focused window |
| `Shift+X` | Close all windows |
| `Shift+←/→` | Snap focused window |
| `Esc` | Close palette / focused window |

Routes: `/`, `/about`, `/career`, `/skills`, `/projects`, `/projects/<slug>`, `/education`, `/contact`, `/cv`.

## Tweak fish count & colors

Edit `src/aquarium/config.ts`:

| Export | What it controls |
|--------|------------------|
| `fishCounts.desktop` | Fish on desktop (default `85`) |
| `fishCounts.mobile` | Fish on narrow / touch devices (default `28`) |
| `fishCounts.reducedMotion` | Fish when `prefers-reduced-motion` is on (default `12`) |
| `palette.fish` | Per-instance tint palette (multiplies the glTF base color) |
| `fishVisual.scaleMin` / `scaleMax` | Base size range **per school** (size is consistent within a school) |
| `fishVisual.sizeJitter` | Size variation between fish of the same school (default ±4.5%) |
| `fishVisual.tintStrength` | How strong the tint palette is |
| `fishVisual.roughness` / `metalness` | PBR response under caustics / rays |
| `fishVisual.rimColor` / `rimStrength` | Teal rim light that lifts the fish off the turquoise water |
| `fishVisual.tailBeatHz` | Tail beats per second at cruise speed (scales with actual speed) |
| `fishVisual.fadeInSeconds` / `fadeOutSeconds` | Spawn / despawn opacity ramp — fish never pop in or out |
| `palette.fog` | Fog / distant fade (teal matched to seafloor photo) |
| `palette.reefTint` / `reefVisual.*` | Background reef rows: depth, apparent size, haze, sway |
| `schoolDepth.front` / `back` / `nearest` | Depth slab the fish stay in, and how close a school may swim |
| `schoolBand.low` / `high` | Vertical swim band as a fraction of the view — keeps fish off the reef |
| `schoolSizes.*` | School size classes, the depth each swims at, and how many share the frame |
| `flock.*` | Boids tuning: alignment / cohesion / separation, speed, turn-rate cap |
| `schoolPath.*` | Crossing time, spawn pacing, leader drift, split / merge timing |
| `camera.mouseParallax` | Mouse parallax strength |

Schools migrate right to left. Each one spawns fully outside the right edge of
the frustum, follows a gently drifting leader across the frame, sometimes splits
into two sub-groups and re-merges, then is recycled once its last fish is past
the left edge — nothing ever turns back on screen. Nearer schools are bigger and
cross faster than far ones, spawns are staggered a few seconds apart so the view
is never empty, and one school is already partway across on page load.

Run `npm run verify:aquarium` to check the orientation, reef layout, shader
patches, a headless 150 s swim simulation (cohesion, turn rate, swim band,
pop-free respawns), and the migration itself (spawn / despawn edges, heading,
pacing and parallax on 16:9, portrait and ultrawide).

Right-click the desktop for **Reduce fish count**. When windows cover most of the screen, the aquarium automatically lowers quality.

## Project structure

```
index.html                 # Shell
src/main.ts                # Boot desktop + aquarium
src/style.css              # Underwater OS chrome
src/content/portfolio.ts   # CV / portfolio facts
src/desktop/               # Desktop shell, apps, icons
src/wm/                    # Window manager
src/aquarium/              # three.js scene (config, fish, environment)
```

## Accessibility & performance

- Mobile (<768px): full-screen sheets instead of multi-window chrome
- Fewer fish on mobile / reduced motion; lower quality when windows dominate
- Renderer pauses when the tab is hidden
- Content remains readable without relying on WebGL

## Credits

UI typeface: [Fraunces](https://github.com/undercasetype/Fraunces) by [Undercase Type](https://undercase.xyz/) —
[SIL Open Font License 1.1](https://openfontlicense.org/), self-hosted via [`@fontsource-variable/fraunces`](https://www.npmjs.com/package/@fontsource-variable/fraunces).

Small 3D fish model by [RBG_illustrations](https://sketchfab.com/RBG_illustrations) —
[Lowpoly Fish](https://sketchfab.com/3d-models/lowpoly-fish-846b8fd265ce418787e10dcd98423c0e) —
licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Second fish species (`public/models/coral-fish/`): coral fish by [polyplant3d](https://sketchfab.com/polyplant3d) on
[Sketchfab](https://sketchfab.com/3d-models/coral-fish-ea8d002da75a4dd09658b962722279c5) —
licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/).

Reef scenery models (`public/models/reef/*.glb`): [Coral Reef and Underwater Scenery](https://3dassets.dev/packs/underwater-reef-worlds) pack from [3dassets.dev](https://3dassets.dev) —
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

Seafloor backdrop (`public/bg/seafloor.webp`): [Clear Blue Ocean Underwater](https://www.pexels.com/photo/clear-blue-ocean-underwater-5231680/) by Jess Loiterton on [Pexels](https://www.pexels.com/license/) —
Pexels License (free, no attribution required).

Desktop and UI icons: [3dicons.co](https://3dicons.co) by Vijay Verma —
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
(see `src/assets/icons/3d/LICENSE-3dicons.txt`).

A few chrome-only glass SVGs (e.g. app-window) from [with icons](https://withicons.com/) —
[MIT License](./LICENSE-withicons.txt).

Full asset notes also live in `public/ASSETS-CREDITS.txt`.

## License

Portfolio content © Hocine Benzagouta. Aquarium engine, procedural fallback fish, and site code are original to this project. Third-party assets are credited above.
