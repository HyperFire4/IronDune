import type { AmmoPreset, MapId, RoomSettings, TeamId } from '../types';

export const GAME_TITLE = 'Irondune';
export const GAME_TAGLINE = 'Artillery arena';

export const ROOM_CODE_LENGTH = 4;
/** No I or O: they read as 1 and 0 when a code is shouted across a voice call. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const NAME_MAX_LENGTH = 16;

export const LIMITS = {
  minPlayers: 2,
  maxPlayers: 8,
  minTeamSize: 1,
  maxTeamSize: 4,
  maxSpectators: 8,
  turnSecondsOptions: [0, 20, 30, 45, 60],
} as const;

/** Dropped connections (phone went to sleep, Wi-Fi blip, server hiccup) get their seat held for a while. */
export const RECONNECT = {
  /** Seconds a dropped player's seat is held before they are removed for good. */
  graceSeconds: 90,
  /** If it is a dropped player's turn, it is skipped after this many seconds. */
  awayTurnSeconds: 12,
} as const;

export const TEAM_IDS: readonly TeamId[] = ['blue', 'red'];
export const TEAM_LABEL: Record<TeamId, string> = { blue: 'Blue', red: 'Red' };

export const MAP_IDS: readonly MapId[] = ['desert', 'snowfield', 'canyon'];
export const MAPS: Record<MapId, { name: string; blurb: string }> = {
  desert: { name: 'Scorched Dunes', blurb: 'Long rolling dunes. Easy to read, hard to hide in.' },
  snowfield: { name: 'Frostline', blurb: 'Soft hills and a deep valley between the two sides.' },
  canyon: { name: 'Red Gorge', blurb: 'Stepped plateaus. High ground decides everything.' },
};

export const AMMO_PRESETS: Record<AmmoPreset, { name: string; blurb: string }> = {
  standard: { name: 'Standard', blurb: 'Specials are limited: 3 trident, 3 cluster, 3 bouncer, 2 firestorm, 2 airstrike, 1 nuke.' },
  abundant: { name: 'Abundant', blurb: 'Double the specials. Good for chaos and testing.' },
};

export const DEFAULT_SETTINGS: RoomSettings = {
  mode: 'ffa',
  mapId: 'desert',
  maxPlayers: 4,
  teamSizes: { blue: 2, red: 2 },
  ammoPreset: 'standard',
  turnSeconds: 30,
  wind: true,
};

export const BOT_NAMES = [
  'Rustbucket', 'Sgt. Cinder', 'Dune Viper', 'Old Faithful',
  'Ironhide', 'Mortar Mike', 'Static', 'Gravel',
] as const;

export const DEFAULT_PLAYER_NAME = 'Commander';
export * from './match';
export * from './ammo';
