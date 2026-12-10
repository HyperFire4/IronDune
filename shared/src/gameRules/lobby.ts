import {
  DEFAULT_PLAYER_NAME, DEFAULT_SETTINGS, LIMITS, isDropRate, MAP_IDS, NAME_MAX_LENGTH, TEAM_IDS, TEAM_LABEL,
} from '../constants';
import type {
  PlayerInfo, RoomSettings, RoomSnapshot, SettingsPatch, TeamId,
} from '../types';

const clampInt = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v)
    ? Math.min(max, Math.max(min, Math.round(v)))
    : undefined;

/** Strips control characters, collapses spaces, trims and caps length. */
export function sanitizeName(raw: unknown): string {
  const cleaned = String(raw ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX_LENGTH)
    .trim();
  return cleaned || DEFAULT_PLAYER_NAME;
}

/** Keeps only valid, clamped fields from untrusted input. */
export function sanitizeSettingsPatch(raw: unknown): SettingsPatch {
  const out: SettingsPatch = {};
  if (typeof raw !== 'object' || raw === null) return out;
  const r = raw as Record<string, unknown>;
  if (r.mode === 'ffa' || r.mode === 'team') out.mode = r.mode;
  if (typeof r.mapId === 'string' && (MAP_IDS as readonly string[]).includes(r.mapId)) {
    out.mapId = r.mapId as RoomSettings['mapId'];
  }
  const mp = clampInt(r.maxPlayers, LIMITS.minPlayers, LIMITS.maxPlayers);
  if (mp !== undefined) out.maxPlayers = mp;
  if (typeof r.teamSizes === 'object' && r.teamSizes !== null) {
    const ts = r.teamSizes as Record<string, unknown>;
    const sizes: Partial<Record<TeamId, number>> = {};
    for (const t of TEAM_IDS) {
      const n = clampInt(ts[t], LIMITS.minTeamSize, LIMITS.maxTeamSize);
      if (n !== undefined) sizes[t] = n;
    }
    out.teamSizes = sizes;
  }
  if (r.ammoPreset === 'standard' || r.ammoPreset === 'abundant') out.ammoPreset = r.ammoPreset;
  if (
    typeof r.turnSeconds === 'number' &&
    (LIMITS.turnSecondsOptions as readonly number[]).includes(r.turnSeconds)
  ) {
    out.turnSeconds = r.turnSeconds;
  }
  if (
    typeof r.timeLimit === 'number' &&
    (LIMITS.timeLimitOptions as readonly number[]).includes(r.timeLimit)
  ) {
    out.timeLimit = r.timeLimit;
  }
  if (typeof r.wind === 'boolean') out.wind = r.wind;
  if (typeof r.classes === 'boolean') out.classes = r.classes;
  if (typeof r.randomMap === 'boolean') out.randomMap = r.randomMap;
  if (isDropRate(r.drops)) out.drops = r.drops;
  if (r.botSkill === 'easy' || r.botSkill === 'normal' || r.botSkill === 'hard') out.botSkill = r.botSkill;
  return out;
}

export function applySettingsPatch(current: RoomSettings, patch: SettingsPatch): RoomSettings {
  const { teamSizes, ...rest } = patch;
  return { ...current, ...rest, teamSizes: { ...current.teamSizes, ...teamSizes } };
}

export const defaultSettings = (): RoomSettings => applySettingsPatch(DEFAULT_SETTINGS, {});

/** How many combatants a room holds (spectators are extra). */
export function roomCapacity(s: RoomSettings): number {
  return s.mode === 'team' ? s.teamSizes.blue + s.teamSizes.red : s.maxPlayers;
}

export const combatants = (players: readonly PlayerInfo[]): PlayerInfo[] =>
  players.filter((p) => p.role === 'player');

export function teamCounts(players: readonly PlayerInfo[]): Record<TeamId, number> {
  const counts: Record<TeamId, number> = { blue: 0, red: 0 };
  for (const p of combatants(players)) if (p.team) counts[p.team] += 1;
  return counts;
}

/** Chooses a team for a new combatant: the preferred one if it has room, else the emptiest. */
export function pickTeam(
  players: readonly PlayerInfo[],
  s: RoomSettings,
  preferred?: TeamId,
): TeamId | null {
  if (s.mode !== 'team') return null;
  const counts = teamCounts(players);
  const free = (t: TeamId) => s.teamSizes[t] - counts[t];
  if (preferred && free(preferred) > 0) return preferred;
  const best = [...TEAM_IDS].sort((a, b) => free(b) - free(a))[0]!;
  return free(best) > 0 ? best : null;
}

/**
 * Makes team assignments consistent with the settings (mutates `players`).
 * Players keep their team when it still has space; everyone else is rebalanced.
 * Returns false when the combatants cannot fit.
 */
export function reconcileTeams(players: PlayerInfo[], s: RoomSettings): boolean {
  if (s.mode === 'ffa') {
    for (const p of players) p.team = null;
    return true;
  }
  const counts: Record<TeamId, number> = { blue: 0, red: 0 };
  const unassigned: PlayerInfo[] = [];
  for (const p of players) {
    if (p.role !== 'player') {
      p.team = null;
    } else if (p.team && counts[p.team] < s.teamSizes[p.team]) {
      counts[p.team] += 1;
    } else {
      unassigned.push(p);
    }
  }
  for (const p of unassigned) {
    const free = (t: TeamId) => s.teamSizes[t] - counts[t];
    const best = [...TEAM_IDS].sort((a, b) => free(b) - free(a))[0]!;
    if (free(best) <= 0) return false;
    p.team = best;
    counts[best] += 1;
  }
  return true;
}

export type StartCheck = { ok: true } | { ok: false; reason: string };

/** The one rule for "can this room start?". Used by the server to enforce and by the UI to explain. */
export function checkStart(
  room: Pick<RoomSnapshot, 'players' | 'settings' | 'hostId'>,
): StartCheck {
  const active = combatants(room.players);
  if (active.length < LIMITS.minPlayers) {
    return { ok: false, reason: 'Needs at least 2 combatants. Add a bot or invite a friend.' };
  }
  if (room.settings.mode === 'team') {
    const counts = teamCounts(room.players);
    for (const t of TEAM_IDS) {
      if (counts[t] < 1) return { ok: false, reason: `${TEAM_LABEL[t]} team needs a player.` };
    }
  }
  const waiting = active.filter((p) => !p.isBot && p.id !== room.hostId && !p.ready);
  if (waiting.length > 0) {
    const n = waiting.length;
    return { ok: false, reason: `Waiting for ${n} player${n > 1 ? 's' : ''} to get ready.` };
  }
  return { ok: true };
}
