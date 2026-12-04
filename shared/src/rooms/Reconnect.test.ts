import { describe, expect, it } from 'vitest';
import { RECONNECT } from '../constants';
import type { ServerMessage } from '../protocol/messages';
import type { RoomSnapshot } from '../types';
import { RoomManager } from './RoomManager';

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
  const joined = (id: string) => {
    const m = [...msgs(id)].reverse().find((x) => x.type === 'joined');
    if (!m || m.type !== 'joined') throw new Error('not joined');
    return m;
  };
  const lastError = (id: string) => {
    const m = [...msgs(id)].reverse().find((x) => x.type === 'error');
    return m && m.type === 'error' ? m : undefined;
  };
  const latestMatch = (id: string) => {
    const m = [...msgs(id)].reverse().find((x) => x.type === 'match');
    return m && m.type === 'match' ? m.state : undefined;
  };
  return { mgr, msgs, room, joined, lastError, latestMatch };
}

/** Two humans in a running match, A's turn first or second. */
function runningMatch() {
  const h = harness();
  h.mgr.handle('a', { type: 'create', name: 'A' });
  const code = h.room('a').code;
  h.mgr.handle('b', { type: 'join', code, name: 'B' });
  h.mgr.handle('b', { type: 'setReady', ready: true });
  h.mgr.handle('a', { type: 'startMatch' });
  return { h, code };
}

describe('Reconnect', () => {
  it('gives every human a private token and marks bots as connected', () => {
    const h = harness();
    h.mgr.handle('a', { type: 'create', name: 'A', withBot: true });
    const j = h.joined('a');
    expect(j.token.length).toBeGreaterThan(8);
    expect(j.room.players.every((p) => p.connected)).toBe(true);
  });

  it('holds a dropped player\'s seat and lets them take it back with the token', () => {
    const { h, code } = runningMatch();
    const a = h.joined('a');
    h.mgr.disconnect('a');
    const seen = h.room('b').players.find((p) => p.id === a.playerId)!;
    expect(seen.connected).toBe(false);

    h.mgr.handle('a2', { type: 'resume', code, playerId: a.playerId, token: a.token });
    const back = h.joined('a2');
    expect(back.playerId).toBe(a.playerId);
    expect(back.room.status).toBe('in-match');
    expect(h.msgs('a2').some((m) => m.type === 'matchInit')).toBe(true);
    expect(h.room('b').players.find((p) => p.id === a.playerId)!.connected).toBe(true);
    // Still the host, still in the match.
    expect(back.room.hostId).toBe(a.playerId);
  });

  it('refuses a wrong token or an unknown room', () => {
    const { h, code } = runningMatch();
    const a = h.joined('a');
    h.mgr.disconnect('a');
    h.mgr.handle('x', { type: 'resume', code, playerId: a.playerId, token: 'nope' });
    expect(h.lastError('x')?.code).toBe('resume_failed');
    h.mgr.handle('y', { type: 'resume', code: 'ZZZZ', playerId: a.playerId, token: a.token });
    expect(h.lastError('y')?.code).toBe('resume_failed');
  });

  it('removes the player for good once the grace time runs out', () => {
    const { h, code } = runningMatch();
    const a = h.joined('a');
    h.mgr.disconnect('a');
    for (let t = 0; t < RECONNECT.graceSeconds + 2; t += 1) h.mgr.tick(1000);
    const r = h.room('b');
    expect(r.players.some((p) => p.id === a.playerId)).toBe(false);
    expect(r.hostId).toBe(h.joined('b').playerId);
    h.mgr.handle('a3', { type: 'resume', code, playerId: a.playerId, token: a.token });
    expect(h.lastError('a3')?.code).toBe('resume_failed');
  });

  it('skips the turn of a player who is away', () => {
    const { h } = runningMatch();
    const s0 = h.latestMatch('b')!;
    const cur = s0.currentId!;
    const curConn = h.joined('a').playerId === cur ? 'a' : 'b';
    const other = curConn === 'a' ? 'b' : 'a';
    h.mgr.disconnect(curConn);
    for (let t = 0; t < (RECONNECT.awayTurnSeconds + 1) * 10; t += 1) h.mgr.tick(100);
    const s1 = h.latestMatch(other)!;
    expect(s1.currentId).not.toBe(cur);
    expect(s1.turn).toBeGreaterThan(s0.turn);
  });

  it('pauses the match while nobody is connected', () => {
    const { h, code } = runningMatch();
    const a = h.joined('a');
    const before = h.latestMatch('a')!;
    h.mgr.disconnect('a');
    h.mgr.disconnect('b');
    for (let t = 0; t < 40; t += 1) h.mgr.tick(1000);
    h.mgr.handle('a2', { type: 'resume', code, playerId: a.playerId, token: a.token });
    const after = h.latestMatch('a2')!;
    expect(after.turn).toBe(before.turn);
  });

  it('a newer connection replaces an old one that has not noticed it died', () => {
    const { h, code } = runningMatch();
    const a = h.joined('a');
    h.mgr.handle('a2', { type: 'resume', code, playerId: a.playerId, token: a.token });
    expect(h.joined('a2').playerId).toBe(a.playerId);
    // The old socket finally closes: that must not mark the player as away.
    h.mgr.disconnect('a');
    expect(h.room('b').players.find((p) => p.id === a.playerId)!.connected).toBe(true);
  });
});

describe('Spectators', () => {
  it('can join a lobby as a watcher, and is not given a seat after the match', () => {
    const h = harness();
    h.mgr.handle('a', { type: 'create', name: 'A', withBot: true });
    const code = h.room('a').code;
    h.mgr.handle('s', { type: 'join', code, name: 'Watcher', spectate: true });
    const me = h.room('s').players.find((p) => p.name === 'Watcher')!;
    expect(me.role).toBe('spectator');
    h.mgr.handle('a', { type: 'startMatch' });
    expect(h.room('s').status).toBe('in-match');
    expect(h.msgs('s').some((m) => m.type === 'matchInit')).toBe(true);
    h.mgr.handle('a', { type: 'returnToLobby' });
    expect(h.room('s').players.find((p) => p.name === 'Watcher')!.role).toBe('spectator');
  });

  it('switches between playing and watching in the lobby', () => {
    const h = harness();
    h.mgr.handle('a', { type: 'create', name: 'A', settings: { maxPlayers: 2 } });
    const code = h.room('a').code;
    h.mgr.handle('b', { type: 'join', code, name: 'B' });
    h.mgr.handle('b', { type: 'setRole', role: 'spectator' });
    expect(h.room('b').players.find((p) => p.name === 'B')!.role).toBe('spectator');
    h.mgr.handle('c', { type: 'join', code, name: 'C' });
    expect(h.room('c').players.find((p) => p.name === 'C')!.role).toBe('player');
    h.mgr.handle('b', { type: 'setRole', role: 'player' });
    expect(h.lastError('b')?.code).toBe('room_full');
  });

  it('spectators cannot act in the match', () => {
    const h = harness();
    h.mgr.handle('a', { type: 'create', name: 'A', withBot: true });
    const code = h.room('a').code;
    h.mgr.handle('s', { type: 'join', code, name: 'S', spectate: true });
    h.mgr.handle('a', { type: 'startMatch' });
    const before = h.latestMatch('s')!;
    h.mgr.handle('s', { type: 'fire' });
    h.mgr.handle('s', { type: 'endTurn' });
    h.mgr.tick(33);
    expect(h.latestMatch('s')!.turn).toBe(before.turn);
  });
});

describe('Reconnect with spectators', () => {
  it('a spectator alone does not keep the match running while every player is away', () => {
    const h = harness();
    h.mgr.handle('a', { type: 'create', name: 'A', withBot: true });
    const code = h.room('a').code;
    h.mgr.handle('s', { type: 'join', code, name: 'S', spectate: true });
    h.mgr.handle('a', { type: 'startMatch' });
    const before = h.latestMatch('s')!;
    h.mgr.disconnect('a');
    for (let t = 0; t < 40; t += 1) h.mgr.tick(1000);
    expect(h.latestMatch('s')!.turn).toBe(before.turn);
  });
});
