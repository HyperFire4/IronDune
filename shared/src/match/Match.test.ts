import { describe, expect, it } from 'vitest';
import { Match, type MatchPlayer } from './Match';
import { BotBrain } from './bot';
import { MATCH, WORLD } from '../constants';
import { defaultSettings, applySettingsPatch } from '../gameRules/lobby';
import { generateTerrain, surfaceSlope } from '../gameRules/terrain';
import { isVoid, layoutFor } from '../gameRules/mapLayout';
import { MAP_IDS } from '../constants';
import { RoomManager } from '../rooms/RoomManager';
import type { ServerMessage } from '../protocol/messages';

const P = (id: string, team: 'blue' | 'red' | null = null, isBot = false): MatchPlayer => ({ id, name: id, team, isBot });
const ffa = (over = {}) => applySettingsPatch(defaultSettings(), { turnSeconds: 0, wind: false, ...over });
const run = (m: Match, seconds: number) => { for (let i = 0; i < seconds * 30; i += 1) m.tick(1 / 30); };

describe('terrain', () => {
  it.each(MAP_IDS)('%s is deterministic and every slope is climbable', (id) => {
    const a = generateTerrain(id), b = generateTerrain(id);
    expect(a).toEqual(b);
    expect(a).toHaveLength(WORLD.width + 1);
    // Walls of buildings and the edges of gaps are meant to be impassable; everything else is climbable.
    const special = layoutFor(id).structures.map((s) => [s.from - 12, s.to + 12] as const);
    const nearGap = (x: number) => a.slice(Math.max(0, x - 12), x + 13).some((v) => isVoid(v));
    let worst = 0;
    for (let x = 20; x < WORLD.width - 20; x += 4) {
      if (nearGap(x) || special.some(([f, t]) => x >= f && x <= t)) continue;
      worst = Math.max(worst, Math.abs(surfaceSlope(a, x)));
    }
    expect(worst).toBeLessThan(MATCH.maxClimb);
    const solid = a.filter((v) => !isVoid(v));
    expect(Math.min(...solid)).toBeGreaterThan(150);
    expect(Math.max(...solid)).toBeLessThan(WORLD.height - 100);
  });
});

describe('Match', () => {
  it('spawns teams on opposite sides, apart from each other, on the ground', () => {
    const players = [P('b1', 'blue'), P('b2', 'blue'), P('b3', 'blue'), P('r1', 'red'), P('r2', 'red'), P('r3', 'red')];
    const m = new Match(players, ffa({ mode: 'team' }));
    const s = m.snapshot();
    const blue = s.tanks.filter((t) => t.team === 'blue'), red = s.tanks.filter((t) => t.team === 'red');
    expect(Math.max(...blue.map((t) => t.x))).toBeLessThan(WORLD.width / 2);
    expect(Math.min(...red.map((t) => t.x))).toBeGreaterThan(WORLD.width / 2);
    const xs = s.tanks.map((t) => t.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i += 1) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(MATCH.tankSpacing);
  });

  it('only the current player can move, and turns alternate B1 R1 B2 R2', () => {
    const m = new Match([P('b1', 'blue'), P('b2', 'blue'), P('r1', 'red'), P('r2', 'red')], ffa({ mode: 'team' }));
    expect(m.current).toBe('b1');
    expect(m.setMove('r1', 1)).toBe(false);
    expect(m.endTurn('r1')).toBe(false);
    const order: (string | null)[] = [m.current];
    for (let i = 0; i < 5; i += 1) { m.endTurn(m.current!); order.push(m.current); }
    expect(order).toEqual(['b1', 'r1', 'b2', 'r2', 'b1', 'r1']);
  });

  it('moving spends fuel, stops at zero, and fuel refills next turn', () => {
    const m = new Match([P('a'), P('b')], ffa());
    const before = m.snapshot().tanks[0]!;
    m.setMove('a', before.x < WORLD.width / 2 ? 1 : -1);
    run(m, 1);
    const mid = m.snapshot().tanks[0]!;
    expect(mid.fuel).toBeLessThan(MATCH.maxFuel);
    expect(mid.moving).toBe(true);
    run(m, 10);
    const done = m.snapshot().tanks[0]!;
    expect(done.fuel).toBe(0);
    const x = done.x; run(m, 1);
    expect(m.snapshot().tanks[0]!.x).toBe(x);
    m.endTurn('a'); m.endTurn('b');
    expect(m.snapshot().tanks[0]!.fuel).toBe(MATCH.maxFuel);
  });

  it('keeps tanks on the ground and inside the world', () => {
    const m = new Match([P('a'), P('b')], ffa({ mapId: 'canyon' }));
    m.setMove('a', -1);
    run(m, 30);
    const t = m.snapshot().tanks[0]!;
    expect(t.x).toBeGreaterThanOrEqual(MATCH.edgeMargin - 0.01);
    const ground = generateTerrain('canyon')[Math.round(t.x)]!;
    expect(Math.abs(t.y - ground)).toBeLessThan(1.5);
  });

  it('tanks cannot drive through each other', () => {
    const m = new Match([P('a'), P('b')], ffa());
    const [a, b] = m.snapshot().tanks;
    m.setMove('a', a!.x < b!.x ? 1 : -1);
    run(m, 20);
    const s = m.snapshot().tanks;
    expect(Math.abs(s[0]!.x - s[1]!.x)).toBeGreaterThanOrEqual(MATCH.tankSpacing - 0.5);
  });

  it('the turn timer passes the turn on', () => {
    const m = new Match([P('a'), P('b')], ffa({ turnSeconds: 20 }));
    expect(m.current).toBe('a');
    run(m, 20.5);
    expect(m.current).toBe('b');
    expect(m.snapshot().timeLeft).toBeGreaterThan(18);
  });

  it('a player who leaves hands over the turn', () => {
    const m = new Match([P('a'), P('b'), P('c')], ffa());
    m.removePlayer('a');
    expect(m.current).toBe('b');
    expect(m.snapshot().tanks.find((t) => t.id === 'a')!.alive).toBe(false);
  });

  it('wind stays within limits and is zero when disabled', () => {
    const windy = new Match([P('a'), P('b')], ffa({ wind: true }));
    for (let i = 0; i < 30; i += 1) { windy.endTurn(windy.current!); expect(Math.abs(windy.snapshot().wind)).toBeLessThanOrEqual(MATCH.windMax); }
    expect(new Match([P('a'), P('b')], ffa()).snapshot().wind).toBe(0);
  });

  it('a bot takes its turn on its own', () => {
    const m = new Match([P('h'), P('bot', null, true)], ffa());
    const brain = new BotBrain(Math.random);
    m.endTurn('h');
    expect(m.current).toBe('bot');
    for (let i = 0; i < 30 * 15 && m.current === 'bot'; i += 1) { brain.update(m, 'bot', 1 / 30); m.tick(1 / 30); }
    expect(m.current).toBe('h');
  });
});

describe('RoomManager running a match', () => {
  it('sends init + state, ignores strangers, and lets bots keep the game moving', () => {
    const inbox: ServerMessage[] = [];
    const specInbox: ServerMessage[] = [];
    const mgr = new RoomManager((id, m) => (id === 'h' ? inbox : specInbox).push(m));
    mgr.handle('h', { type: 'create', name: 'Hero', withBot: true });
    mgr.handle('h', { type: 'startMatch' });
    expect(inbox.some((m) => m.type === 'matchInit')).toBe(true);
    expect(inbox.some((m) => m.type === 'match')).toBe(true);
    mgr.handle('s', { type: 'join', code: (inbox.find((m) => m.type === 'joined') as any).room.code, name: 'Spec' });
    expect(specInbox.map((m) => m.type)).toEqual(expect.arrayContaining(['matchInit', 'match', 'joined']));
    // spectator input is ignored, host input is accepted
    mgr.handle('s', { type: 'input', move: 1 });
    mgr.handle('s', { type: 'endTurn' });
    mgr.handle('h', { type: 'endTurn' });
    for (let i = 0; i < 30 * 12; i += 1) mgr.tick(33);
    const states = inbox.filter((m) => m.type === 'match') as Extract<ServerMessage, { type: 'match' }>[];
    const turns = new Set(states.map((m) => m.state.turn));
    expect(turns.size).toBeGreaterThan(2);
  });
});
