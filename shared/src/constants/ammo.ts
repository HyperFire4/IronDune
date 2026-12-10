/**
 * Every kind of shell. Players pick from the `selectable` ones; the rest are the pieces that
 * specials break into (bomblets, embers, airstrike bombs, trident prongs).
 */
export type AmmoId =
  | 'standard'
  | 'trident'
  | 'cluster'
  | 'bouncer'
  | 'firestorm'
  | 'airstrike'
  | 'nuke'
  // Phase 11.1: Artillery only
  | 'barrage'
  | 'buster'
  // pieces, never picked directly
  | 'prong'
  | 'bomblet'
  | 'ember'
  | 'airbomb'
  | 'shrap'
  // Scout mines, set off by enemies driving over them
  | 'mine'
  // hazards, fired by the map itself
  | 'lavabomb'
  | 'bolt'
  | 'burn'
  // v1.4: time ran out, every tank loses health
  | 'overtime'
  // v1.5: Flamer fire burning a tank, and ice melting under it
  | 'fire'
  // v1.9: a booby-trapped supply crate going off
  | 'trap'
  // Phase 11: the Rocket's guided missile, and tank abilities (shown as events, never fired)
  | 'missile'
  | 'wall'
  | 'repair'
  | 'shield'
  | 'dash';

/** What happens to a shell besides flying and exploding. Each is optional. */
export interface AmmoBehaviour {
  /** Leaves the barrel as several shells, fanned out by `spread` degrees either side. */
  volley?: { count: number; spread: number; child: AmmoId };
  /** At the top of its arc it breaks into `count` pieces that fan out sideways by up to `spread` units/s. */
  splitAtApex?: { count: number; spread: number; child: AmmoId };
  /** On impact it explodes, then throws `count` pieces up and out at `speed` units/s. */
  splashOnImpact?: { count: number; speed: number; child: AmmoId };
  /** Hits the ground this many times, bouncing, before it explodes. Tanks still stop it. */
  bounces?: number;
  /** Where it lands it marks a target; `count` bombs then fall from the sky `spacing` apart. */
  airstrike?: { count: number; spacing: number; child: AmmoId };
}

export interface AmmoSpec {
  id: AmmoId;
  name: string;
  /** One line for the picker. */
  blurb: string;
  /** Players can choose it. */
  selectable: boolean;
  /** Damage at the centre of a tank. Full damage inside coreRadius, fading to zero at blastRadius. */
  damage: number;
  coreRadius: number;
  blastRadius: number;
  /**
   * The hole a ground hit leaves, in world units: how wide it is (radius) and how deep at the centre (depth).
   * Keep depth about half the radius or less so tanks can still climb out (see MATCH.maxClimb).
   * A radius of 0 digs nothing. A negative depth builds a mound.
   */
  crater: { radius: number; depth: number };
  /** How the shell looks in flight. Pure presentation: size multiplier and colour. */
  look: { size: number; tint: number };
  behaviour?: AmmoBehaviour;
}

/**
 * Everything that makes one kind of shell different from another. Damage, blast and crater come
 * from here, and so does special behaviour, so new ammo is mostly a new row.
 * All numbers are first guesses: tune them here.
 */
export const AMMO: Record<AmmoId, AmmoSpec> = {
  standard: {
    id: 'standard', name: 'Standard shell', blurb: 'Reliable. Unlimited.', selectable: true,
    damage: 35, coreRadius: 28, blastRadius: 76,
    crater: { radius: 92, depth: 52 },
    look: { size: 1, tint: 0xffc46b },
  },
  trident: {
    id: 'trident', name: 'Trident', blurb: 'Three shells in a fan.', selectable: true,
    damage: 20, coreRadius: 22, blastRadius: 60,
    crater: { radius: 64, depth: 30 },
    look: { size: 0.85, tint: 0x9fe0ff },
    behaviour: { volley: { count: 3, spread: 3.5, child: 'prong' } },
  },
  cluster: {
    id: 'cluster', name: 'Cluster', blurb: 'Bursts at the top of its arc into five bomblets.', selectable: true,
    damage: 20, coreRadius: 22, blastRadius: 60,
    crater: { radius: 64, depth: 30 },
    look: { size: 1.15, tint: 0xd7ff7a },
    behaviour: { splitAtApex: { count: 5, spread: 95, child: 'bomblet' } },
  },
  bouncer: {
    id: 'bouncer', name: 'Bouncer', blurb: 'Skips off the ground twice, then blows.', selectable: true,
    damage: 40, coreRadius: 28, blastRadius: 80,
    crater: { radius: 96, depth: 54 },
    look: { size: 1, tint: 0x7dffb2 },
    behaviour: { bounces: 2 },
  },
  firestorm: {
    id: 'firestorm', name: 'Firestorm', blurb: 'Splashes burning embers around the impact.', selectable: true,
    damage: 18, coreRadius: 22, blastRadius: 64,
    crater: { radius: 50, depth: 22 },
    look: { size: 1.05, tint: 0xff7a2e },
    behaviour: { splashOnImpact: { count: 6, speed: 230, child: 'ember' } },
  },
  airstrike: {
    id: 'airstrike', name: 'Airstrike', blurb: 'Marks the spot. Five bombs fall on it.', selectable: true,
    damage: 0, coreRadius: 0, blastRadius: 30,
    crater: { radius: 0, depth: 0 },
    look: { size: 0.9, tint: 0xff4b4b },
    behaviour: { airstrike: { count: 5, spacing: 46, child: 'airbomb' } },
  },
  nuke: {
    id: 'nuke', name: 'Nuke', blurb: 'Enormous blast. Stand well back. Unlocks on your third turn.', selectable: true,
    damage: 100, coreRadius: 90, blastRadius: 230,
    crater: { radius: 290, depth: 150 },
    look: { size: 1.6, tint: 0xfff07a },
  },
  barrage: {
    id: 'barrage', name: 'Barrage', blurb: 'Artillery only. Five shells in a wide spread.', selectable: true,
    damage: 17, coreRadius: 20, blastRadius: 54,
    crater: { radius: 56, depth: 26 },
    look: { size: 0.8, tint: 0xffa24b },
    behaviour: { volley: { count: 5, spread: 6, child: 'shrap' } },
  },
  buster: {
    id: 'buster', name: 'Bunker Buster', blurb: 'Artillery only. Hits hard and blows a huge hole.', selectable: true,
    damage: 52, coreRadius: 30, blastRadius: 84,
    crater: { radius: 135, depth: 66 },
    look: { size: 1.35, tint: 0xb07aff },
  },
  shrap: {
    id: 'shrap', name: 'Barrage', blurb: '', selectable: false,
    damage: 17, coreRadius: 20, blastRadius: 54,
    crater: { radius: 56, depth: 26 },
    look: { size: 0.8, tint: 0xffa24b },
  },
  mine: {
    id: 'mine', name: 'Mine', blurb: '', selectable: false,
    damage: 32, coreRadius: 22, blastRadius: 58,
    crater: { radius: 52, depth: 24 },
    look: { size: 0.6, tint: 0xff3b3b },
  },
  prong: {
    id: 'prong', name: 'Trident', blurb: '', selectable: false,
    damage: 20, coreRadius: 22, blastRadius: 60,
    crater: { radius: 64, depth: 30 },
    look: { size: 0.85, tint: 0x9fe0ff },
  },
  bomblet: {
    id: 'bomblet', name: 'Cluster', blurb: '', selectable: false,
    damage: 16, coreRadius: 18, blastRadius: 52,
    crater: { radius: 48, depth: 22 },
    look: { size: 0.6, tint: 0xd7ff7a },
  },
  ember: {
    id: 'ember', name: 'Firestorm', blurb: '', selectable: false,
    damage: 9, coreRadius: 16, blastRadius: 44,
    crater: { radius: 0, depth: 0 },
    look: { size: 0.5, tint: 0xff7a2e },
  },
  airbomb: {
    id: 'airbomb', name: 'Airstrike', blurb: '', selectable: false,
    damage: 22, coreRadius: 22, blastRadius: 62,
    crater: { radius: 70, depth: 36 },
    look: { size: 0.95, tint: 0xff4b4b },
  },
  lavabomb: {
    id: 'lavabomb', name: 'Lava bomb', blurb: '', selectable: false,
    damage: 22, coreRadius: 20, blastRadius: 64,
    // Builds a heap of cooling rock where it lands instead of digging a hole.
    crater: { radius: 70, depth: -30 },
    look: { size: 1.4, tint: 0xff5a1a },
  },
  bolt: {
    id: 'bolt', name: 'Lightning', blurb: '', selectable: false,
    damage: 26, coreRadius: 22, blastRadius: 60,
    crater: { radius: 46, depth: 22 },
    look: { size: 0.7, tint: 0xcfe8ff },
  },
  burn: {
    id: 'burn', name: 'Lava', blurb: '', selectable: false,
    damage: 0, coreRadius: 0, blastRadius: 0,
    crater: { radius: 0, depth: 0 },
    look: { size: 0, tint: 0xff5a1a },
  },
  overtime: {
    id: 'overtime', name: 'Time up', blurb: '', selectable: false,
    damage: 0, coreRadius: 0, blastRadius: 0,
    crater: { radius: 0, depth: 0 },
    look: { size: 0, tint: 0xb06bff },
  },
  fire: {
    id: 'fire', name: 'Fire', blurb: '', selectable: false,
    damage: 0, coreRadius: 0, blastRadius: 0,
    crater: { radius: 0, depth: 0 },
    look: { size: 0, tint: 0xff7a1a },
  },
  trap: {
    id: 'trap', name: 'Booby trap', blurb: '', selectable: false,
    damage: 24, coreRadius: 20, blastRadius: 66,
    crater: { radius: 50, depth: 22 },
    look: { size: 0.8, tint: 0xff5a3a },
  },
  missile: {
    id: 'missile', name: 'Guided missile', blurb: '', selectable: false,
    damage: 42, coreRadius: 26, blastRadius: 74,
    crater: { radius: 84, depth: 46 },
    look: { size: 1.15, tint: 0xff4d6d },
  },
  wall: {
    id: 'wall', name: 'Dirt wall', blurb: '', selectable: false,
    damage: 0, coreRadius: 0, blastRadius: 0,
    crater: { radius: 0, depth: 0 },
    look: { size: 0, tint: 0x9a7a4e },
  },
  repair: {
    id: 'repair', name: 'Repair', blurb: '', selectable: false,
    damage: 0, coreRadius: 0, blastRadius: 0,
    crater: { radius: 0, depth: 0 },
    look: { size: 0, tint: 0x7dff9a },
  },
  shield: {
    id: 'shield', name: 'Shield', blurb: '', selectable: false,
    damage: 0, coreRadius: 0, blastRadius: 0,
    crater: { radius: 0, depth: 0 },
    look: { size: 0, tint: 0x6fd3ff },
  },
  dash: {
    id: 'dash', name: 'Dash', blurb: '', selectable: false,
    damage: 0, coreRadius: 0, blastRadius: 0,
    crater: { radius: 0, depth: 0 },
    look: { size: 0, tint: 0xffe07a },
  },
};

/** Ability events travel as blasts with these ids: no explosion, just their own effect. */
export const ABILITY_EVENTS: readonly AmmoId[] = ['wall', 'repair', 'shield', 'dash'];

export const AMMO_IDS = Object.keys(AMMO) as AmmoId[];

/** What players can pick, in picker order. */
export const PLAYER_AMMO: readonly AmmoId[] = ['standard', 'trident', 'cluster', 'bouncer', 'firestorm', 'airstrike', 'nuke', 'barrage', 'buster'];

export const isPlayerAmmo = (v: unknown): v is AmmoId =>
  typeof v === 'string' && (PLAYER_AMMO as readonly string[]).includes(v);

/** Specials each tank starts with (standard is unlimited). The 'abundant' room setting doubles them. */
export const AMMO_STOCK: Partial<Record<AmmoId, number>> = {
  trident: 3,
  cluster: 3,
  bouncer: 3,
  firestorm: 2,
  airstrike: 2,
  nuke: 1,
};

/**
 * v1.8: shells a tank cannot fire until it has played this many of its own turns.
 * The Nuke unlocks on your third turn, so nobody can open a match with one.
 */
export const AMMO_UNLOCK: Partial<Record<AmmoId, number>> = {
  nuke: 2,
};

/** How many more of its own turns a tank must play before it may fire this ammo (0 = ready now). */
export const ammoLockTurns = (t: { turnsTaken?: number } | undefined, id: AmmoId): number =>
  Math.max(0, (AMMO_UNLOCK[id] ?? 0) - (t?.turnsTaken ?? 0));

/** Bouncing: how much speed survives each bounce. */
export const BOUNCE = { keepVy: 0.55, keepVx: 0.8 } as const;
/** Who owns shells and blasts that come from the map itself (eruptions, lava). */
export const HAZARD_OWNER = '~map';
/** Airstrike bombs start this high (world y, up is negative) and this fast downwards. */
export const AIRSTRIKE = { startY: -160, stagger: 70, speed: 240 } as const;
/** Lightning bolts start this high and this fast, so they land almost at once. */
export const LIGHTNING = { startY: -120, speed: 2600, stagger: 160 } as const;

/** An air burst smaller than this fraction of a full ground hit leaves no crater. */
export const CRATER_MIN_SCALE = 0.35;
/** The ground never digs deeper than this many units above the bottom of the world. */
export const BEDROCK = 60;
