import { describe, expect, it } from 'vitest';
import { TurnQueue, previewTurnOrder, type TurnEntry } from './turns';
import { checkStart, sanitizeName, sanitizeSettingsPatch } from './lobby';
import { defaultSettings } from './lobby';

const e = (id: string, team: 'blue' | 'red' | null): TurnEntry => ({ id, team });
const ids = (l: TurnEntry[]) => l.map((x) => x.id);

describe('TurnQueue', () => {
  it('alternates 3v3 as B1 R1 B2 R2 B3 R3', () => {
    const entries = [e('B1', 'blue'), e('B2', 'blue'), e('B3', 'blue'), e('R1', 'red'), e('R2', 'red'), e('R3', 'red')];
    expect(ids(previewTurnOrder(entries, 'team', 7))).toEqual(['B1', 'R1', 'B2', 'R2', 'B3', 'R3', 'B1']);
  });

  it('keeps alternating teams when sizes are uneven', () => {
    const entries = [e('B1', 'blue'), e('B2', 'blue'), e('R1', 'red'), e('R2', 'red'), e('R3', 'red')];
    expect(ids(previewTurnOrder(entries, 'team', 8))).toEqual(['B1', 'R1', 'B2', 'R2', 'B1', 'R3', 'B2', 'R1']);
  });

  it('skips eliminated players', () => {
    const entries = [e('B1', 'blue'), e('B2', 'blue'), e('R1', 'red'), e('R2', 'red')];
    const q = new TurnQueue(entries, 'team');
    const dead = new Set<string>();
    const alive = (id: string) => !dead.has(id);
    expect(q.next(alive)?.id).toBe('B1');
    expect(q.next(alive)?.id).toBe('R1');
    dead.add('R2');
    expect(q.next(alive)?.id).toBe('B2');
    expect(q.next(alive)?.id).toBe('R1');
  });

  it('cycles free-for-all in a fixed order and skips the dead', () => {
    const q = new TurnQueue([e('a', null), e('b', null), e('c', null)], 'ffa');
    const dead = new Set(['b']);
    const alive = (id: string) => !dead.has(id);
    expect([q.next(alive)?.id, q.next(alive)?.id, q.next(alive)?.id]).toEqual(['a', 'c', 'a']);
  });

  it('returns null when nobody is alive', () => {
    expect(new TurnQueue([e('a', null)], 'ffa').next(() => false)).toBeNull();
  });
});

describe('lobby rules', () => {
  it('sanitizes names', () => {
    expect(sanitizeName('  a\u0000b   c ')).toBe('ab c');
    expect(sanitizeName('')).toBe('Commander');
    expect(sanitizeName('x'.repeat(40))).toHaveLength(16);
  });

  it('clamps and filters hostile settings input', () => {
    const p = sanitizeSettingsPatch({ maxPlayers: 999, mapId: 'atlantis', turnSeconds: 7, wind: 'yes', teamSizes: { blue: -4, red: 3 } });
    expect(p).toEqual({ maxPlayers: 8, teamSizes: { blue: 1, red: 3 } });
  });

  it('needs a player on each team in team mode', () => {
    const settings = { ...defaultSettings(), mode: 'team' as const };
    const mk = (id: string, team: 'blue' | 'red') => ({ id, name: id, isBot: true, role: 'player' as const, team, ready: true, connected: true, tankClass: 'heavy' as const });
    expect(checkStart({ hostId: 'x', settings, players: [mk('a', 'blue'), mk('b', 'blue')] }).ok).toBe(false);
    expect(checkStart({ hostId: 'x', settings, players: [mk('a', 'blue'), mk('b', 'red')] }).ok).toBe(true);
  });
});
