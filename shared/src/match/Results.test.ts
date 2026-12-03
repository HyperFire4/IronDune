import { describe, expect, it } from 'vitest';
import { Match, type MatchPlayer } from './Match';
import { planShot } from './aiming';
import { AMMO, MATCH } from '../constants';
import { applySettingsPatch, defaultSettings } from '../gameRules/lobby';
import { parseClientMessage } from '../protocol/validate';
import { RoomManager } from '../rooms/RoomManager';
import type { ServerMessage } from '../protocol/messages';
import type { MatchInit, MatchSnapshot } from '../types';

const P = (id: string, team: 'blue' | 'red' | null = null, isBot = false): MatchPlayer => ({ id, name: id, team, isBot });
const cfg = (over = {}) => applySettingsPatch(defaultSettings(), { turnSeconds: 0, wind: false, ...over });
const finish = (m: Match) => { for (let i = 0; i < 30 * 40 && m.phase === 'flight'; i += 1) m.tick(1 / 30); };

function shootAt(m: Match, shooter: string, target: string): void {
  const s = m.peek();
  const me = s.tanks.find((t) => t.id === shooter)!;
  const foe = s.tanks.find((t) => t.id === target)!;
  const plan = planShot(m.init.terrain, me, foe, s.tanks, s.wind, (t) => t.id === me.id);
  m.setAim(shooter, plan.angle, plan.power);
  m.fire(shooter);
  finish(m);
}
const playOut = (m: Match, ids: [string, string]) => {
  for (let n = 0; n < 60 && m.phase !== 'over'; n += 1) {
    const me = m.current!;
    shootAt(m, me, me === ids[0] ? ids[1] : ids[0]);
  }
};

describe('match stats', () => {
  it('count shots, hits, damage, damage taken and kills, and add up', () => {
    const m = new Match([P('a'), P('b')], cfg());
    playOut(m, ['a', 'b']);
    const r = m.peek().result!;
    expect(r.stats.map((s) => s.id).sort()).toEqual(['a', 'b']);
    const [a, b] = ['a', 'b'].map((id) => r.stats.find((s) => s.id === id)!) as [typeof r.stats[0], typeof r.stats[0]];
    // In a two-player match, what one dealt the other took (self damage aside).
    expect(a.damage + b.selfDamage).toBe(b.taken);
    expect(b.damage + a.selfDamage).toBe(a.taken);
    // Nobody can lose more than the hit points they had.
    expect(a.taken).toBeLessThanOrEqual(MATCH.maxHp);
    expect(b.taken).toBeLessThanOrEqual(MATCH.maxHp);
    // The winner got the kill.
    const winner = r.stats.find((s) => s.id === r.winnerId)!;
    expect(winner.kills).toBe(1);
    expect(winner.damage).toBeGreaterThan(0);
    for (const s of r.stats) {
      expect(s.hits).toBeLessThanOrEqual(s.shots);
      expect(s.shots).toBeGreaterThan(0);
    }
  });

  it('record turns and how long the match took', () => {
    const m = new Match([P('a'), P('b')], cfg());
    for (let i = 0; i < 30 * 5; i += 1) m.tick(1 / 30);
    playOut(m, ['a', 'b']);
    const r = m.peek().result!;
    expect(r.turns).toBeGreaterThanOrEqual(2);
    expect(r.seconds).toBeGreaterThanOrEqual(5);
    const frozen = r.seconds;
    for (let i = 0; i < 30 * 10; i += 1) m.tick(1 / 30); // the clock stops when the match does
    expect(m.peek().result!.seconds).toBe(frozen);
  });

  it('shooting yourself shows as self damage and is not credited as damage dealt', () => {
    const m = new Match([P('a'), P('b')], cfg());
    m.setAim('a', 90, 22);
    m.fire('a');
    finish(m);
    // End the match so the stats are published.
    m.removePlayer('b');
    const a = m.peek().result!.stats.find((x) => x.id === 'a')!;
    expect(a.selfDamage).toBeGreaterThan(0);
    expect(a.damage).toBe(0);
    expect(a.hits).toBe(0);
    expect(a.shots).toBe(1);
  });

  it('a player who leaves still appears in the results', () => {
    const m = new Match([P('a'), P('b'), P('c')], cfg());
    m.removePlayer('c');
    m.removePlayer('b');
    expect(m.peek().result!.stats).toHaveLength(3);
  });
});

describe('craters are big enough to see', () => {
  it('a standard shell digs a hole well over a tank wide and deeper than the ground band', () => {
    expect(AMMO.standard.crater.radius * 2).toBeGreaterThan(MATCH.tankSpacing * 2);
    expect(AMMO.standard.crater.depth).toBeGreaterThan(MATCH.groundBand);
  });
});

describe('rematch', () => {
  /** A room with the human and a bot, played to the end with perfect shots from the human. */
  function finishedRoom() {
    const inbox: ServerMessage[] = [];
    const mgr = new RoomManager((_id, msg) => inbox.push(msg), () => 0.4);
    mgr.handle('h', { type: 'create', name: 'Hero', withBot: true, settings: { maxPlayers: 2, turnSeconds: 0, wind: false } });
    const me = (inbox.find((m) => m.type === 'joined') as Extract<ServerMessage, { type: 'joined' }>).playerId;
    mgr.handle('h', { type: 'startMatch' });
    const latest = () => (inbox.filter((m) => m.type === 'match').at(-1) as Extract<ServerMessage, { type: 'match' }>).state;
    const inits = () => inbox.filter((m) => m.type === 'matchInit').map((m) => (m as Extract<ServerMessage, { type: 'matchInit' }>).init);
    const errors = () => inbox.filter((m) => m.type === 'error') as Extract<ServerMessage, { type: 'error' }>[];
    let lastTurn = -1;
    for (let i = 0; i < 30 * 600 && !latest().result; i += 1) {
      mgr.tick(33);
      const s = latest();
      if (s.currentId === me && s.phase === 'aiming' && s.turn !== lastTurn) {
        lastTurn = s.turn;
        const mine = s.tanks.find((t) => t.id === me)!;
        const foe = s.tanks.find((t) => t.id !== me)!;
        const plan = planShot(inits().at(-1)!.terrain, mine, foe, s.tanks, s.wind, (t) => t.id === me);
        mgr.handle('h', { type: 'aim', angle: plan.angle, power: plan.power });
        mgr.handle('h', { type: 'fire' });
      }
    }
    return { mgr, inbox, latest, inits, errors, me };
  }

  it('is refused while the match is still going, and for people who are not the host', () => {
    const inbox: ServerMessage[] = [];
    const mgr = new RoomManager((_id, msg) => inbox.push(msg));
    mgr.handle('h', { type: 'create', name: 'Hero', withBot: true, settings: { maxPlayers: 2, turnSeconds: 0 } });
    mgr.handle('h', { type: 'startMatch' });
    inbox.length = 0;
    mgr.handle('h', { type: 'rematch' });
    expect(inbox.some((m) => m.type === 'error' && m.code === 'bad_state')).toBe(true);
    expect(inbox.some((m) => m.type === 'matchInit')).toBe(false);
    inbox.length = 0;
    mgr.handle('stranger', { type: 'rematch' });
    expect(inbox.some((m) => m.type === 'matchInit')).toBe(false);
  });

  it('starts a fresh match with the same players once the old one is over', () => {
    const { mgr, latest, inits, me } = finishedRoom();
    const before = latest();
    expect(before.result).not.toBeNull();
    const firstInit = inits().at(-1)!;
    mgr.handle('h', { type: 'rematch' });
    const init = inits().at(-1)!;
    const after = latest();
    expect(init.matchId).not.toBe(firstInit.matchId);
    expect(init.terrainVersion).toBe(0);
    expect(after.result).toBeNull();
    expect(after.phase).toBe('aiming');
    expect(after.tanks.map((t) => t.id).sort()).toEqual(before.tanks.map((t) => t.id).sort());
    expect(after.tanks.every((t) => t.alive && t.hp === MATCH.maxHp)).toBe(true);
    expect(after.tanks.some((t) => t.id === me)).toBe(true);
  });

  it('a rematch still plays: the bot takes its turns in the new match', () => {
    const { mgr, latest } = finishedRoom();
    mgr.handle('h', { type: 'rematch' });
    const turnsSeen = new Set<string>();
    for (let i = 0; i < 30 * 60 && turnsSeen.size < 2; i += 1) {
      mgr.tick(33);
      const s = latest();
      if (s.currentId) turnsSeen.add(s.currentId);
      if (s.currentId && s.phase === 'aiming' && s.tanks.find((t) => t.id === s.currentId)?.name === 'Hero') {
        mgr.handle('h', { type: 'endTurn' });
      }
    }
    expect(turnsSeen.size).toBe(2);
  });

  it('parses on the wire', () => {
    expect(parseClientMessage({ type: 'rematch' })).toEqual({ type: 'rematch' });
  });
});
