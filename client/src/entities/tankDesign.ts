/**
 * A tank's look, as data. Tank classes (heavy, scout, artillery...) can be added later as new
 * entries here, and TankModel builds any of them. Sizes are in the tank art's own units (world
 * units before TANK.scale); +x is forward, +y is up, 0 is the ground under the middle of the tank.
 *
 * Two things are fixed by the game rules (shared/src/constants/match.ts, TANK), so the shell
 * leaves the barrel you see: the barrel pivot at (TANK.pivotX, -TANK.pivotY) and its length
 * TANK.barrelLength. Keep the turret around the pivot.
 */
export interface TankDesign {
  id: string;
  name: string;
  tracks: {
    length: number;
    height: number;
    /** Width of one track. */
    width: number;
    /** Distance from the middle of the tank to the middle of each track. */
    gap: number;
    wheels: number;
  };
  hull: {
    length: number;
    /** Bottom and top of the hull. */
    bottom: number;
    top: number;
    width: number;
    /** How far back the sloped front plate reaches. */
    nose: number;
  };
  turret: {
    shape: 'dome' | 'wedge' | 'box';
    length: number;
    height: number;
    width: number;
    /** Middle of the turret along the hull. */
    x: number;
  };
  barrel: { radius: number; brake: boolean; sleeve: boolean };
  extras: { antenna: boolean; cupola: boolean; skirts: boolean; exhaust: boolean; lights: boolean; stowage: boolean; emblem: boolean };
}

export const TANK_DESIGNS = {
  standard: {
    id: 'standard',
    name: 'Standard',
    tracks: { length: 78, height: 18, width: 11, gap: 16, wheels: 5 },
    hull: { length: 68, bottom: 8, top: 27, width: 30, nose: 13 },
    turret: { shape: 'dome', length: 36, height: 17, width: 28, x: 1 },
    barrel: { radius: 2.7, brake: true, sleeve: true },
    extras: { antenna: true, cupola: true, skirts: true, exhaust: true, lights: true, stowage: true, emblem: true },
  },
} satisfies Record<string, TankDesign>;

export type TankDesignId = keyof typeof TANK_DESIGNS;

export const DEFAULT_TANK: TankDesignId = 'standard';
