# Cursor agent prompt — aquarium portfolio as an OS desktop

Copy everything between the START PROMPT and END PROMPT markers into the Cursor agent.

----- START PROMPT -----

You are converting an existing Vite + TypeScript + three.js personal portfolio into a desktop-OS website. Work in this repo only. Do not ask questions. Make every product, visual, and technical decision yourself and finish the work.

## Current project (do not throw away)

This is already a working single-page portfolio. Keep the stack (Vite, TypeScript, three.js). Keep and reuse the existing aquarium engine and all CV content. Typical files:

- `src/main.ts`, `src/style.css`
- `src/aquarium/*` (and `src/aquarium/config.ts` if present) — instanced procedural fish with boids flocking, vertex-shader swim cycle, deep-blue depth gradient, caustics, god-ray light shafts, floating particles, camera dive on scroll
- Portfolio sections already implemented: hero / brief self-presentation, about, career timeline (SmartKeyword, freelance work, ITM Studya, etc.), skills, education, contact

Do not rewrite the aquarium from scratch. Do not replace three.js. Do not migrate the app to React/Vue/Svelte unless a tiny helper is clearly necessary; implement the window manager in TypeScript + DOM (or a very small existing dependency if it genuinely reduces risk). Do not copy assets, icons, typography, color tokens, component code, or brand from PostHog.

## What “OS desktop” means (behavior to emulate, not a visual clone)

Inspiration is posthog.com (launched Sept 2025 as a browser OS). Study the *interaction model*, then invent an original underwater-desktop look.

On desktop viewports the site is a single full-viewport OS:

1. **Wallpaper** — the existing live three.js aquarium fills the entire desktop behind all chrome. Fish keep swimming when windows are open. The old full-page scroll-dive can be retired or reserved for a subtle parallax; windows are now the way content is consumed, so the aquarium should stay visible around and between windows. Soften or disable scroll-jacking so it does not fight window scrolling.

2. **Desktop icons** — a left (and optionally right) column of labeled icons on the wallpaper. Icons are clickable, keyboard-focusable, and may be lightly draggable. Double-click or single-click (pick one and be consistent; single-click is fine) opens the matching app window. Do not let icons hide under the menu bar.

3. **Top menu bar** (macOS-style, always visible, ~40–48px, does not scroll away):
   - Left: an apple-style “home” / logo menu (start-menu-like) plus menus such as Portfolio, Projects, View, Help.
   - Menu items open the corresponding window, or focus it if it is already open.
   - Center or left: the title of the focused window.
   - Right: a command-palette / search button, an “open windows” / task list button, and a live clock in the user’s locale (24h, Europe/Paris).
   - Optional: a small tray showing minimized / open apps.

4. **Windows** — every content page is a real window, not a scrolling full-bleed section. Several windows can be open at once, overlapping, with a clear focused window.

   Each window has:
   - A title bar with the app name (and a small icon), used as the drag handle
   - Traffic-light or similar controls: minimize, maximize/restore, close (with tooltips and keyboard access)
   - A content area that scrolls independently inside the window
   - A visible border, rounded corners when floating, and a soft shadow
   - Resize handles on edges/corners (unless a specific app is marked fixed-size, e.g. a small mail compose dialog)

   Window manager requirements (all must work):
   - **Drag** by the title bar; constrain to the desktop area below the menu bar so windows cannot be lost off-screen
   - **Resize** with min/max size per app
   - **Focus / stacking** — clicking a window or its taskbar item brings it to the front (z-index); the focused window has a slightly stronger border/shadow
   - **Minimize** — hide the window and keep a restore target on the menu bar / task list; animate toward that target if easy
   - **Maximize / restore** — fill the desktop below the menu bar; dragging a maximized window restores it to its previous size/position. Double-click the title bar toggles maximize
   - **Close** — remove the window; if it was the focused one, focus the next highest
   - **Snap** — dragging to the left or right edge previews and then snaps to that half of the desktop (optional but desirable; Shift+Arrow should also snap)
   - **Placement** — new windows open in a cascade (offset from the last window) so they are not stacked perfectly on top of each other. The first “welcome” window should be slightly off-center or modestly sized so a generous amount of aquarium remains visible, the way a desktop wallpaper should be
   - **Optional persistence** — localStorage for icon positions and/or window positions/sizes is nice-to-have, not required

5. **URL routing** — each app has a path, and the URL stays in sync:
   - Suggested routes: `/`, `/about`, `/career`, `/skills`, `/projects`, `/projects/<slug>`, `/education`, `/contact`, `/cv`
   - Opening or focusing a window updates the path (prefer `replaceState` when merely focusing or rearranging, `pushState` when the user intentionally opens a different app, so the back button does not become unusable)
   - Loading or sharing a URL opens (or focuses) that window on a fresh desktop
   - Opening a path that is already open focuses the existing window instead of duplicating it
   - Deep links must work on refresh
   - Keep a real document title per route

6. **Search** — Cmd/Ctrl+K or `/` (when not typing in a field) opens a small command palette listing apps and, if easy, jumping to career roles / projects / skills. Esc closes it. Enter opens the selected item.

7. **Keyboard** (ignore shortcuts when the user is typing in an input, textarea, or contenteditable):
   - Cmd/Ctrl+K or `/` — search
   - `?` or `.` — keyboard shortcuts cheat-sheet window
   - Shift+W — close focused window
   - Shift+X — close all windows
   - Shift+Arrow — snap focused window
   - Esc — close palette, dialog, or (if none) the focused window
   - Tab / Shift+Tab move between chrome and window controls; window controls and icons must be reachable and have visible focus styles
   - Enter/Space activates the focused icon or control

8. **Mobile / narrow viewports** (below ~768px): do **not** ship a fragile multi-window desktop. Use a simple fallback: the aquarium still sits behind a slim top bar, and apps open as full-screen sheets / panels (slide or fade up, with a title and a close/back control). Desktop icons can become a wrapping icon grid. Deep links still open the right sheet. Touch scrolling inside a sheet must be reliable.

## Map portfolio content to desktop apps

Reuse the existing copy. Design each app so it feels like a distinct program, not a boxed version of the same long page.

| Desktop icon / menu | App / window | Content & treatment |
|---|---|---|
| `About.txt` or `Me.txt` | Document / notes viewer | Brief self-presentation and about text, like a readable text file (not a fake Word clone of a commercial OS) |
| `Career` | Timeline app | Career history (SmartKeyword, freelance work, ITM Studya, and the rest already in the site) as a vertical timeline inside the window |
| `Skills` | Skills / inspector panel | Skills grouped cleanly; can feel like a system “about this machine” or a toolkit list |
| `Projects` | Folder / file-explorer window | Freelance apps and other projects as files/cards inside a folder. Opening a project opens a child window (or a preview pane) with that project’s details, links, and stack. Do not invent facts that are not already in the project |
| `Education` | Education window | Degrees and studies from the existing content |
| `Contact` or `Mail` | Mail compose window | Contact details plus a small form (name, email, message) that uses `mailto:` or a no-backend equivalent; say so if there is no server |
| `CV` or `README` | CV / document viewer | A clean in-window rendering of the CV / README. If a PDF already exists in the repo, you may embed it; otherwise typographic HTML is better than a broken iframe |
| (First visit) | Welcome / hero window | Short greeting, one-line pitch, and a few buttons that open About, Career, and Projects. Opens automatically on `/` so a first-time visitor is not staring at an empty desktop |

Right-click on the desktop can offer: Open About, Cascade windows, Close all, and maybe a display option (reduce fish count). Keep the context menu small.

## Aquarium as wallpaper — coupling and performance

- Mount the existing three.js scene as a full-viewport, fixed/absolute canvas *behind* the desktop icons and windows (`pointer-events: none` on the canvas except where you intentionally need hover on empty desktop).
- Cursor over empty desktop may gently attract or part nearby fish (subtle; no comedy physics). If straightforward, a window being dragged can also create a soft disturbance (ripple or local avoidance) under its footprint. If a hook is messy, ship cursor influence only.
- When any window is maximized, or when three or more sizable windows cover most of the viewport, automatically lower aquarium cost: cut fish instance count, pause or throttle boids, reduce particles/caustics/rays, and/or drop pixel ratio. Restore quality when the desktop is visible again. Pause the renderer entirely when the document is hidden (`document.hidden`).
- Respect `prefers-reduced-motion`: reduce or freeze fish motion, skip window snap/open animations, keep the UI usable.
- Do not let the WebGL canvas cover up window text or steal scroll/click from windows.

## Aesthetic direction (original, underwater — not a PostHog skin)

This should feel like a calm, glassy desktop at the bottom of a sunlit sea — not like PostHog, not like Windows XP, not like a parody.

- Windows: frosted, underwater-tinted glass (`backdrop-filter` + translucent deep teal/blue/ink panels) so fish and caustics remain faintly visible behind them. Legible text is mandatory — raise opacity or add an inner scrim if contrast fails WCAG AA for body copy.
- Chrome: thin luminous borders, soft contact shadows, typography that is refined and modern (a quality sans for UI; a readable mono only for `About.txt` / CV if it helps the “document” metaphor). No Comic typography, no clip-art icons, no stolen PostHog hedgehogs or product glyphs.
- Menu bar: slightly more opaque than windows, same family of glass, with a readable clock.
- Icons: simple, original, coherent set (SVG). Labels should remain readable on a moving blue background (a faint text shadow or pill is OK).
- Light: let the aquarium’s caustics and shafts be the “desktop lighting”; avoid loud gradients or neon that compete with the water.
- Motion: short, physically modest window open/close/minimize (150–250ms). No bounce-spam.

## Implementation guidance

- Introduce a small, typed window-manager module (state: id, app id, title, route, position, size, zIndex, minimized, maximized, previous rect). Keep it deterministic and testable.
- Refactor existing section markup into app components/templates that render *inside* a window content host. Do not leave a second, non-windowed copy of the long scrolling page in the way of the desktop.
- Preserve accessibility: semantic headings inside windows, labels on icon buttons, `aria-pressed` / `aria-expanded` where relevant, move focus into a newly opened window, return focus on close.
- Do not start or leave a long-running dev server. You may run the dev server briefly to sanity-check, then stop it.
- Do not add analytics, trackers, or external font CDNs unless already present.
- Keep `src/aquarium/config.ts` (or equivalent) as the place to tune fish count and colors.

## Acceptance criteria

- `npm run build` completes with exit code 0 and **no TypeScript errors**.
- No long-running dev server is left running at the end.
- On a desktop-width viewport: aquarium wallpaper visible; icons on the desktop; top menu bar with clock; at least About, Career, Skills, Projects, Education, Contact, and CV/README open as independent windows.
- Two or more windows can be open at once; drag, resize, focus, minimize, maximize/restore, and close all work; new windows cascade rather than fully occlude the last one.
- Routes listed above open the right window on load; opening a window updates the URL; opening an already-open app focuses it.
- Search (Cmd/Ctrl+K or `/`) and the keyboard shortcuts above work when not typing in a field.
- Below ~768px, apps open as full-screen sheets and remain usable with touch, with no broken overlapping window chrome.
- Maximizing a window or covering the desktop noticeably reduces aquarium work; switching away from the tab pauses rendering.
- Visual design is clearly an original glassy underwater OS, not a copy of posthog.com, and existing CV facts are unchanged (no invented jobs, dates, or clients).
- The readme (if you touch it) explains how to run the project with `npm install` and `npm run dev`.

Implement everything, make leftover design choices yourself, and stop when the acceptance criteria are met.

----- END PROMPT -----
