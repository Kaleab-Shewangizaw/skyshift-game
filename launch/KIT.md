# Outclimb launch kit

Everything to paste into Reddit and Devpost. Copy the text in the boxes as is.
Submissions close **Tuesday, December 8, 6:00 PM PT**.

## 1. The subreddit

Submit **r/out_climb_dev**. It replaces the CLI-made r/skyshift_game_dev,
because a subreddit's name can't be changed. Reddit's admins can get into a
private subreddit to judge it. Everything below is set up by hand.

Later, for a real launch, make a public community and install the app there.
Name ideas, best first: **r/Outclimb**, r/OutclimbGame, r/OutclimbDaily.

### Icon and banner

Mod Tools → Community appearance (or "Look and feel"):

- **Icon:** `launch/icon-256.png` (Reddit shows it as a circle).
- **Banner:** `launch/banner-1920x384.png` on desktop and
  `launch/banner-mobile-1600x480.png` on mobile, if it asks for one.

- **Key color:** `#C94A12`, a deeper version of the game's orange button. White
  text stays readable on it (contrast 4.7:1); the lighter `#FF8A3D` is too
  faint.
- **Banner background color** (if asked): `#6F6AE0`, the top of the banner's
  sky. Leave the page background as Reddit's default.

They're built from the game's art by `node scripts/brand.cjs`; run it again
after the art changes.

### Community description

Mod Tools → General settings → Description (500 characters max).

```
Outclimb is a daily stacking game. Every day a new alien chases Pip up a
tower of junk. Drop each piece from the crane, land PERFECTs to stun the
alien, and see how high Pip gets before it catches up. Three official runs
a day (your best counts), unlimited practice, and a leaderboard for everyone
who climbed today.
A new tower and a new alien every day at midnight UTC.
```

### Sidebar: "How to play" text widget

Mod Tools → Community appearance → Sidebar widgets → Add widget → Text area.

```
**Tap to drop.** The piece falls straight down from the swinging crane.

**Dead centre = PERFECT.** Pip fights back with a new move every time: a
wrench, a slingshot, a drop kick, a wrecking ball, an anvil... Close but not
quite? NICE! Pip throws a rubber duck.

**Only a miss or a topple is a bump.** Off-centre pieces that stay on are
fine, and once 3 pieces sit on top of one, its lean is forgiven.

**5 PERFECTs in a row = a life.** When the alien grabs Pip, Pip kicks it
away instead. Hold up to 3.

**Watch the Balance bar.** Too much weight over one side and the top of the
tower falls.

**Three official runs a day.** Your best one goes on the leaderboard.
Practice as much as you like first. Leaving in the middle of an official run
still uses it.

Today's aliens: the Gloop (slow, steady, never stops), the Brute (waits...
then leaps), the Swarm (fast and twitchy) and the Stalker (hesitate and it
pounces).
```

### Rules

Mod Tools → Rules. Title, then description.

1. **Be kind.** Cheer each other on. No insults, no harassment.
2. **Keep it about Outclimb.** Scores, strategies, feedback, bug reports.
3. **Scores go in the day's post.** One post a day is made by the app; share
   your climb there instead of making a new post.
4. **No cheating.** Found an exploit? Send it to the mods instead of posting
   it.

### Post flairs

Mod Tools → Post flair: `Daily Tower`, `Strategy`, `Feedback`, `Bug`.

### Welcome post (pin it)

Title: `Welcome to Outclimb: how to play and what's new each day`

```
Pip is stuck on a rooftop and an alien is climbing up after them. The only
way out is up.

**How it works**

- A crane swings a piece of junk over Pip's tower. Tap to drop it.
- Land it dead centre for a PERFECT: Pip fights back, with a new move every
  time (a wrench, a slingshot, a drop kick, a wrecking ball, an anvil...).
  Close but not quite is a NICE: Pip throws something silly, like a rubber
  duck or a cream pie. Every 5 PERFECTs in a row earns a life (up to 3). If the alien
  grabs Pip, Pip kicks it away instead.
- Off-centre pieces stay on but make the tower lean. Watch the Balance bar:
  too much weight over one side and the top falls. Once 3 pieces sit on top
  of a piece, it's locked solid and its lean is forgiven.
- Only a miss or a topple is a bump: the alien jumps right behind Pip. Bump
  again while it's there and it has Pip.
- The alien speeds up every 5 pieces, so keep stacking.

**Every day**

- A new tower and a new alien at midnight UTC: the Gloop, the Brute, the
  Swarm or the Stalker, each with its own way of chasing you.
- You get three official runs a day, and your best one goes on the day's
  leaderboard. Practice is unlimited and doesn't count.
- Hit the star heights for 1, 2 or 3 stars, and try to beat today's best:
  it's marked with a crown on the height meter.

Share your climb in the day's post and tell everyone how you got there.
Good luck, and keep Pip climbing.
```

### Clean-up before judging

- Delete old test posts, so the feed shows only real daily towers.
- Make sure today's tower post exists: the subreddit's "..." menu →
  **Create today's Outclimb post**.
- Play one official run and share it, so judges see a real leaderboard.

## 2. App assets (developers.reddit.com → your app → "Your assets")

| Field                          | File or text                                                         |
| ------------------------------ | -------------------------------------------------------------------- |
| Promotional icon               | `launch/promo-icon-512.png`                                          |
| Featuring asset (MP4)          | `launch/featuring-1500x1000.mp4` (13 s, 1500x1000, 2.5 MB, no sound) |
| Fallback asset                 | `launch/featuring-fallback-1500x1000.jpg` (a still of the video)     |
| Tile image                     | `launch/tile-560x256.png`                                            |
| Featuring description (35 max) | `Stack fast. Outclimb the alien!` (31)                               |
| Tile tagline (20 max)          | `Outclimb the alien` (18)                                            |

The icon and tile come from `node scripts/brand.cjs`. The video is a scripted
official run, cut to its best moments: the alien's entrance, PERFECT combos,
"+1 LIFE!", Pip kicking the alien away, and the catch.

## 3. Devpost submission

Category: the main daily game category (Outclimb is new, not a port).

### Tagline

```
A daily stacking race: build a tower of junk before the alien climbs it.
```

### About the project

```
## Inspiration
We wanted a game you can play in two minutes on the way to somewhere, that
still makes your heart race. Stacking games are calm; chase games are
frantic. Outclimb puts them together: you build the tower, and something is
climbing it after you.

## What it does
Every day a new alien chases Pip up a tower of junk. You tap to drop each
piece from a swinging crane. A dead-centre drop is a PERFECT, and Pip fights
back with a different move every time: a wrench, a slingshot, a drop kick, a
wrecking ball, an anvil, and a rocket when you earn a life. Near misses get
a NICE and a silly throw (a rubber duck, a cream pie, a paper plane, a water
balloon). 5 PERFECTs in a row earn a life that saves
Pip once. Sloppy stacking makes the tower lean until the top falls off, and
every lost piece lets the alien leap closer. Leans are forgiven once a few
good pieces sit on top, and the alien speeds up every few pieces, so a run
stays a short, tense sprint.

Each day has three official runs (your best one counts on the leaderboard)
and unlimited practice.
Everyone gets the same tower, the same alien and the same crane on the same
day, so scores are a fair race. Today's best is marked on the height meter
as the height to beat, and you can share your climb in the day's post.

Four aliens rotate through the days, each with its own way of chasing:
the Gloop creeps and never stops, the Brute waits and then leaps, the Swarm
is fast and twitchy, and the Stalker pounces when you hesitate.

## How we built it
Devvit Web: React, React Three Fiber (three.js), Tailwind and Vite on the
client; Hono and tRPC on the server; Redis for runs and leaderboards. The
game rules live in one deterministic simulation shared by client and
server. The client sends only the times you tapped; the server replays the
whole run to score it, so official scores can't be faked. The scheduler
posts each day's tower automatically. The aliens and the skyline were
painted with AI image tools from our own prompts and style references,
then cut out and animated in the game.

## Challenges
Making the tower feel fair. Early players (us included) lost towers without
knowing why. We added a live Balance bar, a "how to stack" guide, and clear
reasons when the top falls.

## What we're proud of
Pausing, lives and slow-motion all work with server-verified scores, because
everything runs on the same replayable clock.

## What's next
Devvit Journeys for streaks in the Games tab, more aliens, and sound and
music to match the art.
```

### Built with

```
devvit, react, three.js, react-three-fiber, typescript, tailwindcss, vite, hono, trpc, redis
```

### Demo video (60 to 90 seconds)

1. (0-5 s) The day's post in the feed, then tap to open.
2. (5-20 s) The menu: today's alien, today's best, the star heights.
3. (20-50 s) An official run: a few PERFECTs, the "+1 LIFE!" pop, the Balance
   bar warning, a topple, and the alien jumping closer.
4. (50-65 s) Pip kicks the alien away with a life, then gets caught.
5. (65-80 s) The result card and leaderboard, then sharing it into the pinned scores thread.
6. (80-90 s) A quick cut of the other aliens. End on the logo.

Record on a phone: most Reddit players are on mobile.

## 4. Final checklist

- [ ] Description, sidebar widget, rules, flairs and welcome post are in.
- [ ] App assets uploaded (section 2).
- [ ] Old test posts are deleted and today's tower is posted.
- [ ] An official run on a phone works end to end.
- [ ] Final `npm run deploy` and `npx devvit install out_climb_dev`.
- [ ] Devpost form filled in, video uploaded, subreddit link added.
- [ ] Submitted before Tuesday, December 8, 6:00 PM PT.
- [ ] After submitting: no more uploads, and **don't run `npm run dev`**: it
      puts a test build on r/out_climb_dev.
