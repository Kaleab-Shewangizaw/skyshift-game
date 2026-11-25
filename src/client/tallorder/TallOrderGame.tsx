import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { Placement, SubmitResponse } from '../../shared/api';
import { dayNumber } from '../../shared/day';
import {
  PIECE_COUNT,
  TWIST_INFO,
  dailyConfig,
} from '../../shared/tallorder/config';
import { PIECES } from '../../shared/tallorder/pieces';
import { TowerSim, initPhysics, measure } from '../../shared/tallorder/sim';
import { DROP_STEP, MAX_DROP_X } from '../../shared/validate';
import { ResultCard } from '../app/ResultCard';
import type { GameProps } from '../app/types';
import { sfx, unlockAudio } from '../lib/sfx';
import { useInsets } from '../lib/useInsets';
import { PieceIcon } from './PieceMesh';
import { Scene } from './Scene';

type Mode =
  | { kind: 'loading' }
  | { kind: 'play'; practice: boolean }
  | { kind: 'submitting' }
  | { kind: 'results' }
  | { kind: 'practiceDone'; height: number; onTower: number };

const snap = (x: number) => {
  const s = Math.round(x / DROP_STEP) / 20;
  return Math.max(-MAX_DROP_X, Math.min(MAX_DROP_X, s));
};

export const TallOrderGame = (props: GameProps) => {
  const { state, service, onState } = props;
  const config = useMemo(() => dailyConfig(state.dateKey), [state.dateKey]);
  const canPlay = state.isToday && !state.attempt;
  const loggedOut = state.username === null;

  const [mode, setMode] = useState<Mode>({ kind: 'loading' });
  const [runId, setRunId] = useState(0);
  const [dropped, setDropped] = useState(0);
  const [aim, setAim] = useState<Placement>({ x: 0, rot: 0 });
  const [queued, setQueued] = useState(false);
  const [height, setHeight] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const simRef = useRef<TowerSim | null>(null);
  const queuedRef = useRef<Placement | null>(null);
  const placementsRef = useRef<Placement[]>([]);
  const { top, bottom, insets } = useInsets();

  const playing = mode.kind === 'play';
  const practice = mode.kind === 'play' && mode.practice;

  // Load the physics once, then start (or show results).
  useEffect(() => {
    let alive = true;
    initPhysics()
      .then(() => {
        if (!alive) return;
        setMode(
          canPlay ? { kind: 'play', practice: loggedOut } : { kind: 'results' }
        );
      })
      .catch(() => alive && setNote('Physics failed to load on this device.'));
    return () => {
      alive = false;
    };
    // Only on first mount: later state changes don't restart the run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // One physics world per run.
  useEffect(() => {
    if (!playing) return;
    const sim = new TowerSim(config);
    simRef.current = sim;
    queuedRef.current = null;
    placementsRef.current = [];
    return () => {
      simRef.current = null;
      sim.free();
    };
  }, [playing, runId, config]);

  const drop = useCallback(() => {
    const sim = simRef.current;
    if (
      !sim ||
      queuedRef.current ||
      placementsRef.current.length >= PIECE_COUNT
    )
      return;
    unlockAudio();
    const p = { x: aim.x, rot: aim.rot };
    placementsRef.current.push(p);
    queuedRef.current = p;
    setQueued(true);
  }, [aim]);

  const onDropped = useCallback(() => {
    setDropped(simRef.current?.dropped ?? 0);
    setQueued(false);
    setAim((a) => ({ x: a.x, rot: 0 }));
  }, []);

  const move = useCallback((dx: number) => {
    setAim((a) => ({ ...a, x: snap(a.x + dx) }));
  }, []);
  const rotate = useCallback(() => {
    unlockAudio();
    sfx.click();
    setAim((a) => ({ ...a, rot: (a.rot + 1) % 4 }));
  }, []);

  const onDone = useCallback(() => {
    const sim = simRef.current;
    if (!sim || mode.kind !== 'play') return;
    const r = measure(sim);
    if (r.height >= 8) sfx.fanfare();
    if (mode.practice || !canPlay) {
      setMode({ kind: 'practiceDone', height: r.height, onTower: r.onTower });
      return;
    }
    setMode({ kind: 'submitting' });
    void service
      .submit({
        dateKey: state.dateKey,
        input: {
          game: 'tallorder',
          placements: [...placementsRef.current],
          claimedHeight: r.rawHeight,
        },
      })
      .catch((e: unknown): SubmitResponse => ({
        ok: false,
        reason: e instanceof Error ? e.message : 'Could not submit.',
        state: null,
      }))
      .then((res) => {
        if (res.state) onState(res.state);
        if (!res.ok) setNote(res.reason);
        setMode({ kind: 'results' });
      });
  }, [mode, canPlay, service, state.dateKey, onState]);

  const start = (asPractice: boolean) => {
    setDropped(0);
    setQueued(false);
    setHeight(0);
    setAim({ x: 0, rot: 0 });
    setRunId((n) => n + 1);
    setMode({ kind: 'play', practice: asPractice });
  };

  // Keyboard: arrows slide, up/R rotates, space/down drops.
  useEffect(() => {
    if (!playing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') move(e.shiftKey ? -0.05 : -0.1);
      else if (e.key === 'ArrowRight') move(e.shiftKey ? 0.05 : 0.1);
      else if (e.key === 'ArrowUp' || e.key === 'r' || e.key === 'R') rotate();
      else if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'Enter')
        drop();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playing, move, rotate, drop]);

  // Drag anywhere to slide; a tap without dragging rotates.
  const drag = useRef<{ x0: number; aim0: number; moved: boolean } | null>(
    null
  );
  const metresPerPx = () => {
    const availH = Math.max(
      100,
      globalThis.innerHeight - insets.top - insets.bottom
    );
    const aspect = globalThis.innerWidth / availH;
    return Math.max(7.6 / aspect, 9) / availH;
  };
  const onPointerDown = (e: ReactPointerEvent) => {
    if (!playing) return;
    drag.current = { x0: e.clientX, aim0: aim.x, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x0;
    if (Math.abs(dx) > 6) d.moved = true;
    if (d.moved)
      setAim((a) => ({ ...a, x: snap(d.aim0 + dx * metresPerPx()) }));
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) rotate();
  };

  const myResult =
    state.attempt?.result.game === 'tallorder' ? state.attempt.result : null;
  const summary = state.summary?.game === 'tallorder' ? state.summary : null;
  const showTowers = mode.kind === 'results' || mode.kind === 'submitting';
  const ghosts = showTowers && summary ? summary.top : [];
  const mine = mode.kind === 'results' ? (myResult?.poses ?? null) : null;
  const champion = summary?.top[0] ?? null;
  const next = config.pieces.slice(dropped + 1, dropped + 4);
  const current = config.pieces[dropped];
  const twist = TWIST_INFO[config.twist];

  return (
    <div className="relative h-full overflow-hidden bg-[#9ad1f5]">
      <div
        className="absolute inset-0"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (drag.current = null)}
      >
        {mode.kind !== 'loading' && (
          <Scene
            config={config}
            simRef={simRef}
            live={playing}
            runId={runId}
            dropped={dropped}
            aim={playing ? aim : null}
            queuedRef={queuedRef}
            queued={queued}
            onDropped={onDropped}
            onDone={onDone}
            onHeight={setHeight}
            mine={mine}
            ghosts={ghosts}
            insetTop={insets.top}
            insetBottom={insets.bottom}
          />
        )}
      </div>

      <div
        ref={top}
        className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 pt-9"
      >
        <div className="text-white drop-shadow">
          <p className="text-xs font-extrabold uppercase tracking-widest text-white/80">
            Tall Order · Day {dayNumber(state.dateKey)}
            {practice ? ' · practice' : ''}
          </p>
          <p className="text-sm font-bold">
            {twist.name}: <span className="font-normal">{twist.blurb}</span>
          </p>
          {(playing || mode.kind === 'practiceDone') && (
            <p className="text-outline-sm text-4xl font-black text-white">
              📏 {height.toFixed(1)}m
            </p>
          )}
          {playing && (
            <p className="text-xs font-bold text-white/90">
              Piece {Math.min(dropped + 1, PIECE_COUNT)}/{PIECE_COUNT}
            </p>
          )}
        </div>
        {playing && (
          <div className="chip flex flex-col items-center gap-0.5 px-2 py-1">
            <span className="text-[10px] font-extrabold uppercase text-stone-500">
              next
            </span>
            {next.map((k, i) => (
              <div key={`${dropped}:${i}`} style={{ opacity: 1 - i * 0.25 }}>
                <PieceIcon kind={k} size={i === 0 ? 34 : 26} />
              </div>
            ))}
            {next.length === 0 && (
              <span className="text-xs text-stone-500">last!</span>
            )}
          </div>
        )}
      </div>

      <div
        ref={bottom}
        className="pointer-events-none absolute inset-x-0 bottom-0 p-3 pb-5"
      >
        {mode.kind === 'loading' && (
          <p className="text-center font-bold text-white">
            {note ?? 'Loading physics…'}
          </p>
        )}
        {playing && current !== undefined && (
          <div className="pointer-events-auto mx-auto flex max-w-sm items-stretch gap-2">
            <button
              className="btn3d btn-cream min-h-14 w-12 text-xl font-black"
              onClick={() => move(-0.1)}
              aria-label="Left"
            >
              ◀
            </button>
            <button
              className="btn3d btn-blue min-h-14 w-16 text-2xl font-black"
              onClick={rotate}
              aria-label="Rotate"
            >
              ⟲
            </button>
            <button
              className="btn3d btn-orange min-h-14 flex-1 text-lg font-black"
              disabled={queued}
              onClick={drop}
            >
              {queued ? 'Settling…' : `Drop ${PIECES[current]?.name ?? ''}`}
            </button>
            <button
              className="btn3d btn-cream min-h-14 w-12 text-xl font-black"
              onClick={() => move(0.1)}
              aria-label="Right"
            >
              ▶
            </button>
          </div>
        )}
        {playing && (
          <p className="mt-2 text-center text-xs font-bold text-white drop-shadow">
            Drag to slide · tap to rotate
            {loggedOut ? ' · log in to make it count' : ''}
          </p>
        )}
        {mode.kind === 'submitting' && (
          <p className="text-center text-lg font-bold text-white drop-shadow">
            Measuring your tower…
          </p>
        )}
        {mode.kind === 'practiceDone' && (
          <div className="card sheet-in pointer-events-auto mx-auto max-w-sm p-3 text-center">
            <p className="text-xs font-extrabold uppercase tracking-widest text-stone-500">
              Practice
            </p>
            <p className="text-4xl font-black text-stone-800">
              📏 {mode.height.toFixed(1)}m
            </p>
            <p className="text-sm text-stone-600">
              {mode.onTower}/{PIECE_COUNT} pieces on the tower
            </p>
            <div className="mt-2 flex gap-2">
              <button
                className="btn3d btn-orange min-h-11 flex-1 font-extrabold"
                onClick={() => start(true)}
              >
                Again
              </button>
              {!canPlay && (
                <button
                  className="btn3d btn-cream min-h-11 flex-1 font-extrabold"
                  onClick={() => setMode({ kind: 'results' })}
                >
                  Results
                </button>
              )}
            </div>
          </div>
        )}
        {mode.kind === 'results' && (
          <ResultCard
            {...props}
            headline={
              myResult
                ? `📏 ${myResult.height.toFixed(1)}m`
                : champion
                  ? `👑 ${champion.height.toFixed(1)}m`
                  : 'No towers'
            }
            onPractice={() => start(true)}
          >
            {myResult && (
              <p className="text-sm text-stone-600">
                {myResult.onTower}/{myResult.dropped} pieces on the tower
                {myResult.verified ? '' : ' · (unverified)'}
              </p>
            )}
            {champion && (
              <p className="text-sm text-stone-600">
                {state.isToday ? 'Today’s' : 'That day’s'} champion:{' '}
                <b>u/{champion.username}</b>, {champion.height.toFixed(1)}m
              </p>
            )}
            {summary && summary.top.length > 0 && (
              <p className="text-xs text-stone-500">
                Ghosts behind your tower: the top {summary.top.length} (gold =
                champion)
              </p>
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
