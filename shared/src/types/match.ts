import type { AmmoId } from '../constants/ammo';
import type { MapId, TeamId } from './room';

export interface TankState {
  id: string;
  name: string;
  team: TeamId | null;
  colorIndex: number;
  x: number;
  y: number;
  /** Surface tilt in radians (screen space, positive = clockwise). */
  angle: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  fuel: number;
  alive: boolean;
  moving: boolean;
  /** Barrel angle in degrees, world space: 0 points right, 90 up, 180 left. */
  aim: number;
  /** 10 to 100. Muzzle speed is proportional to it. */
  power: number;
  /** Specials left. Standard shells are unlimited and not listed. */
  stock: Partial<Record<AmmoId, number>>;
}

export type MatchPhase = 'aiming' | 'flight' | 'over';

export interface ShellState {
  id: number;
  owner: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ammo: AmmoId;
}

/**
 * A hole in the ground. `n` counts craters in the order they happened (1, 2, 3...), so a client
 * can tell whether it has this one already, and notice if it missed one.
 */
export interface Crater {
  n: number;
  x: number;
  /** Where the shell struck, on the ground plane. */
  y: number;
  radius: number;
  depth: number;
}

export interface BlastHit {
  id: string;
  damage: number;
  killed: boolean;
}

/** An explosion that already happened. Clients dedupe by id. */
export interface BlastEvent {
  id: number;
  x: number;
  y: number;
  radius: number;
  owner: string;
  ammo: AmmoId;
  hits: BlastHit[];
  /** Set when the blast dug into the ground. Clients carve the same hole into their own terrain. */
  crater: Crater | null;
}

/** What one player did over the match. Damage figures are the hit points actually taken off. */
export interface PlayerStats {
  id: string;
  shots: number;
  /** Shots that hurt at least one enemy. */
  hits: number;
  /** Damage dealt to enemies. */
  damage: number;
  /** Damage taken from anyone, themselves included. */
  taken: number;
  /** Enemies this player finished off. */
  kills: number;
  /** Damage dealt to themselves. */
  selfDamage: number;
}

/** Both winner fields null means a draw. */
export interface MatchResult {
  winnerId: string | null;
  winnerTeam: TeamId | null;
  stats: PlayerStats[];
  /** Turns played, and match length in seconds. */
  turns: number;
  seconds: number;
}

/** Sent often. Small on purpose. */
export interface MatchSnapshot {
  seq: number;
  turn: number;
  currentId: string | null;
  /** Seconds left this turn, or null when the room has no turn timer. */
  timeLeft: number | null;
  /** Negative blows left, positive blows right. */
  wind: number;
  maxFuel: number;
  phase: MatchPhase;
  shells: ShellState[];
  blasts: BlastEvent[];
  /** How many craters the ground has taken so far. A client behind this has missed one and must resync. */
  terrainVersion: number;
  result: MatchResult | null;
  tanks: TankState[];
}

/** Sent once per match (and to late-joining spectators). Terrain is the heavy part. */
export interface MatchInit {
  /** Different for every match, so a client can tell a rematch from a resync. */
  matchId: number;
  mapId: MapId;
  width: number;
  height: number;
  /** Ground surface height (y, downward) for every integer x from 0 to width. */
  terrain: number[];
  /** How many craters are already carved into `terrain`. */
  terrainVersion: number;
  maxFuel: number;
  maxHp: number;
}
