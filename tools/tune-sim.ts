// Dev tool: brute-force simple tower strategies to see the best score a
// strong player could reach on a given day. Used to calibrate the sim and the
// daily configs. Run: node --experimental-strip-types tools/tune-sim.ts
import {
  simulate,
  layoutProblem,
  type DayConfig,
  type SimPiece,
  type ColumnMaterial,
} from '../src/shared/sim.ts';

/** A simple tower: fw×fd footprint, n floors, materials by band, b braces per storey, beams everywhere. */
const tower = (
  fw: number,
  fd: number,
  n: number,
  mat: (f: number) => ColumnMaterial,
  braces: (f: number) => number,
  damper: number | null
): SimPiece[] => {
  const out: SimPiece[] = [];
  const perim: { x: number; z: number; dir: 'x' | 'z' }[] = [];
  for (let x = 0; x < fw; x++)
    for (let z = 0; z <= fd; z++) perim.push({ x, z, dir: 'x' });
  for (let z = 0; z < fd; z++)
    for (let x = 0; x <= fw; x++) perim.push({ x, z, dir: 'z' });
  for (let f = 0; f < n; f++) {
    for (let x = 0; x <= fw; x++)
      for (let z = 0; z <= fd; z++)
        out.push({ kind: 'column', x, z, floor: f, material: mat(f) });
    for (let x = 0; x < fw; x++)
      for (let z = 0; z <= fd; z++)
        out.push({ kind: 'beam', x, z, floor: f, dir: 'x' });
    for (let x = 0; x <= fw; x++)
      for (let z = 0; z < fd; z++)
        out.push({ kind: 'beam', x, z, floor: f, dir: 'z' });
    for (let x = 0; x < fw; x++)
      for (let z = 0; z < fd; z++) out.push({ kind: 'slab', x, z, floor: f });
    const b = Math.min(braces(f), perim.length);
    for (let i = 0; i < b; i++) {
      const e = perim[Math.floor((i * perim.length) / b)]!;
      out.push({ kind: 'brace', ...e, floor: f });
    }
  }
  if (damper !== null && damper < n)
    out.push({ kind: 'damper', floor: damper });
  return out;
};

const best = (day: DayConfig) => {
  let top = { score: -1, left: 0, desc: '' };
  const mats: [string, (n: number) => (f: number) => ColumnMaterial][] = [
    ['T', () => () => 'timber'],
    ['C', () => () => 'concrete'],
    ['S', () => () => 'steel'],
    ['C/S', (n) => (f) => (f < n / 2 ? 'concrete' : 'steel')],
    ['C/T', (n) => (f) => (f < n / 2 ? 'concrete' : 'timber')],
    ['S/T', (n) => (f) => (f < n / 2 ? 'steel' : 'timber')],
  ];
  for (let fw = 1; fw <= day.lot.w; fw++)
    for (let fd = Math.max(1, fw - 1); fd <= fw && fd <= day.lot.d; fd++)
      for (const [mn, mk] of mats)
        for (const bShape of ['flat', 'taper'] as const)
          for (
            let b = 0;
            b <= fw * (fd + 1) + fd * (fw + 1);
            b += fw > 2 ? 2 : 1
          )
            for (const dmp of [null, 0, 2, 5])
              for (let n = 1; n <= 30; n++) {
                const m = mk(n);
                if (m(0) === day.banned || m(n - 1) === day.banned) continue;
                const br = (f: number) =>
                  bShape === 'flat' ? b : Math.round(b * (1 - f / n));
                const L = tower(fw, fd, n, m, br, dmp);
                if (layoutProblem(L, day)) break;
                const r = simulate(L, day);
                if (
                  r.score > top.score ||
                  (r.score === top.score && r.budgetLeft > top.left)
                )
                  top = {
                    score: r.score,
                    left: r.budgetLeft,
                    desc: `${fw}x${fd} n${n} ${mn} b${b}${bShape[0]} d${dmp}`,
                  };
              }
  return top;
};

const base: DayConfig = {
  magnitude: 7,
  soil: 'sand',
  wind: 1,
  budget: 1000,
  lot: { w: 4, d: 4 },
  prices: { timber: 1, concrete: 1, steel: 1 },
  banned: null,
};
const cases: [string, Partial<DayConfig>][] = [
  ['M5.5 rock calm', { magnitude: 5.5, soil: 'rock', wind: 0 }],
  ['M6.5 sand w1', { magnitude: 6.5 }],
  ['M7 sand w1', {}],
  ['M7.5 clay w1', { magnitude: 7.5, soil: 'clay' }],
  ['M8.5 clay w2', { magnitude: 8.5, soil: 'clay', wind: 2 }],
  ['M7 sand w3', { wind: 3 }],
  ['M7 rock w0 b900', { soil: 'rock', wind: 0, budget: 900 }],
  ['M8 clay w1 b2500', { magnitude: 8, soil: 'clay', budget: 2500 }],
];
for (const [name, c] of cases)
  console.log(name.padEnd(20), JSON.stringify(best({ ...base, ...c })));
