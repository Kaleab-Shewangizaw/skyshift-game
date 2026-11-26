import { addDays, dayNumber } from '../day.ts';
import { hashString, makeRng, rngInt } from '../rng.ts';
import { CHASERS, type Chaser } from './chasers.ts';
import { pieceCount, type Building, type SimConfig } from './sim.ts';
import { SIM } from './tuning.ts';

// Each UTC day is a chapter of the invasion: three buildings, an alien on
// each (escalating: the third is the hardest), harder later in the week.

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
  'Day of the invasion. The ships are over downtown and Pip is still up there.',
  'They’re in the business district now. Get Pip over the rooftops.',
  'The harbour fell at dawn. Pip’s heading inland, one roof at a time.',
  'Power’s out across the city. Your crane still runs. Pip still climbs.',
  'They hunt by sound. Keep the crane moving.',
  'Another night, another skyline. Pip waves from the roof. Go.',
  'The tallest towers are the safest. That’s the plan, anyway.',
  'Three buildings to the evacuation point. They’ve seen Pip.',
];

export type DayBuilding = Building & {
  chaser: Chaser;
  /** Which building style to draw. */
  look: number;
};

export type DayConfig = Omit<SimConfig, 'buildings'> & {
  chapter: number;
  story: string;
  buildings: DayBuilding[];
};

/** UTC weekday, 0 = Sunday. */
export const weekday = (dateKey: string): number =>
  new Date(`${dateKey}T00:00:00Z`).getUTCDay();

/** The weekly difficulty curve: Mon/Tue easy → Sun hardest. */
export const daySpeed = (dateKey: string): number =>
  SIM.weekSpeed[weekday(dateKey)]!;

/**
 * Who can chase on each building, by weekday (Sunday first). Later buildings
 * get tougher aliens; the Stalker only shows up at the weekend.
 */
const POOLS: readonly (readonly (readonly Chaser[])[])[] = [
  [['brute', 'swarm'], ['swarm', 'stalker'], ['stalker']],
  [['gloop'], ['gloop', 'brute'], ['brute', 'swarm']],
  [['gloop'], ['gloop', 'brute'], ['brute', 'swarm']],
  [
    ['gloop', 'brute'],
    ['brute', 'swarm'],
    ['swarm', 'brute'],
  ],
  [
    ['gloop', 'brute'],
    ['brute', 'swarm'],
    ['swarm', 'brute'],
  ],
  [
    ['gloop', 'brute'],
    ['brute', 'swarm'],
    ['swarm', 'brute'],
  ],
  [
    ['gloop', 'swarm'],
    ['swarm', 'brute'],
    ['stalker', 'swarm'],
  ],
];

const BUILDING_LOOKS = 4;

const makeBuildings = (
  seed: number,
  day: number,
  speed: number
): DayBuilding[] => {
  const rng = makeRng(seed ^ 0xb1d6);
  const out: DayBuilding[] = [];
  SIM.buildingSizes.forEach((size, i) => {
    const pool = POOLS[day]![Math.min(i, 2)]!;
    let chaser = pool[rngInt(rng, 0, pool.length - 1)]!;
    // Not the same alien twice in a row, if the pool allows.
    const prev = out[i - 1]?.chaser;
    if (chaser === prev && pool.length > 1)
      chaser = pool[(pool.indexOf(chaser) + 1) % pool.length]!;
    out.push({
      size,
      chaser,
      speed: speed * (1 + SIM.buildingEscalation * i),
      look: rngInt(rng, 0, BUILDING_LOOKS - 1),
    });
  });
  return out;
};

const build = (
  seed: number,
  day: number,
  speed: number,
  chapter: number
): DayConfig => ({
  seed,
  swingAmp: SIM.swingAmp,
  swingPeriodMs: SIM.swingPeriodMs,
  buildings: makeBuildings(seed, day, speed),
  chapter,
  story: STORIES[rngInt(makeRng(seed ^ 0x5eed), 0, STORIES.length - 1)]!,
});

/** Today's chapter. */
export const dailyConfig = (dateKey: string): DayConfig =>
  build(
    hashString(`outclimb:${dateKey}`),
    weekday(dateKey),
    daySpeed(dateKey),
    dayNumber(dateKey)
  );

/**
 * Practice: a random seed on a midweek day. `alien` (local testing) puts the
 * same alien on every building.
 */
export const practiceConfig = (seed: number, alien?: Chaser): DayConfig => {
  const c = build(seed, 3, SIM.practiceSpeed, 0);
  if (alien) for (const b of c.buildings) b.chaser = alien;
  return c;
};

/** "🦇 Swarm → 🗿 Brute → 👁️ Stalker" */
export const alienLine = (c: DayConfig): string =>
  c.buildings
    .map((b) => `${ALIEN_INFO[b.chaser].emoji} ${ALIEN_INFO[b.chaser].name}`)
    .join(' → ');

export const totalPieces = (c: DayConfig): number => pieceCount(c) ?? 0;

/** Yesterday, for "go to today" links and teasers. */
export const yesterday = (dateKey: string): string => addDays(dateKey, -1);
