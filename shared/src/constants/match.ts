/**
 * Playable world, in world units. The camera may show extra scenery beyond the left/right edges.
 * Phase 6 widened it from 1600 to 2400, Phase 7 (the 3D remake) to 3600, v1.3 to 5400.
 * Server and client must agree on it, so deploy both after changing it.
 *
 * v1.3: every map grew by half, all of it added BEHIND the spawns. The 3600-wide map as it was
 * (the "core") now sits in the middle, starting at x = `expand`, with 900 new units at each end.
 * Spawns stay exactly where they were on the core, so the fight starts the same distance apart.
 */
export const WORLD = { width: 5400, height: 900, margin: 400, expand: 900, coreWidth: 3600 } as const;

/** Turns a position on the old 3600-wide map into today's world x. */
export const coreX = (x: number): number => x + WORLD.expand;

export const MATCH = {
  maxHp: 100,
  maxFuel: 220,
  /** Units per second along the ground. */
  moveSpeed: 85,
  /** Steepest climbable slope as rise/run (about 55 degrees). */
  maxClimb: 1.45,
  /** Closest two tanks may get. */
  tankSpacing: 80,
  edgeMargin: 36,
  /** Visual depth of the ground's top surface. Pure presentation, used by the renderer. */
  groundBand: 30,
  windMax: 10,
  /** City Rooftops (v1.5): a tank that drops further than this when a roof gives way takes fall damage. */
  safeDrop: 90,
  /** When false, a blast hurts only its owner and enemies. Self damage always applies. */
  friendlyFire: true,
} as const;

/**
 * Tank geometry shared by the rules and the renderer, so a shell leaves the barrel the player sees.
 * Units are the tank art's own, before `scale`.
 */
export const TANK = {
  scale: 0.98,
  pivotX: 8,
  pivotY: -36,
  barrelLength: 40,
  /** Centre of the hit circle, above the walking plane. */
  hitCenterY: -14,
} as const;

/**
 * Match time limit (v1.4). When the clock hits zero every tank loses `drain` hit points per
 * second, all together, until one tank (or one team) is left. v1.5: the drain is continuous
 * (a smooth slide, not steps), and faster. `every` is only how often the HUD gets a drain tick
 * (sound, knock-out messages); the health itself goes down every frame.
 */
export const OVERTIME = {
  drain: 10,
  every: 1,
  /** The HUD warns at these many seconds left, and beeps every second from `countdown` down. */
  warnings: [60, 30],
  countdown: 10,
} as const;

export const AIM = {
  minAngle: 0,
  maxAngle: 180,
  minPower: 10,
  maxPower: 100,
  startAngle: 45,
  startPower: 60,
} as const;

/** The standard shell. Everything here is in world units and seconds. */
export const SHELL = {
  gravity: 520,
  /** Muzzle speed at 100 power. Raised with each wider map (880, then 1100) so full power still crosses the map. */
  maxSpeed: 1360,
  /** Sideways acceleration per point of wind. */
  windAccel: 5,
  /** Fixed physics step. Server, client preview and bot all use it. */
  step: 1 / 120,
  maxFlightTime: 15,
  /** A shell cannot hit its own tank for this long after leaving the barrel. */
  ownerGrace: 0.15,
  tankHitRadius: 28,
  /** Pause after the last blast so everyone sees the result. */
  settleTime: 1.3,
  /** How long a blast stays in snapshots, so late or dropped packets still show it. */
  blastKeep: 3,
} as const;

/** FFA players get one each; in team games blue is index 0 and red index 1. */
export const PLAYER_COLORS = [
  '#4c93cf', '#d0513f', '#8a9a4b', '#e8a02b', '#3fb0a6', '#d9d2bd', '#b5653a', '#7d8fa3',
] as const;

/**
 * How good the bot is. It solves every shot perfectly, then spoils it on purpose by these amounts.
 * Raise the errors (or the floor) for an easier bot, lower them for a harder one.
 */
export const BOT = {
  /** Biggest aiming error on the first shot at a new enemy: degrees of angle and points of power. */
  angleError: 8,
  powerError: 10,
  /** Each shot at the same enemy shrinks the error by this fraction of the first shot's... */
  zeroIn: 0.2,
  /** ...but never below this fraction, so it keeps missing now and then. */
  errorFloor: 0.5,
  /** Chance that a shot is a fumble with double the usual error. */
  fumbleChance: 0.15,
  /** How wrong it reads the wind, as a fraction of the real wind (0.3 = up to 30% off). */
  windMisread: 0.3,
} as const;

export interface BotTuning {
  angleError: number;
  powerError: number;
  zeroIn: number;
  errorFloor: number;
  fumbleChance: number;
  windMisread: number;
  /** Chance per turn that it fires a special instead of a standard shell (when it has one). */
  specialChance: number;
  /** Chance per turn that it drives somewhere new before aiming. */
  wanderChance: number;
}

/**
 * The lobby's "Bot skill" setting. Normal is the Phase 6 bot (the BOT numbers above).
 * Bigger errors make it easier. Hard still misses now and then, so it stays beatable.
 */
export const BOT_SKILLS: Record<'easy' | 'normal' | 'hard', BotTuning> = {
  easy: { angleError: 13, powerError: 16, zeroIn: 0.12, errorFloor: 0.75, fumbleChance: 0.25, windMisread: 0.6, specialChance: 0.3, wanderChance: 0.5 },
  normal: { ...BOT, specialChance: 0.5, wanderChance: 0.4 },
  hard: { angleError: 5.5, powerError: 6.5, zeroIn: 0.3, errorFloor: 0.28, fumbleChance: 0.06, windMisread: 0.12, specialChance: 0.6, wanderChance: 0.3 },
};
