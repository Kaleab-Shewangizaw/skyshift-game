import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { FEEL, SIM } from '../../shared/outclimb/tuning';

// Teaching the one rule that isn't obvious: how the tower stays up. The
// top SIM.settleWindow pieces have to balance: if the weight above any of
// them hangs past its edge, everything above it falls; with that many on
// top, a piece is solid and its lean is forgiven. The balance bar shows the
// lean live, and "How to stack" explains it with pictures.

const INK = '#2d2140';
const COLORS = ['#ffd166', '#ff8a6b', '#2ec4b6', '#c3a6ff', '#ff6fae'];

/** Lean as a word: which way the top of the tower hangs. */
const side = (lean: number) => (lean < 0 ? 'left' : 'right');

/**
 * The tower's lean, live: a needle on a bar that is green in the middle and
 * red at the ends (red = about to tip). Says which way to fix it once it
 * gets risky.
 */
export const BalanceBar = ({ lean }: { lean: number }) => {
  const k = Math.max(-1, Math.min(1, lean));
  const risky = Math.abs(lean) >= FEEL.leanWarn;
  const near = Math.abs(lean) >= 0.35;
  return (
    <div className="mx-auto mb-2 w-64">
      <div
        className={`hud-glass flex items-center gap-2 px-2.5 py-1 ${risky ? 'meter-hot' : ''}`}
        aria-label={`Tower lean ${Math.round(Math.abs(k) * 100)}% to the ${side(lean)}`}
      >
        <span className="text-[10px] font-black uppercase tracking-widest text-white/80">
          Balance
        </span>
        <div className="relative h-3 flex-1 rounded-full bg-[linear-gradient(90deg,#ff4d4d_0%,#ffc23d_20%,#5ee07a_40%,#5ee07a_60%,#ffc23d_80%,#ff4d4d_100%)] ring-1 ring-black/30">
          <div
            className="absolute -top-1 h-5 w-1.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_0_2px_#2d2140] transition-[left] duration-300"
            style={{ left: `${50 + k * 50}%` }}
          />
        </div>
      </div>
      {/* Fixed height, so the camera doesn't jump when it appears. */}
      <p className="text-outline-sm mt-1 h-4 whitespace-nowrap text-xs font-black text-white">
        {risky ? (
          <span className="text-red-300">
            Tipping {side(lean)}! Drop the next one {side(-lean)}
          </span>
        ) : near ? (
          `Leaning ${side(lean)}: aim a little ${side(-lean)}`
        ) : null}
      </p>
    </div>
  );
};

/** A block in the diagrams, centred at (x, y). */
const Block = ({
  x,
  y,
  i,
  rot = 0,
  w = 36,
}: {
  x: number;
  y: number;
  i: number;
  rot?: number;
  w?: number;
}) => (
  <rect
    x={x - w / 2}
    y={y - 5.5}
    width={w}
    height={11}
    rx={2.5}
    fill={COLORS[i % COLORS.length]}
    stroke={INK}
    strokeWidth={2}
    transform={rot ? `rotate(${rot} ${x} ${y})` : undefined}
  />
);

const Ground = () => (
  <rect x={4} y={84} width={92} height={5} rx={2} fill={INK} />
);

const Panel = ({ art, children }: { art: ReactNode; children: ReactNode }) => (
  <div className="flex flex-col items-center rounded-2xl bg-stone-100 p-2">
    <svg viewBox="0 0 100 92" className="h-20 w-full" aria-hidden>
      {art}
    </svg>
    <p className="mt-1 text-center text-[11px] font-bold leading-tight text-stone-700">
      {children}
    </p>
  </div>
);

/** One balance line: dashed, from the weight down to where it lands. */
const Plumb = ({ x, color }: { x: number; color: string }) => (
  <g>
    <line
      x1={x}
      y1={14}
      x2={x}
      y2={80}
      stroke={color}
      strokeWidth={2.5}
      strokeDasharray="4 3"
    />
    <circle cx={x} cy={14} r={4} fill={color} stroke={INK} strokeWidth={1.5} />
  </g>
);

export const HowToStack = ({ onClose }: { onClose: () => void }) => {
  // Taps here must not drop pieces in the game behind.
  const stop = (e: ReactPointerEvent) => e.stopPropagation();
  return (
    <div
      className="absolute inset-0 z-20 flex items-end justify-center overflow-y-auto bg-black/45 p-3 pb-5"
      onPointerDown={stop}
    >
      <div className="card sheet-in w-full max-w-sm p-4">
        <h2 className="text-center text-xl font-black text-stone-800">
          How to stack
        </h2>
        <p className="mt-1 text-center text-sm font-bold text-stone-600">
          Tap to drop. The piece falls straight down from the swinging hook.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Panel
            art={
              <>
                <Ground />
                {[78, 67, 56, 45].map((y, i) => (
                  <Block key={y} x={50} y={y} i={i} />
                ))}
                <line
                  x1={50}
                  y1={0}
                  x2={50}
                  y2={18}
                  stroke={INK}
                  strokeWidth={2}
                />
                <Block x={50} y={25} i={4} />
                <path
                  d="M70 12 l5 6 l10 -12"
                  fill="none"
                  stroke="#2fb35a"
                  strokeWidth={4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </>
            }
          >
            <b>Dead centre = PERFECT.</b> Pip fights back and your combo grows.
          </Panel>
          <Panel
            art={
              <>
                <Ground />
                {[44, 49, 54, 59].map((x, i) => (
                  <Block key={x} x={x} y={78 - i * 11} i={i} />
                ))}
                <Plumb x={56} color="#ffc23d" />
              </>
            }
          >
            <b>Off-centre is fine</b> if it stays on. The tower just leans.
          </Panel>
          <Panel
            art={
              <>
                <Ground />
                <Block x={34} y={78} i={0} />
                <Block x={46} y={67} i={1} />
                <Block x={62} y={54} i={2} rot={14} />
                <Block x={78} y={44} i={3} rot={32} />
                <Plumb x={68} color="#ff4d4d" />
                <path
                  d="M64 66 l8 8 M72 66 l-8 8"
                  stroke="#ff4d4d"
                  strokeWidth={3}
                  strokeLinecap="round"
                />
              </>
            }
          >
            <b>Weight past an edge = it tips.</b> Everything above that piece
            falls.
          </Panel>
          <Panel
            art={
              <>
                <rect
                  x={10}
                  y={30}
                  width={80}
                  height={12}
                  rx={6}
                  fill="url(#bal)"
                  stroke={INK}
                  strokeWidth={2}
                />
                <defs>
                  <linearGradient id="bal">
                    <stop offset="0" stopColor="#ff4d4d" />
                    <stop offset="0.25" stopColor="#ffc23d" />
                    <stop offset="0.45" stopColor="#5ee07a" />
                    <stop offset="0.55" stopColor="#5ee07a" />
                    <stop offset="0.75" stopColor="#ffc23d" />
                    <stop offset="1" stopColor="#ff4d4d" />
                  </linearGradient>
                </defs>
                <rect
                  x={19}
                  y={24}
                  width={6}
                  height={24}
                  rx={3}
                  fill="#fff"
                  stroke={INK}
                  strokeWidth={2}
                />
                <path
                  d="M34 68 h40 m-9 -8 l9 8 l-9 8"
                  fill="none"
                  stroke={INK}
                  strokeWidth={4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </>
            }
          >
            <b>Watch the Balance bar.</b> Leaning left? Land the next one right.
          </Panel>
        </div>
        <ul className="mt-3 space-y-1 text-sm text-stone-700">
          <li>
            <b>Leans are forgiven.</b> Once {SIM.settleWindow} pieces sit on top
            of a piece, it’s locked solid: land a few good ones and an old lean
            stops counting.
          </li>
          <li>
            Only a <b>miss</b> or a <b>topple</b> is a <b>bump</b>: the alien
            jumps right behind Pip. Bump again while it’s there and it has Pip.
          </li>
          <li>
            <b>Every PERFECT is a new move:</b> your first throws a wrench, the
            next fires a slingshot, then a drop kick, a wrecking ball, an
            anvil... Each one knocks the alien back.
          </li>
          <li>
            <b>Close but not PERFECT? NICE!</b> Pip throws something silly at
            it. It won’t help, but it’s funny.
          </li>
          <li>
            <b>{SIM.lifeEvery} PERFECTs in a row earn a life</b> (up to{' '}
            {SIM.maxLives}). When the alien gets Pip, Pip kicks it away instead.
          </li>
          <li>
            The alien speeds up every {SIM.rushLevelBlocks} pieces, so keep
            stacking.
          </li>
        </ul>
        <button
          className="btn3d btn-orange mt-4 min-h-12 w-full text-lg font-black"
          onClick={onClose}
        >
          Got it
        </button>
      </div>
    </div>
  );
};
