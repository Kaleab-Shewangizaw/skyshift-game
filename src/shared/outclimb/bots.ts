import { makeRng } from '../rng.ts';
import { Tower, type SimConfig, type SimResult } from './sim.ts';
import { SIM } from './tuning.ts';

// Bot players, for balance tests and the day's star targets. A bot taps
// about every `cadenceMs`; with probability `accuracy` it waits for the hook
// to line up for a PERFECT, otherwise it drops a little off-centre (mostly
// against the lean, like a person would).

/** Bots stop here if the alien somehow never catches them. */
const BOT_MAX_PIECES = 400;

export const playBot = (
  config: SimConfig,
  accuracy: number,
  seed: number,
  cadenceMs: number = SIM.botCadenceMs
): SimResult => {
  const rng = makeRng(seed);
  const tower = new Tower(config);
  let prev = SIM.botFirstDropMs - cadenceMs;
  while (!tower.finished && tower.dropped < BOT_MAX_PIECES) {
    const desired = Math.max(tower.nextDropAt, prev + cadenceMs);
    const top = tower.stack[tower.stack.length - 1];
    // A faster swing is harder to time: aim and accuracy both suffer.
    const slow = tower.period / config.swingPeriodMs;
    const perfect = rng() < accuracy * Math.pow(slow, SIM.botFade);
    const off =
      (SIM.botMissMin + rng() * (SIM.botMissMax - SIM.botMissMin)) /
      Math.pow(slow, SIM.botFade);
    // Like a real player, it usually leans its sloppy drops back against
    // the tower's lean rather than at random.
    const fix = tower.lean > 0 ? -1 : 1;
    const side = rng() < SIM.botLeanFix ? fix : rng() < 0.5 ? -1 : 1;
    const target = (top?.x ?? 0) + (perfect ? 0 : side * off);
    // Wait (up to one swing) for the hook to come round to the target.
    let best = desired;
    for (let t = desired; t < desired + tower.period; t += 5)
      if (
        Math.abs(tower.hookX(t) - target) < Math.abs(tower.hookX(best) - target)
      )
        best = t;
    if (!tower.drop(best)) break;
    prev = best;
  }
  tower.checkCaught(Infinity);
  return tower.result();
};

/** Accuracy of the bots that set the 1, 2 and 3 star targets. */
export const STAR_ACCURACY = [0.7, 0.85, 0.95] as const;

/**
 * The day's star targets, metres: the median score of three bots at each
 * accuracy, never decreasing from one star to the next.
 */
export const starTargets = (config: SimConfig): [number, number, number] => {
  const out: number[] = [];
  for (const acc of STAR_ACCURACY) {
    const scores = [1, 2, 3]
      .map((k) => playBot(config, acc, config.seed + k * 7919).score)
      .sort((a, b) => a - b);
    out.push(Math.max(scores[1]!, out[out.length - 1] ?? 0));
  }
  return [out[0]!, out[1]!, out[2]!];
};

/** How many stars a score earns against the day's targets (0-3). */
export const starsFor = (score: number, targets: readonly number[]): number =>
  targets.filter((t) => score >= t).length;

const starCache = new Map<string, [number, number, number]>();

/** Star targets for an official day, worked out once per day. */
export const dayStars = (
  dateKey: string,
  config: SimConfig
): [number, number, number] => {
  let s = starCache.get(dateKey);
  if (!s) {
    s = starTargets(config);
    if (starCache.size > 16) starCache.clear();
    starCache.set(dateKey, s);
  }
  return s;
};
