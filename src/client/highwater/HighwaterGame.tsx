import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  CHASERS,
  CHASER_INFO,
  chapterLabel,
  practiceConfig,
  type Chaser,
} from '../../shared/highwater/daily';
import { FEEL } from '../../shared/highwater/tuning';
import type { GameProps } from '../app/types';
import { isMuted, setMuted, unlockAudio } from '../lib/sfx';
import { useInsets } from '../lib/useInsets';
import {
  Run,
  type Hud,
  type PieceInfo,
  type Pop,
  type RunListeners,
} from './run';
import { Scene } from './Scene';

// Phase 1: endless practice with a random seed (and chaser), to tune the
// feel. Official daily runs come in phase 3.

const POP_COLORS = [
  '#ffffff',
  '#ffe066',
  '#ffb347',
  '#ff7a59',
  '#ff6fae',
  '#7cf3ff',
  '#c3a6ff',
];

const LOCAL = import.meta.env.VITE_LOCAL_DEMO === '1';

const EMPTY_HUD: Hud = {
  score: 0,
  height: 0,
  bonus: 0,
  combo: 0,
  dropped: 0,
  lean: 0,
  outcome: 'running',
};

/** Local play mode only: ?chaser=bats picks the chaser. */
const forcedChaser = (): Chaser | undefined => {
  if (!LOCAL) return undefined;
  const c = new URLSearchParams(globalThis.location.search).get('chaser');
  return CHASERS.find((x) => x === c);
};

const newRun = (on: RunListeners) =>
  new Run(
    practiceConfig(Math.floor(Math.random() * 1_000_000_000), forcedChaser()),
    on
  );

const PopText = ({ pop }: { pop: Pop }) => {
  if (pop.kind === 'perfect') {
    const scale = 1 + FEEL.popGrowPerCombo * (pop.combo - 1);
    const color = POP_COLORS[Math.min(pop.combo - 1, POP_COLORS.length - 1)];
    return (
      <div
        className="pop-rise text-center"
        style={{ fontSize: `${1.8 * Math.min(scale, 2.2)}rem`, color }}
      >
        <div className="text-outline font-black leading-none">PERFECT!</div>
        {pop.combo > 1 && (
          <div className="text-outline font-black leading-none">
            x{pop.combo}
          </div>
        )}
      </div>
    );
  }
  if (pop.kind === 'miss')
    return (
      <div className="pop-rise text-outline text-3xl font-black text-stone-200">
        MISS
      </div>
    );
  return (
    <div className="pop-rise text-outline text-4xl font-black text-red-400">
      TOPPLED! −{pop.count}
    </div>
  );
};

export const HighwaterGame = (_props: GameProps) => {
  const [pieces, setPieces] = useState<PieceInfo[]>([]);
  const [pop, setPop] = useState<Pop | null>(null);
  const [hud, setHud] = useState<Hud>(EMPTY_HUD);
  const [run, setRun] = useState(() =>
    newRun({ onPieces: setPieces, onHud: setHud, onPop: setPop })
  );
  const [runKey, setRunKey] = useState(0);
  const [muted, setMutedState] = useState(isMuted);
  const runRef = useMemo(() => ({ current: run }), [run]);
  const gapText = useRef<HTMLSpanElement>(null);
  const vignette = useRef<HTMLDivElement>(null);
  const hurry = useRef<HTMLDivElement>(null);
  const below = useRef<HTMLDivElement>(null);
  const belowText = useRef<HTMLSpanElement>(null);
  const { top, bottom, insets } = useInsets();
  const ended = hud.outcome !== 'running';
  const chaser = run.chaser;
  const info = CHASER_INFO[chaser];

  const restart = () => {
    const next = newRun({ onPieces: setPieces, onHud: setHud, onPop: setPop });
    setRun(next);
    setPieces([]);
    setPop(null);
    setHud(EMPTY_HUD);
    setRunKey((k) => k + 1);
  };

  /** The one control: tap drops, or after the end, starts again. */
  const tap = () => {
    unlockAudio();
    if (ended) {
      // A beat before a tap can restart, so a late tap doesn't skip the result.
      const at = run.endedAt;
      if (at !== null && performance.now() - at > 900) restart();
      return;
    }
    run.drop();
  };

  // Local play mode only: expose the run for scripted feel tests.
  useEffect(() => {
    if (LOCAL) Reflect.set(globalThis, '__highwater', run);
  }, [run]);

  // The urgency layer, updated every frame without re-rendering: the gap to
  // the chaser, the heartbeat vignette, HURRY!, and the off-screen marker.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const pulse = Math.exp(-(run.realTime - run.beatAt) * 7);
      const lean = Math.max(
        0,
        Math.min(
          1,
          (Math.abs(run.tower.lean) - FEEL.leanWarn) / (1 - FEEL.leanWarn)
        )
      );
      const d = run.tower.finished ? 0 : Math.max(run.danger, lean);
      if (vignette.current)
        vignette.current.style.opacity = String(
          Math.min(1, d * (0.55 + 0.45 * pulse))
        );
      if (hurry.current)
        hurry.current.style.display =
          !run.tower.finished && run.danger > FEEL.hurryAt ? '' : 'none';
      const behind = run.pip.y - run.chaserY;
      if (below.current)
        below.current.style.display =
          !run.tower.finished && behind > 6 ? '' : 'none';
      if (belowText.current)
        belowText.current.textContent = `${behind.toFixed(1)}m`;
      const el = gapText.current;
      if (el) {
        const gap = run.pip.y - run.chaserY;
        el.textContent =
          run.tower.outcome === 'caught'
            ? 'caught!'
            : `${Math.max(0, gap).toFixed(1)}m ahead of the ${info.name.toLowerCase()}${chaser === 'bats' ? 's' : ''}`;
        el.style.color = gap < FEEL.pipPanicGap ? '#ff6b5b' : '';
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run, chaser, info]);

  // Desktop: space or arrow-down taps too.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== ' ' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      tap();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const toggleMute = () => {
    setMuted(!muted);
    setMutedState(!muted);
  };

  // The sound toggle must not also drop a piece.
  const stop = (e: ReactPointerEvent) => e.stopPropagation();

  return (
    <div
      className="relative h-full touch-none select-none overflow-hidden"
      onPointerDown={tap}
    >
      <div className="absolute inset-0">
        <Scene
          runRef={runRef}
          pieces={pieces}
          nextIndex={hud.dropped}
          chaser={chaser}
          runKey={runKey}
          insetTop={insets.top}
          insetBottom={insets.bottom}
        />
      </div>

      {/* Danger: a red vignette that thumps with the heartbeat. */}
      <div
        ref={vignette}
        className="vignette pointer-events-none absolute inset-0"
        style={{ opacity: 0 }}
      />

      {/* The chaser is below the screen: where, and how far. */}
      <div
        ref={below}
        className="pointer-events-none absolute inset-x-0 bottom-16 flex justify-center"
        style={{ display: 'none' }}
      >
        <div className="chip whitespace-nowrap px-3 py-1 text-sm font-black text-red-700">
          ▼ {info.emoji} <span ref={belowText} />
        </div>
      </div>

      <div
        ref={hurry}
        className="hurry text-outline pointer-events-none absolute inset-x-0 top-[40%] text-center text-5xl font-black text-red-500"
        style={{ display: 'none' }}
      >
        HURRY!
      </div>

      <div
        ref={top}
        className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3 pt-9"
      >
        <div className="chip whitespace-nowrap px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-stone-600">
          Practice · {chapterLabel(chaser)}
        </div>
        <div className="text-center">
          <div className="text-outline text-5xl font-black leading-none text-white">
            {hud.height.toFixed(1)}
            <span className="text-2xl">m</span>
          </div>
          <div className="text-outline-sm mt-1 text-sm font-black text-white">
            <span ref={gapText} />
          </div>
          <div className="text-outline-sm h-6 text-xl font-black text-amber-300">
            {hud.combo >= 2 ? `COMBO x${hud.combo}` : ''}
          </div>
        </div>
        <button
          className="chip pointer-events-auto whitespace-nowrap px-2.5 py-1 text-xs font-extrabold"
          onPointerDown={stop}
          onClick={toggleMute}
          aria-label={muted ? 'Unmute' : 'Mute'}
        >
          {muted ? 'Sound off' : 'Sound on'}
        </button>
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-[22%] flex justify-center">
        {pop && !ended && <PopText key={pop.id} pop={pop} />}
      </div>

      {ended && (
        <div className="pointer-events-none absolute inset-x-0 top-[24%] flex justify-center px-6">
          <div className="card sheet-in w-full max-w-xs p-4 text-center">
            <p className="text-xs font-extrabold uppercase tracking-widest text-stone-500">
              {hud.outcome === 'caught'
                ? `The ${info.name.toLowerCase()}${chaser === 'bats' ? 's' : ''} got Pip`
                : 'Pip escaped!'}
            </p>
            <p className="text-4xl font-black text-stone-800">
              {hud.score.toFixed(1)}m
            </p>
            <p className="text-sm text-stone-600">
              {hud.outcome === 'caught'
                ? `Pip climbed ${hud.height.toFixed(1)}m`
                : `${hud.height.toFixed(1)}m + ${(hud.score - hud.height).toFixed(1)}m bonus`}
            </p>
            <p className="mt-3 text-sm font-bold text-stone-500">
              Tap to try again
            </p>
          </div>
        </div>
      )}

      <div
        ref={bottom}
        className="pointer-events-none absolute inset-x-0 bottom-0 p-4 pb-6 text-center"
      >
        {hud.dropped === 0 && !ended ? (
          <>
            <p className="text-outline-sm text-sm font-bold text-white">
              {run.config.story}
            </p>
            <p className="text-outline-sm breathe mt-1 text-2xl font-black text-white">
              Tap anywhere to drop
            </p>
          </>
        ) : (
          <p className="text-outline-sm text-sm font-bold text-white/90">
            {hud.dropped} dropped
          </p>
        )}
      </div>
    </div>
  );
};
