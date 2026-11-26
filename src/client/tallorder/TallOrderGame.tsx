import {
  useEffect,
  useMemo,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { FEEL } from '../../shared/tallorder/tuning';
import type { GameProps } from '../app/types';
import { isMuted, setMuted, unlockAudio } from '../lib/sfx';
import { useInsets } from '../lib/useInsets';
import { Run, type Hud, type PieceInfo, type Pop } from './run';
import { Scene } from './Scene';

// Phase 1: endless practice with a random seed, to tune the feel.
// Official daily runs come in phase 3.

const POP_COLORS = [
  '#ffffff',
  '#ffe066',
  '#ffb347',
  '#ff7a59',
  '#ff6fae',
  '#7cf3ff',
  '#c3a6ff',
];

const EMPTY_HUD: Hud = {
  score: 0,
  height: 0,
  bonus: 0,
  combo: 0,
  dropped: 0,
  lean: 0,
  slowMo: false,
};

const randomSeed = () => Math.floor(Math.random() * 1_000_000_000);

const PopText = ({ pop }: { pop: Pop }) => {
  if (pop.kind === 'perfect') {
    const scale = 1 + FEEL.popGrowPerCombo * (pop.combo - 1);
    const color = POP_COLORS[Math.min(pop.combo - 1, POP_COLORS.length - 1)];
    return (
      <div
        key={pop.id}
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
      <div
        key={pop.id}
        className="pop-rise text-outline text-3xl font-black text-stone-200"
      >
        MISS
      </div>
    );
  return (
    <div
      key={pop.id}
      className="pop-rise text-outline text-4xl font-black text-red-400"
    >
      TOPPLED! −{pop.count}
    </div>
  );
};

export const TallOrderGame = (_props: GameProps) => {
  const [pieces, setPieces] = useState<PieceInfo[]>([]);
  const [pop, setPop] = useState<Pop | null>(null);
  const [hud, setHud] = useState<Hud>(EMPTY_HUD);
  const [run, setRun] = useState(
    () =>
      new Run(randomSeed(), {
        onPieces: setPieces,
        onHud: setHud,
        onPop: setPop,
      })
  );
  const [runKey, setRunKey] = useState(0);
  const [muted, setMutedState] = useState(isMuted);
  const runRef = useMemo(() => ({ current: run }), [run]);
  const { top, bottom, insets } = useInsets();

  const drop = () => {
    unlockAudio();
    run.drop();
  };

  // Local play mode only: expose the run for scripted feel tests.
  useEffect(() => {
    if (import.meta.env.VITE_LOCAL_DEMO === '1')
      Reflect.set(globalThis, '__tallorder', run);
  }, [run]);

  // Desktop: space or arrow-down drops too.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== ' ' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      unlockAudio();
      run.drop();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [run]);

  const restart = () => {
    const next = new Run(randomSeed(), {
      onPieces: setPieces,
      onHud: setHud,
      onPop: setPop,
    });
    setRun(next);
    setPieces([]);
    setPop(null);
    setHud(next.hud());
    setRunKey((k) => k + 1);
  };

  const toggleMute = () => {
    setMuted(!muted);
    setMutedState(!muted);
  };

  // Buttons must not also drop a piece.
  const stop = (e: ReactPointerEvent) => e.stopPropagation();

  const lean = Math.abs(hud.lean);
  const danger = Math.max(
    0,
    Math.min(1, (lean - FEEL.leanWarn) / (1 - FEEL.leanWarn))
  );

  return (
    <div
      className="relative h-full touch-none select-none overflow-hidden bg-[#9fd3f2]"
      onPointerDown={drop}
    >
      <div className="absolute inset-0">
        <Scene
          runRef={runRef}
          pieces={pieces}
          nextIndex={hud.dropped}
          runKey={runKey}
          insetTop={insets.top}
          insetBottom={insets.bottom}
        />
      </div>

      {/* Lean warning: a red vignette that pulses harder as it gets worse. */}
      <div
        className="vignette pointer-events-none absolute inset-0"
        style={{ opacity: danger, animationDuration: `${1.2 - danger * 0.7}s` }}
      />

      <div
        ref={top}
        className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3 pt-9"
      >
        <div className="chip px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-stone-600">
          Practice · seed {run.seed}
        </div>
        <div className="text-center">
          <div className="text-outline text-5xl font-black leading-none text-white">
            {hud.height.toFixed(1)}
            <span className="text-2xl">m</span>
          </div>
          <div className="mt-1 h-5 text-outline-sm text-sm font-black text-white/90">
            {hud.bonus > 0 ? `+${hud.bonus.toFixed(1)}m combo bonus` : ''}
          </div>
          <div className="h-6 text-outline-sm text-xl font-black text-amber-300">
            {hud.combo >= 2 ? `COMBO x${hud.combo}` : ''}
          </div>
        </div>
        <div className="pointer-events-auto flex flex-col gap-1.5">
          <button
            className="chip px-2.5 py-1 text-xs font-extrabold"
            onPointerDown={stop}
            onClick={toggleMute}
            aria-label={muted ? 'Unmute' : 'Mute'}
          >
            {muted ? 'Sound off' : 'Sound on'}
          </button>
          <button
            className="chip px-2.5 py-1 text-xs font-extrabold"
            onPointerDown={stop}
            onClick={restart}
            aria-label="Start a new practice run"
          >
            New run
          </button>
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-[17%] flex justify-center">
        {pop && <PopText key={pop.id} pop={pop} />}
      </div>

      <div
        ref={bottom}
        className="pointer-events-none absolute inset-x-0 bottom-0 p-4 pb-6 text-center"
      >
        {hud.dropped === 0 ? (
          <p className="text-outline-sm breathe text-2xl font-black text-white">
            Tap anywhere to drop
          </p>
        ) : (
          <p className="text-outline-sm text-sm font-bold text-white/90">
            {hud.dropped} dropped
          </p>
        )}
      </div>
    </div>
  );
};
