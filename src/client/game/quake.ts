import * as THREE from 'three';
import { STOREY_H, floorY } from '../three/layout';
import { COLLAPSE_AT, envelope, type QuakeAnim } from './quakeTiming';

// The quake animation, as a pure function of time. Not physics: the sim has
// already decided what happens; this just shows it. Floors sway with their
// utilization, and on an official test that fails, every floor from the
// failure up drops and pancakes onto the last one standing, tilting as it goes.

const G = 9.8;
/** A crushed storey ends up this thick on the pile (m). */
const CRUSHED = 0.32;

const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpV = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const toBase = new THREE.Matrix4();

/**
 * One transform per floor at time `t` (s since start), applied on top of each
 * piece's resting transform. Each floor moves as a unit about its own base:
 * sway sideways, and on a collapse squash, tilt and drop onto the pile.
 */
export const floorMatrices = (
  anim: QuakeAnim,
  t: number,
  out: THREE.Matrix4[]
): void => {
  const { result, mode } = anim;
  const env = envelope(mode, t);
  const failed = mode === 'official' ? result.failureFloor : null;
  const fall = failed === null ? 0 : Math.max(0, t - COLLAPSE_AT);
  let drift = 0;
  for (let f = 0; f < out.length; f++) {
    const m = out[f];
    if (!m) continue;
    const r = result.floors[f];
    const u = Math.min(r?.utilization ?? 0, 1.6);
    // Each storey leans by its own share; leans add up the tower.
    drift += 0.06 * u * env * Math.sin(t * 10 - f * 0.18);
    const base = floorY(f);
    let y = base;
    let squash = 1;
    tmpV.set(drift, 0, drift * 0.35);
    tmpE.set(0, 0, -drift * 0.02);
    if (failed !== null && f >= failed && fall > 0) {
      // Buckle, then drop like a stone until this floor lands on the pile.
      const k = f - failed;
      const rest = floorY(failed) + k * CRUSHED;
      y = Math.max(rest, base - 0.5 * G * fall * fall);
      squash = 1 - Math.min(1, fall / 0.6) * (1 - CRUSHED / STOREY_H);
      // Each floor lands a little off the one below, so the pile spreads.
      const a = k * 2.399963;
      const spread = Math.min(2.4, 0.35 + k * 0.12);
      const p = Math.min(1, fall / 1.1);
      tmpV.set(drift + Math.cos(a) * spread * p, 0, Math.sin(a) * spread * p);
      tmpE.set(
        Math.sin(a * 1.7) * 0.16 * p,
        (a % 1) * 0.5 * p,
        Math.cos(a) * 0.2 * p
      );
    }
    tmpQ.setFromEuler(tmpE);
    tmpV.y = y;
    tmpS.set(1, squash, 1);
    m.compose(tmpV, tmpQ, tmpS);
    m.multiply(toBase.makeTranslation(0, -base, 0));
  }
};

/** Dust: -1 before and after, else 0..1 through a puff that grows and fades. */
export const dustAt = (anim: QuakeAnim, t: number): number => {
  if (anim.mode !== 'official' || anim.result.failureFloor === null) return -1;
  const p = (t - COLLAPSE_AT - 0.25) / 3.5;
  return p < 0 || p > 1 ? -1 : p;
};
