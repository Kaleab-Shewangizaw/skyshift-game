# Daily bake-off: One Spark vs Tall Order (Devvit Web)

Two rough daily-game prototypes in one Devvit app, for friends to playtest
before we pick one. Every UTC day each game gets its own post; everyone gets
the same puzzle, one official attempt, a leaderboard and a streak.

## The games

**One Spark** (`src/shared/onespark`, `src/client/onespark`). A 7×7 isometric
board of chain-reaction pieces: domino (topples where its arrow points),
barrel (blows up all 8 neighbours), ball (rolls until it hits something),
fuse (burns along touching fuses), crate (blocks), glass (passes the hit
through). Light one piece and watch the chain. Score = % of pieces set off.
Boards are generated per date and checked by a brute-force solver (best tap

> = 80%, mean 25-40%, at most 3 best taps). After playing: the sub's tap
> heatmap and the best % found so far.

**Tall Order** (`src/shared/tallorder`, `src/client/tallorder`). Stack the
day's 20 pieces on a platform, with a daily twist (narrow, seesaw, ice, wind,
heavy). Score = height of the tower after the last piece has stood for 3 s.
Physics is rapier2d's deterministic build; the server replays the submitted
drops to get the score. After playing: the champion, your rank and the top 10
towers as ghosts.

## How it fits together

- Post types: each post's `postData` is `{ game, dateKey }`. Posts from past
  days open read-only with that day's results and a "go to today" link.
- Daily posts: the cron task `daily-posts` (00:05 UTC) and the mod menu items
  "Create today's One Spark/Tall Order post" call `ensureDailyPost`, which
  locks `daily:{game}:{date}` so a day never gets two posts.
- Scoring: `src/shared/scoring.ts` recomputes every result from the raw input
  (the tap, or the list of drops). The client's numbers are never trusted.
- Redis: `attempts:{game}:{date}` (one per user, HSETNX),
  `lb:{game}:{date}` (sorted set), `heat:{date}`, `streak:{game}`,
  `shared:{game}:{date}`, `joined`.
- Share: "Share as comment" posts the result line as a comment from the
  player's own account (`runAs: 'USER'`).

## Commands

- `npm run play`: both games in the browser with a local fake backend
  (http://localhost:5173/game.html?game=onespark or `?game=tallorder`;
  `&date=YYYY-MM-DD` shows a past day; "reset today" clears your attempt;
  One Spark also takes `&tap=17` to preselect a cell).
- `npm run dev`: `devvit playtest` on the dev subreddit.
- `npm run test:types`, `npm run lint`, `npm run test:unit`, `npm run build`.

Never run `devvit publish`. This app is not submitted for review.
