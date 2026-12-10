# Wardenfall

A 2D side-view bullet-hell platformer with RPG systems, built from `SPEC.md`.
Pick a class, survive endless waves in a world that scrolls forever. Your score is your kill count.

No runtime dependencies and no asset files: rendering is Canvas 2D, sound is WebAudio, and every
sprite and sound effect is generated from code.

## Run

```bash
npm install
npm run dev          # development server
npm run build        # type-check + production build
npm run preview      # serve the production build (http://localhost:4173)
npm test             # Vitest unit + headless simulation tests
npm run test:e2e     # Playwright against the production build
```

URL parameters: `?seed=<n>` reproduces a world, `?stress=1` holds 150 mobs / 3,000 bullets for
performance measurement, `?class=gunslinger|arcanist|vanguard` preselects a class.

## Controls (keyboard only)

Movement is on the arrow keys rather than the A / S / D keys listed in `SPEC.md`.

| Key | Action |
|---|---|
| Left / Right arrows | Move (sets facing) |
| Space or Up arrow | Jump; press again in the air to double jump |
| Double-tap Left / Right | Dash (shares a cooldown with the double jump; both give i-frames) |
| Down arrow | Drop through the platform you stand on |
| Q / E / R | Class abilities (auto-targeted; can be held) |
| I / K / C | Inventory / skill tree / character sheet (each pauses the game) |
| Esc | Pause |
| F3 | Debug overlay: stats, press again for hitboxes and jumper routes |
| M | Mute |

## Layout

```
src/core        seeded RNG, keyboard input
src/data        classes, skill trees, items, mob definitions (pure data)
src/systems     pure rules: stats, leveling, damage, loot, skill tree, difficulty, pathing,
                plus abilities and player control
src/world       seeded chunk generation and the chunk streamer
src/entities    physics, player, mob AI, bullet/particle pools
src/render      pixel-art data, sprite baking, world renderer, bullet layer
src/ui          HUD, title, results, inventory, skill tree, character sheet, debug overlay
src/audio       synthesized sound effects
src/game.ts     the simulation (no DOM access, so it runs headless in the tests)
```

## Performance notes

- Bullets and particles live in fixed-size typed-array pools, so the hot loops never allocate.
- Bullets are blitted by hand into one pixel buffer shown on its own canvas, instead of 3,000
  `drawImage` calls. The page stacks three canvases: world, bullets, effects + HUD.
- Player-bullet/mob collision uses the x-sorted mob list with a binary search.
- `npm run perf` (with `npm run preview` running) reports FPS, 1%-low and per-frame work in
  stress mode. Under WSL add `--gpu --headed` to use the real GPU.
