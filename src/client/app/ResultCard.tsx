import { useState, type ReactNode } from 'react';
import { dayNumber } from '../../shared/day';
import { GAME_NAMES } from '../../shared/games';
import { shareText } from '../../shared/share';
import { CheckIcon, ShareIcon, StreakIcon } from '../components/Icons';
import type { GameProps } from './types';

type Props = GameProps & {
  /** Big result line (the height, the stars). */
  headline: ReactNode;
  /** Game-specific lines under it (best today, champion...). */
  children?: ReactNode;
  /** Replay without counting, after the official attempt. */
  onPractice?: (() => void) | undefined;
};

/** The shared end-of-round card: result, standing, streak, share, join. */
export const ResultCard = ({
  state,
  service,
  onState,
  openUrl,
  headline,
  children,
  onPractice,
}: Props) => {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const { attempt, standing, streak } = state;

  const act = async (fn: () => Promise<{ ok: boolean; message: string }>) => {
    setBusy(true);
    try {
      const r = await fn();
      setNote(r.message);
      onState(await service.state());
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card sheet-in pointer-events-auto mx-auto w-full max-w-sm p-4 text-center">
      <p className="text-xs font-extrabold uppercase tracking-widest text-stone-500">
        {GAME_NAMES[state.game]} · Day {dayNumber(state.dateKey)}
        {state.isToday ? '' : ' · over'}
      </p>
      <div className="pop-in my-1 text-4xl font-black text-stone-800">
        {headline}
      </div>
      {standing && (
        <p className="text-sm font-bold text-stone-700">
          #{standing.rank} of {standing.players}
          {standing.players > 1
            ? ` · you beat ${standing.beatPct}% of players`
            : ' · first one here!'}
        </p>
      )}
      {children}
      {attempt && streak.current > 0 && (
        <p className="mt-1 inline-flex items-center gap-1 text-sm font-bold text-orange-600">
          <StreakIcon size={18} /> {streak.current}-day streak
          {streak.best > streak.current ? ` (best ${streak.best})` : ''}
        </p>
      )}

      {attempt && (
        <div className="mt-3 rounded-xl bg-stone-100 px-3 py-2 font-mono text-xs text-stone-700">
          {shareText(state.dateKey, attempt.result, standing)}
        </div>
      )}

      <div className="mt-3 flex flex-col gap-2">
        {attempt && state.isToday && (
          <button
            className="btn3d btn-blue min-h-11 font-extrabold"
            disabled={busy || state.shared}
            onClick={() => void act(service.share)}
          >
            {state.shared ? (
              <span className="inline-flex items-center gap-1.5">
                <CheckIcon size={18} /> Shared
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <ShareIcon size={20} /> Share as comment
              </span>
            )}
          </button>
        )}
        {attempt && !state.joined && (
          <button
            className="btn3d btn-cream min-h-11 font-extrabold"
            disabled={busy}
            onClick={() => void act(service.join)}
          >
            Join the sub for tomorrow’s round
          </button>
        )}
        {!state.isToday && state.todayPostUrl && (
          <button
            className="btn3d btn-yellow min-h-11 font-extrabold"
            onClick={() => state.todayPostUrl && openUrl(state.todayPostUrl)}
          >
            Go to today →
          </button>
        )}
        {!state.isToday && !state.todayPostUrl && (
          <p className="text-sm text-stone-600">
            Today’s post isn’t up yet. Check the sub.
          </p>
        )}
        {onPractice && (
          <button
            className="text-sm font-bold text-stone-500 underline"
            onClick={onPractice}
          >
            Practice (doesn’t count)
          </button>
        )}
      </div>
      {note && <p className="mt-2 text-sm font-bold text-stone-700">{note}</p>}
    </div>
  );
};
