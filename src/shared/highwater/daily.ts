import { dayNumber } from '../day.ts';
import { hashString, makeRng, pickCyclic, rngInt } from '../rng.ts';
import { makeConfig, type SimConfig } from './sim.ts';
import { SIM } from './tuning.ts';

// Each UTC day is a chapter: a threat, a line of story, the same swing for
// everyone. (Phase 2 adds piece types, the weekly difficulty curve and stars.)

export const THREATS = ['water', 'lava', 'goo', 'fog'] as const;
export type Threat = (typeof THREATS)[number];

export const THREAT_INFO: Record<
  Threat,
  { name: string; emoji: string; stories: readonly string[] }
> = {
  water: {
    name: 'Flood',
    emoji: '🌊',
    stories: [
      'The dam upstream gave way. Get Pip above the waterline.',
      'It has rained for nine days straight. The river wants Pip’s rock.',
      'High tide, and then some. Pip can’t swim.',
    ],
  },
  lava: {
    name: 'Lava',
    emoji: '🔥',
    stories: [
      'The old volcano woke up grumpy. The floor is lava. Literally.',
      'Something under the quarry cracked open, and it’s glowing.',
      'Pip’s boots are already warm. Build fast.',
    ],
  },
  goo: {
    name: 'Goo',
    emoji: '🧪',
    stories: [
      'Something green escaped from the lab downstairs. It’s hungry.',
      'The slime is back, and it brought friends.',
      'It bubbles. It climbs. Pip would rather not touch it.',
    ],
  },
  fog: {
    name: 'Fog',
    emoji: '🌫️',
    stories: [
      'A thick fog rolls in, and things move inside it. Climb out of sight.',
      'Below the fog line, nobody comes back. Pip intends to.',
      'You can’t see the bottom any more. Don’t look down.',
    ],
  },
};

export type DayConfig = SimConfig & {
  chapter: number;
  threat: Threat;
  story: string;
};

const withThreat = (
  seed: number,
  pieceCount: number | null,
  threat: Threat,
  chapter: number
): DayConfig => {
  const info = THREAT_INFO[threat];
  const story =
    info.stories[rngInt(makeRng(seed ^ 0x5eed), 0, info.stories.length - 1)]!;
  return {
    ...makeConfig(seed, pieceCount, SIM.riseRate[threat]),
    chapter,
    threat,
    story,
  };
};

/** Today's chapter. Never the same threat two days running. */
export const dailyConfig = (dateKey: string): DayConfig => {
  const chapter = dayNumber(dateKey);
  const threat = pickCyclic(THREATS, chapter, 'highwater-threat');
  return withThreat(
    hashString(`highwater:${dateKey}`),
    SIM.officialPieces,
    threat,
    chapter
  );
};

/** Endless practice: a random swing and (unless chosen) a random threat. */
export const practiceConfig = (seed: number, threat?: Threat): DayConfig =>
  withThreat(seed, null, threat ?? THREATS[seed % THREATS.length]!, 0);

/** "🔥 Lava Day" */
export const chapterLabel = (threat: Threat): string =>
  `${THREAT_INFO[threat].emoji} ${THREAT_INFO[threat].name} Day`;
