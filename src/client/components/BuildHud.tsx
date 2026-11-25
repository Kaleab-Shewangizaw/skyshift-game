import type { Tool, ToolKind } from '../../shared/build';
import {
  COLUMN_MATERIALS,
  MAX_FLOORS,
  priceOf,
  type ColumnMaterial,
  type DayConfig,
  type SimResult,
  type StockId,
} from '../../shared/sim';

const TOOLS: { kind: ToolKind; label: string; stock: StockId | null }[] = [
  { kind: 'column', label: 'Column', stock: null },
  { kind: 'beam', label: 'Beam', stock: 'beam' },
  { kind: 'slab', label: 'Slab', stock: 'slab' },
  { kind: 'brace', label: 'Brace', stock: 'brace' },
  { kind: 'damper', label: 'Damper', stock: 'damper' },
  { kind: 'erase', label: 'Remove', stock: null },
];

const MATERIAL_NAME: Record<ColumnMaterial, string> = {
  timber: 'Timber',
  concrete: 'Concrete',
  steel: 'Steel',
};

/** What each piece is for, shown when its tool is picked. */
const TIP: Record<ToolKind, string> = {
  column:
    'Columns carry the weight. Timber is cheap and weak, steel is strong and stiff.',
  beam: 'Beams tie columns into a frame: a column with no beam on top is loose.',
  slab: 'A slab finishes a floor. It needs columns on all four corners.',
  brace: 'Braces are the best defense against shaking. They weigh nothing.',
  damper:
    'One damper cuts the quake on its floor and every floor above by 30%.',
  erase: 'Tap a piece to take it down (and get the money back).',
};

type Props = {
  day: DayConfig;
  tool: Tool;
  setTool: (t: Tool) => void;
  floor: number;
  spent: number;
  floors: number;
  /** Why the current tool has nothing to tap here, if it hasn't. */
  hint: string | null;
  canUndo: boolean;
  onUndo: () => void;
  onCopyUp: () => void;
  onWobble: () => void;
  onTest: () => void;
  /** The last wobble check, shown until the tower changes. */
  wobble: SimResult | null;
};

export const BuildHud = (p: Props) => {
  const left = p.day.budget - p.spent;
  const pct = Math.min(100, (100 * p.spent) / p.day.budget);
  const counts = p.wobble
    ? {
        safe: p.wobble.floors.filter((f) => f.status === 'safe').length,
        strained: p.wobble.floors.filter((f) => f.status === 'strained').length,
        failed: p.wobble.floors.filter((f) => f.utilization > 1).length,
      }
    : null;
  return (
    <div className="flex flex-col gap-1.5">
      {/* tip, or why nothing can go here */}
      <div className="flex justify-center">
        <p
          className={`chip max-w-full px-3 py-1 text-center text-[12px] font-semibold leading-snug ${p.hint ? 'text-[#a1281b]' : ''}`}
          role="status"
        >
          {p.hint ?? TIP[p.tool.kind]}
        </p>
      </div>

      {p.wobble && counts && (
        <div
          className="card px-3 py-1.5 text-[12px] font-semibold"
          role="status"
        >
          <span className="font-bold">Practice shake (60%):</span>{' '}
          <span className="text-[#1f7a35]">{counts.safe} safe</span> ·{' '}
          <span className="text-[#8a6100]">{counts.strained} strained</span> ·{' '}
          <span className="text-[#a1281b]">{counts.failed} failing</span>
          <div className="text-[11px] text-[#6b5a44]">
            The real quake hits harder. Red now means trouble later.
          </div>
        </div>
      )}

      <div className="card flex flex-col gap-1.5 p-1.5">
        {/* budget */}
        <div className="flex items-center gap-2 px-1 text-[12px] font-bold">
          <span className="shrink-0">Budget</span>
          <div
            className="h-2.5 flex-1 overflow-hidden rounded-full border-2 border-[#3b2a1a] bg-[#f3e6c9]"
            role="meter"
            aria-label="Budget spent"
            aria-valuemin={0}
            aria-valuemax={p.day.budget}
            aria-valuenow={p.spent}
          >
            <div
              className="h-full transition-[width] duration-300"
              style={{
                width: `${pct}%`,
                backgroundColor:
                  left < p.day.budget * 0.1 ? '#e5372b' : '#4f7397',
              }}
            />
          </div>
          <span className="shrink-0 tabular-nums">
            ${left} left of ${p.day.budget}
          </span>
        </div>

        {/* tools */}
        <div className="grid grid-cols-6 gap-1">
          {TOOLS.map((t) => {
            const on = t.kind === p.tool.kind;
            const price =
              t.kind === 'column' && p.tool.kind === 'column'
                ? priceOf(`column:${p.tool.material}`, p.day)
                : t.kind === 'column'
                  ? priceOf('column:timber', p.day)
                  : t.stock
                    ? priceOf(t.stock, p.day)
                    : null;
            return (
              <button
                key={t.kind}
                className={`btn3d flex min-h-11 flex-col items-center justify-center px-0 py-1 text-[10px] tracking-tight min-[360px]:text-[11px] min-[360px]:tracking-normal font-bold leading-tight ${on ? 'btn-yellow' : t.kind === 'erase' ? 'btn-red' : 'btn-cream'}`}
                aria-pressed={on}
                onClick={() =>
                  p.setTool(
                    t.kind === 'column'
                      ? {
                          kind: 'column',
                          material:
                            p.tool.kind === 'column'
                              ? p.tool.material
                              : (COLUMN_MATERIALS.find(
                                  (m) => m !== p.day.banned
                                ) ?? 'steel'),
                        }
                      : { kind: t.kind }
                  )
                }
              >
                {t.label}
                {price !== null && (
                  <span className="text-[10px] font-semibold opacity-80">
                    ${price}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {p.tool.kind === 'column' && (
          <div className="grid grid-cols-3 gap-1">
            {COLUMN_MATERIALS.map((m) => {
              const banned = m === p.day.banned;
              const on = p.tool.kind === 'column' && p.tool.material === m;
              return (
                <button
                  key={m}
                  className={`btn3d py-1 text-[11px] font-bold ${on ? 'btn-yellow' : 'btn-cream'}`}
                  aria-pressed={on}
                  disabled={banned}
                  onClick={() => p.setTool({ kind: 'column', material: m })}
                >
                  {MATERIAL_NAME[m]}{' '}
                  {banned ? '· banned' : `$${priceOf(`column:${m}`, p.day)}`}
                </button>
              );
            })}
          </div>
        )}

        {/* actions */}
        <div className="grid grid-cols-4 gap-1">
          <button
            className="btn3d btn-cream py-2 text-[12px] font-bold"
            disabled={!p.canUndo}
            onClick={p.onUndo}
          >
            Undo
          </button>
          <button
            className="btn3d btn-cream py-2 text-[12px] font-bold leading-tight"
            disabled={p.floor >= MAX_FLOORS - 1}
            onClick={p.onCopyUp}
            title="Copy this floor onto the one above"
          >
            Copy up
          </button>
          <button
            className="btn3d btn-blue py-2 text-[12px] font-bold leading-tight text-white"
            disabled={p.floors === 0}
            onClick={p.onWobble}
            title="A practice shake at 60% strength. Unlimited."
          >
            Wobble
          </button>
          <button
            className="btn3d btn-red py-2 text-[12px] font-bold leading-tight text-white"
            disabled={p.floors === 0}
            onClick={p.onTest}
          >
            Quake!
          </button>
        </div>
      </div>
    </div>
  );
};

/** Floor picker on the right edge: ▲ floor ▼. */
export const FloorPicker = ({
  floor,
  maxFloor,
  setFloor,
}: {
  floor: number;
  maxFloor: number;
  setFloor: (f: number) => void;
}) => (
  <div className="flex flex-col items-center gap-1">
    <button
      className="btn3d btn-cream h-11 w-11 text-lg font-bold"
      aria-label="Floor up"
      disabled={floor >= maxFloor}
      onClick={() => setFloor(floor + 1)}
    >
      ▲
    </button>
    <div className="chip px-2 py-0.5 text-center text-[11px] font-bold leading-tight">
      Floor
      <div className="text-[18px] tabular-nums">{floor + 1}</div>
    </div>
    <button
      className="btn3d btn-cream h-11 w-11 text-lg font-bold"
      aria-label="Floor down"
      disabled={floor <= 0}
      onClick={() => setFloor(floor - 1)}
    >
      ▼
    </button>
  </div>
);
