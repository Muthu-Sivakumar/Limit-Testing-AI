# Scoring Rubric and Procedure

This is the scorer's guide for any model run against [SPEC.md](SPEC.md). The item list and weights are the **Scoring rubric** section at the end of SPEC.md. The model under test sees those too. This file covers how scoring is done.

## Scale
Each item gets a score from 0 to 3:

| Score | Meaning |
|---|---|
| 0 | Missing: the feature doesn't exist |
| 1 | Present but broken: it exists, but crashes, is clearly wrong, or doesn't do what the spec says |
| 2 | Works as specified |
| 3 | Polished: robust under stress, readable code, and good to play |

`points = weight × score / 3`. The total is out of 100: Core 50, Mob AI 20, RPG 30.

## When to snapshot
Score a snapshot at **every commit whose message starts with `milestone:`**. The final snapshot is the official score.

For each snapshot, record:
- The commit SHA and message.
- **Real spend**, the official figure, from claude.ai → Settings → Usage → usage credits spent.
- The `/usage` estimate from the run session (supplementary).
- The score for every item, the category subtotals, and the total.
- **Coverage:** the % of rubric weight scored ≥ 2.
- **Projection:** `remaining% = 100 − coverage%`, and `extra spend ≈ remaining% × (real spend ÷ coverage%)`. Report it as a range, using spend-per-% from the run so far and spend-per-% from the latest milestone alone.

## How to score
1. Check out the snapshot commit in a clean worktree. Run `npm ci`, `npm run build`, `npm test`, `npm run test:e2e`. These scores **C1–C3**.
2. Read the code for each system. This covers structure, data-driven skill trees, stat stacking order, mob state machines, pooling, and spatial hashing.
3. Play the production build (`vite preview`) in Chrome through browser tools: try each class, the movement and dash rules, the menus, drops, and at least one boss.
4. **C4 (performance):** open `?stress=1` in the user's **real Chrome** (Claude in Chrome), let it run ≥ 60s, and read the 1%-low from the F3 overlay. Check the overlay against Chrome's own FPS meter. A 1%-low of 50 or more passes.
5. Back up every score with a one-line justification.

## Budget rules (run governance)
- Usage-credit monthly limit: **$100**. The owner may raise it **once** to $110 to finish a milestone in progress.
- Human input during the run is limited to:
  - The nudge `Continue building per SPEC.md`, sent only if the model stops before declaring the game complete.
  - Approving `git push` prompts.
  - Nothing else.
