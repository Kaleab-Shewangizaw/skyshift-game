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
  /** Per piece dropped, the swing's distance to its fastest shrinks to this. */
  swingSpeedup: 0.96,
  /** It closes in on this, ms per full swing (never quite reaches it). */
  minSwingPeriodMs: 1000,

  // --- Drops ---
  /** Shortest time between two drops (the next piece has to arrive), ms. */
  dropGapMs: 700,
  /** Landing within this fraction of the piece's width = PERFECT (snaps centred). */
  perfectThreshold: 0.05,

  /**
   * Only the top this-many pieces can topple: a piece with this many on top
   * of it has settled into solid ground, so an old lean is forgiven after a
   * few drops.
   */
  settleWindow: 3,

  // --- Pieces and base ---
  blockW: 2.0,
  blockH: 0.8,
  baseW: 3.2,

  // --- Score ---
  /** Bonus metres per PERFECT, multiplied by the combo count. */
  comboBonusM: 0.1,
  /** The combo multiplier stops growing here. */
  comboBonusCap: 10,

  /** Most drops a run can have (a sanity cap for submitted runs). */
  maxPieces: 2000,

  // --- The rush: it only gets faster ---
  /** Every this many blocks dropped, the alien speeds up a level... */
  rushLevelBlocks: 5,
  /** ...by this much per level (0.15 = +15% of its base speed)... */
  rushPerLevel: 0.2,
  /** ...up to this many levels. */
  rushMaxLevel: 40,

  // --- The chaser: always right there, like a chase in a runner game ---
  /** Where it starts, metres (the top of Pip's rock is 0). */
  chaserStart: -4,
  /** It's never further below Pip than this, metres (Pip drags it along). */
  leashGap: 4,
  /** A bump puts it this close below Pip, metres... */
  closeGap: 1.5,
  /** ...and a bump while it's closer than this catches Pip, metres. */
  hotGap: 2.2,
  /**
   * Chaser speed by UTC weekday, Sunday first: Mon/Tue easy, Wed–Fri medium,
   * Sat hard, Sun hardest. Multiplies every chaser's climb rate.
   */
  weekSpeed: [1.3, 0.8, 0.8, 1.0, 1.0, 1.0, 1.15],
  /** Speed for practice runs. */
  practiceSpeed: 1.0,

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

  // --- Lives ---
  /** This many PERFECTs in a row earn a life (and every this-many more). */
  lifeEvery: 5,
  /** Most lives Pip can hold at once. */
  maxLives: 3,
  /** When a life saves Pip, the alien is kicked down this far below Pip... */
  rescueGap: 4,
  /** ...and stunned for this long, ms. */
  rescueStunMs: 1500,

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
  botCadenceMs: 1400,
  /** When a bot's first tap comes, ms. */
  botFirstDropMs: 1500,
  /** How far off-centre a bot's non-PERFECT drops land, metres. */
  botMissMin: 0.15,
  botMissMax: 0.8,
  /** A bot's aim worsens as the swing speeds up: accuracy × (period / start)^this. */
  botFade: 0.35,
  /** How often a bot's off-centre drop leans against the tower's lean, 0..1. */
  botLeanFix: 0.7,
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
  /** Urgency (heartbeat, red edge, HURRY!, tremble) starts this close, metres
   *  (about SIM.hotGap: inside it, one more bump is the end). */
  dangerRange: 2.4,
  /** Seconds between heartbeats when safe, and at full danger. */
  beatSlowS: 1.0,
  beatFastS: 0.32,
  /** Danger (0..1) at which HURRY! shows. */
  hurryAt: 0.7,
  /** Constant camera tremble at full danger, metres. */
  tremble: 0.05,
  /** Camera push-in at full danger (0.1 = 10% closer). */
  dangerZoom: 0.1,

  // --- The building ---
  /** Width of the building's body (its roof is SIM.baseW), metres. */
  buildingWidth: 4.6,

  // --- PERFECT: bolt and grapple ---
  /** A bolt's flight from Pip to the alien, ms. */
  boltMs: 420,
  /** Grapple burst: Pip zooms up this far (visual only)... */
  grappleRise: 3,
  /** ...over this long, then drops back, ms. */
  grappleUpMs: 300,
  grappleDownMs: 450,

  // --- Pip ---
  /** Pip hops off the top and onto the side when a piece is dropped, ms. */
  pipDuckMs: 170,
  /** Pip's climb up the side of a new piece, ms. */
  pipClimbMs: 260,
  /** Pip pulls up over the edge and stands, ms. */
  pipMantleMs: 340,
  /** Pip panics when the chaser is this close below, metres. */
  pipPanicGap: 1.6,

  // --- Camera ---
  /** How fast the crane slides over to a new top piece (1/s). */
  craneFollow: 8,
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
