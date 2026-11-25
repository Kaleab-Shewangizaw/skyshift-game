import { useMemo, useRef, useState } from 'react';
import type { SubmitResponse } from '../../shared/api';
import { dayNumber } from '../../shared/day';
import { generateBoard } from '../../shared/onespark/board';
import {
  countable,
  isTappable,
  simulate,
  type Kind,
} from '../../shared/onespark/sim';
import { ResultCard } from '../app/ResultCard';
import type { GameProps } from '../app/types';
import { sfx, unlockAudio } from '../lib/sfx';
import { useInsets } from '../lib/useInsets';
import { makePlayback, type Playback } from './playback';
import { Scene } from './Scene';

const DESCRIBE: Record<Kind, string> = {
  domino: 'Domino: topples the way its arrow points, into the next square.',
  barrel: 'Barrel: blows up all 8 squares around it.',
  ball: 'Ball: rolls the way its arrow points until it hits something, then sets it off.',
  fuse: 'Fuse: burns along touching fuses and lights whatever it touches.',
  glass: 'Glass: shatters and passes the hit straight through.',
  crate: 'Crate: won’t budge, and can’t be lit.',
};

/** Local play mode only: ?tap=17 preselects a cell (for testing chains). */
const devTap = (board: ReturnType<typeof generateBoard>): number | null => {
  if (import.meta.env.VITE_LOCAL_DEMO !== '1') return null;
  const tap = Number(
    new URLSearchParams(globalThis.location.search).get('tap')
  );
  return Number.isInteger(tap) && isTappable(board, tap) ? tap : null;
};

type Mode =
  | { kind: 'pick'; practice: boolean }
  | {
      kind: 'play';
      practice: boolean;
      cell: number;
      percent: number;
      submit: Promise<SubmitResponse> | null;
      /** Where to go when the chain finishes (without a submit). */
      after: 'results' | 'practiceDone';
    }
  | { kind: 'results' }
  | { kind: 'practiceDone'; percent: number };

export const OneSparkGame = (props: GameProps) => {
  const { state, service, onState } = props;
  const board = useMemo(() => generateBoard(state.dateKey), [state.dateKey]);
  const total = useMemo(() => countable(board), [board]);
  const canPlay = state.isToday && !state.attempt;
  const [mode, setMode] = useState<Mode>(
    canPlay ? { kind: 'pick', practice: false } : { kind: 'results' }
  );
  const [selected, setSelected] = useState<number | null>(() => devTap(board));
  const [play, setPlay] = useState<Playback | null>(null);
  const [count, setCount] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const { top, bottom, insets } = useInsets();
  // Keep the camera still while a chain plays, even though the HUD changes.
  const [frozen, setFrozen] = useState<typeof insets | null>(null);
  const frame = mode.kind === 'play' && frozen ? frozen : insets;
  const doneOnce = useRef(false);

  const practice = mode.kind === 'pick' && mode.practice;
  const loggedOut = state.username === null;

  const onPick = (cell: number) => {
    if (mode.kind !== 'pick') return;
    if (cell < 0 || !isTappable(board, cell)) {
      setSelected(null);
      return;
    }
    unlockAudio();
    sfx.select();
    setSelected(cell === selected ? null : cell);
  };

  const light = () => {
    if (mode.kind !== 'pick' || selected === null) return;
    unlockAudio();
    const r = simulate(board, selected);
    const official = !mode.practice && canPlay && !loggedOut;
    const submit = official
      ? service
          .submit({
            dateKey: state.dateKey,
            input: { game: 'onespark', tap: selected },
          })
          .catch((e: unknown): SubmitResponse => ({
            ok: false,
            reason: e instanceof Error ? e.message : 'Could not submit.',
            state: null,
          }))
      : null;
    doneOnce.current = false;
    setFrozen(insets);
    setCount(0);
    setNote(null);
    setPlay(makePlayback(r.events, r.ticks));
    setMode({
      kind: 'play',
      practice: !official,
      cell: selected,
      percent: r.percent,
      submit,
      after: 'practiceDone',
    });
  };

  const onDone = () => {
    if (mode.kind !== 'play' || doneOnce.current) return;
    doneOnce.current = true;
    if (mode.percent >= 80) sfx.fanfare();
    if (!mode.submit) {
      if (mode.after === 'results') {
        setPlay(null);
        setMode({ kind: 'results' });
      } else setMode({ kind: 'practiceDone', percent: mode.percent });
      return;
    }
    void mode.submit.then((res) => {
      if (res.state) onState(res.state);
      if (!res.ok) setNote(res.reason);
      setPlay(null);
      setMode({ kind: 'results' });
    });
  };

  const replayMine = () => {
    const tap =
      state.attempt?.result.game === 'onespark'
        ? state.attempt.result.tap
        : null;
    if (tap === null) return;
    unlockAudio();
    const r = simulate(board, tap);
    doneOnce.current = false;
    setFrozen(insets);
    setCount(0);
    setSelected(null);
    setPlay(makePlayback(r.events, r.ticks));
    setMode({
      kind: 'play',
      practice: true,
      cell: tap,
      percent: r.percent,
      submit: null,
      after: 'results',
    });
  };

  const startPractice = () => {
    setPlay(null);
    setSelected(null);
    setMode({ kind: 'pick', practice: true });
  };

  const backToResults = () => {
    setPlay(null);
    setSelected(null);
    setMode(canPlay ? { kind: 'pick', practice: false } : { kind: 'results' });
  };

  const showHeat =
    mode.kind === 'results' && state.summary?.game === 'onespark';
  const heat =
    showHeat && state.summary?.game === 'onespark' ? state.summary.heat : null;
  const mine =
    mode.kind === 'results' && state.attempt?.result.game === 'onespark'
      ? state.attempt.result.tap
      : null;
  const livePct = Math.round((count / Math.max(1, total)) * 100);
  const sel = selected !== null ? board[selected] : null;
  const myResult =
    state.attempt?.result.game === 'onespark' ? state.attempt.result : null;
  const summary = state.summary?.game === 'onespark' ? state.summary : null;

  return (
    <div className="relative h-full overflow-hidden bg-[#2b2140]">
      <div className="absolute inset-0">
        <Scene
          board={board}
          play={play}
          selected={mode.kind === 'pick' ? selected : null}
          onPick={onPick}
          onProgress={setCount}
          onDone={onDone}
          heat={heat}
          mine={mine}
          insetTop={frame.top}
          insetBottom={frame.bottom}
        />
      </div>

      <div
        ref={top}
        className="pointer-events-none absolute inset-x-0 top-0 p-3 pt-9 text-center text-white"
      >
        <p className="text-xs font-extrabold uppercase tracking-widest text-white/60">
          One Spark · Day {dayNumber(state.dateKey)}
          {practice || (mode.kind === 'play' && mode.practice)
            ? ' · practice'
            : ''}
        </p>
        {mode.kind === 'play' ? (
          <p
            key={count}
            className="pop-in text-outline text-5xl font-black text-amber-300"
          >
            💥 {livePct}%
          </p>
        ) : mode.kind === 'pick' ? (
          <p className="text-lg font-bold">
            {mode.practice
              ? 'Practice: try any spark'
              : 'Light one piece. Set off as much as you can.'}
          </p>
        ) : null}
      </div>

      <div
        ref={bottom}
        className="pointer-events-none absolute inset-x-0 bottom-0 p-3 pb-5"
      >
        {mode.kind === 'pick' && (
          <div className="card pointer-events-auto mx-auto max-w-sm p-3 text-center">
            <p className="min-h-10 text-sm font-bold text-stone-700">
              {sel
                ? DESCRIBE[sel.kind]
                : mode.practice
                  ? 'Tap any piece to try it. Practice never counts.'
                  : 'Tap a piece to pick your spark. You get one official spark a day.'}
            </p>
            <button
              className="btn3d btn-orange shine mt-2 min-h-12 w-full text-xl font-black"
              disabled={selected === null}
              onClick={light}
            >
              {mode.practice || loggedOut
                ? 'Light it 🔥 (practice)'
                : 'Light it 🔥'}
            </button>
            {mode.practice && (
              <button
                className="mt-2 text-sm font-bold text-stone-500 underline"
                onClick={backToResults}
              >
                Back
              </button>
            )}
          </div>
        )}
        {mode.kind === 'practiceDone' && (
          <div className="card sheet-in pointer-events-auto mx-auto max-w-sm p-3 text-center">
            <p className="text-xs font-extrabold uppercase tracking-widest text-stone-500">
              Practice
            </p>
            <p className="text-4xl font-black text-stone-800">
              💥 {mode.percent}%
            </p>
            <div className="mt-2 flex gap-2">
              <button
                className="btn3d btn-orange min-h-11 flex-1 font-extrabold"
                onClick={startPractice}
              >
                Try another
              </button>
              <button
                className="btn3d btn-cream min-h-11 flex-1 font-extrabold"
                onClick={backToResults}
              >
                {canPlay ? 'Back' : 'Results'}
              </button>
            </div>
          </div>
        )}
        {mode.kind === 'results' && (
          <ResultCard
            {...props}
            headline={
              myResult
                ? `💥 ${myResult.percent}%`
                : `Best: ${summary?.best ?? 0}%`
            }
            onPractice={startPractice}
          >
            {myResult && (
              <p className="text-sm text-stone-600">
                {myResult.triggered} of {myResult.total} pieces went off
              </p>
            )}
            {summary && (
              <p className="text-sm text-stone-600">
                Best found {state.isToday ? 'so far' : 'that day'}:{' '}
                <b>{summary.best}%</b> · {summary.players}{' '}
                {summary.players === 1 ? 'player' : 'players'}
              </p>
            )}
            {summary && summary.players > 0 && (
              <p className="text-xs text-stone-500">
                Red squares: where players lit their spark
                {mine !== null ? ' · blue ring: yours' : ''}
              </p>
            )}
            {myResult && (
              <button
                className="mt-1 text-sm font-bold text-stone-500 underline"
                onClick={replayMine}
              >
                Replay my chain
              </button>
            )}
            {note && (
              <p className="mt-1 text-sm font-bold text-red-600">{note}</p>
            )}
          </ResultCard>
        )}
      </div>
    </div>
  );
};
