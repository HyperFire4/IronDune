import type { AmmoId } from './ammo';

/**
 * Tank classes (Phase 11). Every number that makes one class play differently lives here, so
 * balancing a class is editing one row. Server, offline match, bot and renderer all read it.
 */
export type TankClassId = 'standard' | 'heavy' | 'gravity' | 'artillery' | 'sniper' | 'rocket' | 'engineer' | 'flamer' | 'driller';

/**
 * Things a tank can do besides drive and shoot. Each class has one or two.
 * - shield: until your next turn, damage you take is halved.
 * - dash: jump forward a long way in the direction you face, free of fuel.
 * - double: your next shot is followed by a bonus shot straight after it lands.
 * - laser: the aiming line shows the whole path of this turn's shot, wind and all.
 * - missile: this turn's shot is a guided missile you can steer once in flight.
 * - repair: patch your tank up.
 * - wall: pile up a dirt wall in front of you for cover.
 * - mine: drop a hidden mine where you stand. It blows up when an enemy drives onto it.
 * - inferno (v1.5, Flamer): this turn's shot leaves a much bigger fire that burns for longer.
 * - quake (v1.5, Driller): this turn's shell tunnels twice as far and blows a much bigger hole.
 * - magnet (v1.8, Gravity): this turn's shell pulls tanks in toward the blast instead of shoving them away.
 * (dash and mine belonged to the Scout, which v1.8 retired. The engine still supports them.)
 */
export type AbilityId = 'shield' | 'dash' | 'double' | 'laser' | 'missile' | 'repair' | 'wall' | 'mine' | 'inferno' | 'quake' | 'magnet';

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
  mine: { id: 'mine', name: 'Mine', blurb: 'Drop a mine here. It blows up when an enemy drives onto it.', arms: false },
  inferno: { id: 'inferno', name: 'Inferno', blurb: 'This shot starts a huge fire that burns for longer.', arms: true },
  quake: { id: 'quake', name: 'Quake shell', blurb: 'This shell tunnels twice as far and blows a huge hole.', arms: true },
  magnet: { id: 'magnet', name: 'Magnet shot', blurb: 'This shell pulls tanks in toward the blast from far around.', arms: true },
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
  /** Extra shells only this class carries, on top of the normal stock. */
  stock?: Partial<Record<AmmoId, number>>;
  /**
   * Hit and run: after this tank's shot lands it gets a few seconds to drive away
   * with the fuel it has left, before the turn passes on.
   */
  hitAndRun?: boolean;
  /** v1.5 Flamer: where its shells land, the ground catches fire for a few turns. */
  ignites?: boolean;
  /** v1.5 Driller: its shells burrow into the ground and blow up underneath the target. */
  drills?: boolean;
  /** v1.8 Gravity: its blasts shove tanks hard, on every map (see GRAVITY). */
  shoves?: boolean;
  /** Picker stat bars, 1 to 5. Presentation only. */
  stats: { armour: number; speed: number; range: number; punch: number };
}

export const TANK_CLASS_IDS: readonly TankClassId[] = ['heavy', 'gravity', 'artillery', 'sniper', 'rocket', 'engineer', 'flamer', 'driller'];

export const TANK_CLASSES: Record<TankClassId, TankClassSpec> = {
  /** Everyone drives this when the room turns tank classes off. Not in the picker. */
  standard: {
    id: 'standard', name: 'Standard', role: 'Classic', blurb: 'The classic tank. No abilities.',
    size: 1, hp: 100, fuel: 1, speed: 1, range: 1, damage: 1, blast: 1,
    abilities: {},
    stats: { armour: 3, speed: 3, range: 3, punch: 3 },
  },
  heavy: {
    id: 'heavy', name: 'Heavy', role: 'Tank', blurb: 'Big, tough and slow. Once a match, raise a shield that halves the damage you take.',
    size: 1.28, hp: 135, fuel: 0.75, speed: 0.7, range: 1, damage: 1, blast: 1.05,
    abilities: { shield: 1 },
    stats: { armour: 5, speed: 1, range: 3, punch: 3 },
  },
  // v1.8: replaces the Scout.
  gravity: {
    id: 'gravity', name: 'Gravity', role: 'Push and pull',
    blurb: 'Every blast shoves tanks hard: knock enemies off roofs, islands and ledges, into lava or the sea. Magnet shots pull them in instead.',
    size: 1.06, hp: 100, fuel: 1, speed: 0.9, range: 1, damage: 0.9, blast: 1.1,
    abilities: { magnet: 2 },
    shoves: true,
    stats: { armour: 3, speed: 2, range: 3, punch: 3 },
  },
  artillery: {
    id: 'artillery', name: 'Artillery', role: 'Big guns', blurb: 'Longest range, plus its own shells: Barrage rains five shells and Bunker Buster digs huge holes. Fires two shots in a row twice a match.',
    size: 1.08, hp: 90, fuel: 0.8, speed: 0.85, range: 1.2, damage: 1.05, blast: 1.15,
    abilities: { double: 2 },
    stock: { barrage: 2, buster: 2 },
    stats: { armour: 2, speed: 2, range: 5, punch: 5 },
  },
  sniper: {
    id: 'sniper', name: 'Sniper', role: 'Marksman', blurb: 'Small blasts that hit very hard. A laser sight shows the exact path of a shot.',
    size: 0.94, hp: 90, fuel: 1, speed: 1, range: 1.08, damage: 1.35, blast: 0.62,
    abilities: { laser: 3 },
    stats: { armour: 2, speed: 3, range: 4, punch: 5 },
  },
  rocket: {
    id: 'rocket', name: 'Rocket', role: 'Missiles', blurb: 'Fires guided missiles. Tap once mid-flight and the missile turns toward that spot.',
    size: 1, hp: 100, fuel: 1, speed: 1, range: 1, damage: 1, blast: 1,
    abilities: { missile: 2 },
    stats: { armour: 3, speed: 3, range: 3, punch: 3 },
  },
  engineer: {
    id: 'engineer', name: 'Engineer', role: 'Builder', blurb: 'Steady all-rounder. Repairs itself and builds dirt walls for cover.',
    size: 1.04, hp: 100, fuel: 1, speed: 0.95, range: 1, damage: 1, blast: 1,
    abilities: { repair: 2, wall: 2 },
    stats: { armour: 3, speed: 3, range: 3, punch: 3 },
  },
  // ------------------------------------------------------------ v1.5
  flamer: {
    id: 'flamer', name: 'Flamer', role: 'Short range',
    blurb: 'Short range, so it has to get close. Every shell sets the ground on fire for a few turns: anyone who starts a turn in the flames gets burned. Fire melts ice too.',
    size: 1.06, hp: 110, fuel: 1.5, speed: 1.15, range: 0.85, damage: 1, blast: 1.05,
    abilities: { inferno: 2 },
    ignites: true,
    stats: { armour: 3, speed: 4, range: 1, punch: 4 },
  },
  driller: {
    id: 'driller', name: 'Driller', role: 'Bunker buster',
    blurb: 'Its shells burrow into the ground, tunnel under walls and hills, and blow up right underneath the enemy. Land a shot short and it digs the rest of the way.',
    size: 1.02, hp: 100, fuel: 1, speed: 0.95, range: 1, damage: 0.95, blast: 1,
    abilities: { quake: 2 },
    drills: true,
    stats: { armour: 3, speed: 2, range: 3, punch: 4 },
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
  /** Mine: an enemy tank centre this close sets it off. A tank can hold this many mines on the map at once. */
  mineTrigger: 30,
  /** Hit and run: seconds to drive away after the shot lands, and the least fuel worth bothering with. */
  retreatSeconds: 6,
  retreatMinFuel: 5,
} as const;

/**
 * v1.5 Flamer fire. A patch of burning ground `radius` wide either side of where a shell landed,
 * lasting `turns` turns (everyone's turns, counted together). A tank that starts its turn in it
 * loses `burn` health. The Flamer and its teammates do not burn in their own fire.
 */
export const FIRE = {
  radius: 70,
  turns: 4,
  burn: 9,
  /** Inferno: bigger, longer and hotter. */
  infernoRadius: 140,
  infernoTurns: 6,
  infernoBurn: 13,
  /** Most patches burning at once (the oldest goes out first). */
  maxPatches: 12,
  /** Ice under the fire loses this many hit points every turn (Arctic Base). */
  melt: 15,
} as const;

/**
 * v1.5 Driller. A shell that hits the ground keeps going underground, `depth` below the surface,
 * at `speed` units/s, for up to `distance` units. It blows up as soon as it is under an enemy
 * tank, or when it runs out of distance. Quake doubles the distance and boosts the blast.
 */
export const DRILL = {
  distance: 300,
  speed: 620,
  depth: 16,
  quakeDistance: 600,
  quakeBlast: 1.4,
  quakeDamage: 1.15,
  /** v1.8: damage of a shell that blows up underground, as a fraction (direct hits above ground are unchanged). */
  undergroundDamage: 0.75,
} as const;

/**
 * v1.8 Gravity. Its blasts shove every tank within `reach` x the blast radius (not its teammates),
 * up to `push` units for a tank right at the centre, less further out. On top of any map knockback.
 * A Magnet shot pulls instead, from `magnetReach` x the blast radius, up to `pull` units (never
 * past the centre).
 */
export const GRAVITY = {
  reach: 1.6,
  push: 130,
  magnetReach: 3,
  pull: 170,
} as const;

/** The class of a tank or player, falling back to the default for old data. */
export const classOf = (t: { cls?: TankClassId } | undefined): TankClassSpec => TANK_CLASSES[t?.cls ?? 'standard'] ?? TANK_CLASSES.standard;
