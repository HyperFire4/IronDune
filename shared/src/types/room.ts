export type GameMode = 'ffa' | 'team';
export type TeamId = 'blue' | 'red';
export type MapId = 'desert' | 'snowfield' | 'canyon' | 'islands' | 'moon' | 'junkyard' | 'volcano';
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
}

/** Everything a client is allowed to know about a room. */
export interface RoomSnapshot {
  code: string;
  hostId: string;
  status: RoomStatus;
  settings: RoomSettings;
  players: PlayerInfo[];
}
