import { addDays, dayNumber } from '../day.ts';
import { hashString, makeRng, rngInt } from '../rng.ts';
import { CHASERS, type Chaser } from './chasers.ts';
import type { SimConfig } from './sim.ts';
import { SIM } from './tuning.ts';

// Each UTC day is a chapter of the invasion: one alien, harder later in the
// week. The run itself is endless and only gets faster (see sim.ts).

export { CHASERS, type Chaser };

export const ALIEN_INFO: Record<
  Chaser,
  { name: string; emoji: string; sting: string; blurb: string }
> = {
  gloop: {
    name: 'Gloop',
    emoji: '🟢',
    sting: 'THE GLOOP',
    blurb: 'Slow, steady, never stops.',
  },
  brute: {
    name: 'Brute',
    emoji: '🗿',
    sting: 'THE BRUTE',
    blurb: 'Waits… then leaps.',
  },
  swarm: {
    name: 'Swarm',
    emoji: '🦇',
    sting: 'THE SWARM',
    blurb: 'Fast and twitchy.',
  },
  stalker: {
    name: 'Stalker',
    emoji: '👁️',
    sting: 'THE STALKER',
    blurb: 'Hesitate and it pounces.',
  },
};

/** Kept for older call sites: the name and emoji of each alien. */
export const CHASER_INFO = ALIEN_INFO;

const STORIES = [
  'Day of the invasion. Pip is still up there. Keep the blocks coming.',
  'They’re in the business district now. Build Pip a way up. Fast.',
  'The harbour fell at dawn. Pip climbs, and it climbs faster.',
  'Power’s out across the city. Your crane still runs. Pip still climbs.',
  'They hunt by sound. Keep the crane moving.',
  'Another night, another tower. It never stops. Neither can you.',
  'The higher Pip goes, the angrier it gets. Go higher.',
  'No roof, no rescue. Just up. How far can you take Pip?',
];

export type DayConfig = SimConfig & {
  chaser: Chaser;
  chapter: number;
  story: string;
  /** Which building style to draw. */
  look: number;
};

/** UTC weekday, 0 = Sunday. */
export const weekday = (dateKey: string): number =>
  new Date(`${dateKey}T00:00:00Z`).getUTCDay();

/** The weekly difficulty curve: Mon/Tue easy → Sun hardest. */
export const daySpeed = (dateKey: string): number =>
  SIM.weekSpeed[weekday(dateKey)]!;

/**
 * Who can chase, by weekday (Sunday first). Gentler aliens early in the
 * week; the Stalker only shows up at the weekend.
 */
const POOLS: readonly (readonly Chaser[])[] = [
  ['stalker', 'swarm'],
  ['gloop'],
  ['gloop', 'brute'],
  ['gloop', 'brute', 'swarm'],
  ['brute', 'swarm'],
  ['brute', 'swarm'],
  ['swarm', 'stalker'],
];

const BUILDING_LOOKS = 4;

const build = (
  seed: number,
  day: number,
  speed: number,
  chapter: number
): DayConfig => {
  const rng = makeRng(seed ^ 0xb1d6);
  const pool = POOLS[day]!;
  return {
    seed,
    swingAmp: SIM.swingAmp,
    swingPeriodMs: SIM.swingPeriodMs,
    chaser: pool[rngInt(rng, 0, pool.length - 1)]!,
    speed,
    look: rngInt(rng, 0, BUILDING_LOOKS - 1),
    chapter,
    story: STORIES[rngInt(makeRng(seed ^ 0x5eed), 0, STORIES.length - 1)]!,
  };
};

/** Today's chapter. */
export const dailyConfig = (dateKey: string): DayConfig =>
  build(
    hashString(`outclimb:${dateKey}`),
    weekday(dateKey),
    daySpeed(dateKey),
    dayNumber(dateKey)
  );

/** Practice: a random seed on a midweek day. `alien` (local testing) picks it. */
export const practiceConfig = (seed: number, alien?: Chaser): DayConfig => {
  const c = build(seed, 3, SIM.practiceSpeed, 0);
  return alien ? { ...c, chaser: alien } : c;
};

/** "🦇 Swarm" */
export const alienLine = (c: DayConfig): string =>
  `${ALIEN_INFO[c.chaser].emoji} ${ALIEN_INFO[c.chaser].name}`;

/** Yesterday, for "go to today" links and teasers. */
export const yesterday = (dateKey: string): string => addDays(dateKey, -1);
