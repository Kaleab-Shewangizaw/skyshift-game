// Synthesized sound effects (no audio files). The AudioContext starts on the
// first tap (browsers block audio before a user gesture).

import { FEEL } from '../../shared/outclimb/tuning';
import type { MoveKind } from '../outclimb/moves';

const MUTE_KEY = 'outclimb:muted';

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

  /** The chaser jumps closer after a lost block. */
  lunge: (chaser: 'gloop' | 'brute' | 'swarm' | 'stalker') => {
    if (chaser === 'gloop') {
      [0, 0.08].forEach((d) => tone(160, 0.2, 0.25, { slideTo: 90, delay: d }));
      burst(0.3, 'lowpass', 400, 0.35);
    } else if (chaser === 'brute') {
      tone(60, 0.5, 0.5, { slideTo: 35 });
      burst(0.5, 'lowpass', 250, 0.6);
    } else if (chaser === 'swarm') {
      [0, 0.05, 0.11, 0.16].forEach((d, i) =>
        tone(2400 + i * 300, 0.06, 0.05, { type: 'square', delay: d })
      );
      burst(0.3, 'bandpass', 3000, 0.2, { q: 2 });
    } else {
      burst(0.6, 'bandpass', 400, 0.35, { q: 1, sweepTo: 1600 });
      tone(110, 0.5, 0.2, { type: 'sawtooth', slideTo: 70 });
    }
  },

  /** Lub-dub, louder and sharper with danger (0..1). */
  heartbeat: (danger: number) => {
    const k = 0.25 + danger * 0.75;
    tone(62, 0.14, 0.45 * k, { slideTo: 45 });
    burst(0.06, 'lowpass', 180, 0.25 * k);
    tone(52, 0.18, 0.35 * k, { slideTo: 38, delay: 0.17 });
  },

  /** The chaser, close and getting closer. */
  growl: (chaser: 'gloop' | 'brute' | 'swarm' | 'stalker') => {
    if (chaser === 'swarm')
      [0, 0.06].forEach((d) =>
        tone(2800, 0.05, 0.03, { type: 'square', delay: d })
      );
    else if (chaser === 'brute') burst(0.6, 'lowpass', 140, 0.35);
    else if (chaser === 'gloop') tone(120, 0.35, 0.12, { slideTo: 80 });
    else burst(0.7, 'bandpass', 300, 0.2, { q: 1.5, sweepTo: 900 });
  },

  /** A new alien arrives: a short, ominous sting. */
  sting: (alien: 'gloop' | 'brute' | 'swarm' | 'stalker') => {
    const root = { gloop: 110, brute: 82, swarm: 147, stalker: 98 }[alien];
    [1, 1.19, 1.5].forEach((r, i) =>
      tone(root * r, 0.9, 0.09, { type: 'sawtooth', delay: i * 0.05 })
    );
    tone(root / 2, 1.1, 0.25, { slideTo: root / 2.2 });
    burst(0.5, 'lowpass', 600, 0.25);
  },

  /** A bolt hits the alien. */
  bonk: () => {
    tone(1400, 0.08, 0.12, { type: 'square', slideTo: 700 });
    tone(220, 0.15, 0.25, { slideTo: 110 });
    burst(0.08, 'highpass', 3000, 0.2);
  },

  /** A PERFECT's move sets off (see moves.ts). */
  launch: (move: MoveKind) => {
    if (move === 'duck' || move === 'pie' || move === 'balloon')
      // A silly underarm toss.
      tone(500, 0.16, 0.06, { type: 'triangle', slideTo: 900 });
    else if (move === 'plane') burst(0.5, 'bandpass', 1500, 0.08, { q: 2 });
    else if (move === 'wrench')
      burst(0.25, 'bandpass', 900, 0.18, { q: 2, sweepTo: 2400 });
    else if (move === 'slingshot') {
      // A rubber band: twang.
      tone(180, 0.18, 0.2, { type: 'triangle', slideTo: 520 });
      tone(90, 0.12, 0.12, { type: 'square', slideTo: 60, delay: 0.02 });
    } else if (move === 'wreckingball')
      burst(0.5, 'lowpass', 300, 0.35, { sweepTo: 1200 });
    else if (move === 'rocket') {
      // Fizz and whoosh off the launcher.
      burst(0.5, 'highpass', 2000, 0.25, { sweepTo: 6000 });
      tone(220, 0.45, 0.08, { type: 'sawtooth', slideTo: 880 });
    } else if (move === 'anvil')
      // A falling whistle.
      tone(2200, 0.45, 0.07, { slideTo: 500 });
  },

  /** A rubber duck bonks off the alien. */
  squeak: () => {
    tone(1300, 0.09, 0.1, { type: 'square', slideTo: 1900 });
    tone(1700, 0.12, 0.08, { type: 'square', slideTo: 1100, delay: 0.09 });
  },

  /** A pie or a water balloon: splat. */
  splat: () => {
    burst(0.22, 'lowpass', 1400, 0.4, { sweepTo: 300 });
    tone(160, 0.12, 0.15, { slideTo: 70 });
  },

  /** The rocket goes off: a firework bang. */
  boom: () => {
    tone(90, 0.5, 0.5, { slideTo: 35 });
    burst(0.6, 'lowpass', 1200, 0.6, { sweepTo: 200 });
    burst(0.25, 'highpass', 4000, 0.2);
    [1568, 2093, 2637].forEach((f, i) =>
      tone(f, 0.25, 0.03, { type: 'triangle', delay: 0.12 + i * 0.05 })
    );
  },

  /** The anvil lands: a heavy metal clang. */
  clang: () => {
    tone(620, 0.6, 0.14, { type: 'square', slideTo: 600 });
    tone(930, 0.5, 0.08, { type: 'triangle' });
    tone(110, 0.3, 0.4, { slideTo: 50 });
    burst(0.15, 'bandpass', 3000, 0.25, { q: 3 });
  },

  /** Grapple burst (and the leap between roofs): a rising zip. */
  grapple: () => {
    tone(300, 0.35, 0.12, { type: 'sawtooth', slideTo: 1400 });
    burst(0.4, 'bandpass', 800, 0.3, { q: 1, sweepTo: 4000 });
  },

  /** Pip hops. */
  hop: () => tone(380, 0.12, 0.08, { type: 'triangle', slideTo: 760 }),

  /** Pip cheers on a PERFECT. */
  cheer: () => {
    tone(880, 0.08, 0.05, { type: 'triangle' });
    tone(1175, 0.12, 0.05, { type: 'triangle', delay: 0.07 });
  },

  /** A life earned: a bright rising arpeggio. */
  life: () => {
    [784, 988, 1175, 1568].forEach((f, i) =>
      tone(f, 0.25, 0.09, { type: 'triangle', delay: i * 0.07 })
    );
    tone(1568 * 1.5, 0.5, 0.05, { delay: 0.3 });
  },

  /** The chaser got Pip. */
  caught: () => {
    [523, 440, 349, 262].forEach((f, i) =>
      tone(f, 0.3, 0.12, { type: 'triangle', delay: i * 0.16 })
    );
  },

  click: () => tone(660, 0.05, 0.06, { type: 'triangle' }),
};
