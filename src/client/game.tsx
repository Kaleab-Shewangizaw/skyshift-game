import './index.css';

import {
  StrictMode,
  Suspense,
  lazy,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createRoot } from 'react-dom/client';
import type { Attempt, StateResponse } from '../shared/api';
import {
  copyFloorUp,
  floorsBuilt,
  removePiece,
  targetsFor,
  topWorkFloor,
  type Tool,
} from '../shared/build';
import { roundEndsAt } from '../shared/challenge';
import { dailyConfig, dayIndex, headline } from '../shared/daily';
import {
  WOBBLE_INTENSITY,
  layoutCost,
  simulate,
  type SimPiece,
  type SimResult,
} from '../shared/sim';
import { BuildHud, FloorPicker } from './components/BuildHud';
import { DURATION, type QuakeAnim } from './game/quakeTiming';
import {
  createLocalService,
  createServerService,
  loadDraft,
  saveDraft,
  type GameService,
  type LocalService,
} from './game/service';

const formatLeft = (ms: number) => {
  const m = Math.max(0, Math.floor(ms / 60_000));
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}h ${m % 60}m` : `${m}m`;
};

type Backend =
  | { kind: 'server'; service: GameService }
  | { kind: 'local'; service: LocalService };

// Replaced at build time, so normal builds drop the local service and demo bar.
const LOCAL_DEMO = import.meta.env.VITE_LOCAL_DEMO === '1';

const makeBackend = (): Backend =>
  LOCAL_DEMO
    ? { kind: 'local', service: createLocalService() }
    : { kind: 'server', service: createServerService() };

// The 3D scene (three.js) loads after the HUD so the first paint stays fast.
const City3D = lazy(() =>
  import('./three/City3D').then((m) => ({ default: m.City3D }))
);

const HAS_WEBGL = (() => {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
})();

/** Measures how much of the screen the HUD covers, so the 3D camera frames the gap. */
const useGapInsets = () => {
  const root = useRef<HTMLDivElement>(null);
  const gap = useRef<HTMLDivElement>(null);
  const [insets, setInsets] = useState({ top: 0, bottom: 0 });
  useLayoutEffect(() => {
    const measure = () => {
      if (!root.current || !gap.current) return;
      const r = root.current.getBoundingClientRect();
      const g = gap.current.getBoundingClientRect();
      const next = {
        top: Math.round(g.top - r.top),
        bottom: Math.round(r.bottom - g.bottom),
      };
      setInsets((prev) =>
        prev.top === next.top && prev.bottom === next.bottom ? prev : next
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (root.current) ro.observe(root.current);
    if (gap.current) ro.observe(gap.current);
    return () => ro.disconnect();
  });
  return { root, gap, insets };
};

type Phase = 'build' | 'confirm' | 'testing' | 'result';

export const App = () => {
  const backend = useMemo(() => makeBackend(), []);
  const service = backend.service;
  const [state, setState] = useState<StateResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(() => {
    service
      .load()
      .then(setState, (e: unknown) =>
        setLoadError(
          e instanceof Error ? e.message : 'Could not open the site.'
        )
      );
  }, [service]);
  useEffect(load, [load]);
  const retry = () => {
    setLoadError(null);
    load();
  };

  if (loadError)
    return (
      <Centered>
        <p className="text-2xl font-bold text-white text-outline-sm">
          The site gate is stuck
        </p>
        <p className="mt-1 text-sm font-semibold text-white">{loadError}</p>
        <button
          className="btn3d btn-yellow mt-5 px-8 py-3 text-lg font-bold"
          onClick={retry}
        >
          Try again
        </button>
      </Centered>
    );
  if (!state)
    return (
      <Centered>
        <p className="text-xl font-bold text-white text-outline-sm">
          Opening the site…
        </p>
      </Centered>
    );
  if (!HAS_WEBGL)
    return (
      <Centered>
        <p className="text-xl font-bold text-white text-outline-sm">
          Skyshift needs 3D graphics (WebGL), and this browser doesn&apos;t have
          it turned on.
        </p>
      </Centered>
    );
  return (
    <Game
      key={`${state.dateKey}:${state.attempt?.at ?? 0}`}
      state={state}
      backend={backend}
      onReset={
        backend.kind === 'local'
          ? () => {
              backend.service.reset();
              saveDraft(state.dateKey, []);
              setState(null);
              load();
            }
          : null
      }
    />
  );
};

const Game = ({
  state,
  backend,
  onReset,
}: {
  state: StateResponse;
  backend: Backend;
  onReset: (() => void) | null;
}) => {
  const { dateKey } = state;
  const day = useMemo(() => dailyConfig(dateKey), [dateKey]);
  const { root, gap, insets } = useGapInsets();

  // ---- The tower: the draft while building, the tested one after ----
  const [attempt, setAttempt] = useState<Attempt | null>(state.attempt);
  const [layout, setLayout] = useState<SimPiece[]>(() =>
    state.attempt ? state.attempt.layout : loadDraft(dateKey)
  );
  const [history, setHistory] = useState<SimPiece[][]>([]);
  const [floor, setFloor] = useState(0);
  const [tool, setTool] = useState<Tool>({
    kind: 'column',
    material: day.banned === 'timber' ? 'concrete' : 'timber',
  });
  const [wobble, setWobble] = useState<SimResult | null>(null);
  const [phase, setPhase] = useState<Phase>(state.attempt ? 'result' : 'build');
  const [notice, setNotice] = useState<string | null>(null);
  const anim = useRef<QuakeAnim | null>(
    state.attempt
      ? {
          mode: 'official',
          result: simulate(state.attempt.layout, day),
          start: -Infinity,
        }
      : null
  );
  const timers = useRef<number[]>([]);
  useEffect(
    () => () => {
      for (const t of timers.current) clearTimeout(t);
    },
    []
  );
  const later = (ms: number, f: () => void) => {
    timers.current.push(window.setTimeout(f, ms));
  };

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  const building = phase === 'build';
  const maxFloor = topWorkFloor(layout);
  const floors = floorsBuilt(layout);
  const spent = layoutCost(layout, day);
  const { targets, reason } = useMemo(
    () =>
      building
        ? targetsFor(layout, day, floor, tool)
        : { targets: [], reason: null },
    [building, layout, day, floor, tool]
  );

  const change = (next: SimPiece[]) => {
    setHistory((h) => [...h.slice(-99), layout]);
    setLayout(next);
    setWobble(null);
    saveDraft(dateKey, next);
  };

  const pick = (p: SimPiece) => {
    if (!building) return;
    if (tool.kind === 'erase') {
      const r = removePiece(layout, p, day);
      if ('error' in r) setNotice(r.error);
      else change(r.layout);
      return;
    }
    change([...layout, p]);
  };

  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setLayout(prev);
    setWobble(null);
    saveDraft(dateKey, prev);
    setFloor((f) => Math.min(f, topWorkFloor(prev)));
  };

  const copyUp = () => {
    const r = copyFloorUp(layout, floor, day);
    if (r.wanted === 0) {
      setNotice('Build something on this floor first.');
      return;
    }
    if (r.copied === 0) {
      setNotice(
        floorsBuilt(layout) <= floor
          ? 'Finish this floor with a slab first.'
          : 'Not enough budget to copy this floor.'
      );
      return;
    }
    change(r.layout);
    setFloor(floor + 1);
    if (r.copied < r.wanted)
      setNotice(
        `Copied ${r.copied} of ${r.wanted} pieces: the budget ran out.`
      );
  };

  const runWobble = () => {
    const r = simulate(layout, day, { intensity: WOBBLE_INTENSITY });
    setWobble(r);
    anim.current = { mode: 'wobble', result: r, start: null };
    later(DURATION.wobble * 1000, () => {
      if (anim.current?.mode === 'wobble') anim.current = null;
    });
  };

  const runTest = async () => {
    setPhase('testing');
    setWobble(null);
    try {
      const r = await backend.service.test(dateKey, layout);
      const tested = r.attempt;
      if (!tested) {
        setNotice(r.ok ? 'Something went wrong.' : r.reason);
        setPhase('build');
        return;
      }
      if (!r.ok) setNotice(r.reason);
      setAttempt(tested);
      setLayout(tested.layout);
      anim.current = {
        mode: 'official',
        result: simulate(tested.layout, day),
        start: r.ok ? null : -Infinity,
      };
      later(r.ok ? DURATION.official * 1000 : 0, () => setPhase('result'));
    } catch (e) {
      setNotice(
        e instanceof Error
          ? e.message
          : 'The inspector didn’t answer. Try again.'
      );
      setPhase('build');
    }
  };

  const replay = () => {
    if (!attempt) return;
    anim.current = {
      mode: 'official',
      result: simulate(attempt.layout, day),
      start: null,
    };
    setPhase('testing');
    later(DURATION.official * 1000, () => setPhase('result'));
  };

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const nextIn = formatLeft(roundEndsAt(dateKey) - now);

  return (
    <div ref={root} className="relative h-full overflow-hidden bg-[#e7f6ff]">
      <div className="absolute inset-0 z-0">
        <Suspense fallback={null}>
          <City3D
            layout={layout}
            day={day}
            floor={building ? floor : 0}
            overview={phase === 'testing' || phase === 'result'}
            targets={targets}
            erasing={tool.kind === 'erase'}
            onPick={pick}
            tint={wobble ? wobble.floors.map((f) => f.status) : null}
            animRef={anim}
            insetTop={insets.top}
            insetBottom={insets.bottom}
          />
        </Suspense>
      </div>
      <div className="pointer-events-none relative z-10 mx-auto flex h-full max-w-[480px] flex-col gap-2 px-3 pb-3 pt-2.5">
        <header className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-white text-outline-sm">
              Skyshift · Day {dayIndex(dateKey)}
            </div>
            <h1 className="text-[20px] font-bold leading-tight text-white text-outline">
              {headline(day)}
            </h1>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className="chip px-2 py-0.5 text-[11px] font-bold">
              Next quake {nextIn}
            </span>
            <span className="chip px-2 py-0.5 text-[11px] font-bold">
              {day.lot.w}×{day.lot.d} lot · {floors} floor
              {floors === 1 ? '' : 's'}
            </span>
            {onReset && (
              <button
                className="btn3d btn-cream pointer-events-auto px-2 py-0.5 text-[11px] font-bold"
                onClick={onReset}
              >
                reset day
              </button>
            )}
          </div>
        </header>

        {/* The open gap: touches here go through to the 3D camera. */}
        <div
          ref={gap}
          className="relative flex min-h-[120px] flex-1 justify-end"
        >
          {building && (
            <div className="pointer-events-auto self-center">
              <FloorPicker
                floor={floor}
                maxFloor={maxFloor}
                setFloor={setFloor}
              />
            </div>
          )}
          {notice && (
            <div className="pop-in absolute inset-x-0 bottom-1 z-10 flex justify-center">
              <p
                className="rounded-xl bg-[#ffe1dc] px-3 py-2 text-[13px] font-semibold text-[#a1281b] shadow"
                role="alert"
              >
                {notice}
              </p>
            </div>
          )}
        </div>

        <div className="pointer-events-auto">
          {phase === 'build' || phase === 'confirm' ? (
            <BuildHud
              day={day}
              tool={tool}
              setTool={setTool}
              spent={spent}
              floors={floors}
              hint={reason}
              canUndo={history.length > 0}
              onUndo={undo}
              onCopyUp={copyUp}
              onWobble={runWobble}
              onTest={() => setPhase('confirm')}
              wobble={wobble}
              floor={floor}
            />
          ) : phase === 'testing' ? (
            <div className="card px-4 py-3 text-center text-[15px] font-bold">
              The ground is shaking…
            </div>
          ) : (
            attempt && (
              <ResultPanel
                attempt={attempt}
                nextIn={nextIn}
                onReplay={replay}
              />
            )
          )}
        </div>
      </div>

      {phase === 'confirm' && (
        <Confirm
          floors={floors}
          cost={spent}
          title={headline(day)}
          onCancel={() => setPhase('build')}
          onRun={() => void runTest()}
        />
      )}
    </div>
  );
};

/** Are you sure? One official test per day. */
const Confirm = ({
  floors,
  cost,
  title,
  onCancel,
  onRun,
}: {
  floors: number;
  cost: number;
  title: string;
  onCancel: () => void;
  onRun: () => void;
}) => (
  <div
    className="absolute inset-0 z-30 flex items-center justify-center bg-black/45 p-4"
    role="dialog"
    aria-modal="true"
    aria-labelledby="confirm-title"
  >
    <div className="card pop-in w-full max-w-[340px] p-4 text-center">
      <h2 id="confirm-title" className="text-[20px] font-bold">
        Run the official quake?
      </h2>
      <p className="mt-1 text-[13px] font-semibold text-[#6b5a44]">{title}</p>
      <p className="mt-2 text-[14px]">
        Your tower: <b>{floors}</b> floor{floors === 1 ? '' : 's'}, cost{' '}
        <b>${cost}</b>. You get <b>one</b> official test today, and it
        can&apos;t be undone.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button className="btn3d btn-cream py-2.5 font-bold" onClick={onCancel}>
          Keep building
        </button>
        <button
          className="btn3d btn-red py-2.5 font-bold text-white"
          onClick={onRun}
        >
          Run it
        </button>
      </div>
    </div>
  </div>
);

/** After the test: how it went. (Phase 4 turns this into the full result card.) */
const ResultPanel = ({
  attempt,
  nextIn,
  onReplay,
}: {
  attempt: Attempt;
  nextIn: string;
  onReplay: () => void;
}) => {
  const stood = attempt.failureFloor === null;
  return (
    <div className="card pop-in px-4 py-3 text-center">
      <div className="text-[12px] font-bold uppercase tracking-wider text-[#6b5a44]">
        {stood
          ? 'It stood!'
          : `Floor ${(attempt.failureFloor ?? 0) + 1} gave way`}
      </div>
      <div className="text-[34px] font-bold leading-none">
        {attempt.score}
        <span className="text-[16px]">
          {' '}
          floor{attempt.score === 1 ? '' : 's'} standing
        </span>
      </div>
      <div className="mt-1 text-[13px] font-semibold text-[#6b5a44]">
        ${attempt.budgetLeft} left over · next quake in {nextIn}
      </div>
      <button
        className="btn3d btn-cream mt-2 px-4 py-1.5 text-[13px] font-bold"
        onClick={onReplay}
      >
        Watch it again
      </button>
    </div>
  );
};

const Centered = ({ children }: { children: ReactNode }) => (
  <div className="flex h-full flex-col items-center justify-center bg-[#4f6f8f] p-6 text-center">
    {children}
  </div>
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
