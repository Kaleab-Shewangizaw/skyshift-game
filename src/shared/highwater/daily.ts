import { dayNumber } from '../day.ts';
import { hashString, makeRng, pickCyclic, rngInt } from '../rng.ts';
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
  chapter: number
): DayConfig => {
  const info = CHASER_INFO[chaser];
  const story =
    info.stories[rngInt(makeRng(seed ^ 0x5eed), 0, info.stories.length - 1)]!;
  return { ...makeConfig(seed, pieceCount, chaser), chapter, chaser, story };
};

/** Today's chapter. Never the same chaser two days running. */
export const dailyConfig = (dateKey: string): DayConfig => {
  const chapter = dayNumber(dateKey);
  return withChaser(
    hashString(`highwater:${dateKey}`),
    SIM.officialPieces,
    pickCyclic(CHASERS, chapter, 'highwater-chaser'),
    chapter
  );
};

/** Endless practice: a random swing and (unless chosen) a random chaser. */
export const practiceConfig = (seed: number, chaser?: Chaser): DayConfig =>
  withChaser(seed, null, chaser ?? CHASERS[seed % CHASERS.length]!, 0);

/** "🦇 Bat Day" */
export const chapterLabel = (chaser: Chaser): string =>
  `${CHASER_INFO[chaser].emoji} ${CHASER_INFO[chaser].name} Day`;
