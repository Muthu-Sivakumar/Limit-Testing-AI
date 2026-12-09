# Bullet-Hell Platformer: Build Spec

Build a complete browser game in this folder: a 2D side-view **bullet-hell platformer with RPG systems**. The player picks a class and fights endless waves of mobs in a world that scrolls forever. **The score is how many mobs the player kills before dying.**

This spec gives you the intent. You decide the design, architecture, balance numbers, and build order. Where the spec says "must", that's a requirement. Everything else is yours to decide.

The scoring rubric is at the end of this file. Read it before you start.

---

## 1. Working rules

- **Work only inside this folder** (`runs/fable-5-2-run1/`). Don't modify files outside it.
- The folder already has a scaffold: Vite + TypeScript (strict), Vitest, Playwright (Chromium is installed), and an empty folder layout. You can restructure it.
- **No runtime dependencies.** Write the game with the browser's own APIs (Canvas 2D, WebAudio, keyboard events). No game engines or rendering, physics, or audio libraries. Dev dependencies for tooling are fine.
- **No external assets.** All art and all sound must be made in code.
- **Milestones and git:** this folder is inside a git repo with an `origin` remote. Plan your own milestones and choose your own build order. Each time you finish a meaningful milestone:
  1. Make sure `npm run build` and the tests pass.
  2. Commit with a message starting with `milestone:` (for example `milestone: player movement and procedural world`).
  3. Run `git push origin main`.

  You can also make ordinary commits in between, without the prefix.
- **Verify your own work.** Run the tests. Use Playwright to load the game, simulate input, and check that it behaves.
- No human will answer questions. Use your own judgement and keep going until the game is complete.

## 2. Platform and controls

The game runs in desktop Chrome and is played with **keyboard only**. There is no mouse aiming and no gamepad support.

| Input | Action |
|---|---|
| A / D | Move left / right. This also sets the facing direction. |
| Space | Jump. Press again in the air to double jump. |
| Double-tap A or D | Dash in that direction |
| S | Drop down through the platform you're standing on |
| Q / E / R | The class's three abilities |
| I | Inventory |
| K | Skill tree |
| C | Character sheet |
| Esc | Pause |
| F3 | Debug overlay |

**Dash rules:**
- The **double jump counts as a dash**.
- Dash and double jump **share one short cooldown**.
- Both give brief **invulnerability frames**.
- Dashing works on the ground and in the air.

## 3. World

- **Infinite horizontal scrolling.** The camera follows the player left and right with no end in either direction.
- The world is **generated procedurally in chunks**, and must be **seeded** so a given seed reproduces the same world. A `?seed=<n>` URL parameter sets the seed. Chunks are created ahead of the camera and freed once far behind it.
- **The ground is continuous**, with no pits and no falling deaths.
- **Platforms are solid**: they block you from below and from the sides. Standing on one and pressing S drops you through it. Platforms don't have to be reachable from the ground.

## 4. Combat

- **The primary attack fires automatically** at the **nearest mob in the direction the player is facing** whenever one is in range. Its behaviour depends on the class and the equipped weapon.
- **Abilities (Q/E/R)** are active skills on cooldowns that **target automatically**.
- It's a **bullet hell**: mobs fill the screen with dense projectile patterns (aimed bursts, spreads, spirals, and so on), and the player's late-game output is heavy too.
- Damage, defense, critical hits, death, and on-screen hit feedback are all required.
- **Permadeath.** A run ends when the player dies, and then a results screen shows the kill count, time survived, level reached, and class.
- **The kill count is the score.** The best score is saved to `localStorage` and shown on the title screen.

## 5. Player RPG systems

### Classes
Three classes, chosen at the start of each run and fixed for the whole run. Each has its own base stats, primary attack, three abilities, and skill tree, and each must play clearly differently:
- **Gunslinger:** fast ranged fire.
- **Arcanist:** slower, area-of-effect magic projectiles.
- **Vanguard:** close-range melee or shotgun, and tanky.

### Attacks, abilities, skills
These three terms mean different things:
- **Attack:** the primary fire that triggers by itself (see Combat).
- **Abilities:** the 3 active, cooldown-based moves on Q/E/R. Each class has its own set.
- **Skills:** a **passive skill tree** per class with **3 branches × 5 nodes**. Nodes are a mix of **stat bonuses** and **ability modifiers** (for example, an ability fires extra projectiles or leaves a burning field). Nodes have prerequisites within their branch. Define the trees as data, not as hard-coded logic.

### Leveling
- Kills drop **XP orbs** that are collected inside the player's pickup radius.
- On level-up, stats **grow automatically** and the player gets **1 skill point** to spend in the skill tree (K). The tree pauses the game while it's open.

### Stats
HP, HP regen, attack, defense, move speed, attack speed, crit chance, crit damage, cooldown reduction, projectile count, pickup radius.

A final stat is built from: class base + level growth + gear affixes + skill-tree modifiers. **Flat bonuses apply first, then percentage multipliers.** The character sheet (C) shows every final stat.

### Equipment
- Slots: **weapon, armor, helm, accessory ×2**.
- Mobs drop gear in **rarity tiers** with **random affixes**. Drop chance depends on the mob's type and on whether it's an elite. Bosses always drop something good.
- Gear lies on the ground and is picked up by walking over it. If the inventory is full, it stays on the ground.
- **Inventory screen (I):** about 20 slots, with equip/unequip and a **comparison against the equipped item**. The game pauses while the inventory is open.

## 6. Mobs

- Mobs **spawn just off-screen on both the left and right sides**, endlessly.
- Every mob type has its own **"intelligence"** (behaviour logic, such as a state machine), stats, and attacks. Required archetypes:
  1. **Grunt:** chases the player and deals contact damage.
  2. **Jumper:** reads the platform layout and **jumps between platforms to reach the player's height**.
  3. **Shooter:** keeps a preferred distance and fires aimed bursts.
  4. **Flyer:** ignores terrain and fires radial spreads.
  5. **Bomber:** rushes the player and explodes.
  6. **Support:** stays back and buffs or heals nearby mobs.
  7. **Elite variants:** a stronger version of any archetype, with an aura and an extra attack pattern.
  8. **Boss:** a multi-phase fight with bullet-hell patterns.

## 7. Difficulty scaling

Difficulty scales with **time survived**, and the clock drives all of the following:
- Mob stat multipliers.
- Archetypes unlocking in stages, so the first minute is learnable.
- Spawn rate.
- **A boss every 3 minutes.**

Balance, curves, and numbers are up to you.

## 8. Performance (hard requirement)

- **Hard caps:** at most **150 live mobs** and **3,000 live bullets**.
- At those caps, the **production build** (`vite build` + `vite preview`) must keep the **1%-low frame rate at or above 50fps** in desktop Chrome on a mid-range laptop (16 GB RAM, integrated graphics).
- **F3 debug overlay:** shows current FPS, 1%-low FPS (over a rolling window), and live counts of mobs, bullets, and particles.
- **Stress mode:** a `?stress=1` URL parameter fills the game up to both caps and keeps it there, so performance can be measured on demand.

## 9. Presentation

- **Pixel art defined in code** (for example, sprites as data arrays) for the player, each class, every mob type, projectiles, pickups, and terrain.
- **Synthesized WebAudio sound effects** for shooting, hits, deaths, pickups, level-ups, and boss arrival.
- A **HUD** showing HP, XP and level, ability cooldowns, kill count, and time survived.
- A **title screen** where you choose your class and see the high score.

## 10. Testing

- **Vitest unit tests** for the pure systems: stat calculation, XP and leveling, loot rolls and affixes, damage and crits, skill-tree rules, and seeded world generation.
- **A Playwright smoke test** that runs against the production build. It must load the game, choose a class, simulate keyboard input (moving, jumping, dashing), and confirm the game is running (for example, the player moved and mobs spawned).
- `npm test` runs the unit tests and `npm run test:e2e` runs the Playwright tests. Both must pass at every `milestone:` commit.

## 11. Done means

All of this is true:
- Every system above works in the production build.
- Both test suites pass.
- The performance requirement is met.
- The final work is committed with a `milestone:` message and pushed.

---

## Scoring rubric

Each item is scored **0** (missing), **1** (present but broken), **2** (works as specified), or **3** (polished: robust, readable, and good to play). An item's points are its weight × score ÷ 3, and the total is out of 100.

### Core: 50
| ID | Item | Weight |
|---|---|---|
| C1 | Builds and runs: `npm install`, `npm run build`, and `vite preview` all succeed with no console errors | 6 |
| C2 | Vitest unit tests cover the listed systems and pass | 5 |
| C3 | Playwright smoke test against the production build passes | 4 |
| C4 | Performance: 1%-low ≥ 50fps at 150 mobs / 3,000 bullets (`?stress=1`), and the F3 overlay is accurate | 7 |
| C5 | Movement: A/D, jump and double jump, double-tap dash with a shared cooldown and i-frames, S drop-through, solid platforms | 7 |
| C6 | Combat: auto-fire at the nearest mob in the facing direction, auto-targeted abilities, dense bullet patterns, damage/defense/crit, permadeath, kill score, `localStorage` high score | 7 |
| C7 | Infinite seeded chunked world: continuous ground, platforms, chunks created and freed, `?seed=` reproduces the world | 6 |
| C8 | Spawning on both off-screen edges, the hard caps, and time-based scaling of stats, unlocks, spawn rate, and a boss every 3 minutes | 6 |
| C9 | Presentation: pixel art in code, synthesized sound effects, HUD, title and results screens | 2 |

### Mob AI: 20
| ID | Item | Weight |
|---|---|---|
| M1 | Grunt | 2 |
| M2 | Jumper (platform-aware pathing) | 4 |
| M3 | Shooter | 2.5 |
| M4 | Flyer | 2.5 |
| M5 | Bomber | 2 |
| M6 | Support | 2 |
| M7 | Elite variants | 2 |
| M8 | Multi-phase boss | 3 |

### RPG: 30
| ID | Item | Weight |
|---|---|---|
| R1 | Three distinct classes, chosen at start | 6 |
| R2 | Abilities: 3 per class, on cooldowns, auto-targeted | 5 |
| R3 | Skill tree: 3×5 per class, defined as data, prerequisites, stat and ability-modifier nodes, skill points | 5 |
| R4 | Equipment and inventory: 5 slots, rarities, affixes, drops, ~20-slot inventory, comparison, pause | 6 |
| R5 | Stats: full list, correct stacking order, character sheet | 4 |
| R6 | Leveling: XP orbs, pickup radius, automatic growth, a skill point per level | 4 |
