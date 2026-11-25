# Skyshift: build tall, survive the quake

Plan agreed 2026-11-25 for the Reddit Game of the Day hackathon (deadline 2026-12-08, 6pm PST).
Replaces the shared-site / plots / crane direction in `docs/VISION-3D.md`.

## The game

Every day one earthquake hits the subreddit. Every player gets the SAME lot, budget,
materials and quake (seeded by UTC date). You build your own tower, run ONE official quake
test, and watch it stand or collapse. Score = floors still standing. Surviving towers join
"today's skyline" for the whole community. Wordle-shaped: one official attempt, same
challenge for everyone, a new one tomorrow.

## Decisions

- The city is NOT moved to subreddit scope: city/plots/coins/rent are cut from the game.
- The `launch` script (devvit publish) is deleted. Never run `devvit publish` or submit for review.
- When a choice isn't covered here, pick the simpler option and say so.

## Phase 0: cuts and cleanup (remove from the code, not just hide)

Plots, rent, coins, crane delivery, pallets, site work, per-post city, monuments, the dead
themes/conditions code, snoo.png, the launch/publish script, production source maps.
Keep: the three.js scene, piece models, the worker (animation flavour only), validation,
optimistic transactions, the WebGL fallback, tests. Realtime presence: drop unless trivial
to keep as ghosts on the skyline; throttle to 2/s if kept.

## Phase 1: structural sim (`src/shared/sim.ts`, pure, deterministic, unit tested)

- Lot = W×D grid (3×3 to 5×5, from the daily config), up to 30 floors.
- Pieces: column (timber/concrete/steel), beam, slab, cross-brace (per bay per side),
  damper (expensive, max 1, cuts lateral demand ~30% for floors above it). Cost, weight
  and strength for each come from a single table.
- A floor counts if it has a slab supported by ≥4 columns.
- Vertical check: each column's share of the weight above ≤ its capacity.
- Lateral check per floor: demand = magnitude factor × soil factor (rock 1.0, sand 1.3,
  clay 1.6) × mass above × height factor + wind × height² × exposed area.
  Capacity = Σ brace strength + Σ column lateral strength.
- Failure: the lowest floor where demand > capacity fails and everything above collapses.
  Score = floors below it. Tiebreak = budget left.
- `simulate(layout, dayConfig)` returns per-floor utilization, the failure floor and the
  score. The SERVER reruns it on submit and never trusts a client score.
- Tests: determinism, monotonic (more braces never makes it worse), known layout → known score.

## Phase 2: build + test UX

- Tap-to-place build mode on a grid, orbit camera (drag rotate, pinch/scroll zoom), floor
  up/down, piece palette with costs, live budget meter, undo.
- "Wobble check" (unlimited practice): sim at 60% of today's magnitude, floors coloured
  green/yellow/red by utilization. Players must extrapolate to the real quake.
- "Run official test" (once per day per user, confirm dialog): 6–8 s quake animation,
  camera shake, sway scaled by utilization, scripted collapse from the failure floor up
  (tilt/fall with easing, dust). Not a rigid-body engine.
- Must work great at 320 px wide and in inline/expanded post views.
- **STOP after phase 2 for the user's go/no-go playtest.**

## Phase 3: daily backbone

- `dailyConfig(dateKey)`: magnitude 5.5–8.5, soil, wind 0–3, budget, footprint, material
  price multipliers, optional banned material or special piece. Weekly curve: Monday easy
  → Sunday "landmark day" (bigger budget, bigger quake). No identical configs on
  consecutive days. Tune so a good player lands ~8–20 floors.
- Scheduler cron at 00:05 UTC creates "Skyshift · Day N · M7.2 on clay". Mod menu action
  "create today's post" that won't create a duplicate.
- Map post → date in Redis. Old posts show a read-only archive (that day's skyline +
  leaderboard) with "go to today's quake →".
- Redis at subreddit scope: per-user daily attempt (layout + result), leaderboard sorted
  set `lb:{sub}:{date}` (score desc, budget-left tiebreak), streaks (consecutive UTC days
  with an official test).

## Phase 4: Reddit layer

- Result card: floors standing, floor-by-floor emoji grid (🟩 safe, 🟨 strained, 🟥 failed,
  top to bottom), rank today, streak, snoovatar, tomorrow's teaser ("tomorrow: wind day 💨").
- "Share as comment" posted as the user (permission in devvit.json):
  "Skyshift Day 9 · M7.2 clay · 14 floors standing · rank #3 · 🔥5" + emoji grid. No layout spoilers.
- "Today's skyline": every surviving tower in the sub today, tallest in the middle, tap
  one to see who built it.
- Community goal: "if this sub keeps 500 floors standing today, tomorrow unlocks a bonus
  damper", progress bar on the splash.
- Streak flair at 3/7/30 days. Join-the-subreddit prompt on the result card.

## Phase 5: art + onboarding

- Kill the generic look (sky gradient, emoji HUD, amber pill, purple loading). Direction:
  blueprint paper + construction-site signage (hazard stripes, stencil type, cyan
  blueprint lines, concrete greys, one safety-orange accent). Splash, loading, error, HUD, cards.
- Inline splash = quake warning card: "TODAY: M7.4 · CLAY · STRONG WIND", yesterday's
  tallest tower, community goal bar, big "Build" button.
- First session: 3 contextual hints (place a column → add a slab → wobble check). Get it in 10 s.
- Accessible contrast, ARIA labels on icon buttons, toasts on failed requests, clean console.

## Phase 6: ship docs

- Rewrite README.md (what it is, how to play, daily mechanic, sim rules in plain words,
  tech stack: Devvit Web, Hono REST, React 19, three.js/r3f, Redis, scheduler) + a
  "built/updated during the hackathon" section listing this pivot.
- Draft the Devpost description (casual, direct): tagline, inspiration, what it does, how
  it's built, Reddit features used, challenges, what's next.

## Process

- One concern per commit. After each phase: typecheck, lint, tests, build all pass, then
  an exact playtest checklist for `npx devvit playtest <sub>`.
