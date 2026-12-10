import type { AmmoId } from '../constants/ammo';
import type { AbilityId, TankClassId } from '../constants/classes';
import type { MatchInit, MatchSnapshot, PlayerRole, RoomSnapshot, SettingsPatch, TeamId } from '../types';

/** Everything a client may ask the server to do. Clients send intentions, never outcomes. */
export type ClientMessage =
  | { type: 'create'; name: string; settings?: SettingsPatch; withBot?: boolean; tankClass?: TankClassId }
  /** `spectate` joins as a watcher even when the room has a free seat. */
  | { type: 'join'; code: string; name: string; spectate?: boolean; tankClass?: TankClassId }
  /** Take back a seat after the connection dropped. The token came with 'joined'. */
  | { type: 'resume'; code: string; playerId: string; token: string }
  /** Lobby only: switch between playing and watching. */
  | { type: 'setRole'; role: PlayerRole }
  | { type: 'leave' }
  | { type: 'setReady'; ready: boolean }
  /**
   * Join a team. v1.8: the host may move anyone (`playerId`, a player or a bot) and, when that team
   * is full, swap them with someone on it (`swapWith`).
   */
  | { type: 'setTeam'; team: TeamId; playerId?: string; swapWith?: string }
  /** v1.8, host only, lobby of a team game: deal everyone out into fair random teams. */
  | { type: 'shuffleTeams' }
  | { type: 'updateSettings'; settings: SettingsPatch }
  | { type: 'addBot'; team?: TeamId }
  | { type: 'removeBot'; botId: string }
  | { type: 'kick'; playerId: string }
  | { type: 'startMatch' }
  | { type: 'returnToLobby' }
  /** Host only, once a match is over: start another with the same players and settings. */
  | { type: 'rematch' }
  /** Held movement direction. Only the current player's input has any effect. */
  | { type: 'input'; move: -1 | 0 | 1 }
  /** Barrel angle in degrees (0 right, 90 up, 180 left) and power 10 to 100. Clamped by the server. */
  | { type: 'aim'; angle: number; power: number }
  /** Fire with the current aim. One shot per turn. No ammo means the standard shell. */
  | { type: 'fire'; ammo?: AmmoId }
  | { type: 'endTurn' }
  /** Lobby: pick your tank class. Host only: `botId` sets a bot's class instead. */
  | { type: 'setClass'; tankClass: TankClassId; botId?: string }
  /** Use one of your class abilities (your turn, while aiming). */
  | { type: 'ability'; ability: AbilityId }
  /** Steer your guided missile toward a world point, once per missile. */
  | { type: 'steer'; x: number; y: number }
  /** The client noticed its terrain is out of date (it missed a crater). The server answers with the full state. */
  | { type: 'resync' };

export type ErrorCode =
  | 'bad_request'
  | 'already_in_room'
  | 'not_found'
  | 'room_full'
  | 'not_host'
  | 'bad_state'
  | 'team_full'
  | 'cannot_start'
  | 'too_many_players'
  | 'resume_failed';

export type LeftReason = 'left' | 'kicked' | 'connection_lost';

export type ServerMessage =
  /** `token` lets this player take their seat back if the connection drops. Keep it private. */
  | { type: 'joined'; playerId: string; room: RoomSnapshot; token: string }
  | { type: 'room'; room: RoomSnapshot }
  | { type: 'left'; reason: LeftReason }
  | { type: 'matchInit'; init: MatchInit }
  | { type: 'match'; state: MatchSnapshot }
  | { type: 'error'; code: ErrorCode; message: string };
