// UTC day keys ("YYYY-MM-DD"). Every post belongs to exactly one day.

const DAY_MS = 86_400_000;

/** Day 1 of the bake-off. */
const EPOCH = Date.UTC(2026, 10, 25);

export const utcDateKey = (now: number = Date.now()): string =>
  new Date(now).toISOString().slice(0, 10);

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

export const isDateKey = (v: unknown): v is string =>
  typeof v === 'string' &&
  DATE_KEY.test(v) &&
  utcDateKey(Date.parse(`${v}T00:00:00Z`)) === v;

const dateKeyMs = (dateKey: string) => Date.parse(`${dateKey}T00:00:00Z`);

/** "Day N" shown in titles and share text. */
export const dayNumber = (dateKey: string): number =>
  Math.round((dateKeyMs(dateKey) - EPOCH) / DAY_MS) + 1;

export const addDays = (dateKey: string, days: number): string =>
  utcDateKey(dateKeyMs(dateKey) + days * DAY_MS);
