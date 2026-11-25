// Tiny synthesized sound effects (no audio files). The AudioContext starts on
// the first user gesture that calls `unlockAudio`.

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let muted = false;

export const setMuted = (m: boolean) => {
  muted = m;
};
export const isMuted = () => muted;

export const unlockAudio = () => {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
  } catch {
    ctx = null;
  }
};

const ready = () => (!muted && ctx && noise ? { ctx, noise } : null);

/** A filtered noise burst. */
const burst = (
  dur: number,
  type: BiquadFilterType,
  freq: number,
  gain: number,
  q = 1
) => {
  const a = ready();
  if (!a) return;
  const t = a.ctx.currentTime;
  const src = a.ctx.createBufferSource();
  src.buffer = a.noise;
  const f = a.ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(a.ctx.destination);
  src.start(t, Math.random() * 0.5, dur);
};

/** A short pitched blip. */
const tone = (
  freq: number,
  dur: number,
  gain: number,
  type: OscillatorType = 'sine',
  slideTo?: number
) => {
  const a = ready();
  if (!a) return;
  const t = a.ctx.currentTime;
  const o = a.ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(a.ctx.destination);
  o.start(t);
  o.stop(t + dur);
};

/** `combo` (0..1) raises the pitch as a chain grows. */
export const sfx = {
  click: () => tone(660, 0.06, 0.08, 'triangle'),
  select: () => tone(520, 0.1, 0.1, 'triangle', 780),
  spark: () => {
    burst(0.25, 'highpass', 3000, 0.25);
    tone(900, 0.2, 0.08, 'sawtooth', 1800);
  },
  topple: (combo: number) => {
    burst(0.05, 'bandpass', 1800 + combo * 1600, 0.5, 4);
    tone(300 + combo * 500, 0.06, 0.06, 'square');
  },
  explode: (combo: number) => {
    burst(0.5, 'lowpass', 500 + combo * 300, 0.9);
    tone(120, 0.35, 0.35, 'sine', 40);
  },
  burn: () => burst(0.18, 'highpass', 2500, 0.15),
  glass: (combo: number) => {
    burst(0.12, 'highpass', 5000, 0.3);
    tone(1800 + combo * 900, 0.25, 0.06);
    tone(2600 + combo * 900, 0.18, 0.04);
  },
  roll: () => burst(0.35, 'lowpass', 220, 0.35),
  thud: () => tone(140, 0.12, 0.25, 'sine', 70),
  tick: (combo: number) => tone(500 + combo * 900, 0.05, 0.03, 'triangle'),
  fanfare: () => {
    [523, 659, 784, 1047].forEach((f, i) =>
      setTimeout(() => tone(f, 0.22, 0.09, 'triangle'), i * 90)
    );
  },
};
