// Every tunable number in Highwater, in one place.
//
// SIM values change scores: the server re-runs the sim with them, so once
// official runs are stored, changing one changes how old runs would replay.
// FEEL values are visual/audio only and safe to tweak any time.

export const SIM = {
  // --- Crane swing ---
  /** Half-width of the hook's swing, metres. */
  swingAmp: 2.6,
  /** One full left-right-left swing at the start, ms. */
  swingPeriodMs: 2600,
  /** The swing gets this much faster per piece dropped (0.02 = 2%). */
  swingSpeedupPerPiece: 0.02,
  /** It never gets faster than this, ms per full swing. */
  minSwingPeriodMs: 1300,

  // --- Drops ---
  /** Shortest time between two drops (the next piece has to arrive), ms. */
  dropGapMs: 700,
  /** Landing within this fraction of the piece's width = PERFECT (snaps centred). */
  perfectThreshold: 0.05,

  // --- Pieces and base ---
  blockW: 2.0,
  blockH: 0.8,
  baseW: 3.2,

  // --- Score ---
  /** Bonus metres per PERFECT, multiplied by the combo count (paid if Pip survives). */
  comboBonusM: 0.1,
  /** The combo multiplier stops growing here. */
  comboBonusCap: 10,

  /** Pieces in an official run. */
  officialPieces: 25,

  // --- The flood (water, lava, goo or fog) ---
  /** Where it starts, metres (the top of Pip's rock is 0). */
  floodStart: -2.5,
  /** It can never be knocked back below this, metres. */
  floodFloor: -6,
  /** How fast it rises, metres per second, by threat. */
  riseRate: { water: 0.3, lava: 0.26, goo: 0.34, fog: 0.3 },
  /** Knockback per unit of mass that falls in, metres (a block weighs 1.6). */
  knockPerMass: 0.55,
  /** Extra metres for surviving all the pieces (combo bonus counts too). */
  survivalBonus: 5,
} as const;

export const FEEL = {
  // --- Crane and fall ---
  /** How far above the tower top the hook hangs, metres. */
  hookGap: 2.4,
  /** Length of the crane rope, metres (sets how much the piece tilts on the swing). */
  ropeLength: 4,
  /** Gravity for the falling piece's animation, m/s². */
  fallGravity: 34,

  // --- Landing ---
  /** Squash depth on landing (0.3 = 30% shorter at the bottom of the squash). */
  squash: 0.3,
  /** Squash-and-stretch duration, ms. */
  squashMs: 320,
  /** Dust particles per landing. */
  dustCount: 12,

  /** Bounciness of pieces hitting the ground (0 = dead, 1 = rubber). */
  groundBounce: 0.35,
  /** How long knocked-off pieces lie on the ground before clearing, s. */
  debrisLife: 4,

  // --- Camera ---
  /** Camera follow speed; higher = snappier (1/s). */
  cameraEase: 2.6,
  /** Camera shake per unit of impact, metres. */
  shakeStrength: 0.22,
  /** Extra shake on a topple, metres. */
  toppleShake: 0.5,
  /** How fast shake dies out (1/s). */
  shakeDecay: 7,
  /** Where the tower top sits: metres below the camera centre. */
  cameraAboveTop: 1.4,
  /** Width of the world the camera always shows, metres. */
  viewWidth: 7.8,

  // --- PERFECT and combos ---
  /** Pop text grows this much per combo step. */
  popGrowPerCombo: 0.14,
  /** Combo that triggers the slow-mo beat (and every one after). */
  slowMoCombo: 5,
  /** Time scale during slow-mo (0.3 = 30% speed). */
  slowMoScale: 0.3,
  /** Slow-mo length in real time, ms. */
  slowMoMs: 650,

  // --- Lean ---
  /** Tower sway at full lean, metres at the top. */
  swayAmp: 0.16,
  /** One sway cycle, ms. */
  swayPeriodMs: 1700,
  /** Lean (0..1, 1 = about to topple) where the warning starts. */
  leanWarn: 0.6,
  /** Seconds between creaks at full lean. */
  creakEvery: 0.9,

  // --- Sound ---
  /** Each combo step raises the PERFECT chime by this many semitones. */
  chimeStepSemitones: 2,
} as const;
