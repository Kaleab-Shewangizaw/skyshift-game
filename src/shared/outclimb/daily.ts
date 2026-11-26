import { addDays, dayNumber } from '../day.ts';
import { hashString, makeRng, rngInt } from '../rng.ts';
import { CHASERS, type Chaser } from './chasers.ts';
import { makeConfig, type SimConfig } from './sim.ts';
import { SIM } from './tuning.ts';

// Each UTC day is a chapter: who's chasing Pip, a line of story, the same
// swing for everyone. (Phase 2 adds piece types, the weekly difficulty curve
// and stars.)

export { CHASERS, type Chaser };

export const CHASER_INFO: Record<
  Chaser,
  { name: string; emoji: string; stories: readonly string[] }
> = {
  blob: {
    name: 'Blob',
    emoji: '🟢',
    stories: [
      'Something green escaped from the lab downstairs. It climbs, and it’s hungry.',
      'The blob is back. It never hurries, and it never stops.',
      'Squelch. Squelch. Squelch. Don’t look down.',
    ],
  },
  golem: {
    name: 'Golem',
    emoji: '🪨',
    stories: [
      'Pip woke the quarry golem. It’s slow, but it jumps.',
      'Rocks don’t forgive. This one leaps when you least expect it.',
      'Stomp, wait, LEAP. Keep stacking.',
    ],
  },
  bats: {
    name: 'Bat',
    emoji: '🦇',
    stories: [
      'Pip disturbed a cave full of bats. Fast, flappy and very rude.',
      'A cloud of bats is coming up the tower. Don’t dawdle.',
      'They flutter, they swoop, they gain on every slip.',
    ],
  },
  shadow: {
    name: 'Shadow',
    emoji: '👤',
    stories: [
      'Pip’s own shadow came loose. It speeds up whenever Pip hesitates.',
      'Keep moving. The shadow loves a pause.',
      'Wait too long and the shadow comes running.',
    ],
  },
};

export type DayConfig = SimConfig & {
  chapter: number;
  chaser: Chaser;
  story: string;
};

const withChaser = (
  seed: number,
  pieceCount: number | null,
  chaser: Chaser,
  chapter: number,
  speed: number
): DayConfig => {
  const info = CHASER_INFO[chaser];
  const story =
    info.stories[rngInt(makeRng(seed ^ 0x5eed), 0, info.stories.length - 1)]!;
  return {
    ...makeConfig(seed, pieceCount, chaser, speed),
    chapter,
    chaser,
    story,
  };
};

/** UTC weekday, 0 = Sunday. */
export const weekday = (dateKey: string): number =>
  new Date(`${dateKey}T00:00:00Z`).getUTCDay();

/** The weekly difficulty curve: Mon/Tue easy → Sun hardest. */
export const daySpeed = (dateKey: string): number =>
  SIM.weekSpeed[weekday(dateKey)]!;

/**
 * Who can chase on each weekday (Sunday first): the gentle ones early in the
 * week, the shadow only on the hard days.
 */
const WEEK_POOLS: readonly (readonly Chaser[])[] = [
  ['bats', 'shadow'],
  ['blob', 'golem'],
  ['blob', 'golem'],
  ['blob', 'golem', 'bats'],
  ['blob', 'golem', 'bats'],
  ['blob', 'golem', 'bats'],
  ['golem', 'bats', 'shadow'],
];

/** The day's chaser from its weekday pool, before the no-repeat rule. */
const rawChaser = (dateKey: string): Chaser => {
  const pool = WEEK_POOLS[weekday(dateKey)]!;
  return pool[hashString(`outclimb-chaser:${dateKey}`) % pool.length]!;
};

/** Day 1 of the game; the no-repeat rule is applied forward from here. */
const FIRST_DAY = '2026-11-25';
const chaserCache = new Map<string, Chaser>();

/** The day's chaser: from its weekday pool, never the same as yesterday's. */
export const dayChaser = (dateKey: string): Chaser => {
  const cached = chaserCache.get(dateKey);
  if (cached) return cached;
  // Walk forward from day 1 (or from the latest day already worked out).
  let d = FIRST_DAY;
  let prev: Chaser | null = null;
  if (dateKey < FIRST_DAY) return rawChaser(dateKey);
  for (
    let back = addDays(dateKey, -1);
    back >= FIRST_DAY;
    back = addDays(back, -1)
  ) {
    const hit = chaserCache.get(back);
    if (hit) {
      d = addDays(back, 1);
      prev = hit;
      break;
    }
  }
  for (; d <= dateKey; d = addDays(d, 1)) {
    const pool = WEEK_POOLS[weekday(d)]!;
    let pick = rawChaser(d);
    if (pick === prev && pool.length > 1)
      pick = pool[(pool.indexOf(pick) + 1) % pool.length]!;
    chaserCache.set(d, pick);
    prev = pick;
  }
  return chaserCache.get(dateKey)!;
};

/** Today's chapter. */
export const dailyConfig = (dateKey: string): DayConfig =>
  withChaser(
    hashString(`outclimb:${dateKey}`),
    SIM.officialPieces,
    dayChaser(dateKey),
    dayNumber(dateKey),
    daySpeed(dateKey)
  );

/** Endless practice: a random swing and (unless chosen) a random chaser. */
export const practiceConfig = (seed: number, chaser?: Chaser): DayConfig =>
  withChaser(
    seed,
    null,
    chaser ?? CHASERS[seed % CHASERS.length]!,
    0,
    SIM.practiceSpeed
  );

/** "🦇 Bat Day" */
export const chapterLabel = (chaser: Chaser): string =>
  `${CHASER_INFO[chaser].emoji} ${CHASER_INFO[chaser].name} Day`;
