import { dayNumber } from './challenge.ts';
import { hashString, makeRng } from './rng.ts';
import {
  COLUMN_MATERIALS,
  SOILS,
  type ColumnMaterial,
  type DayConfig,
  type Soil,
} from './sim.ts';

// The day's quake. Seeded by the UTC date only, so every player everywhere
// gets the same lot, budget, prices and quake. (Phase 3 adds the weekly
// curve and no-repeat rules; this is the first cut.)

/** Day 1 of Skyshift. */
export const EPOCH = '2026-11-25';

/** "Day 9": how many days Skyshift has been running on `dateKey`. */
export const dayIndex = (dateKey: string): number =>
  dayNumber(dateKey) - dayNumber(EPOCH) + 1;

const round = (v: number, step: number) => Math.round(v / step) * step;

export const dailyConfig = (dateKey: string): DayConfig => {
  const rng = makeRng(hashString(`skyshift:quake:${dateKey}`));
  const pick = <T>(items: readonly T[]): T =>
    items[Math.floor(rng() * items.length)] ?? items[0]!;
  const magnitude = round(5.5 + rng() * 3, 0.1);
  const soil: Soil = pick(SOILS);
  const wind = Math.floor(rng() * 4);
  const size = 3 + Math.floor(rng() * 3);
  const budget = round(900 + rng() * 500, 50);
  const price = () => round(0.8 + rng() * 0.5, 0.1);
  const prices = { timber: price(), concrete: price(), steel: price() };
  const banned: ColumnMaterial | null =
    rng() < 0.2 ? pick(COLUMN_MATERIALS) : null;
  return {
    magnitude: Number(magnitude.toFixed(1)),
    soil,
    wind,
    budget,
    lot: { w: size, d: size },
    prices,
    banned,
  };
};

export const SOIL_NAME: Record<Soil, string> = {
  rock: 'Rock',
  sand: 'Sand',
  clay: 'Clay',
};

export const WIND_NAME = ['Calm', 'Breezy', 'Windy', 'Storm'] as const;

export const windName = (w: number): string => WIND_NAME[w] ?? 'Storm';

/** "M7.2 · CLAY · WINDY", the headline of the day. */
export const headline = (day: DayConfig): string =>
  `M${day.magnitude.toFixed(1)} · ${SOIL_NAME[day.soil]} · ${windName(day.wind)}`.toUpperCase();
