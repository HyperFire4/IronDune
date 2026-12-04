/**
 * Tank classes (Phase 11). Every number that makes one class play differently lives here, so
 * balancing a class is editing one row. Server, offline match, bot and renderer all read it.
 */
export type TankClassId = 'standard' | 'heavy' | 'scout' | 'artillery' | 'sniper' | 'rocket' | 'engineer';

/**
 * Things a tank can do besides drive and shoot. Each class has one or two.
 * - shield: until your next turn, damage you take is halved.
 * - dash: jump forward a long way in the direction you face, free of fuel.
 * - double: your next shot is followed by a bonus shot straight after it lands.
 * - laser: the aiming line shows the whole path of this turn's shot, wind and all.
 * - missile: this turn's shot is a guided missile you can steer once in flight.
 * - repair: patch your tank up.
 * - wall: pile up a dirt wall in front of you for cover.
 */
export type AbilityId = 'shield' | 'dash' | 'double' | 'laser' | 'missile' | 'repair' | 'wall';

export interface AbilitySpec {
  id: AbilityId;
  name: string;
  /** One line for the button and the class picker. */
  blurb: string;
  /** Armed abilities change the next shot this turn; the others happen at once. */
  arms: boolean;
}

export const ABILITIES: Record<AbilityId, AbilitySpec> = {
  shield: { id: 'shield', name: 'Shield', blurb: 'Halves damage you take until your next turn.', arms: false },
  dash: { id: 'dash', name: 'Dash', blurb: 'Boost forward a long way, free of fuel.', arms: false },
  double: { id: 'double', name: 'Double shot', blurb: 'Fire twice this turn.', arms: true },
  laser: { id: 'laser', name: 'Laser sight', blurb: 'See the exact path of this shot.', arms: true },
  missile: { id: 'missile', name: 'Guided missile', blurb: 'Tap the screen once in flight to steer it.', arms: true },
  repair: { id: 'repair', name: 'Repair', blurb: 'Fix up 30 health.', arms: false },
  wall: { id: 'wall', name: 'Dirt wall', blurb: 'Raise a wall of earth in front of you.', arms: false },
};

export interface TankClassSpec {
  id: TankClassId;
  name: string;
  /** Short role line for the picker. */
  role: string;
  blurb: string;
  /** Size of the tank compared with the standard one. Bigger is easier to hit. */
  size: number;
  hp: number;
  /** Fuel per turn, and driving speed, as multiples of MATCH.maxFuel and MATCH.moveSpeed. */
  fuel: number;
  speed: number;
  /** Multiplies muzzle speed (range). */
  range: number;
  /** Multiplies damage and blast size of everything this tank fires. */
  damage: number;
  blast: number;
  /** Abilities, with how many uses per match. */
  abilities: Partial<Record<AbilityId, number>>;
  /** Picker stat bars, 1 to 5. Presentation only. */
  stats: { armour: number; speed: number; range: number; punch: number };
}

export const TANK_CLASS_IDS: readonly TankClassId[] = ['heavy', 'scout', 'artillery', 'sniper', 'rocket', 'engineer'];

export const TANK_CLASSES: Record<TankClassId, TankClassSpec> = {
  /** Everyone drives this when the room turns tank classes off. Not in the picker. */
  standard: {
    id: 'standard', name: 'Standard', role: 'Classic', blurb: 'The classic tank. No abilities.',
    size: 1, hp: 100, fuel: 1, speed: 1, range: 1, damage: 1, blast: 1,
    abilities: {},
    stats: { armour: 3, speed: 3, range: 3, punch: 3 },
  },
  heavy: {
    id: 'heavy', name: 'Heavy', role: 'Tank', blurb: 'Huge and tough, but slow. Raise a shield to halve the damage you take.',
    size: 1.28, hp: 150, fuel: 0.75, speed: 0.7, range: 1, damage: 1.1, blast: 1.1,
    abilities: { shield: 2 },
    stats: { armour: 5, speed: 1, range: 3, punch: 4 },
  },
  scout: {
    id: 'scout', name: 'Scout', role: 'Runner', blurb: 'Small, quick and hard to hit, with double fuel. Dash away in a flash.',
    size: 0.78, hp: 75, fuel: 2, speed: 1.55, range: 1, damage: 0.9, blast: 1,
    abilities: { dash: 3 },
    stats: { armour: 1, speed: 5, range: 3, punch: 2 },
  },
  artillery: {
    id: 'artillery', name: 'Artillery', role: 'Long gun', blurb: 'Fragile, with the longest range. Once a match, fire two shells in a row.',
    size: 1.08, hp: 80, fuel: 0.8, speed: 0.85, range: 1.2, damage: 1.05, blast: 1.15,
    abilities: { double: 1 },
    stats: { armour: 2, speed: 2, range: 5, punch: 4 },
  },
  sniper: {
    id: 'sniper', name: 'Sniper', role: 'Marksman', blurb: 'Small blasts that hit very hard. A laser sight shows the exact path of a shot.',
    size: 0.94, hp: 90, fuel: 1, speed: 1, range: 1.08, damage: 1.35, blast: 0.62,
    abilities: { laser: 3 },
    stats: { armour: 2, speed: 3, range: 4, punch: 5 },
  },
  rocket: {
    id: 'rocket', name: 'Rocket', role: 'Missiles', blurb: 'Fires guided missiles. Tap once mid-flight and the missile turns toward that spot.',
    size: 1, hp: 95, fuel: 1, speed: 1, range: 1, damage: 1, blast: 1,
    abilities: { missile: 3 },
    stats: { armour: 3, speed: 3, range: 3, punch: 3 },
  },
  engineer: {
    id: 'engineer', name: 'Engineer', role: 'Builder', blurb: 'Steady all-rounder. Repairs itself and builds dirt walls for cover.',
    size: 1.04, hp: 105, fuel: 1, speed: 0.95, range: 1, damage: 1, blast: 1,
    abilities: { repair: 2, wall: 2 },
    stats: { armour: 3, speed: 3, range: 3, punch: 3 },
  },
};

export const DEFAULT_CLASS: TankClassId = 'rocket';

export const isTankClass = (v: unknown): v is TankClassId =>
  typeof v === 'string' && (TANK_CLASS_IDS as readonly string[]).includes(v);

export const isAbility = (v: unknown): v is AbilityId => typeof v === 'string' && v in ABILITIES;

/** Ability tuning. */
export const ABILITY = {
  /** Shield: fraction of damage that still gets through. */
  shieldTakes: 0.5,
  /** Dash distance in world units. */
  dashDistance: 300,
  repairHp: 30,
  /** Wall: how far in front, how wide (radius) and how tall (a mound, so negative depth). */
  wallAhead: 95,
  wallRadius: 46,
  wallHeight: 80,
  /** Bonus shot after Double: seconds to aim it. */
  bonusSeconds: 15,
  /** Guided missile: speed after the turn (units/s), and seconds of flight before it can be steered. */
  missileSpeed: 900,
  steerAfter: 0.25,
} as const;

/** The class of a tank or player, falling back to the default for old data. */
export const classOf = (t: { cls?: TankClassId } | undefined): TankClassSpec => TANK_CLASSES[t?.cls ?? 'standard'] ?? TANK_CLASSES.standard;
