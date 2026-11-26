import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { showLoginPrompt } from '@devvit/web/client';
import type { SubmitResponse } from '../../shared/api';
import { dayStars, starTargets, starsFor } from '../../shared/outclimb/bots';
import {
  CHASERS,
  ALIEN_INFO,
  CHASER_INFO,
  alienLine,
  dailyConfig,
  practiceConfig,
  type Chaser,
} from '../../shared/outclimb/daily';
import { FEEL, SIM } from '../../shared/outclimb/tuning';
import { ResultCard } from '../app/ResultCard';
import type { GameProps } from '../app/types';
import { isMuted, setMuted, unlockAudio } from '../lib/sfx';
import { useInsets } from '../lib/useInsets';
import {
  Run,
  type BuildingInfo,
  type Hud,
  type PieceInfo,
  type Pop,
  type RunListeners,
} from './run';
import { Intro } from './Intro';
import { Scene } from './Scene';

// One official run per UTC day (the day's config, replayed and scored by the
// server) and unlimited practice runs (a random seed, never on the board).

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
  building: 0,
};

/** Local play mode only: ?chaser=bats picks the chaser. */
const forcedChaser = (): Chaser | undefined => {
  if (!LOCAL) return undefined;
  const c = new URLSearchParams(globalThis.location.search).get('chaser');
  return CHASERS.find((x) => x === c);
};

/** An official run uses the day's config; practice gets a random seed. */
const newRun = (official: boolean, dateKey: string, on: RunListeners) =>
  new Run(
    official
      ? dailyConfig(dateKey)
      : practiceConfig(
          Math.floor(Math.random() * 1_000_000_000),
          forcedChaser()
        ),
    on
  );

type Mode =
  { kind: 'menu' } | { kind: 'play'; official: boolean } | { kind: 'result' };

/** Score progress toward the day's stars, on the left edge. */
const StarMeter = ({ hud, stars }: { hud: Hud; stars: readonly number[] }) => {
  const max = (stars[2] ?? 1) * 1.08;
  const banked = hud.height + hud.bonus;
  const pct = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  return (
    <div
      className="pointer-events-none absolute bottom-[22%] left-2 top-[30%] w-3"
      aria-label={`Score ${banked.toFixed(1)} metres`}
    >
      <div className="absolute inset-0 rounded-full bg-black/25" />
      {/* What surviving would add on top. */}
      <div
        className="absolute inset-x-0 rounded-full border-2 border-dashed border-amber-200/80"
        style={{ bottom: pct(banked), height: pct(SIM.survivalBonus) }}
      />
      <div
        className="absolute inset-x-0 bottom-0 rounded-full bg-amber-300 transition-[height] duration-300"
        style={{ height: pct(banked) }}
      />
      {stars.map((t, i) => (
        <div
          key={i}
          className="absolute left-0 flex -translate-y-1/2 items-center"
          style={{ bottom: pct(t) }}
        >
          <div className="h-0.5 w-4 bg-white" />
          <span
            className={`text-outline-sm ml-0.5 whitespace-nowrap text-[11px] font-black ${banked >= t ? 'text-amber-300' : 'text-white'}`}
          >
            {'⭐'.repeat(i + 1)} {Math.round(t)}m
          </span>
        </div>
      ))}
    </div>
  );
};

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
  if (pop.kind === 'grapple')
    return (
      <div className="pop-rise text-outline text-center text-5xl font-black leading-none text-cyan-300">
        GRAPPLE
        <br />
        BURST!
      </div>
    );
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

export const OutclimbGame = (props: GameProps) => {
  const { state, service, onState } = props;
  const [mode, setMode] = useState<Mode>(
    state.isToday ? { kind: 'menu' } : { kind: 'result' }
  );
  const [pieces, setPieces] = useState<PieceInfo[]>([]);
  const [pop, setPop] = useState<Pop | null>(null);
  const [hud, setHud] = useState<Hud>(EMPTY_HUD);
  const [note, setNote] = useState<string | null>(null);
  /** The intro shows once per user (and on "Replay intro"). */
  const [intro, setIntro] = useState(state.isToday && !state.seenIntro);
  const introSaved = useRef(state.seenIntro);
  const endIntro = useCallback(() => {
    setIntro(false);
    if (!introSaved.current) {
      introSaved.current = true;
      void service.introSeen().catch(() => undefined);
    }
  }, [service]);
  const [buildings, setBuildings] = useState<BuildingInfo[]>([]);
  /** The latest alien sting ("THE SWARM"), keyed so it re-animates. */
  const [sting, setSting] = useState<{ id: number; alien: Chaser } | null>(
    null
  );
  const [run, setRun] = useState(() =>
    newRun(true, state.dateKey, {
      onPieces: setPieces,
      onHud: setHud,
      onPop: setPop,
    })
  );
  const shownBuildings = buildings.length ? buildings : run.buildings;
  const [runKey, setRunKey] = useState(0);
  const [muted, setMutedState] = useState(isMuted);
  const runRef = useMemo(() => ({ current: run }), [run]);
  const gapText = useRef<HTMLSpanElement>(null);
  const vignette = useRef<HTMLDivElement>(null);
  const hurry = useRef<HTMLDivElement>(null);
  const below = useRef<HTMLDivElement>(null);
  const belowText = useRef<HTMLSpanElement>(null);
  const { top, bottom, insets } = useInsets();
  const playing = mode.kind === 'play';
  const official = mode.kind === 'play' && mode.official;
  const ended = hud.outcome !== 'running';
  const chaser = run.chaser;
  const info = CHASER_INFO[chaser];
  const canOfficial = state.isToday && !state.attempt;
  const loggedOut = state.username === null;
  // Stars for this run: the day's targets, or the practice run's own.
  const stars = useMemo(
    () =>
      official || mode.kind !== 'play'
        ? dayStars(state.dateKey, dailyConfig(state.dateKey))
        : starTargets(run.config),
    [run, official, mode.kind, state.dateKey]
  );

  /** Send an official run's taps; the server replays them for the score. */
  const submit = (r: Run) => {
    const dropTimes = r.tower.events.map((e) => e.t);
    void service
      .submit({
        dateKey: state.dateKey,
        input: { game: 'outclimb', dropTimes },
      })
      .catch((e: unknown): SubmitResponse => ({
        ok: false,
        reason: e instanceof Error ? e.message : 'Could not submit the run.',
        state: null,
      }))
      .then((res) => {
        if (res.state) onState(res.state);
        if (!res.ok) setNote(res.reason);
        // Let the ending play out before the result card.
        setTimeout(() => setMode({ kind: 'result' }), 1400);
      });
  };

  const start = (asOfficial: boolean) => {
    unlockAudio();
    setNote(null);
    let made: Run | null = null;
    let sent = false;
    const next = newRun(asOfficial, state.dateKey, {
      onPieces: setPieces,
      onPop: setPop,
      onBuildings: setBuildings,
      onSting: (alien) => setSting({ id: Math.random(), alien }),
      onHud: (h) => {
        setHud(h);
        if (asOfficial && !sent && made && h.outcome !== 'running') {
          sent = true;
          submit(made);
        }
      },
    });
    made = next;
    setRun(next);
    setBuildings(next.buildings);
    setPieces([]);
    setPop(null);
    setHud(EMPTY_HUD);
    setRunKey((k) => k + 1);
    setMode({ kind: 'play', official: asOfficial });
    next.start();
  };

  /** The one control: tap drops; after a practice run, starts another. */
  const tap = () => {
    if (!playing) return;
    unlockAudio();
    if (ended) {
      if (official) return;
      // A beat before a tap can restart, so a late tap doesn't skip the result.
      const at = run.endedAt;
      if (at !== null && performance.now() - at > 900) start(false);
      return;
    }
    run.drop();
  };

  // Local play mode only: expose the run for scripted feel tests.
  useEffect(() => {
    if (LOCAL) Reflect.set(globalThis, '__outclimb', run);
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
      // Between buildings (and before the alien's sting) there's no chase.
      const calm = run.tower.inTransition || !run.alienShown;
      const behind = run.pip.y - run.chaserY;
      if (below.current)
        below.current.style.display =
          !run.tower.finished && !calm && behind > 6 ? '' : 'none';
      if (belowText.current)
        belowText.current.textContent = `${behind.toFixed(1)}m`;
      const el = gapText.current;
      if (el) {
        const gap = run.pip.y - run.chaserY;
        el.textContent =
          run.tower.outcome === 'caught'
            ? 'caught!'
            : calm
              ? 'on the rooftops…'
              : `${Math.max(0, gap).toFixed(1)}m ahead of the ${info.name.toLowerCase()}${chaser === 'swarm' ? 's' : ''}`;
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
          buildings={shownBuildings}
          runKey={runKey}
          paused={!playing}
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
        <div className="chip whitespace-nowrap px-3 py-1 text-sm font-black text-stone-700">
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

      {playing && sting && !ended && (
        <div
          key={sting.id}
          className="banner-in pointer-events-none absolute inset-x-0 top-[38%] text-center"
        >
          <p className="text-outline text-5xl font-black tracking-wide text-white">
            {ALIEN_INFO[sting.alien].sting}
          </p>
          <p className="text-outline-sm text-sm font-bold text-white">
            {ALIEN_INFO[sting.alien].blurb}
          </p>
        </div>
      )}

      <div
        ref={top}
        className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3 pt-9"
        style={{ visibility: playing ? 'visible' : 'hidden' }}
      >
        <div
          className={`chip whitespace-nowrap px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${official ? 'text-red-700' : 'text-stone-600'}`}
        >
          {official ? 'Official run' : 'Practice · doesn’t count'}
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

      {playing && stars.length === 3 && <StarMeter hud={hud} stars={stars} />}

      {playing && ended && official && (
        <div className="pointer-events-none absolute inset-x-0 top-[30%] text-center">
          <p className="text-outline text-3xl font-black text-white">
            {hud.outcome === 'caught' ? 'Caught!' : 'Pip escaped!'}
          </p>
          <p className="text-outline-sm text-sm font-bold text-white">
            Sending your run…
          </p>
        </div>
      )}

      {playing && ended && !official && (
        <div className="pointer-events-none absolute inset-x-0 top-[24%] flex justify-center px-6">
          <div className="card sheet-in w-full max-w-xs p-4 text-center">
            <p className="text-xs font-extrabold uppercase tracking-widest text-stone-500">
              {hud.outcome === 'caught'
                ? `The ${info.name.toLowerCase()}${chaser === 'swarm' ? 's' : ''} got Pip`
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
            {stars.length === 3 && (
              <p className="text-lg">
                {'⭐'.repeat(starsFor(hud.score, stars)) || '—'}
              </p>
            )}
            <p className="mt-3 text-sm font-bold text-stone-500">
              Tap to practise again
            </p>
            <button
              className="pointer-events-auto mt-1 text-sm font-bold text-stone-500 underline"
              onPointerDown={stop}
              onClick={() => setMode({ kind: 'menu' })}
            >
              Back to the menu
            </button>
          </div>
        </div>
      )}

      <div
        ref={bottom}
        className="pointer-events-none absolute inset-x-0 bottom-0 p-4 pb-6 text-center"
      >
        {!playing ? null : hud.dropped === 0 && !ended ? (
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
            Building {hud.building + 1}/{run.config.buildings.length} ·{' '}
            {hud.dropped} dropped
          </p>
        )}
      </div>

      {mode.kind === 'menu' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/25 p-5">
          <div className="card sheet-in w-full max-w-sm p-5 text-center">
            <p className="text-xs font-extrabold uppercase tracking-widest text-stone-500">
              Day {dailyConfig(state.dateKey).chapter} ·{' '}
              {alienLine(dailyConfig(state.dateKey))}
            </p>
            <h1 className="text-4xl font-black text-stone-800">Outclimb</h1>
            <p className="mt-1 text-sm text-stone-600">
              {dailyConfig(state.dateKey).story}
            </p>
            <p className="mt-2 text-sm font-bold text-stone-700">
              {stars
                .map((t, i) => `${'⭐'.repeat(i + 1)} ${Math.round(t)}m`)
                .join('   ')}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              {canOfficial && !loggedOut && (
                <button
                  className="btn3d btn-orange shine min-h-14 text-xl font-black"
                  onPointerDown={stop}
                  onClick={() => start(true)}
                >
                  Official run (1 left today)
                </button>
              )}
              {canOfficial && loggedOut && (
                <button
                  className="btn3d btn-orange min-h-14 text-lg font-black"
                  onPointerDown={stop}
                  onClick={() => showLoginPrompt()}
                >
                  Log in for today’s official run
                </button>
              )}
              {state.attempt && (
                <button
                  className="btn3d btn-cream min-h-12 font-extrabold"
                  onPointerDown={stop}
                  onClick={() => setMode({ kind: 'result' })}
                >
                  Official run done ✓ {state.attempt.result.height.toFixed(1)}m
                  · see results
                </button>
              )}
              <button
                className="btn3d btn-blue min-h-12 font-extrabold"
                onPointerDown={stop}
                onClick={() => start(false)}
              >
                Practice
                <span className="block text-xs font-bold opacity-80">
                  doesn’t count, play as much as you like
                </span>
              </button>
              <button
                className="text-sm font-bold text-stone-500 underline"
                onPointerDown={stop}
                onClick={() => setIntro(true)}
              >
                Replay intro
              </button>
            </div>
          </div>
        </div>
      )}

      {mode.kind === 'result' && (
        <div
          className="absolute inset-0 flex items-end justify-center overflow-y-auto bg-black/20 p-3 pb-5"
          onPointerDown={stop}
        >
          <ResultCard
            {...props}
            headline={
              state.attempt
                ? `📏 ${state.attempt.result.height.toFixed(1)}m ${'⭐'.repeat(starsFor(state.attempt.result.score, stars))}`
                : state.summary?.top[0]
                  ? `👑 ${state.summary.top[0].height.toFixed(1)}m`
                  : 'No runs yet'
            }
            onPractice={state.isToday ? () => start(false) : undefined}
          >
            {state.attempt && (
              <p className="text-sm text-stone-600">
                {state.attempt.result.outcome === 'survived'
                  ? 'Pip escaped'
                  : 'Caught'}{' '}
                · score {state.attempt.result.score.toFixed(1)}m · best combo x
                {state.attempt.result.bestCombo}
              </p>
            )}
            {state.summary && state.summary.top.length > 0 && (
              <ol className="mt-2 text-left text-sm text-stone-700">
                {state.summary.top.slice(0, 5).map((t, i) => (
                  <li key={i} className="flex justify-between">
                    <span>
                      {i === 0 ? '👑' : `${i + 1}.`} u/{t.username}
                    </span>
                    <span className="font-bold">{t.score.toFixed(1)}m</span>
                  </li>
                ))}
              </ol>
            )}
            {state.isToday && !state.attempt && !loggedOut && (
              <button
                className="btn3d btn-orange mt-2 min-h-11 w-full font-extrabold"
                onClick={() => start(true)}
              >
                Official run (1 left today)
              </button>
            )}
            {note && (
              <p className="mt-1 text-sm font-bold text-red-600">{note}</p>
            )}
          </ResultCard>
        </div>
      )}
      {intro && (
        <Intro
          alien={dailyConfig(state.dateKey).buildings[0]!.chaser}
          onDone={endIntro}
        />
      )}
    </div>
  );
};
