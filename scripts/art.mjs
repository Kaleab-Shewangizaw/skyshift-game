// `npm run art`: turns the images generated from art/PROMPTS.md (saved in
// art/raw/) into the sprites the game draws.
//
// For each known raw image it: removes the flat background (flood fill from
// the border, so whites inside the ink outline stay), softens the cut edge,
// splits a pose sheet into its poses at the empty columns between them,
// trims, scales every pose of a sheet by the same factor, and writes
// src/client/assets/sprites/<name>-<i>.png plus a manifest the game imports
// (src/client/outclimb/art/frames.ts). Images not generated yet are skipped,
// and the game keeps its built-in look for them.

import {
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const ROOT = new URL('..', import.meta.url).pathname;
const RAW = process.env.ART_RAW ?? join(ROOT, 'art/raw');
const OUT = join(ROOT, 'src/client/assets/sprites');
const MANIFEST = join(ROOT, 'src/client/outclimb/art/frames.ts');

/**
 * Every image the game knows. `frames`: poses in the sheet, left to right.
 * `max`: longest side of the largest pose after scaling, px. `strip`: keep
 * the full width (for repeating skylines).
 */
const ASSETS = {
  'alien-gloop': { frames: 4, max: 384 },
  'alien-brute': { frames: 4, max: 384 },
  'skyline-far': { frames: 1, max: 2048, strip: true },
  'skyline-mid': { frames: 1, max: 2048, strip: true },
};

/** RGB distance below which a pixel counts as background. */
const TOL = 48;
/** An enclosed background-coloured hole bigger than this share is see-through. */
const HOLE_SHARE = 0.0015;

const findRaw = (key) => {
  for (const ext of ['png', 'jpg', 'jpeg', 'webp']) {
    const p = join(RAW, `${key}.${ext}`);
    if (existsSync(p)) return p;
  }
  return null;
};

/** The background colour: the median of the four corner patches. */
const sampleBg = (px, w, h) => {
  const vals = [[], [], []];
  for (const [cx, cy] of [
    [0, 0],
    [w - 6, 0],
    [0, h - 6],
    [w - 6, h - 6],
  ])
    for (let y = cy; y < cy + 6; y++)
      for (let x = cx; x < cx + 6; x++) {
        const i = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) vals[c].push(px[i + c]);
      }
  return vals.map((v) => v.sort((a, b) => a - b)[v.length >> 1]);
};

const dist = (px, i, bg) =>
  Math.hypot(px[i] - bg[0], px[i + 1] - bg[1], px[i + 2] - bg[2]);

/** Flood fill over background-like pixels from `seeds`; returns the pixels. */
const fill = (px, w, h, bg, mask, seeds, tol) => {
  const stack = seeds.filter((p) => !mask[p] && dist(px, p * 4, bg) < tol);
  for (const p of stack) mask[p] = 1;
  const seen = [];
  while (stack.length) {
    const p = stack.pop();
    seen.push(p);
    const x = p % w;
    const y = (p - x) / w;
    for (const q of [
      x > 0 ? p - 1 : -1,
      x < w - 1 ? p + 1 : -1,
      y > 0 ? p - w : -1,
      y < h - 1 ? p + w : -1,
    ]) {
      if (q < 0 || mask[q] || dist(px, q * 4, bg) >= tol) continue;
      mask[q] = 1;
      stack.push(q);
    }
  }
  return seen;
};

/** Makes the background transparent in place. */
const cutOut = (px, w, h) => {
  const bg = sampleBg(px, w, h);
  const mask = new Uint8Array(w * h);
  const border = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) border.push(y * w, y * w + w - 1);
  fill(px, w, h, bg, mask, border, TOL);

  // Big enclosed holes of near-exact background (between an arm and the
  // body) go too; small ones (eye whites, badges) stay.
  const tight = TOL / 3;
  const probe = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    if (mask[p] || probe[p] || dist(px, p * 4, bg) >= tight) continue;
    const region = fill(px, w, h, bg, probe, [p], tight);
    if (region.length > w * h * HOLE_SHARE) for (const q of region) mask[q] = 1;
  }

  for (let p = 0; p < w * h; p++) if (mask[p]) px[p * 4 + 3] = 0;

  // Soften the cut: pixels touching the background become partly clear,
  // with the background's tint taken back out of their colour.
  const edge = [];
  for (let p = 0; p < w * h; p++) {
    if (mask[p]) continue;
    const x = p % w;
    const y = (p - x) / w;
    if (
      (x > 0 && mask[p - 1]) ||
      (x < w - 1 && mask[p + 1]) ||
      (y > 0 && mask[p - w]) ||
      (y < h - 1 && mask[p + w])
    )
      edge.push(p);
  }
  for (const p of edge) {
    const i = p * 4;
    const a = Math.min(1, dist(px, i, bg) / 160);
    if (a >= 1) continue;
    const k = Math.max(a, 0.15);
    for (let c = 0; c < 3; c++)
      px[i + c] = Math.max(0, Math.min(255, (px[i + c] - (1 - k) * bg[c]) / k));
    px[i + 3] = Math.round(a * 255);
  }
};

/** Column ranges with content, split at gaps, merged down to `want` poses. */
const splitColumns = (px, w, h, want) => {
  const filled = [];
  for (let x = 0; x < w; x++) {
    let n = 0;
    for (let y = 0; y < h; y++) if (px[(y * w + x) * 4 + 3] > 40) n++;
    filled.push(n > 1);
  }
  let runs = [];
  for (let x = 0; x < w; x++) {
    if (!filled[x]) continue;
    const last = runs[runs.length - 1];
    if (last && last[1] === x - 1) last[1] = x;
    else runs.push([x, x]);
  }
  // Specks a few pixels wide are noise unless they're all there is.
  const solid = runs.filter(([a, b]) => b - a > w * 0.01);
  if (solid.length) runs = solid;
  while (runs.length > want) {
    let best = 1;
    for (let i = 2; i < runs.length; i++)
      if (runs[i][0] - runs[i - 1][1] < runs[best][0] - runs[best - 1][1])
        best = i;
    runs[best - 1] = [runs[best - 1][0], runs[best][1]];
    runs.splice(best, 1);
  }
  return runs;
};

/** Rows with content within columns [x0, x1]. */
const rowSpan = (px, w, h, x0, x1) => {
  let top = h;
  let bot = -1;
  for (let y = 0; y < h; y++)
    for (let x = x0; x <= x1; x++)
      if (px[(y * w + x) * 4 + 3] > 40) {
        if (y < top) top = y;
        bot = y;
        break;
      }
  return [top, bot];
};

/**
 * Poses by connected shape, for sheets where poses share columns without
 * touching. The `want` biggest shapes are the poses; smaller bits (stars,
 * drips) join the nearest one. Null if it doesn't come out to `want`.
 */
const splitShapes = (px, w, h, want) => {
  const label = new Int32Array(w * h).fill(-1);
  const shapes = [];
  for (let p = 0; p < w * h; p++) {
    if (label[p] >= 0 || px[p * 4 + 3] <= 40) continue;
    const id = shapes.length;
    const box = { x0: w, x1: -1, y0: h, y1: -1, n: 0, id };
    const stack = [p];
    label[p] = id;
    while (stack.length) {
      const q = stack.pop();
      const x = q % w;
      const y = (q - x) / w;
      box.n++;
      if (x < box.x0) box.x0 = x;
      if (x > box.x1) box.x1 = x;
      if (y < box.y0) box.y0 = y;
      if (y > box.y1) box.y1 = y;
      for (const r of [
        x > 0 ? q - 1 : -1,
        x < w - 1 ? q + 1 : -1,
        y > 0 ? q - w : -1,
        y < h - 1 ? q + w : -1,
      ])
        if (r >= 0 && label[r] < 0 && px[r * 4 + 3] > 40) {
          label[r] = id;
          stack.push(r);
        }
    }
    shapes.push(box);
  }
  const bySize = [...shapes].sort((a, b) => b.n - a.n);
  const poses = bySize.slice(0, want);
  if (poses.length < want) return null;
  // The smallest pose must clearly be a body, not a stray bit.
  const rest = bySize.slice(want);
  if (rest.length && rest[0].n * 4 > poses[want - 1].n) return null;
  const owner = new Map(poses.map((s) => [s.id, s]));
  const members = new Map(poses.map((s) => [s.id, new Set([s.id])]));
  const mid = (s) => [(s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2];
  for (const bit of rest) {
    const [bx, by] = mid(bit);
    let best = poses[0];
    for (const s of poses) {
      const [sx, sy] = mid(s);
      const [cx, cy] = mid(best);
      if (Math.hypot(sx - bx, sy - by) < Math.hypot(cx - bx, cy - by)) best = s;
    }
    members.get(best.id).add(bit.id);
    const o = owner.get(best.id);
    o.x0 = Math.min(o.x0, bit.x0);
    o.x1 = Math.max(o.x1, bit.x1);
    o.y0 = Math.min(o.y0, bit.y0);
    o.y1 = Math.max(o.y1, bit.y1);
  }
  return poses
    .sort((a, b) => a.x0 - b.x0)
    .map((s) => ({ ...s, keep: (q) => members.get(s.id).has(label[q]) }));
};

const camel = (s) => s.replace(/-(\w)/g, (_, c) => c.toUpperCase());

const main = async () => {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(join(ROOT, 'src/client/outclimb/art'), { recursive: true });
  for (const f of readdirSync(OUT))
    if (f.endsWith('.png')) rmSync(join(OUT, f));

  const imports = [];
  const entries = [];
  for (const [key, spec] of Object.entries(ASSETS)) {
    const src = findRaw(key);
    if (!src) continue;
    const name = spec.name ?? key;
    const { data, info } = await sharp(src)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const { width: w, height: h } = info;
    const px = new Uint8ClampedArray(data);
    cutOut(px, w, h);

    const runs = spec.strip
      ? [[0, w - 1]]
      : splitColumns(px, w, h, spec.frames);
    let boxes = runs.map(([x0, x1]) => {
      const [y0, y1] = rowSpan(px, w, h, x0, x1);
      return { x0, x1, y0, y1, keep: null };
    });
    if (runs.length < spec.frames) {
      const shapes = splitShapes(px, w, h, spec.frames);
      if (!shapes) {
        console.warn(
          `! ${key}: found ${runs.length} of ${spec.frames} poses. Make sure the poses don't touch, then regenerate.`
        );
        continue;
      }
      boxes = shapes;
    }
    const largest = Math.max(
      ...boxes.map((b) => Math.max(b.x1 - b.x0 + 1, b.y1 - b.y0 + 1))
    );
    const scale = Math.min(1, spec.max / largest);

    const frames = [];
    for (const [i, b] of boxes.entries()) {
      const bw = b.x1 - b.x0 + 1;
      const bh = b.y1 - b.y0 + 1;
      const crop = new Uint8ClampedArray(bw * bh * 4);
      for (let y = 0; y < bh; y++)
        for (let x = 0; x < bw; x++) {
          const q = (b.y0 + y) * w + b.x0 + x;
          if (b.keep && !b.keep(q)) continue;
          crop.set(px.subarray(q * 4, q * 4 + 4), (y * bw + x) * 4);
        }
      const ow = Math.max(1, Math.round(bw * scale));
      const oh = Math.max(1, Math.round(bh * scale));
      const file = `${name}-${i}.png`;
      await sharp(Buffer.from(crop.buffer), {
        raw: { width: bw, height: bh, channels: 4 },
      })
        .resize(ow, oh, { kernel: 'lanczos3' })
        .png({ compressionLevel: 9, palette: true, quality: 90, effort: 10 })
        .toFile(join(OUT, file));
      const id = camel(`${name}-${i}`);
      imports.push(`import ${id} from '../../assets/sprites/${file}?inline';`);
      frames.push(`{ url: ${id}, w: ${ow}, h: ${oh} }`);
    }
    entries.push(`  '${name}': [${frames.join(', ')}],`);
    console.log(`✓ ${key} → ${frames.length} sprite(s)`);
  }

  writeFileSync(
    MANIFEST,
    [
      '// Generated by `npm run art` from art/raw/. Do not edit.',
      '',
      "import type { ArtFrames } from './names';",
      ...imports,
      '',
      'export const FRAMES: ArtFrames = {',
      ...entries,
      '};',
      '',
    ].join('\n')
  );
  if (!entries.length)
    console.log('No images in art/raw/ yet: see art/PROMPTS.md.');
};

await main();
