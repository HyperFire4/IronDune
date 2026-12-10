import { sanitizeSettingsPatch } from '../gameRules/lobby';
import { TEAM_IDS, isAbility, isPlayerAmmo, isTankClass } from '../constants';
import type { TeamId } from '../types';
import type { ClientMessage } from './messages';

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.length <= max ? v : null;
const team = (v: unknown): TeamId | null =>
  typeof v === 'string' && (TEAM_IDS as readonly string[]).includes(v) ? (v as TeamId) : null;

/** Turns untrusted network input into a typed ClientMessage, or null if it is malformed. */
export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (!isObj(raw) || typeof raw.type !== 'string') return null;
  switch (raw.type) {
    case 'create': {
      const name = str(raw.name, 64);
      if (name === null) return null;
      return {
        type: 'create',
        name,
        settings: sanitizeSettingsPatch(raw.settings),
        withBot: raw.withBot === true,
        ...(isTankClass(raw.tankClass) ? { tankClass: raw.tankClass } : {}),
      };
    }
    case 'join': {
      const name = str(raw.name, 64);
      const code = str(raw.code, 16);
      if (name === null || code === null) return null;
      const cls = isTankClass(raw.tankClass) ? { tankClass: raw.tankClass } : {};
      return raw.spectate === true ? { type: 'join', code, name, spectate: true, ...cls } : { type: 'join', code, name, ...cls };
    }
    case 'resume': {
      const code = str(raw.code, 16);
      const playerId = str(raw.playerId, 64);
      const token = str(raw.token, 128);
      return code === null || playerId === null || token === null ? null : { type: 'resume', code, playerId, token };
    }
    case 'setRole':
      return raw.role === 'player' || raw.role === 'spectator' ? { type: 'setRole', role: raw.role } : null;
    case 'leave':
    case 'startMatch':
    case 'returnToLobby':
    case 'rematch':
    case 'resync':
    case 'endTurn':
      return { type: raw.type };
    case 'fire':
      return isPlayerAmmo(raw.ammo) ? { type: 'fire', ammo: raw.ammo } : { type: 'fire' };
    case 'setClass': {
      if (!isTankClass(raw.tankClass)) return null;
      const botId = raw.botId === undefined ? undefined : str(raw.botId, 64);
      if (botId === null) return null;
      return botId ? { type: 'setClass', tankClass: raw.tankClass, botId } : { type: 'setClass', tankClass: raw.tankClass };
    }
    case 'ability':
      return isAbility(raw.ability) ? { type: 'ability', ability: raw.ability } : null;
    case 'steer':
      return typeof raw.x === 'number' && typeof raw.y === 'number' && Number.isFinite(raw.x) && Number.isFinite(raw.y)
        ? { type: 'steer', x: raw.x, y: raw.y }
        : null;
    case 'input':
      return raw.move === -1 || raw.move === 0 || raw.move === 1 ? { type: 'input', move: raw.move } : null;
    case 'aim':
      return typeof raw.angle === 'number' && typeof raw.power === 'number' &&
        Number.isFinite(raw.angle) && Number.isFinite(raw.power)
        ? { type: 'aim', angle: raw.angle, power: raw.power }
        : null;
    case 'setReady':
      return typeof raw.ready === 'boolean' ? { type: 'setReady', ready: raw.ready } : null;
    case 'setTeam': {
      const t = team(raw.team);
      if (!t) return null;
      const playerId = raw.playerId === undefined ? undefined : str(raw.playerId, 64);
      const swapWith = raw.swapWith === undefined ? undefined : str(raw.swapWith, 64);
      if (playerId === null || swapWith === null) return null;
      return { type: 'setTeam', team: t, ...(playerId ? { playerId } : {}), ...(swapWith ? { swapWith } : {}) };
    }
    case 'shuffleTeams': {
      return { type: 'shuffleTeams' };
    }
    case 'updateSettings':
      return { type: 'updateSettings', settings: sanitizeSettingsPatch(raw.settings) };
    case 'addBot':
      return { type: 'addBot', team: team(raw.team) ?? undefined };
    case 'removeBot': {
      const botId = str(raw.botId, 64);
      return botId === null ? null : { type: 'removeBot', botId };
    }
    case 'kick': {
      const playerId = str(raw.playerId, 64);
      return playerId === null ? null : { type: 'kick', playerId };
    }
    default:
      return null;
  }
}
