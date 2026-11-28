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
- [three.js](https://threejs.org/) — WebGL aquarium wallpaper (instanced fish, boids, caustics, rays)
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
| `palette.fish` | Array of hex colors for fish bodies |
| `palette.waterDeep` / `waterMid` / `waterShallow` | Background water gradient |
| `flock.*` | Boids tuning |
| `camera.mouseParallax` | Mouse parallax strength |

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

## License

Portfolio content © Hocine Benzagouta. Fish geometry and shaders are original to this project (procedural; no third-party glTF).
