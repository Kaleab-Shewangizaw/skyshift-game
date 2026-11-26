// Synthesized sound effects (no audio files). The AudioContext starts on the
// first tap (browsers block audio before a user gesture).

import { FEEL } from '../../shared/tallorder/tuning';

const MUTE_KEY = 'tallorder:muted';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

const readMuted = (): boolean => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
};
let muted = readMuted();

export const isMuted = () => muted;

export const setMuted = (m: boolean) => {
  muted = m;
  if (master) master.gain.value = m ? 0 : 1;
  try {
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
  } catch {
    // Storage blocked: the setting just won't stick.
  }
};

export const unlockAudio = () => {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 1;
      master.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
};

const ready = () =>
  !muted && ctx && master && noise ? { ctx, out: master, noise } : null;

/** A filtered noise burst. */
const burst = (
  dur: number,
  type: BiquadFilterType,
  freq: number,
  gain: number,
  opts: { q?: number; sweepTo?: number; delay?: number } = {}
) => {
  const a = ready();
  if (!a) return;
  const t = a.ctx.currentTime + (opts.delay ?? 0);
  const src = a.ctx.createBufferSource();
  src.buffer = a.noise;
  const f = a.ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  if (opts.sweepTo)
    f.frequency.exponentialRampToValueAtTime(opts.sweepTo, t + dur);
  f.Q.value = opts.q ?? 1;
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(a.out);
  src.start(t, Math.random() * 0.5, dur);
};

/** A pitched tone with a quick attack and exponential decay. */
const tone = (
  freq: number,
  dur: number,
  gain: number,
  opts: { type?: OscillatorType; slideTo?: number; delay?: number } = {}
) => {
  const a = ready();
  if (!a) return;
  const t = a.ctx.currentTime + (opts.delay ?? 0);
  const o = a.ctx.createOscillator();
  o.type = opts.type ?? 'sine';
  o.frequency.setValueAtTime(freq, t);
  if (opts.slideTo)
    o.frequency.exponentialRampToValueAtTime(opts.slideTo, t + dur);
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.out);
  o.start(t);
  o.stop(t + dur + 0.02);
};

export const sfx = {
  /** Piece released from the hook. */
  release: () => tone(520, 0.07, 0.05, { type: 'triangle', slideTo: 300 }),

  /** A piece landing; impact 0..1. */
  thud: (impact: number) => {
    const k = 0.4 + impact * 0.6;
    tone(110, 0.22, 0.5 * k, { slideTo: 48 });
    burst(0.12, 'lowpass', 700, 0.45 * k);
    burst(0.05, 'bandpass', 2200, 0.12 * k, { q: 2 });
  },

  /** PERFECT: a bell that climbs with the combo. */
  chime: (combo: number) => {
    const semis = Math.min(combo - 1, 14) * FEEL.chimeStepSemitones;
    const f = 784 * 2 ** (semis / 12);
    tone(f, 0.6, 0.16);
    tone(f * 2.76, 0.35, 0.05);
    tone(f * 1.5, 0.45, 0.07, { delay: 0.06 });
    if (combo >= FEEL.slowMoCombo) tone(f * 2, 0.7, 0.08, { delay: 0.12 });
  },

  /** Wood under strain. */
  creak: () => {
    const a = ready();
    if (!a) return;
    const t = a.ctx.currentTime;
    const o = a.ctx.createOscillator();
    o.type = 'sawtooth';
    const base = 70 + Math.random() * 40;
    o.frequency.setValueAtTime(base, t);
    o.frequency.linearRampToValueAtTime(base * 1.5, t + 0.25);
    o.frequency.linearRampToValueAtTime(base * 0.9, t + 0.55);
    const f = a.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 900;
    f.Q.value = 6;
    const g = a.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    o.connect(f).connect(g).connect(a.out);
    o.start(t);
    o.stop(t + 0.65);
  },

  /** Pieces toppling off; size = how many. */
  crash: (size: number) => {
    const k = Math.min(1, 0.4 + size * 0.12);
    burst(0.9, 'lowpass', 900, 0.7 * k, { sweepTo: 150 });
    tone(80, 0.5, 0.45 * k, { slideTo: 35 });
    for (let i = 0; i < Math.min(size, 6); i++)
      burst(0.1, 'bandpass', 600 + i * 150, 0.25 * k, {
        q: 3,
        delay: 0.12 + i * 0.09,
      });
  },

  /** A piece that missed the tower falling away. */
  whoosh: () => burst(0.5, 'bandpass', 1800, 0.25, { q: 1.5, sweepTo: 300 }),

  click: () => tone(660, 0.05, 0.06, { type: 'triangle' }),
};
