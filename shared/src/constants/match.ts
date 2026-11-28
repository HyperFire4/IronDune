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
} as const;

/** FFA players get one each; in team games blue is index 0 and red index 1. */
export const PLAYER_COLORS = [
  '#4c93cf', '#d0513f', '#8a9a4b', '#e8a02b', '#3fb0a6', '#d9d2bd', '#b5653a', '#7d8fa3',
] as const;
