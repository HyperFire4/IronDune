/**
 * A tank's look, as data. Tank classes (heavy, gravity, artillery...) can be added later as new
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
  /** Class-specific add-ons (see tankKits.ts): armour slabs, a missile pod, a dozer blade... */
  kit?: TankKit;
}

export type TankKit = 'heavy' | 'gravity' | 'artillery' | 'sniper' | 'rocket' | 'engineer' | 'flamer' | 'driller';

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
  // ---- Phase 11 tank classes. Each is also scaled by its class size (shared TANK_CLASSES).
  heavy: {
    id: 'heavy',
    name: 'Heavy',
    tracks: { length: 86, height: 22, width: 13, gap: 18, wheels: 6 },
    hull: { length: 78, bottom: 9, top: 30, width: 38, nose: 17 },
    turret: { shape: 'box', length: 44, height: 18, width: 34, x: 0 },
    barrel: { radius: 3.6, brake: true, sleeve: true },
    extras: { antenna: true, cupola: true, skirts: true, exhaust: true, lights: true, stowage: false, emblem: false },
    kit: 'heavy',
  },
  // v1.8: replaces the Scout. Broad and squat, a short fat gun ringed with coils.
  gravity: {
    id: 'gravity',
    name: 'Gravity',
    tracks: { length: 80, height: 19, width: 12, gap: 17, wheels: 5 },
    hull: { length: 72, bottom: 8, top: 27, width: 34, nose: 12 },
    turret: { shape: 'dome', length: 38, height: 18, width: 30, x: 1 },
    barrel: { radius: 3.4, brake: false, sleeve: false },
    extras: { antenna: true, cupola: false, skirts: true, exhaust: true, lights: true, stowage: false, emblem: false },
    kit: 'gravity',
  },
  artillery: {
    id: 'artillery',
    name: 'Artillery',
    tracks: { length: 84, height: 17, width: 11, gap: 16, wheels: 6 },
    hull: { length: 76, bottom: 8, top: 25, width: 32, nose: 10 },
    turret: { shape: 'box', length: 42, height: 20, width: 30, x: -2 },
    barrel: { radius: 3.2, brake: true, sleeve: true },
    extras: { antenna: false, cupola: false, skirts: true, exhaust: true, lights: false, stowage: true, emblem: false },
    kit: 'artillery',
  },
  sniper: {
    id: 'sniper',
    name: 'Sniper',
    tracks: { length: 74, height: 16, width: 10, gap: 15, wheels: 5 },
    hull: { length: 66, bottom: 8, top: 24, width: 28, nose: 16 },
    turret: { shape: 'wedge', length: 36, height: 16, width: 24, x: 0 },
    barrel: { radius: 2, brake: true, sleeve: false },
    extras: { antenna: false, cupola: false, skirts: true, exhaust: false, lights: false, stowage: true, emblem: false },
    kit: 'sniper',
  },
  rocket: {
    id: 'rocket',
    name: 'Rocket',
    tracks: { length: 76, height: 18, width: 11, gap: 16, wheels: 5 },
    hull: { length: 68, bottom: 8, top: 27, width: 30, nose: 13 },
    turret: { shape: 'dome', length: 34, height: 16, width: 28, x: 2 },
    barrel: { radius: 2.8, brake: false, sleeve: true },
    extras: { antenna: true, cupola: false, skirts: true, exhaust: true, lights: true, stowage: false, emblem: true },
    kit: 'rocket',
  },
  engineer: {
    id: 'engineer',
    name: 'Engineer',
    tracks: { length: 78, height: 18, width: 11, gap: 16, wheels: 5 },
    hull: { length: 70, bottom: 8, top: 27, width: 30, nose: 12 },
    turret: { shape: 'box', length: 32, height: 16, width: 26, x: 3 },
    barrel: { radius: 2.6, brake: false, sleeve: true },
    extras: { antenna: true, cupola: true, skirts: false, exhaust: true, lights: true, stowage: true, emblem: false },
    kit: 'engineer',
  },
  // ---- v1.5
  flamer: {
    id: 'flamer',
    name: 'Flamer',
    tracks: { length: 78, height: 19, width: 12, gap: 16, wheels: 5 },
    hull: { length: 70, bottom: 8, top: 26, width: 32, nose: 15 },
    turret: { shape: 'dome', length: 32, height: 15, width: 28, x: 3 },
    barrel: { radius: 3.4, brake: false, sleeve: false },
    extras: { antenna: false, cupola: false, skirts: true, exhaust: true, lights: true, stowage: false, emblem: true },
    kit: 'flamer',
  },
  driller: {
    id: 'driller',
    name: 'Driller',
    tracks: { length: 80, height: 20, width: 12, gap: 17, wheels: 6 },
    hull: { length: 72, bottom: 8, top: 26, width: 32, nose: 8 },
    turret: { shape: 'box', length: 34, height: 17, width: 28, x: 0 },
    barrel: { radius: 3, brake: true, sleeve: false },
    extras: { antenna: true, cupola: false, skirts: false, exhaust: true, lights: true, stowage: true, emblem: false },
    kit: 'driller',
  },
} satisfies Record<string, TankDesign>;

export type TankDesignId = keyof typeof TANK_DESIGNS;

export const DEFAULT_TANK: TankDesignId = 'standard';
