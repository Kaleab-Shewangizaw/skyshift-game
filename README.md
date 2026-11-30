# Outclimb (Devvit Web)

A daily one-tap game for Reddit, built for the Game of the Day hackathon.

Aliens are invading the city. You're the crane operator; Pip is a small
climber stuck on the rooftops, and one of them has seen Pip. Swing each piece of city junk (crates, cars, fridges, couches…)
in on the crane and tap to drop it. Build Pip a way up before the aliens
catch up. It never ends: the higher Pip gets, the faster it climbs.

## How to play

- **One tap** drops the block hanging from the crane. That's the only control.
- **Land it centred for a PERFECT.** Pip throws a bolt at the alien: it's
  stunned for a second and knocked down (further with every combo step).
  Every 5th combo step is a **grapple burst** that leaves it well behind.
- **Off-centre** pieces land where they fall and make the tower lean. Too
  much lean and the top topples off, but only the **top 8 pieces** can
  topple: lower down the pile has settled, so an old mistake never brings
  a good run down later. The crane follows the top of the pile.
- **The chase.** The alien is always right below Pip, never more than 4 m
  back. A **bump** (a miss, a topple, or a block landed far off-centre) puts
  it right behind Pip. **Bump again while it's that close and it has Pip.**
  Clean blocks and PERFECTs get Pip back out of reach.
- **The rush.** The run is endless. The swing speeds up with every block, and
  every 8 blocks the alien climbs a level faster (**SPEED UP!**). Hesitate
  and it catches up on its own.
- **Score** = Pip's height + the combo bonus.

## The daily run

- Every UTC day has a chapter: one alien, harder later in the week
  (Mon/Tue easy → Sun hardest):
  🟢 **Gloop** (steady), 🗿 **Brute** (waits, then leaps),
  🦇 **Swarm** (fast and twitchy), 👁️ **Stalker** (pounces if you hesitate;
  weekends only).
- Posts are titled like `Outclimb · Day 9 · 🦇 Swarm`
  and created by a 00:05 UTC cron job (or the mod menu, never twice a day).
- **One official run per user per day**, plus unlimited **practice** runs
  (random seed, never on the leaderboard).
- **Stars** ⭐/⭐⭐/⭐⭐⭐: the day's targets are the median scores of bot
  players at 70/85/95% PERFECT accuracy on that day's config.
- The result card shows your height, stars, rank, streak and the day's top
  five, and can post your result as a comment.

## Fair scores

All the rules live in one pure, deterministic function,
`simulate(dropTimes, config)` in `src/shared/outclimb/sim.ts`. The client
sends only its tap times; the server replays them and stores the real
score. Every tunable number is in `src/shared/outclimb/tuning.ts` (`SIM`
changes scores, `FEEL` is look and sound only).

## Tech

Devvit Web, React 19, three.js via react-three-fiber, Hono on the server,
Redis for runs, leaderboards (`lb:{date}`) and streaks. Sounds are
synthesized with Web Audio; there are no image or audio files.

## Commands

- `npm run play`: the game in the browser with a local fake backend
  (http://localhost:5173/game.html; `?chaser=swarm` puts one alien on every
  practice building; "reset today" clears your official run).
- `npm run dev`: `devvit playtest` on the dev subreddit.
- `npm run test:types`, `npm run lint`, `npm run test:unit`, `npm run build`.

Never run `devvit publish`. This app is not submitted for review.

## What's next

- **Pickups:** things to grab on the way up.
- **Separate throw controls:** aiming Pip's bolts yourself.
- **The community escape:** every official run adds Pip's height to the
  sub's total, toward a daily goal: "r/<sub> escaped the invasion: 4,210m".
- Music that softens on the rooftops and builds back up (only the heartbeat
  and stings exist now).
- Art, onboarding hints, the inline splash card.

Special block types (jelly, ice, anvil…) were cut from the plan.
