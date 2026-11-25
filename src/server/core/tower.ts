import { redis } from '@devvit/web/server';
import { RETRY, committed, optimistic } from './txn';
import type {
  BuildRequest,
  BuildResponse,
  StateResponse,
} from '../../shared/api';
import {
  applyPlace,
  applyRemove,
  type ContributionKind,
  type TowerState,
} from '../../shared/rules';
import { dayStart } from '../../shared/blueprints';
import { parseTowerJson } from '../../shared/validate';

// Redis layout (one round = one post on one UTC day):
//   tower:{postId}:{dateKey}   string  JSON TowerState
// It expires after ROUND_TTL_S so old days clean themselves up.

const ROUND_TTL_S = 60 * 60 * 24 * 14;

export const towerKey = (postId: string, dateKey: string) =>
  `tower:${postId}:${dateKey}`;

export class CorruptTowerError extends Error {}

export const loadState = async (
  postId: string,
  dateKey: string,
  username: string | null
): Promise<StateResponse> => {
  const rawTower = await redis.get(towerKey(postId, dateKey));
  // Nobody has worked today yet: start from today's blueprint site.
  const tower = rawTower ? parseTowerJson(rawTower) : dayStart(dateKey);
  if (!tower)
    throw new CorruptTowerError(
      `Unreadable tower at ${towerKey(postId, dateKey)}`
    );
  return { dateKey, tower, username };
};

type Editor = {
  postId: string;
  dateKey: string;
  userId: string;
  username: string;
  now: number;
};

/**
 * Unlimited edits to the shared site (placing and removing pieces). `kind` is
 * the feed entry the edit records, used to spot a retry that already committed.
 */
const editTower = async (
  p: Editor,
  kind: ContributionKind,
  apply: (tower: TowerState) => { state: TowerState } | { error: string }
): Promise<BuildResponse> => {
  const tk = towerKey(p.postId, p.dateKey);
  return optimistic<BuildResponse>([tk], async (txn) => {
    const rawTower = await redis.get(tk);
    const tower = rawTower ? parseTowerJson(rawTower) : dayStart(p.dateKey);
    if (!tower) {
      await txn.unwatch();
      throw new CorruptTowerError(`Unreadable tower at ${tk}`);
    }
    const state = { dateKey: p.dateKey, tower, username: p.username };
    // An earlier attempt of this request committed even though EXEC looked like a conflict.
    if (
      tower.recent.some(
        (c) => c.kind === kind && c.user === p.username && c.at === p.now
      )
    ) {
      await txn.unwatch();
      return { ok: true, state };
    }
    const result = apply(tower);
    if ('error' in result) {
      await txn.unwatch();
      // Two players working the same spot at once: the second just sees it done.
      return { ok: false, reason: result.error, state };
    }
    await txn.multi();
    await txn.set(tk, JSON.stringify(result.state));
    await txn.expire(tk, ROUND_TTL_S);
    if (await committed(txn.exec(), 2)) {
      return {
        ok: true,
        state: {
          dateKey: p.dateKey,
          tower: result.state,
          username: p.username,
        },
      };
    }
    return RETRY;
  });
};

/** Place a piece or take down one of your own. */
export const doBuild = (
  p: Editor & { request: BuildRequest }
): Promise<BuildResponse> => {
  const r = p.request;
  if (r.op === 'place')
    return editTower(p, 'place', (t) =>
      applyPlace(t, r.piece, p.username, p.now)
    );
  return editTower(p, 'remove', (t) =>
    applyRemove(t, r.slot, p.username, p.now)
  );
};
