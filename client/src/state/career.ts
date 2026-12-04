import { useSyncExternalStore } from 'react';
import type { MapId, MatchResult, MatchSnapshot } from '@irondune/shared';

/**
 * Your service record: totals across every match you played on this device, online and against
 * the bot. Kept in localStorage only; nothing is sent anywhere.
 */
export interface Career {
  matches: number;
  wins: number;
  draws: number;
  /** Of those, matches against bots only (offline practice). */
  botMatches: number;
  botWins: number;
  shots: number;
  hits: number;
  damage: number;
  kills: number;
  bestDamage: number;
  streak: number;
  bestStreak: number;
  maps: Partial<Record<MapId, number>>;
  /** The last match counted, so a rematch screen re-render cannot count it twice. */
  lastMatch: string;
}

const KEY = 'irondune.career.v1';

const empty = (): Career => ({
  matches: 0, wins: 0, draws: 0, botMatches: 0, botWins: 0, shots: 0, hits: 0, damage: 0, kills: 0,
  bestDamage: 0, streak: 0, bestStreak: 0, maps: {}, lastMatch: '',
});

function load(): Career {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...empty(), ...(JSON.parse(raw) as Partial<Career>) } : empty();
  } catch {
    return empty();
  }
}

let current = load();
const listeners = new Set<() => void>();

function save(next: Career): void {
  current = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* private mode */
  }
  listeners.forEach((l) => l());
}

/** Adds a finished match to the record. Safe to call more than once for the same match. */
export function recordMatch(matchId: string, mapId: MapId, state: MatchSnapshot, result: MatchResult, selfId: string, vsBotsOnly: boolean): void {
  if (current.lastMatch === matchId) return;
  const me = state.tanks.find((t) => t.id === selfId);
  const stats = result.stats.find((s) => s.id === selfId);
  if (!me || !stats) return; // watching, not playing
  const draw = result.winnerId === null && result.winnerTeam === null;
  const won = result.winnerId === selfId || (result.winnerTeam !== null && result.winnerTeam === me.team);
  const c = { ...current, maps: { ...current.maps } };
  c.lastMatch = matchId;
  c.matches += 1;
  if (won) c.wins += 1;
  if (draw) c.draws += 1;
  if (vsBotsOnly) {
    c.botMatches += 1;
    if (won) c.botWins += 1;
  }
  c.shots += stats.shots;
  c.hits += stats.hits;
  c.damage += stats.damage;
  c.kills += stats.kills;
  c.bestDamage = Math.max(c.bestDamage, stats.damage);
  c.streak = won ? c.streak + 1 : 0;
  c.bestStreak = Math.max(c.bestStreak, c.streak);
  c.maps[mapId] = (c.maps[mapId] ?? 0) + 1;
  save(c);
}

export function resetCareer(): void {
  save(empty());
}

export function useCareer(): Career {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
}
