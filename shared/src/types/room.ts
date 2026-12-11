import type { TankClassId } from '../constants/classes';
import type { DropRate } from '../constants/drops';

export type GameMode = 'ffa' | 'team';
export type TeamId = 'blue' | 'red';
export type MapId = 'desert' | 'snowfield' | 'canyon' | 'islands' | 'moon' | 'junkyard' | 'volcano'
  | 'cove' | 'graveyard' | 'temple' | 'storm' | 'arctic' | 'rooftops'
  // v2.0
  | 'candy' | 'colosseum' | 'lavalake';
export type AmmoPreset = 'standard' | 'abundant';
/** How well the computer opponents aim and choose their ammo. */
export type BotSkill = 'easy' | 'normal' | 'hard';
export type PlayerRole = 'player' | 'spectator';
export type RoomStatus = 'lobby' | 'in-match';

export interface RoomSettings {
  mode: GameMode;
  mapId: MapId;
  /** Free-for-All capacity. In team mode capacity is the sum of both team sizes. */
  maxPlayers: number;
  teamSizes: Record<TeamId, number>;
  ammoPreset: AmmoPreset;
  /** Seconds per turn, 0 = no limit. */
  turnSeconds: number;
  wind: boolean;
  /** Computer opponents' skill. */
  botSkill: BotSkill;
  /** Tank classes on (each player picks one in the room) or off (everyone drives the classic tank). */
  classes: boolean;
  /**
   * v1.4: match time limit in minutes, 0 = no limit. When it runs out, any shot in the air lands,
   * then everyone freezes and every tank loses health at the same rate: last tank standing wins.
   * Optional so older saved settings still load.
   */
  timeLimit?: number;
  /**
   * v1.5: pick a random battlefield for every match (and every rematch). When the match starts the
   * server writes the map it picked into `mapId`, so everyone can see which one it is.
   */
  randomMap?: boolean;
  /** v1.9: how often supply crates parachute in. Missing means off (old saved settings). */
  drops?: DropRate;
}

/** A settings change sent by the host. teamSizes may be partial. */
export type SettingsPatch = Omit<Partial<RoomSettings>, 'teamSizes'> & {
  teamSizes?: Partial<Record<TeamId, number>>;
};

export interface PlayerInfo {
  id: string;
  name: string;
  isBot: boolean;
  role: PlayerRole;
  team: TeamId | null;
  ready: boolean;
  /** False while a player's connection has dropped and the room is holding their seat. Bots are always true. */
  connected: boolean;
  /** Tank class picked for the next match. */
  tankClass: TankClassId;
}

/** Everything a client is allowed to know about a room. */
export interface RoomSnapshot {
  code: string;
  hostId: string;
  status: RoomStatus;
  settings: RoomSettings;
  players: PlayerInfo[];
}
