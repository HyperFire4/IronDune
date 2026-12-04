import type { AmmoId } from '../constants/ammo';
import type { MatchInit, MatchSnapshot, RoomSnapshot, SettingsPatch, TeamId } from '../types';

/** Everything a client may ask the server to do. Clients send intentions, never outcomes. */
export type ClientMessage =
  | { type: 'create'; name: string; settings?: SettingsPatch; withBot?: boolean }
  | { type: 'join'; code: string; name: string }
  | { type: 'leave' }
  | { type: 'setReady'; ready: boolean }
  | { type: 'setTeam'; team: TeamId }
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
  | 'too_many_players';

export type LeftReason = 'left' | 'kicked' | 'connection_lost';

export type ServerMessage =
  | { type: 'joined'; playerId: string; room: RoomSnapshot }
  | { type: 'room'; room: RoomSnapshot }
  | { type: 'left'; reason: LeftReason }
  | { type: 'matchInit'; init: MatchInit }
  | { type: 'match'; state: MatchSnapshot }
  | { type: 'error'; code: ErrorCode; message: string };
