// Every tunable number in Outclimb, in one place.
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

  // --- The chaser (a different one each day) ---
  /** Where it starts, metres (the top of Pip's rock is 0). */
  chaserStart: -6,
  /** Rubber band: only when it's more than this far behind Pip, metres... */
  chaserCatchUpFrom: 8,
  /** ...it speeds up by this much per metre beyond that... */
  chaserCatchUp: 0.05,
  /** ...up to this multiplier at most. */
  chaserCatchUpMax: 1.3,
  /**
   * Chaser speed by UTC weekday, Sunday first: Mon/Tue easy, Wed–Fri medium,
   * Sat hard, Sun hardest. Multiplies every chaser's climb rate.
   */
  weekSpeed: [1.8, 1.0, 1.0, 1.3, 1.3, 1.3, 1.6],
  /** Speed for practice runs. */
  practiceSpeed: 1.3,

  // --- Buildings ---
  /** Blocks per building in an official run (a run is these buildings). */
  buildingSizes: [8, 8, 9],
  /** Rooftop transition between buildings: no drops, the alien paused, ms. */
  transitionMs: 3000,
  /** Each later building's alien climbs this much faster (0.1 = +10%). */
  buildingEscalation: 0.1,

  // --- PERFECT fights back ---
  /** A PERFECT stuns the alien for this long, ms. */
  perfectStunMs: 1000,
  /** ...and knocks it down this far, metres... */
  perfectKnock: 1.5,
  /** ...plus this much per combo step after the first... */
  perfectKnockPerCombo: 0.25,
  /** ...up to this much in one go. */
  perfectKnockMax: 3,
  /** Every this many combo steps, a grapple burst... */
  grappleEvery: 5,
  /** ...knocks the alien back this much more, metres. */
  grappleBurstM: 3,

  /** How far it jumps closer for every block you lose (miss or topple), metres. */
  chaserGainPerBlock: 1.0,
  /** How each chaser climbs. Rates are metres per second. */
  chasers: {
    /** Steady. */
    gloop: { rate: 0.3 },
    /** Holds still, then leaps a whole period's climb at once. */
    brute: { rate: 0.28, leapEveryMs: 2600, leapMs: 350 },
    /** Fast, and flutters up and down by `jitter` metres. */
    swarm: { rate: 0.34, jitter: 0.35, jitterPeriodMs: 1300 },
    /** Starts slow after each drop, speeds up by `extra` over `rampMs`. */
    stalker: { rate: 0.18, extra: 0.3, rampMs: 3000 },
  },
  // --- Bot players (balance tests and star targets) ---
  /** Seconds between a bot's taps, ms. */
  botCadenceMs: 2500,
  /** When a bot's first tap comes, ms. */
  botFirstDropMs: 1500,
  /** How far off-centre a bot's non-PERFECT drops land, metres. */
  botMissMin: 0.15,
  botMissMax: 0.55,
  /** How often a bot's off-centre drop leans against the tower's lean, 0..1. */
  botLeanFix: 0.7,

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

  /** How fast the drawn chaser catches up with where it really is, 1/s. */
  chaserEase: 9,

  // --- Urgency ---
  /** Urgency (heartbeat, red edge, HURRY!, tremble) starts this close, metres. */
  dangerRange: 3,
  /** Seconds between heartbeats when safe, and at full danger. */
  beatSlowS: 1.0,
  beatFastS: 0.32,
  /** Danger (0..1) at which HURRY! shows. */
  hurryAt: 0.7,
  /** Constant camera tremble at full danger, metres. */
  tremble: 0.05,
  /** Camera push-in at full danger (0.1 = 10% closer). */
  dangerZoom: 0.1,

  // --- Buildings and the rooftop cinematic ---
  /** Distance between neighbouring buildings' centres, metres. */
  buildingGap: 9,
  /** Width of a building's body (its roof is SIM.baseW), metres. */
  buildingWidth: 4.6,
  /** Pip's sprint to the roof edge, then the leap to the next roof, ms. */
  roofRunMs: 550,
  roofLeapMs: 850,
  /** The new alien's "THE SWARM" sting, after Pip lands, ms. */
  stingDelayMs: 250,

  // --- PERFECT: bolt and grapple ---
  /** A bolt's flight from Pip to the alien, ms. */
  boltMs: 420,
  /** Grapple burst: Pip zooms up this far (visual only)... */
  grappleRise: 3,
  /** ...over this long, then drops back, ms. */
  grappleUpMs: 300,
  grappleDownMs: 450,

  // --- Pip ---
  /** Hop from the ledge onto the new top piece, ms. */
  pipHopMs: 300,
  /** Pip panics when the chaser is this close below, metres. */
  pipPanicGap: 1.6,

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
