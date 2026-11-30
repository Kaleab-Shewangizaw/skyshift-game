import type { Chaser } from '../../shared/outclimb/daily';

// The ending: each alien gets Pip in its own way. Everything here is a pure
// function of the time since the catch (run seconds) and where Pip and the
// alien were at that moment, so Pip, the alien and the camera stay in sync.
//
// - Brute: grabs Pip, lifts Pip overhead, roars, and throws Pip away.
// - Gloop: stretches up over Pip and swallows Pip whole, then burps.
// - Swarm: surrounds Pip and carries Pip off into the sky.
// - Stalker: the lights go out; it wraps Pip up and drags Pip into the dark.

/** How long a catch scene lasts, run seconds. */
export const CATCH_S = 2.5;
/** When the grab lands (the flash, the shout, the stamp), run seconds. */
export const GRAB_S = 0.5;

/** The word stamped on screen when it grabs Pip. */
export const CATCH_WORD: Record<Chaser, string> = {
  gloop: 'GULP!',
  brute: 'THROWN!',
  swarm: 'CARRIED OFF!',
  stalker: 'TAKEN!',
};

/** Where things were at the catch, world metres. */
export type CatchAnchor = {
  pipX: number;
  pipFeet: number;
  pipZ: number;
  alienX: number;
  alienY: number;
};

export type PipCatch = {
  x: number;
  feet: number;
  z: number;
  /** Spin, radians. */
  rot: number;
  scale: number;
  visible: boolean;
};

/** The alien's root (its feet), stretch and tilt. */
export type AlienCatch = {
  x: number;
  y: number;
  sx: number;
  sy: number;
  rot: number;
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** 0..1 progress of t through [a, b]. */
export const seg = (t: number, a: number, b: number) =>
  clamp01((t - a) / (b - a));
const smooth = (k: number) => k * k * (3 - 2 * k);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** Where the Brute stands to grab Pip, relative to Pip. */
const BRUTE_AT = { dx: 0.55, dy: -0.75 };

export const alienCatch = (
  kind: Chaser,
  t: number,
  a: CatchAnchor
): AlienCatch => {
  const come = smooth(seg(t, 0, 0.4));
  switch (kind) {
    case 'brute': {
      const roar = seg(t, 0.7, 1.3);
      const throwK = seg(t, 1.55, 1.85);
      return {
        x: lerp(a.alienX, a.pipX + BRUTE_AT.dx, come),
        y: lerp(a.alienY, a.pipFeet + BRUTE_AT.dy, come),
        sx: 1 - Math.sin(roar * Math.PI) * 0.06,
        sy: 1 + Math.sin(roar * Math.PI) * 0.12,
        // Leans back for the wind-up, then forward with the throw.
        rot:
          -0.25 * Math.sin(seg(t, 1.25, 1.55) * Math.PI) +
          0.3 * Math.sin(throwK * Math.PI),
      };
    }
    case 'gloop': {
      // Rises, then stretches tall over Pip, then gulps and wobbles.
      const over = smooth(seg(t, 0.4, 0.95));
      const gulp = seg(t, 0.95, 1.6);
      const wobble = Math.sin(gulp * Math.PI * 3) * (1 - gulp) * 0.25;
      return {
        x: lerp(a.alienX, a.pipX + 0.15, come),
        y:
          lerp(a.alienY, a.pipFeet - 1.0, come) +
          over * 0.45 -
          seg(t, 0.95, 1.2) * 0.45,
        sx: 1 + over * 0.35 - wobble,
        sy: 1 + over * 0.6 - seg(t, 0.95, 1.15) * 0.6 + wobble,
        rot: 0,
      };
    }
    case 'swarm': {
      // The cloud gathers over Pip, then flies off with Pip.
      const p = pipCatch(kind, t, a);
      return {
        x: lerp(a.alienX, p.x, come),
        y: lerp(a.alienY, p.feet + 0.35, come),
        sx: 1,
        sy: 1,
        rot: 0,
      };
    }
    case 'stalker': {
      const drag = seg(t, 1.05, 1.85);
      return {
        x: lerp(a.alienX, a.pipX + 0.4, come),
        y: lerp(a.alienY, a.pipFeet - 0.75, come) - 6 * drag * drag,
        sx: 1 - Math.sin(seg(t, 0.3, 0.7) * Math.PI) * 0.1,
        sy: 1 + Math.sin(seg(t, 0.3, 0.7) * Math.PI) * 0.15,
        rot: 0,
      };
    }
  }
};

export const pipCatch = (kind: Chaser, t: number, a: CatchAnchor): PipCatch => {
  const base: PipCatch = {
    x: a.pipX,
    feet: a.pipFeet,
    z: a.pipZ,
    rot: 0,
    scale: 1,
    visible: true,
  };
  switch (kind) {
    case 'brute': {
      // Pulled into the fist, lifted overhead, wound up, thrown.
      const hand = {
        x: a.pipX + BRUTE_AT.dx - 0.55,
        y: a.pipFeet + BRUTE_AT.dy + 1.0,
      };
      const grab = smooth(seg(t, 0.3, 0.55));
      const lift = smooth(seg(t, 0.6, 1.1));
      const wind = Math.sin(seg(t, 1.25, 1.55) * Math.PI);
      const fly = seg(t, 1.6, 2.5);
      const overhead = { x: hand.x + 0.45, y: hand.y + 1.2 };
      return {
        ...base,
        x:
          lerp(lerp(a.pipX, hand.x, grab), overhead.x, lift) +
          wind * 0.35 -
          fly * 5,
        feet:
          lerp(lerp(a.pipFeet, hand.y, grab), overhead.y, lift) +
          fly * 3.2 -
          fly * fly * 7,
        z: lerp(a.pipZ, 0.9, grab),
        rot: fly * 14,
      };
    }
    case 'gloop': {
      // Slides into the open mouth and shrinks away.
      const slide = smooth(seg(t, 0.45, 1.0));
      return {
        ...base,
        x: lerp(a.pipX, a.pipX + 0.15, slide),
        feet: lerp(a.pipFeet, a.pipFeet - 0.2, slide),
        z: lerp(a.pipZ, 0.9, slide),
        scale: 1 - slide,
        visible: t < 1.0,
        rot: slide * 1.5,
      };
    }
    case 'swarm': {
      // Lifted, then carried away up and off to the side, dangling.
      const lift = smooth(seg(t, 0.45, 0.85));
      const away = seg(t, 0.85, 2.5);
      return {
        ...base,
        x: a.pipX + away * away * 4.5,
        feet: a.pipFeet + lift * 0.6 + away * away * 6,
        z: lerp(a.pipZ, 0.9, lift),
        rot: Math.sin(t * 7) * 0.25 * lift,
      };
    }
    case 'stalker': {
      // Held still in its arms, then dragged down into the dark.
      const pull = smooth(seg(t, 0.3, 0.7));
      const drag = seg(t, 1.05, 1.85);
      return {
        ...base,
        x: lerp(a.pipX, a.pipX + 0.2, pull),
        feet: a.pipFeet - 6 * drag * drag,
        z: lerp(a.pipZ, 0.95, pull),
        visible: drag < 1,
      };
    }
  }
};

/** How dark the screen goes (the Stalker's lights-out), 0..1. */
export const catchDark = (kind: Chaser, t: number): number =>
  kind === 'stalker'
    ? smooth(seg(t, 0.55, 0.95)) * 0.88 * (1 - seg(t, 2.25, 2.5) * 0.3)
    : 0;
