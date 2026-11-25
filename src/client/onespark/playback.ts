import type { SimEvent } from '../../shared/onespark/sim';

// The sim's tick list turned into wall-clock time.

export type Playback = {
  events: SimEvent[];
  /** Milliseconds per sim tick (chosen so the whole chain takes ~5 s). */
  tickMs: number;
  /** cell -> its event. */
  byCell: Map<number, SimEvent>;
  /** When to call it done. */
  endMs: number;
};

export const makePlayback = (events: SimEvent[], ticks: number): Playback => {
  const tickMs = Math.min(320, Math.max(110, 4300 / Math.max(1, ticks)));
  return {
    events,
    tickMs,
    byCell: new Map(events.map((e) => [e.cell, e])),
    endMs: (ticks + 1) * tickMs + 1100,
  };
};

/** Seconds since this cell went off, or null if it hasn't (yet). */
