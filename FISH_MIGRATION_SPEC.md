FISH MIGRATION SPEC (right-to-left pass-through schools). Read src/aquarium/*.ts first and keep: upright fish orientation (fishOrientation.ts), reef as distant background, fades, no per-frame allocations, InstancedMesh.

1. Direction: every school travels RIGHT -> LEFT across the screen (heading roughly -X in screen space). Individual fish may yaw +-20 deg and pitch gently, but no fish ever swims left->right for more than a brief turn wobble. Heads always point in the direction of travel (left).

2. Spawning off-screen right: a school spawns fully outside the right edge of the viewport (compute the frustum half-width at the school's depth, then spawn at x = halfWidth + schoolRadius + margin), so no fish is ever created on-screen. Spawn height is random within the middle band of the view (between about 20% and 80% of viewport height from the bottom, never in the bottom reef band nor hugging the top), and depth is random within the school depth band (in front of the reef).

3. Path across: the school leader follows a smooth, gently curving path from right to left, a slight sine/noise vertical drift (amplitude about 5-10% of viewport height, long wavelength) plus an optional slow dive or rise. Fish follow with boids (alignment, cohesion, short separation) so the shape breathes, stretches and compresses naturally; a school may split into 2 sub-groups and re-merge mid-screen occasionally. Cross time on a 16:9 screen: about 14-22 s per school, with per-school speed variation +-20% and per-fish +-5%.

4. Exit off-screen left: the school keeps swimming until every fish is fully past the left edge (x < -halfWidth - margin), then it is recycled (despawned) and re-queued for a new right-side spawn. Do NOT turn back or wrap around on-screen.

5. Fades: fish fade in over about 1 s as they cross into view from the right edge (or while still off-screen), and fade out over about 1 s while leaving past the left edge, so even if a fish is clipped by depth fog, nothing pops. Distant schools are dimmer and fogged.

6. Pacing / population: 2-4 schools with different sizes (e.g. 8-12, 15-25, 30-40 fish) and depths. Stagger spawns with randomized intervals (about 4-10 s) so there is usually 1-3 schools visible, the screen is never completely empty for more than about 3 s, and schools never start in sync. Nearer schools are larger and slightly faster on screen; farther schools are smaller and slower (parallax). On page load, start with one school already partway across (fading in), so the scene is alive immediately.

7. Resize: spawn/exit edges recomputed from the frustum each frame or on resize, so it works on portrait and ultrawide.

8. Reduced motion: fewer, slower schools.

9. Deliverables: implement, and add a quick headless check script verifying spawn positions are off-screen right, exit despawn is off-screen left, and mean heading x < 0. npm run build must pass with no TS errors. Do not start a long-running dev server. Print a short summary.
