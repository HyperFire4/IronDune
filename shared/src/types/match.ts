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
  tanks: TankState[];
}

/** Sent once per match (and to late-joining spectators). Terrain is the heavy part. */
export interface MatchInit {
  mapId: MapId;
  width: number;
  height: number;
  /** Ground surface height (y, downward) for every integer x from 0 to width. */
  terrain: number[];
  maxFuel: number;
  maxHp: number;
}
