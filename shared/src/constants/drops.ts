import type { AmmoId } from './ammo';

/**
 * v1.9 supply drops. Every few rounds a crate parachutes onto the battlefield. Drive into it, or
 * hit it with a shell, to open it. What is inside is a surprise until it opens.
 * All numbers are first guesses: tune them here.
 */
export type DropKind = 'repair' | 'shield' | 'fuel' | 'shell' | 'power' | 'trap';

/** The host's room setting: how often crates come down. */
export type DropRate = 'off' | 'rare' | 'normal' | 'often';

export const DROP_RATE_IDS: readonly DropRate[] = ['off', 'rare', 'normal', 'often'];

export const DROP_RATES: Record<DropRate, { name: string; /** A crate every this many rounds (0 = never). */ rounds: number }> = {
  off: { name: 'Off', rounds: 0 },
  rare: { name: 'Rare', rounds: 3 },
  normal: { name: 'Normal', rounds: 2 },
  often: { name: 'Often', rounds: 1 },
};

export const isDropRate = (v: unknown): v is DropRate => typeof v === 'string' && (DROP_RATE_IDS as readonly string[]).includes(v);

export const DROPS = {
  /** Never more crates than this on the ground at once. */
  maxOnField: 3,
  /** Seconds a crate takes to float down. It cannot be driven into before it lands (but it can be shot). */
  fallTime: 2.6,
  /** How high above the ground it starts (world units). */
  fallHeight: 700,
  /** A tank this close (centre to centre, sideways) opens it. */
  reach: 34,
  /** A blast opens a crate when the crate is within this fraction of the blast radius. */
  blastReach: 0.9,
  /** Crates land at least this far from any tank and from each other. */
  tankGap: 140,
  crateGap: 220,
  /** ...and no further than this outside the tanks, so someone can get to them. */
  spread: 500,
  /** Chance a crate lands close to one of the tanks, and how close (a turn's drive away). */
  nearChance: 0.5,
  near: [150, 300] as readonly [number, number],
  /** Repair kit: hit points back. */
  repairHp: 30,
  /** Fuel can: next turn's fuel is multiplied by this. */
  fuelBoost: 2,
  /** Double damage: the next shot's damage is multiplied by this. */
  damageBoost: 2,
  /** Crate size, for drawing and for the blast check (world units). */
  size: 30,
} as const;

/** How likely each crate is (relative weights). Traps are rare. */
export const DROP_WEIGHTS: Record<DropKind, number> = {
  repair: 24,
  shield: 18,
  fuel: 16,
  shell: 18,
  power: 16,
  trap: 8,
};

/**
 * What a Rare shell crate holds: either 1 Nuke or 2 Airstrikes, nothing else (the user's pick).
 * The Nuke's usual lock still applies: it cannot be fired before your third turn.
 */
export const DROP_SHELLS: readonly { ammo: AmmoId; count: number }[] = [
  { ammo: 'nuke', count: 1 },
  { ammo: 'airstrike', count: 2 },
];

/** Names and colours for the HUD, pop-ups and the kill feed. */
export const DROP_INFO: Record<DropKind, { name: string; popup: string; color: string; blurb: string }> = {
  repair: { name: 'Repair kit', popup: 'REPAIR', color: '#7dff9a', blurb: `+${DROPS.repairHp} health.` },
  shield: { name: 'Shield', popup: 'SHIELD: BLOCKS NEXT HIT', color: '#8fdcff', blurb: 'Blocks the next hit completely.' },
  fuel: { name: 'Fuel can', popup: 'FUEL x2 NEXT TURN', color: '#ffd36a', blurb: 'Double fuel on your next turn.' },
  shell: { name: 'Rare shell', popup: 'RARE SHELL', color: '#d7ff7a', blurb: 'Either 1 Nuke or 2 Airstrikes.' },
  power: { name: 'Double damage', popup: 'DOUBLE DAMAGE NEXT SHOT', color: '#ff9a5a', blurb: 'Your next shot hits twice as hard.' },
  trap: { name: 'Booby trap', popup: 'BOOBY TRAP!', color: '#ff5a4a', blurb: 'It blows up. Shoot it next to an enemy.' },
};
