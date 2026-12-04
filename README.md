# Outclimb

A daily one-tap stacking game for Reddit. Every day a new alien chases Pip up
a tower of junk. Drop each piece from the swinging crane, land PERFECTs to
fight the alien off, and see how high Pip gets before it catches up.

Built with Devvit Web for the Reddit Game of the Day hackathon.

## How to play

- **Tap to drop.** A crane swings a piece of city junk (a crate, a car, a
  fridge, a couch...) over the tower. The piece falls straight down.
- **Dead centre is a PERFECT.** The alien is stunned and knocked back, and
  Pip fights back with a new move every time: a wrench, a slingshot, a drop
  kick, a wrecking ball, an anvil... Close but not quite is a **NICE**: Pip
  throws something silly, like a rubber duck or a cream pie.
- **5 PERFECTs in a row earn a life** (up to 3). When the alien grabs Pip,
  Pip kicks it away instead.
- **Watch the Balance bar.** Off-centre pieces stay on but make the tower
  lean. Too much weight over one side and the top falls. Once 3 pieces sit
  on top of a piece, its lean is forgiven.
- **Only a miss or a topple is a bump.** The alien jumps right behind Pip.
  Bump again while it's there and it has Pip.
- **It never ends, and it only gets faster.** The swing speeds up with every
  piece, and the alien climbs faster every 5 pieces.
- **Score** is Pip's height plus a combo bonus for PERFECTs in a row.

## Every day

- A new post is made automatically at 00:05 UTC, titled like
  `Outclimb · Day 9 · Swarm`. Moderators can also make it from the
  subreddit menu: **Create today's Outclimb post** (it never makes two a day).
- Each day has one alien, and the days get harder through the week:
  - **The Gloop:** slow, steady, never stops.
  - **The Brute:** waits... then leaps.
  - **The Swarm:** fast and twitchy.
  - **The Stalker:** hesitate and it pounces.
- **Three official runs a day.** Your best one goes on the day's leaderboard.
  A run counts as soon as it starts. **Practice** is unlimited and never
  scored.
- **Stars:** 1, 2 or 3 stars for the day's target heights. Today's best is
  marked with a crown on the height meter.
- The result card shows your height, stars, rank, streak and the day's top
  five.

## Fair scores

Everyone gets the same tower, alien and crane on the same day. All the rules
live in one deterministic simulation shared by the client and the server
(`src/shared/outclimb/sim.ts`). The client sends only the times you tapped.
The server replays the whole run to score it, so official scores can't be
faked.

## What the app does on Reddit

- **Creates one post a day** in the subreddit it's installed in (scheduler
  and moderator menu item), and adds one pinned app comment to it where
  players share their scores.
- **Posts a comment as the player, only when they tap Share.** The reply
  goes under the pinned scores comment. Its text is built on the server from
  the player's stored result; nothing the client sends is posted.
- **Subscribes the player to the subreddit, only when they tap Join.**
- It does not read or post anything else, and it makes no external requests.

## Data stored

Redis, per installation:

- Per day (kept for 60 days): each player's best official run, how many
  official runs they started, the day's leaderboard, the day's post id, the
  scores comment id, and the last score each player shared.
- Per player: their daily streak (days in a row with an official run) and
  whether they joined through the in-game prompt.

Players are stored by Reddit user id. Nothing else about them is kept.

## Tech

Devvit Web: React 19, three.js via React Three Fiber, Tailwind CSS 4 and Vite
on the client; Hono on the server; Redis for runs, leaderboards and streaks.
Sound effects are synthesized with Web Audio. The aliens and skyline are
painted images in `src/client/assets`.

## Development

- `npm run play`: the game in the browser with a local fake backend
  (http://localhost:5173/game.html).
- `npm run dev`: `devvit playtest` on the dev subreddit.
- `npm run test:types`, `npm run lint`, `npm run test:unit`, `npm run build`.
- `npm run deploy`: checks, then `devvit upload`.
- Every tunable number is in `src/shared/outclimb/tuning.ts` (`SIM` changes
  scores, `FEEL` is look and sound only).
