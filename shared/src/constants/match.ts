/** Playable world, in world units. The camera may show extra scenery beyond the left/right edges. */
export const WORLD = { width: 1600, height: 900, margin: 400 } as const;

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
  /** Muzzle speed at 100 power. */
  maxSpeed: 880,
  /** Sideways acceleration per point of wind. */
  windAccel: 5,
  /** Fixed physics step. Server, client preview and bot all use it. */
  step: 1 / 120,
  maxFlightTime: 15,
  /** A shell cannot hit its own tank for this long after leaving the barrel. */
  ownerGrace: 0.15,
  tankHitRadius: 28,
  /** Full damage inside this distance of a tank's centre. */
  coreRadius: 28,
  blastRadius: 76,
  maxDamage: 35,
  /** Pause after the last blast so everyone sees the result. */
  settleTime: 1.3,
  /** How long a blast stays in snapshots, so late or dropped packets still show it. */
  blastKeep: 3,
} as const;

/** FFA players get one each; in team games blue is index 0 and red index 1. */
export const PLAYER_COLORS = [
  '#4c93cf', '#d0513f', '#8a9a4b', '#e8a02b', '#3fb0a6', '#d9d2bd', '#b5653a', '#7d8fa3',
] as const;
