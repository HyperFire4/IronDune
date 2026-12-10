import type { AmmoId } from '../constants/ammo';
import type { AbilityId, TankClassId } from '../constants/classes';
import type { DropKind } from '../constants/drops';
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
  /** Tank class (Phase 11). */
  cls: TankClassId;
  /** Ability uses left this match. */
  abilities: Partial<Record<AbilityId, number>>;
  /** Shield up: damage taken is halved until this tank's next turn. */
  shield: boolean;
  /** An ability that changes this turn's shot (double, laser, missile), or null. */
  armed: AbilityId | null;
  /** True while a bonus shot (Double) is being aimed. */
  bonus: boolean;
  /** Fuel this tank gets each turn. */
  fuelMax: number;
  /** Hit and run (Scout): the shot has landed and this tank has a few seconds to drive away. No firing. */
  retreat: boolean;
  /** v1.8: how many of its own turns this tank has finished. Some ammo (the Nuke) unlocks later. */
  turnsTaken: number;
  /** v1.9: what this tank got out of supply crates and has not used yet. */
  perks?: TankPerks;
}

/** v1.9 supply crate bonuses waiting to be used. */
export interface TankPerks {
  /** Shield: the next hit does no damage at all. */
  block?: boolean;
  /** Double damage on the next shot. */
  power?: boolean;
  /** Double fuel on the next turn. */
  fuel?: boolean;
}

/** v1.9: a supply crate, floating down or sitting on the ground. Its contents stay secret. */
export interface CrateState {
  id: number;
  x: number;
  /** Ground under it (world y, down is positive). */
  y: number;
  /** Seconds until it lands (0 = on the ground). */
  landsIn: number;
}

/** v1.9: a crate was opened (or smashed). Kept in snapshots for a moment, like blasts. */
export interface PickupEvent {
  id: number;
  crateId: number;
  x: number;
  y: number;
  kind: DropKind;
  /** The tank that got it, or null when nobody did (a hazard smashed it). */
  by: string | null;
  /** Opened by a shell rather than by driving into it. */
  shot?: boolean;
  /** Rare shell: what was inside, and how many. */
  ammo?: AmmoId;
  count?: number;
  /** Repair kit: health actually given back. */
  heal?: number;
}

/** A Scout mine on the ground. It blows up when an enemy tank drives onto it. */
export interface MineState {
  id: number;
  x: number;
  owner: string;
}

/** 'overtime' (v1.4): the match clock ran out; nobody acts and every tank loses health. */
export type MatchPhase = 'aiming' | 'flight' | 'overtime' | 'over';

export interface ShellState {
  id: number;
  owner: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ammo: AmmoId;
  /** Guided missile that its owner can still steer once. */
  steer?: boolean;
  /** A guided missile that has turned: it flies straight, ignoring gravity and wind. */
  guided?: boolean;
  /** v1.5 Driller: the shell is tunnelling along under the ground. */
  drilling?: boolean;
}

/** v1.5: a patch of burning ground left by a Flamer shell. */
export interface FireState {
  id: number;
  /** Centre, and how far either side it burns. */
  x: number;
  radius: number;
  /** Turns left before it goes out. */
  turns: number;
  /** The Flamer that lit it. It and its teammates do not burn. */
  owner: string;
  /** Lit by an Inferno shot: bigger and hotter. */
  big?: boolean;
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
  /** Negative builds a mound instead of digging (volcano bombs). */
  depth: number;
  /** Buildings or bridges (structure ids) this blast brought down. Applied after digging. */
  wreck?: number[];
}

export interface BlastHit {
  id: string;
  damage: number;
  killed: boolean;
  /** The tank fell off the world (into the sky or the river). */
  fell?: boolean;
  /** v1.9: a crate shield stopped this hit completely (damage is 0). */
  blocked?: boolean;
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
  /** Health given back (Repair). */
  heal?: number;
  /** v1.8 Gravity: the blast shoved tanks away ('push') or pulled them in ('pull'). */
  force?: 'push' | 'pull';
  /** v1.9: fired with a Double damage crate. */
  boost?: boolean;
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
  /** Volcano: the lava surface (world y), or null on maps without lava. */
  lava: number | null;
  /** True while the volcano is erupting (nobody's turn; lava bombs in the air). */
  eruption: boolean;
  /** Hit points left on each building or bridge, by structure id. Empty on maps without them. */
  structures: number[];
  /** Mines on the ground (Scout). */
  mines: MineState[];
  /** v1.4: seconds left on the match clock, or null when the room has no time limit. 0 once time is up. */
  clock?: number | null;
  /** v1.5: burning ground (Flamer). */
  fires?: FireState[];
  /** v1.9: supply crates on the field, and crates just opened. */
  crates?: CrateState[];
  pickups?: PickupEvent[];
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
  /** Buildings and bridges already down when this was sent (structure ids). */
  wrecked: number[];
  maxFuel: number;
  maxHp: number;
}
