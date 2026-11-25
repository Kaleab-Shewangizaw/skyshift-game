/**
 * Daily rounds run on UTC calendar days: 00:00:00Z to 23:59:59Z.
 * Everyone, everywhere, shares the same round boundary.
 */
export const utcDateKey = (now: Date = new Date()): string =>
  now.toISOString().slice(0, 10);

const DAY_MS = 86_400_000;

export const dayNumber = (dateKey: string): number =>
  Math.floor(Date.parse(`${dateKey}T00:00:00Z`) / DAY_MS);

/** Epoch ms when the round for `dateKey` ends (next UTC midnight). */
export const roundEndsAt = (dateKey: string): number =>
  Date.parse(`${dateKey}T00:00:00Z`) + DAY_MS;

export const isValidDateKey = (s: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
