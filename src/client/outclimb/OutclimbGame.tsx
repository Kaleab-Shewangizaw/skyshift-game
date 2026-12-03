import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { showLoginPrompt } from '@devvit/web/client';
import type { GameResult, SubmitResponse } from '../../shared/api';
import { OFFICIAL_RUNS_PER_DAY } from '../../shared/games';
import { dayStars, starTargets, starsFor } from '../../shared/outclimb/bots';
import {
  CHASERS,
  ALIEN_INFO,
  CHASER_INFO,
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
  type Hud,
  type PieceInfo,
  type Pop,
  type RunListeners,
} from './run';
import { Scene } from './Scene';
import { BalanceBar, HowToStack } from './Coaching';
import { CATCH_S, catchDark } from './catchScene';
import logoUrl from '../assets/logo.png?inline';
import {
  CheckIcon,
  CrownIcon,
  HeartIcon,
  HeightIcon,
  PauseIcon,
  SoundOffIcon,
  SoundOnIcon,
  SpeedIcon,
  StarEmptyIcon,
  StarIcon,
} from '../components/Icons';
import { AlienPortrait, PipCaughtPortrait } from '../components/Portraits';

// OFFICIAL_RUNS_PER_DAY official runs per UTC day (the day's config, replayed
// and scored by the server; the best counts) and unlimited practice runs (a
// random seed, never on the board).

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
  level: 0,
  cause: null,
  lives: 0,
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

/** Labels closer than this (share of the meter's height, %) get pushed apart. */
const LABEL_GAP = 7;

/**
 * Where each mark's label goes (`at`, % up the meter): at its own height,
 * unless that would overlap the one below, then just above it.
 */
const spreadLabels = <T extends { v: number }>(
  marks: T[],
  max: number
): (T & { at: number })[] => {
  const sorted = [...marks]
    .sort((a, b) => a.v - b.v)
    .map((m) => ({ ...m, at: Math.min(100, (m.v / max) * 100) }));
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!;
    const cur = sorted[i]!;
    cur.at = Math.max(cur.at, prev.at + LABEL_GAP);
  }
  // Pushed off the top: pull everything back down to fit.
  for (let i = sorted.length - 1; i >= 0; i--) {
    const cap = i === sorted.length - 1 ? 100 : sorted[i + 1]!.at - LABEL_GAP;
    const cur = sorted[i]!;
    cur.at = Math.min(cur.at, cap);
  }
  return sorted;
};

/** Today's best, as the star meter marks it. */
type Best = { label: string; score: number };

/**
 * Score progress toward the day's stars, on the left edge, with a crown
 * where today's best is: the height to beat.
 */
const StarMeter = ({
  hud,
  stars,
  best,
}: {
  hud: Hud;
  stars: readonly number[];
  best: Best | null;
}) => {
  const max = Math.max(stars[2] ?? 1, best?.score ?? 0) * 1.08;
  const banked = hud.height + hud.bonus;
  const pct = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  const beaten = best !== null && banked >= best.score;
  const marks = spreadLabels(
    [
      ...stars.map((t, i) => ({
        key: `star${i}`,
        v: t,
        tick: 'h-0.5 w-3 bg-white/80',
        label: (
          <span
            className={`hud-glass inline-flex items-center gap-1 whitespace-nowrap px-1.5 py-px text-[10px] font-black ${banked >= t ? 'text-amber-300' : 'text-white/90'}`}
          >
            <Stars n={i + 1} size={9} /> {Math.round(t)}m
          </span>
        ),
      })),
      ...(best
        ? [
            {
              key: 'best',
              v: best.score,
              tick: `h-1 w-4 ${beaten ? 'bg-amber-300' : 'bg-pink-400'}`,
              label: (
                <span
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-px text-[10px] font-black ring-2 ring-[#2d2140] ${beaten ? 'bg-amber-300 text-stone-800' : 'bg-pink-400 text-white'}`}
                >
                  <CrownIcon size={11} />
                  {beaten ? 'BEATEN!' : best.label} {best.score.toFixed(1)}m
                </span>
              ),
            },
          ]
        : []),
    ],
    max
  );
  return (
    <div
      className="pointer-events-none absolute bottom-[24%] left-3 top-[32%] w-2"
      aria-label={`Score ${banked.toFixed(1)} metres`}
    >
      <div className="absolute inset-0 rounded-full bg-black/30 ring-1 ring-white/20" />
      <div
        className="absolute inset-x-0 bottom-0 rounded-full bg-amber-300 transition-[height] duration-300"
        style={{ height: pct(banked) }}
      />
      {marks.map((m) => (
        <div key={m.key}>
          {/* The tick sits at the true height... */}
          <div
            className={`absolute left-0 -translate-y-1/2 rounded-full ${m.tick}`}
            style={{ bottom: `${(m.v / max) * 100}%` }}
          />
          {/* ...its label may be nudged so labels never overlap. */}
          <div
            className="absolute left-4 -translate-y-1/2"
            style={{ bottom: `${m.at}%` }}
          >
            {m.label}
          </div>
        </div>
      ))}
    </div>
  );
};

/** One heart per life held; nothing until the first is earned. */
const LivesPill = ({ lives }: { lives: number }) =>
  lives > 0 ? (
    <div
      className="hud-glass flex gap-0.5 px-2 py-1"
      aria-label={`${lives} ${lives === 1 ? 'life' : 'lives'}`}
    >
      {Array.from({ length: lives }, (_, i) => (
        <HeartIcon key={i} size={18} className="pop-in" />
      ))}
    </div>
  ) : null;

const HOW_TO_KEY = 'outclimb:howto-seen';

const howToSeen = (): boolean => {
  try {
    return localStorage.getItem(HOW_TO_KEY) === '1';
  } catch {
    return false;
  }
};

const markHowToSeen = () => {
  try {
    localStorage.setItem(HOW_TO_KEY, '1');
  } catch {
    // Storage blocked: it shows again next time.
  }
};

/** The menu's leaderboard: who's on top today, and how high. */
const TodaysBest = ({ state }: { state: GameProps['state'] }) => {
  const top = state.summary?.top ?? [];
  const name = (u: string) => (u === state.username ? 'You' : `u/${u}`);
  if (!top[0])
    return (
      <p className="mt-3 rounded-2xl bg-pink-50 px-3 py-2 text-sm font-bold text-stone-600">
        Nobody has climbed today yet. Set the height to beat!
      </p>
    );
  return (
    <div className="mt-3 rounded-2xl bg-pink-50 px-3 py-2 text-left">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-extrabold uppercase tracking-widest text-stone-500">
          Today’s best · {state.summary?.players ?? 0} climbed
        </span>
      </div>
      <div className="flex items-center gap-2">
        <CrownIcon size={22} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate text-lg font-black text-stone-800">
          {name(top[0].username)}
        </span>
        <span className="text-lg font-black text-pink-600">
          {top[0].score.toFixed(1)}m
        </span>
      </div>
      {top.slice(1, 3).map((t, i) => (
        <div
          key={t.username}
          className="flex justify-between text-xs font-bold text-stone-600"
        >
          <span className="truncate">
            {i + 2}. {name(t.username)}
          </span>
          <span>{t.score.toFixed(1)}m</span>
        </div>
      ))}
    </div>
  );
};

/** n filled stars in a row. */
const Stars = ({ n, size }: { n: number; size: number }) => (
  <span className="inline-flex gap-px">
    {Array.from({ length: n }, (_, i) => (
      <StarIcon key={i} size={size} />
    ))}
  </span>
);

/** Three stars, `got` of them filled. */
const StarRating = ({ got, size }: { got: number; size: number }) => (
  <span className="inline-flex gap-0.5">
    {[0, 1, 2].map((i) =>
      i < got ? (
        <StarIcon key={i} size={size} />
      ) : (
        <StarEmptyIcon key={i} size={size} />
      )
    )}
  </span>
);

/** The rush level, and how close the next speed-up is. */
const SpeedPill = ({ level, dropped }: { level: number; dropped: number }) => {
  const into = dropped % SIM.rushLevelBlocks;
  return (
    <div className="hud-glass mx-auto inline-flex items-center gap-2 px-3 py-1.5">
      <span className="flex items-center gap-1 text-sm font-black tracking-wide text-amber-300">
        <SpeedIcon size={16} /> SPEED {level + 1}
      </span>
      <span className="flex gap-0.5">
        {Array.from({ length: SIM.rushLevelBlocks }, (_, i) => (
          <span
            key={i}
            className={`h-2 w-2 rounded-full ${i < into ? 'bg-amber-300' : 'bg-white/25'}`}
          />
        ))}
      </span>
      <span className="text-xs font-bold text-white/70">{dropped}</span>
    </div>
  );
};

const PopText = ({ pop, lives }: { pop: Pop; lives: number }) => {
  if (pop.kind === 'life')
    return (
      <div className="pop-rise text-outline text-center font-black leading-none text-pink-400">
        <div className="flex items-center justify-center gap-2 text-5xl">
          <HeartIcon size={46} /> +1 LIFE!
        </div>
        <div className="text-outline-sm mt-2 text-base text-white">
          {SIM.lifeEvery} PERFECTs in a row. It saves Pip once.
        </div>
      </div>
    );
  if (pop.kind === 'saved')
    return (
      <div className="stamp-in text-outline text-center font-black leading-none text-pink-400">
        <div className="text-6xl">SAVED!</div>
        <div className="text-outline-sm mt-2 text-lg text-white">
          Pip kicked it away · {pop.lives} {pop.lives === 1 ? 'life' : 'lives'}{' '}
          left
        </div>
      </div>
    );
  if (pop.kind === 'caught')
    return (
      <div className="stamp-in text-outline text-center text-6xl font-black leading-none text-red-500">
        {pop.word}
      </div>
    );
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
        {pop.move && (
          <div className="text-outline-sm mt-1 text-xl font-black leading-none text-white">
            {pop.move}
          </div>
        )}
      </div>
    );
  }
  if (pop.kind === 'nice')
    return (
      <div className="pop-rise text-center leading-none">
        <div className="text-outline text-3xl font-black text-lime-300">
          NICE!
        </div>
        {pop.move && (
          <div className="text-outline-sm mt-1 text-base font-black text-white">
            + a {pop.move}
          </div>
        )}
      </div>
    );
  if (pop.kind === 'grapple')
    return (
      <div className="pop-rise text-outline text-center text-5xl font-black leading-none text-cyan-300">
        GRAPPLE
        <br />
        BURST!
      </div>
    );
  if (pop.kind === 'speed')
    return (
      <div className="pop-rise text-outline text-center font-black leading-none text-red-400">
        <div className="text-5xl">SPEED UP!</div>
        <div className="mt-1 text-2xl text-white">LEVEL {pop.level + 1}</div>
      </div>
    );
  const [label, color] =
    pop.kind === 'bump'
      ? ['BUMP!', 'text-orange-400']
      : pop.kind === 'miss'
        ? ['MISS!', 'text-stone-200']
        : [`TOPPLED! −${pop.count}`, 'text-red-400'];
  return (
    <div className="pop-rise text-center">
      <div className={`text-outline text-4xl font-black ${color}`}>{label}</div>
      {pop.kind === 'topple' && !pop.warn && (
        <div className="text-outline-sm mt-1 text-sm font-black text-white">
          Too much weight hung over one side
        </div>
      )}
      {/* Every bump brings the alien right behind Pip: say so. */}
      {pop.warn && (
        <div className="text-outline-sm mt-1 text-base font-black text-white">
          IT’S RIGHT BEHIND PIP!
          <br />
          <span className="text-red-300">
            {lives > 0
              ? 'One more bump costs a life'
              : 'One more bump and it’s got Pip'}
          </span>
        </div>
      )}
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
  /** The last official run, as the server scored it. */
  const [lastRun, setLastRun] = useState<{
    result: GameResult;
    newBest: boolean;
    /** No official run had been scored today before this one. */
    first: boolean;
  } | null>(null);
  /** Whether a best existed when the current official run started. */
  const hadBest = useRef(false);
  /** Waiting for the server to start an official run. */
  const [starting, setStarting] = useState(false);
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
  const [runKey, setRunKey] = useState(0);
  const [muted, setMutedState] = useState(isMuted);
  const [paused, setPaused] = useState(false);
  // "How to stack" comes up once by itself, then from the menu.
  const [howTo, setHowTo] = useState(() => !howToSeen());
  const closeHowTo = () => {
    markHowToSeen();
    setHowTo(false);
  };
  const runRef = useMemo(() => ({ current: run }), [run]);
  const vignette = useRef<HTMLDivElement>(null);
  const meter = useRef<HTMLDivElement>(null);
  const meterFill = useRef<HTMLDivElement>(null);
  const meterText = useRef<HTMLSpanElement>(null);
  const { top, bottom, insets } = useInsets();
  const playing = mode.kind === 'play';
  const official = mode.kind === 'play' && mode.official;
  const ended = hud.outcome !== 'running';
  /** The end card waits for the catch scene to play out (see the tick). */
  const [endShown, setEndShown] = useState(false);
  const flash = useRef<HTMLDivElement>(null);
  const dark = useRef<HTMLDivElement>(null);
  const chaser = run.chaser;
  const info = CHASER_INFO[chaser];
  const canOfficial = state.isToday && state.runsLeft > 0;
  const runsLabel = `Official run (${state.runsLeft} left today)`;
  const loggedOut = state.username === null;
  // Stars for this run: the day's targets, or the practice run's own.
  const stars = useMemo(
    () =>
      official || mode.kind !== 'play'
        ? dayStars(state.dateKey, dailyConfig(state.dateKey))
        : starTargets(run.config),
    [run, official, mode.kind, state.dateKey]
  );

  // Today's best (the leader), the height every run is chasing.
  const leader = state.summary?.top[0] ?? null;
  const best: Best | null = leader
    ? {
        label:
          leader.username === state.username
            ? 'Your best'
            : `u/${leader.username}`,
        score: leader.score,
      }
    : null;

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
        if (res.ok)
          setLastRun({
            result: res.result,
            newBest: res.newBest,
            first: !hadBest.current,
          });
        else setNote(res.reason);
        // Let the ending play out before the result card.
        // Let the catch scene play out before the result card.
        const go = () => {
          const t = r.catchT;
          if (t === null || t >= CATCH_S + 0.5) setMode({ kind: 'result' });
          else setTimeout(go, 150);
        };
        go();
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
    setPieces([]);
    setPop(null);
    setEndShown(false);
    setHud(EMPTY_HUD);
    setRunKey((k) => k + 1);
    setPaused(false);
    setMode({ kind: 'play', official: asOfficial });
    next.start();
  };

  /** An official run: the server uses one of today's runs first. */
  const startOfficial = async () => {
    if (starting) return;
    unlockAudio();
    setStarting(true);
    setNote(null);
    try {
      const res = await service.start();
      if (res.state) onState(res.state);
      if (res.ok) {
        hadBest.current = state.attempt !== null;
        setLastRun(null);
        start(true);
      } else {
        setNote(res.reason);
        setMode({ kind: 'result' });
      }
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not start the run.');
      setMode({ kind: 'result' });
    } finally {
      setStarting(false);
    }
  };

  /** The one control: tap drops; after a practice run, starts another. */
  const tap = () => {
    if (!playing || paused) return;
    unlockAudio();
    if (ended) {
      // Let the catch scene play; once the card is up, a tap goes again.
      if (!official && endShown) start(false);
      return;
    }
    run.drop();
  };

  // Local play mode only: expose the run for scripted feel tests.
  useEffect(() => {
    if (LOCAL) Reflect.set(globalThis, '__outclimb', run);
  }, [run]);

  // The urgency layer, updated every frame without re-rendering: the gap to
  // the chaser on the chase meter, and the heartbeat vignette.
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
      // A red jolt on a bump; a white flash when it grabs Pip; and the
      // Stalker turns the lights out.
      if (flash.current) {
        const bump = Math.exp(-(run.realTime - run.bumpRealAt) * 5) * 0.55;
        const grab = Math.exp(-(run.realTime - run.flashRealAt) * 6) * 0.85;
        flash.current.style.opacity = String(Math.max(bump, grab));
        flash.current.style.background =
          grab > bump
            ? '#ffffff'
            : 'radial-gradient(circle, rgb(255 60 60 / 0.15) 30%, rgb(220 20 40 / 0.85) 100%)';
      }
      // The end card comes up once the catch scene is over.
      if (run.catchT !== null && run.catchT >= CATCH_S) setEndShown(true);
      if (dark.current) {
        const ct = run.catchT;
        dark.current.style.opacity = String(
          ct === null ? 0 : catchDark(run.chaser, ct)
        );
      }
      // The chase meter: full when the alien is at the end of its leash,
      // red (and pulsing) once one more bump would get Pip.
      // The real gap (the sim's), not the eased drawing of it.
      const t = run.tower;
      const gap = t.finished
        ? 0
        : Math.max(0, t.height - t.chaserY(run.clockMs));
      const hot = !run.tower.finished && gap < SIM.hotGap;
      if (meterFill.current) {
        meterFill.current.style.width = `${Math.min(1, gap / SIM.leashGap) * 100}%`;
        meterFill.current.style.background = hot
          ? '#ff4d4d'
          : gap < SIM.leashGap * 0.75
            ? '#ffc23d'
            : '#5ee07a';
      }
      meter.current?.classList.toggle('meter-hot', hot);
      if (meterText.current)
        meterText.current.textContent =
          run.tower.outcome === 'caught'
            ? 'CAUGHT!'
            : hot
              ? run.tower.lives > 0
                ? 'NEXT BUMP COSTS A LIFE'
                : 'ONE MORE BUMP!'
              : `${gap.toFixed(1)}m`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run]);

  // A run can be paused while it's going (not during the catch scene).
  const canPause = playing && !ended;

  // Scrolling away or switching tabs pauses, so the alien doesn't climb on
  // while nobody is looking.
  useEffect(() => {
    if (!canPause) return;
    const onHide = () => {
      if (document.hidden) setPaused(true);
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [canPause]);

  // Desktop: space or arrow-down taps too; Escape or P pauses.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (canPause) setPaused((p) => !p);
        return;
      }
      if (paused) return;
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
          building={run.building}
          runKey={runKey}
          paused={!playing || paused}
          insetTop={insets.top}
          insetBottom={insets.bottom}
        />
      </div>

      <div
        ref={dark}
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_60%_70%,rgb(10_6_20/0.55)_0%,rgb(4_2_10)_70%)]"
        style={{ opacity: 0 }}
      />
      <div
        ref={flash}
        className="pointer-events-none absolute inset-0"
        style={{ opacity: 0 }}
      />

      {/* Danger: a red vignette that thumps with the heartbeat. */}
      <div
        ref={vignette}
        className="vignette pointer-events-none absolute inset-0"
        style={{ opacity: 0 }}
      />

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
        <div className="flex flex-col items-start gap-1.5">
          <div className="hud-glass mt-1 whitespace-nowrap px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-widest text-white">
            {official ? '● Official' : 'Practice'}
          </div>
          <LivesPill lives={hud.lives} />
        </div>
        <div className="flex flex-col items-center">
          <div className="text-outline text-5xl font-black leading-none text-white">
            {hud.height.toFixed(1)}
            <span className="text-2xl">m</span>
          </div>
          <div
            ref={meter}
            className="hud-glass mt-2 flex w-44 items-center gap-2 px-2 py-1"
          >
            <AlienPortrait kind={chaser} className="h-6 w-6 shrink-0" />
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-black/35">
              <div
                ref={meterFill}
                className="h-full rounded-full transition-[background] duration-200"
                style={{ width: '100%', background: '#5ee07a' }}
              />
            </div>
          </div>
          <span
            ref={meterText}
            className="text-outline-sm mt-1 text-xs font-black tracking-wide text-white"
          />
          <div className="mt-1 h-7">
            {hud.combo >= 2 && (
              <div
                key={hud.combo}
                className="pop-in rounded-full bg-amber-300 px-3 py-0.5 text-sm font-black text-stone-800 shadow-[0_3px_0_#b8770f]"
              >
                COMBO ×{hud.combo}
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <button
            className="hud-glass pointer-events-auto flex h-10 w-10 items-center justify-center text-lg"
            onPointerDown={stop}
            onClick={toggleMute}
            aria-label={muted ? 'Unmute' : 'Mute'}
          >
            {muted ? <SoundOffIcon size={22} /> : <SoundOnIcon size={22} />}
          </button>
          {canPause && (
            <button
              className="hud-glass pointer-events-auto flex h-10 w-10 items-center justify-center text-lg"
              onPointerDown={stop}
              onClick={() => setPaused(true)}
              aria-label="Pause"
            >
              <PauseIcon size={22} />
            </button>
          )}
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-[22%] flex justify-center">
        {pop && (!ended || pop.kind === 'caught') && (
          <PopText key={pop.id} pop={pop} lives={hud.lives} />
        )}
      </div>

      {playing && stars.length === 3 && (
        <StarMeter hud={hud} stars={stars} best={best} />
      )}

      {playing && ended && endShown && official && (
        <div className="pointer-events-none absolute inset-x-0 top-[30%] text-center">
          <p className="text-outline text-3xl font-black text-white">
            Caught at {hud.height.toFixed(1)}m!
          </p>
          <p className="text-outline-sm text-sm font-bold text-white">
            {hud.cause === 'bump'
              ? 'You bumped while it was right behind Pip.'
              : 'Too slow: it climbed up and caught Pip.'}
          </p>
          <p className="text-outline-sm text-sm font-bold text-white">
            Sending your run…
          </p>
        </div>
      )}

      {playing && ended && endShown && !official && (
        <div className="pointer-events-none absolute inset-x-0 top-[36%] flex justify-center px-6">
          <div className="card sheet-in relative w-full max-w-xs p-4 pt-12 text-center">
            <PipCaughtPortrait className="absolute -top-12 left-1/2 h-24 w-24 -translate-x-1/2" />
            <p className="text-xs font-extrabold uppercase tracking-widest text-stone-500">
              The {info.name.toLowerCase()}
              {chaser === 'swarm' ? 's' : ''} got Pip at level {hud.level + 1}
            </p>
            <p className="mt-1 text-sm font-bold text-red-600">
              {hud.cause === 'bump'
                ? 'You bumped while it was right behind Pip.'
                : 'Too slow: it climbed up and caught Pip.'}
            </p>
            <p className="text-4xl font-black text-stone-800">
              {hud.score.toFixed(1)}m
            </p>
            <p className="text-sm text-stone-600">
              {hud.height.toFixed(1)}m climbed +{' '}
              {(hud.score - hud.height).toFixed(1)}m combo bonus
            </p>
            {stars.length === 3 && (
              <div className="mt-1 flex justify-center">
                <StarRating got={starsFor(hud.score, stars)} size={26} />
              </div>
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
          <div className="mx-auto max-w-xs">
            <p className="text-outline-sm breathe text-2xl font-black text-white">
              Tap to drop
            </p>
            <p className="text-outline-sm mt-1 text-sm font-bold leading-snug text-white">
              Centre it for a PERFECT. Off-centre pieces stay on but make the
              tower lean, and if too much hangs over one side, the top falls.
            </p>
          </div>
        ) : (
          <>
            {!ended && <BalanceBar lean={hud.lean} />}
            <SpeedPill level={hud.level} dropped={hud.dropped} />
          </>
        )}
      </div>

      {mode.kind === 'menu' && (
        <div className="menu-scrim absolute inset-0 flex flex-col items-center justify-end gap-4 p-5 pb-10">
          <div className="float-y flex flex-col items-center text-center">
            {/* The art has empty space under the wordmark: crop it off. */}
            <div className="aspect-[1024/330] w-72 overflow-hidden">
              <img
                src={logoUrl}
                alt="Outclimb"
                draggable={false}
                className="h-auto w-full select-none"
              />
            </div>
            <p className="text-outline-sm mt-2 text-sm font-bold text-white">
              Stack fast. Don’t get caught.
            </p>
          </div>
          <div className="card sheet-in w-full max-w-sm p-4 text-center">
            <div className="flex items-center gap-3 rounded-2xl bg-stone-800 px-3 py-2 text-left text-white">
              <AlienPortrait
                kind={dailyConfig(state.dateKey).chaser}
                className="h-14 w-14 shrink-0"
              />
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-widest text-white/60">
                  Day {dailyConfig(state.dateKey).chapter} · today’s alien
                </p>
                <p className="text-lg font-black leading-tight">
                  {ALIEN_INFO[dailyConfig(state.dateKey).chaser].name}
                </p>
                <p className="text-xs text-white/75">
                  {ALIEN_INFO[dailyConfig(state.dateKey).chaser].blurb}
                </p>
              </div>
            </div>
            <TodaysBest state={state} />
            <div className="mt-3 grid grid-cols-3 gap-1.5">
              {stars.map((t, i) => (
                <div
                  key={i}
                  className="rounded-xl bg-amber-100 py-1 text-xs font-black text-stone-700"
                >
                  <div className="flex justify-center">
                    <Stars n={i + 1} size={14} />
                  </div>
                  {Math.round(t)}m
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-col gap-2">
              {canOfficial && !loggedOut && (
                <button
                  className="btn3d btn-orange shine min-h-14 text-xl font-black"
                  onPointerDown={stop}
                  disabled={starting}
                  onClick={() => void startOfficial()}
                >
                  {runsLabel}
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
                  <span className="inline-flex items-center gap-1.5">
                    <CheckIcon size={18} /> Your best today ·{' '}
                    {state.attempt.result.height.toFixed(1)}m · see results
                  </span>
                </button>
              )}
              <button
                className="btn3d btn-blue min-h-12 font-extrabold"
                onPointerDown={stop}
                onClick={() => start(false)}
              >
                Practice
                <span className="block text-xs font-bold opacity-80">
                  unlimited · doesn’t count
                </span>
              </button>
              <button
                className="mt-1 text-sm font-extrabold text-stone-600 underline decoration-2 underline-offset-4"
                onPointerDown={stop}
                onClick={() => setHowTo(true)}
              >
                How to stack
              </button>
            </div>
          </div>
        </div>
      )}

      {paused && canPause && !howTo && (
        <div
          className="absolute inset-0 z-20 flex items-center justify-center bg-black/45 p-6"
          onPointerDown={stop}
        >
          <div className="card sheet-in w-full max-w-xs p-5 text-center">
            <h2 className="text-2xl font-black text-stone-800">Paused</h2>
            <p className="mt-1 text-sm font-bold text-stone-600">
              Pip is holding on. The alien is waiting too.
            </p>
            <button
              className="btn3d btn-orange mt-4 min-h-12 w-full text-lg font-black"
              onClick={() => setPaused(false)}
            >
              Resume
            </button>
            <button
              className="mt-3 text-sm font-bold text-stone-500 underline"
              onClick={() => setHowTo(true)}
            >
              How to stack
            </button>
            {!official && (
              <button
                className="ml-4 mt-3 text-sm font-bold text-stone-500 underline"
                onClick={() => {
                  setPaused(false);
                  setMode({ kind: 'menu' });
                }}
              >
                Quit practice
              </button>
            )}
          </div>
        </div>
      )}

      {howTo && (mode.kind === 'menu' || paused) && (
        <HowToStack onClose={closeHowTo} />
      )}

      {mode.kind === 'result' && (
        <div
          className="absolute inset-0 flex items-end justify-center overflow-y-auto bg-black/20 p-3 pb-5"
          onPointerDown={stop}
        >
          <ResultCard
            {...props}
            headline={
              state.attempt ? (
                <span className="inline-flex items-center gap-2">
                  <HeightIcon size={34} />
                  {state.attempt.result.height.toFixed(1)}m
                  <StarRating
                    got={starsFor(state.attempt.result.score, stars)}
                    size={22}
                  />
                </span>
              ) : state.summary?.top[0] ? (
                <span className="inline-flex items-center gap-2">
                  <CrownIcon size={34} />
                  {state.summary.top[0].height.toFixed(1)}m
                </span>
              ) : (
                'No runs yet'
              )
            }
            onPractice={state.isToday ? () => start(false) : undefined}
          >
            {lastRun && (
              <p
                className={`pop-in mx-auto mb-1 w-fit rounded-full px-3 py-0.5 text-sm font-black ${
                  lastRun.newBest
                    ? 'bg-amber-300 text-stone-800'
                    : 'bg-stone-200 text-stone-700'
                }`}
              >
                {lastRun.newBest
                  ? lastRun.first
                    ? 'Your first official run!'
                    : 'NEW BEST!'
                  : `This run: ${lastRun.result.height.toFixed(1)}m. Your best stays.`}
              </p>
            )}
            {state.attempt && (
              <p className="text-sm text-stone-600">
                Best today: Pip climbed {state.attempt.result.height.toFixed(1)}
                m · score {state.attempt.result.score.toFixed(1)}m · best combo
                x{state.attempt.result.bestCombo}
              </p>
            )}
            {state.summary && state.summary.top.length > 0 && (
              <ol className="mt-2 text-left text-sm text-stone-700">
                {state.summary.top.slice(0, 5).map((t, i) => (
                  <li key={i} className="flex justify-between">
                    <span>
                      {i === 0 ? (
                        <CrownIcon
                          size={16}
                          className="inline-block align-[-3px]"
                        />
                      ) : (
                        `${i + 1}.`
                      )}{' '}
                      u/{t.username}
                    </span>
                    <span className="font-bold">{t.score.toFixed(1)}m</span>
                  </li>
                ))}
              </ol>
            )}
            {canOfficial && !loggedOut && (
              <button
                className="btn3d btn-orange mt-2 min-h-11 w-full font-extrabold"
                disabled={starting}
                onClick={() => void startOfficial()}
              >
                {state.attempt ? `Try again: ${runsLabel}` : runsLabel}
              </button>
            )}
            {state.isToday && !loggedOut && state.attempt && !canOfficial && (
              <p className="mt-2 text-sm font-bold text-stone-500">
                All {OFFICIAL_RUNS_PER_DAY} official runs used. New tower
                tomorrow!
              </p>
            )}
            {note && (
              <p className="mt-1 text-sm font-bold text-red-600">{note}</p>
            )}
          </ResultCard>
        </div>
      )}
    </div>
  );
};
