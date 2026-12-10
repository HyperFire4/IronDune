import { describe, expect, it } from 'vitest';
import { RoomManager } from './RoomManager';
import type { ServerMessage } from '../protocol/messages';
import type { RoomSnapshot } from '../types';

function harness() {
  const inbox = new Map<string, ServerMessage[]>();
  const mgr = new RoomManager((id, msg) => {
    const list = inbox.get(id) ?? [];
    list.push(msg);
    inbox.set(id, list);
  });
  const msgs = (id: string) => inbox.get(id) ?? [];
  const room = (id: string): RoomSnapshot => {
    const m = [...msgs(id)].reverse().find((x) => x.type === 'joined' || x.type === 'room');
    if (!m || (m.type !== 'joined' && m.type !== 'room')) throw new Error('no room message');
    return m.room;
  };
  const lastError = (id: string) => {
    const m = [...msgs(id)].reverse().find((x) => x.type === 'error');
    return m && m.type === 'error' ? m : undefined;
  };
  return { mgr, msgs, room, lastError };
}

describe('RoomManager', () => {
  it('creates a room with a 4 letter code and makes the creator host', () => {
    const h = harness();
    h.mgr.handle('a', { type: 'create', name: 'Alice' });
    const r = h.room('a');
    expect(r.code).toMatch(/^[A-Z]{4}$/);
    expect(r.players).toHaveLength(1);
    expect(r.hostId).toBe(r.players[0]!.id);
  });

  it('joins by code, case-insensitively, and rejects unknown codes', () => {
    const h = harness();
    h.mgr.handle('a', { type: 'create', name: 'Alice' });
    const code = h.room('a').code;
    h.mgr.handle('b', { type: 'join', code: code.toLowerCase(), name: 'Bob' });
    expect(h.room('b').players).toHaveLength(2);
    expect(h.room('a').players).toHaveLength(2);
    h.mgr.handle('c', { type: 'join', code: 'ZZZZ', name: 'Cy' });
    expect(h.lastError('c')?.code).toBe('not_found');
  });

  it('blocks joining twice from one connection', () => {
    const h = harness();
    h.mgr.handle('a', { type: 'create', name: 'Alice' });
    h.mgr.handle('a', { type: 'create', name: 'Alice' });
    expect(h.lastError('a')?.code).toBe('already_in_room');
  });

  it('gives duplicate names a suffix', () => {
    const h = harness();
    h.mgr.handle('a', { type: 'create', name: 'Sam' });
    h.mgr.handle('b', { type: 'join', code: h.room('a').code, name: 'Sam' });
    expect(h.room('b').players.map((p) => p.name)).toEqual(['Sam', 'Sam 2']);
  });

  it('balances teams automatically and enforces team size', () => {
    const h = harness();
    h.mgr.handle('a', {
      type: 'create', name: 'A',
      settings: { mode: 'team', teamSizes: { blue: 1, red: 2 } },
    });
    const code = h.room('a').code;
    h.mgr.handle('b', { type: 'join', code, name: 'B' });
    h.mgr.handle('c', { type: 'join', code, name: 'C' });
    const teams = h.room('a').players.map((p) => p.team);
    expect(teams.filter((t) => t === 'blue')).toHaveLength(1);
    expect(teams.filter((t) => t === 'red')).toHaveLength(2);
    h.mgr.handle('d', { type: 'join', code, name: 'D' });
    expect(h.lastError('d')?.code).toBe('room_full');
    h.mgr.handle('c', { type: 'setTeam', team: 'blue' });
    expect(h.lastError('c')?.code).toBe('team_full');
  });

  it('v1.8: the host can move players and bots between teams, and swap when a team is full', () => {
    const h = harness();
    h.mgr.handle('a', { type: 'create', name: 'A', settings: { mode: 'team', teamSizes: { blue: 2, red: 2 } } });
    const code = h.room('a').code;
    h.mgr.handle('b', { type: 'join', code, name: 'B' });
    h.mgr.handle('a', { type: 'addBot' });
    const byName = (n: string) => h.room('a').players.find((p) => p.name === n || (n === 'bot' && p.isBot))!;
    const teamOf = (n: string) => byName(n).team;
    // B is not the host: it cannot move anyone else.
    h.mgr.handle('b', { type: 'setTeam', team: teamOf('A') === 'blue' ? 'red' : 'blue', playerId: byName('A').id });
    expect(h.lastError('b')?.code).toBe('not_host');
    // The host moves the bot to whichever team has room.
    const bot = byName('bot');
    const counts = () => {
      const ps = h.room('a').players;
      return { blue: ps.filter((p) => p.team === 'blue').length, red: ps.filter((p) => p.team === 'red').length };
    };
    const open = counts().blue < 2 ? 'blue' : 'red';
    if (bot.team !== open) {
      h.mgr.handle('a', { type: 'setTeam', team: open, playerId: bot.id });
      expect(byName('bot').team).toBe(open);
    }
    // Fill the teams 2 v 2, then swap B with someone on the other team.
    h.mgr.handle('a', { type: 'addBot' });
    expect(counts()).toEqual({ blue: 2, red: 2 });
    const b = byName('B');
    const other = b.team === 'blue' ? 'red' : 'blue';
    const partner = h.room('a').players.find((p) => p.team === other)!;
    h.mgr.handle('a', { type: 'setTeam', team: other, playerId: b.id });
    expect(h.lastError('a')?.code).toBe('team_full');
    h.mgr.handle('a', { type: 'setTeam', team: other, playerId: b.id, swapWith: partner.id });
    expect(byName('B').team).toBe(other);
    expect(h.room('a').players.find((p) => p.id === partner.id)!.team).toBe(b.team);
    expect(counts()).toEqual({ blue: 2, red: 2 });
  });

  it('v1.8: the host can shuffle teams, keeping them even', () => {
    const h = harness();
    h.mgr.handle('a', { type: 'create', name: 'A', settings: { mode: 'team', teamSizes: { blue: 2, red: 2 } } });
    h.mgr.handle('b', { type: 'join', code: h.room('a').code, name: 'B' });
    h.mgr.handle('a', { type: 'addBot' });
    h.mgr.handle('a', { type: 'addBot' });
    h.mgr.handle('b', { type: 'shuffleTeams' });
    expect(h.lastError('b')?.code).toBe('not_host');
    for (let i = 0; i < 5; i += 1) {
      h.mgr.handle('a', { type: 'shuffleTeams' });
      const ps = h.room('a').players;
      expect(ps.filter((p) => p.team === 'blue')).toHaveLength(2);
      expect(ps.filter((p) => p.team === 'red')).toHaveLength(2);
    }
  });

  it('only the host can change settings', () => {
    const h = harness();
    h.mgr.handle('a', { type: 'create', name: 'A' });
    h.mgr.handle('b', { type: 'join', code: h.room('a').code, name: 'B' });
    h.mgr.handle('b', { type: 'updateSettings', settings: { mapId: 'canyon' } });
    expect(h.lastError('b')?.code).toBe('not_host');
    h.mgr.handle('a', { type: 'updateSettings', settings: { mapId: 'canyon' } });
    expect(h.room('b').settings.mapId).toBe('canyon');
  });

  it('refuses to shrink the room below the current player count', () => {
    const h = harness();
    h.mgr.handle('a', { type: 'create', name: 'A', settings: { maxPlayers: 4 } });
    const code = h.room('a').code;
    for (const c of ['b', 'c', 'd']) h.mgr.handle(c, { type: 'join', code, name: c });
    h.mgr.handle('a', { type: 'updateSettings', settings: { maxPlayers: 2 } });
    expect(h.lastError('a')?.code).toBe('too_many_players');
  });

  it('requires ready players and 2 combatants before starting', () => {
    const h = harness();
    h.mgr.handle('a', { type: 'create', name: 'A' });
    h.mgr.handle('a', { type: 'startMatch' });
    expect(h.lastError('a')?.code).toBe('cannot_start');
    h.mgr.handle('b', { type: 'join', code: h.room('a').code, name: 'B' });
    h.mgr.handle('a', { type: 'startMatch' });
    expect(h.lastError('a')?.message).toMatch(/Waiting for 1 player/);
    h.mgr.handle('b', { type: 'setReady', ready: true });
    h.mgr.handle('a', { type: 'startMatch' });
    expect(h.room('a').status).toBe('in-match');
  });

  it('solo-vs-bot rooms can start immediately', () => {
    const h = harness();
    h.mgr.handle('a', { type: 'create', name: 'A', withBot: true });
    expect(h.room('a').players.filter((p) => p.isBot)).toHaveLength(1);
    h.mgr.handle('a', { type: 'startMatch' });
    expect(h.room('a').status).toBe('in-match');
  });

  it('late joiners become spectators and cannot affect the match', () => {
    const h = harness();
    h.mgr.handle('a', { type: 'create', name: 'A', withBot: true });
    h.mgr.handle('a', { type: 'startMatch' });
    h.mgr.handle('s', { type: 'join', code: h.room('a').code, name: 'Spec' });
    const spec = h.room('s').players.find((p) => p.name === 'Spec')!;
    expect(spec.role).toBe('spectator');
    h.mgr.handle('s', { type: 'startMatch' });
    expect(h.lastError('s')?.code).toBe('not_host');
    h.mgr.handle('s', { type: 'setReady', ready: true });
    expect(h.lastError('s')?.code).toBe('bad_state');
  });

  it('seats spectators when returning to the lobby if there is room', () => {
    const h = harness();
    h.mgr.handle('a', { type: 'create', name: 'A', withBot: true, settings: { maxPlayers: 3 } });
    h.mgr.handle('a', { type: 'startMatch' });
    h.mgr.handle('s', { type: 'join', code: h.room('a').code, name: 'Spec' });
    h.mgr.handle('a', { type: 'returnToLobby' });
    const r = h.room('a');
    expect(r.status).toBe('lobby');
    expect(r.players.find((p) => p.name === 'Spec')!.role).toBe('player');
  });

  it('migrates the host and deletes empty rooms', () => {
    const h = harness();
    h.mgr.handle('a', { type: 'create', name: 'A' });
    const code = h.room('a').code;
    h.mgr.handle('b', { type: 'join', code, name: 'B' });
    h.mgr.handle('a', { type: 'leave' });
    const r = h.room('b');
    expect(r.players).toHaveLength(1);
    expect(r.hostId).toBe(r.players[0]!.id);
    h.mgr.disconnect('b');
    // A dropped connection holds the seat for a while, then the empty room goes.
    expect(h.mgr.roomCount).toBe(1);
    h.mgr.tick(100_000);
    expect(h.mgr.roomCount).toBe(0);
  });

  it('kicks players and tells them why', () => {
    const h = harness();
    h.mgr.handle('a', { type: 'create', name: 'A' });
    h.mgr.handle('b', { type: 'join', code: h.room('a').code, name: 'B' });
    const bId = h.room('b').players.find((p) => p.name === 'B')!.id;
    h.mgr.handle('a', { type: 'kick', playerId: bId });
    expect(h.msgs('b').at(-1)).toEqual({ type: 'left', reason: 'kicked' });
    expect(h.room('a').players).toHaveLength(1);
  });
});
