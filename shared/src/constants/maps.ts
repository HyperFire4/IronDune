import type { MapId } from '../types';

/**
 * How a map changes the rules. The classic maps use the defaults; the fun maps (Phase 9) bend them.
 * Server, offline match, bot and aiming preview all read this, so a shot plays the same everywhere.
 */
export interface MapRules {
  /** Multiplies SHELL.gravity. Below 1 means long, floaty arcs. */
  gravity: number;
  /** Multiplies the wind range. 0 = never any wind (no air on the moon). */
  wind: number;
  /** How far (world units) a full-strength standard hit shoves a tank. 0 = no shove. */
  knockback: number;
  /** Lava that floods low ground, rises after each eruption, and burns tanks standing in it. */
  lava: LavaRules | null;
  /** Thunderstorm: lightning strikes every few turns (Phase 11). */
  storm?: StormRules;
  /** v1.5 City Rooftops: a tank that drops a long way when the roof under it caves in gets hurt. */
  fallDamage?: boolean;
  /**
   * v2.0 Candy Land: soft ground. Craters are this much wider, and deeper still (see SOFT_DEPTH).
   * Missing means ordinary ground.
   */
  softGround?: number;
  /** v2.0 Colosseum: damage to a tank a toppling pillar lands on. */
  crush?: number;
}

/** v2.0 Candy Land: soft ground digs this much deeper than it digs wider. */
export const SOFT_DEPTH = 1.35;

export interface StormRules {
  /** A storm strikes every this many turns. */
  every: number;
  /** Bolts per strike. Most land near tanks. */
  bolts: number;
}

export interface LavaRules {
  /** Lava surface at the start (world y, down is bigger). Ground lower than this is under lava. */
  startY: number;
  /** How much it rises with each eruption, and the highest it can get. */
  rise: number;
  topY: number;
  /** An eruption happens every this many turns. */
  every: number;
  /** Lava bombs thrown per eruption. */
  bombs: number;
  /** Damage to a tank that starts its turn in lava. */
  burn: number;
  /**
   * 'erupt' (Volcano, the default): rises after each eruption.
   * 'rise' (v2.0 Lava Lake): no eruptions; it rises by `rise` at the end of every round (once
   * every tank still alive has had a turn), eating the lowest ground first.
   */
  mode?: 'erupt' | 'rise';
}

const CLASSIC: MapRules = { gravity: 1, wind: 1, knockback: 0, lava: null };

export const MAP_IDS: readonly MapId[] = ['desert', 'snowfield', 'canyon', 'islands', 'moon', 'junkyard', 'volcano', 'cove', 'graveyard', 'temple', 'storm', 'arctic', 'rooftops', 'candy', 'colosseum', 'lavalake'];

export interface MapInfo {
  name: string;
  blurb: string;
  /** Fun maps get a badge in the map picker and a tip at the start of a match. */
  fun: boolean;
  /** One line shown when the match starts. */
  tip?: string;
  rules: MapRules;
}

export const MAPS: Record<MapId, MapInfo> = {
  desert: { name: 'Scorched Dunes', blurb: 'Long rolling dunes. Easy to read, hard to hide in.', fun: false, rules: CLASSIC },
  snowfield: { name: 'Frostline', blurb: 'Soft hills and a deep valley between the two sides.', fun: false, rules: CLASSIC },
  canyon: { name: 'Red Gorge', blurb: 'Stepped plateaus. High ground decides everything.', fun: false, rules: CLASSIC },
  islands: {
    name: 'Sky Islands',
    blurb: 'Floating islands and rope bridges. Blasts shove tanks. Fall off and you are out.',
    fun: true,
    tip: 'Blasts shove tanks and punch through the islands. Fall off and you are out!',
    rules: { ...CLASSIC, knockback: 90 },
  },
  moon: {
    name: 'Moon Base',
    blurb: 'Low gravity and no wind. Shells fly in long, floaty arcs.',
    fun: true,
    tip: 'Low gravity: shells fly much further. Use less power than you think.',
    rules: { ...CLASSIC, gravity: 0.42, wind: 0 },
  },
  junkyard: {
    name: 'Junkyard City',
    blurb: 'Ruined towers and a bridge over the river. Knock them down to open the way.',
    fun: true,
    tip: 'Towers block shots until they fall. Break the bridge to drop anyone on it!',
    rules: { ...CLASSIC, knockback: 30 },
  },
  volcano: {
    name: 'Volcano',
    blurb: 'Lava rises with every eruption, and lava bombs reshape the ground.',
    fun: true,
    tip: 'Every few turns the volcano erupts and the lava rises. Stay out of the lava!',
    rules: {
      ...CLASSIC,
      lava: { startY: 680, rise: 9, topY: 620, every: 4, bombs: 5, burn: 15 },
    },
  },
  cove: {
    name: 'Pirate Cove',
    blurb: 'Two beaches and a pirate ship moored in the bay. Blasts shove tanks into the sea.',
    fun: true,
    tip: 'Shove enemies into the sea! Sink the pirate ship and anyone on deck goes down with it.',
    rules: { ...CLASSIC, knockback: 55 },
  },
  graveyard: {
    name: 'Haunted Graveyard',
    blurb: 'Moonlit hills, tombstones and a crypt. Shells float on the restless air.',
    fun: true,
    tip: 'Spooky air: shells float a little further. Tombstones and the crypt block shots until smashed.',
    rules: { ...CLASSIC, gravity: 0.8, wind: 1.3 },
  },
  temple: {
    name: 'Jungle Temple',
    blurb: 'A stepped temple in the jungle, with vine bridges over deep ravines.',
    fun: true,
    tip: 'Vine bridges snap under fire and blasts shove tanks. Mind the ravines!',
    rules: { ...CLASSIC, knockback: 40 },
  },
  storm: {
    name: 'Thunderstorm Plains',
    blurb: 'Wild wind and a raging storm. Every few turns lightning strikes near the tanks.',
    fun: true,
    tip: 'Strong, changing wind. Every 3 turns lightning strikes near tanks, so keep moving!',
    rules: { ...CLASSIC, wind: 1.8, storm: { every: 3, bolts: 3 } },
  },
  // ---------------------------------------------------------------- v1.5
  arctic: {
    name: 'Arctic Base',
    blurb: 'Two polar research bases either side of a frozen lake. The ice cracks under heavy hits.',
    fun: true,
    tip: 'Heavy hits crack the ice and fire melts it. Break it under an enemy and they sink! Tanks slide a little on the ice.',
    rules: { ...CLASSIC, wind: 1.2, knockback: 40 },
  },
  rooftops: {
    name: 'City Rooftops',
    blurb: 'A battle across the rooftops of a city at night. Hit a building hard enough and it comes down.',
    fun: true,
    tip: 'Only hard hits hurt buildings. Bring one down and everyone on its roof drops into the street, and gets hurt by the fall!',
    rules: { ...CLASSIC, fallDamage: true },
  },
  // ---------------------------------------------------------------- v2.0
  candy: {
    name: 'Candy Land',
    blurb: 'Rolling sugar hills under a rainbow. The ground is soft, so every shot digs a deep crater.',
    fun: true,
    tip: 'Soft candy ground: every blast digs a huge crater. Dig the ground out from under your enemies! The gingerbread house is tough cover.',
    rules: { ...CLASSIC, softGround: 1.3 },
  },
  colosseum: {
    name: 'Ancient Colosseum',
    blurb: 'Fight in the arena before a roaring crowd. Stone pillars block shots, and crumble and topple when hit.',
    fun: true,
    tip: 'Pillars block shots. Break one and it topples toward the middle of the arena, crushing any tank it lands on!',
    rules: { ...CLASSIC, crush: 25 },
  },
  lavalake: {
    name: 'Lava Lake',
    blurb: 'Rock terraces around a lake of lava. Every round the lava rises and swallows the lowest ground.',
    fun: true,
    tip: 'The lava rises at the end of every round. Keep climbing to higher ground, and blast your enemies down into it!',
    rules: {
      ...CLASSIC,
      lava: { startY: 702, rise: 16, topY: 558, every: 0, bombs: 0, burn: 15, mode: 'rise' },
    },
  },
};

/** v1.5 "Random map": one battlefield picked at random. */
export function randomMapId(random: () => number = Math.random): MapId {
  return MAP_IDS[Math.floor(random() * MAP_IDS.length) % MAP_IDS.length]!;
}
