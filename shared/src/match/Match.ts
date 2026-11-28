import { MATCH, WORLD } from '../constants';
import { TurnQueue } from '../gameRules/turns';
import { generateTerrain, spawnPositions, surfaceAngle, surfaceSlope, surfaceY } from '../gameRules/terrain';
import type { MatchInit, MatchSnapshot, RoomSettings, TankState, TeamId } from '../types';

export interface MatchPlayer {
  id: string;
  name: string;
  team: TeamId | null;
  isBot: boolean;
}

interface Tank extends TankState {
  move: -1 | 0 | 1;
}

/**
 * The authoritative battle. Pure logic: no sockets, no timers, no rendering.
 * The host (Node server or the browser's offline mode) calls tick() with real elapsed time.
 */
export class Match {
  readonly init: MatchInit;
  private readonly terrain: number[];
  private readonly tanks = new Map<string, Tank>();
  private readonly queue: TurnQueue;
  private turn = 0;
  private currentId: string | null = null;
  private timeLeft: number | null = null;
  private wind = 0;
  private seq = 0;

  constructor(
    players: readonly MatchPlayer[],
    private readonly settings: RoomSettings,
    private readonly random: () => number = Math.random,
  ) {
    this.terrain = generateTerrain(settings.mapId);
    this.init = {
      mapId: settings.mapId,
      width: WORLD.width,
      height: WORLD.height,
      terrain: this.terrain,
      maxFuel: MATCH.maxFuel,
      maxHp: MATCH.maxHp,
    };
    const xs = spawnPositions(this.terrain, players.map((p) => p.team), settings.mode);
    players.forEach((p, i) => {
      const x = xs[i]!;
      this.tanks.set(p.id, {
        id: p.id,
        name: p.name,
        team: p.team,
        colorIndex: settings.mode === 'team' ? (p.team === 'red' ? 1 : 0) : i % 8,
        x,
        y: surfaceY(this.terrain, x),
        angle: surfaceAngle(this.terrain, x),
        facing: x < WORLD.width / 2 ? 1 : -1,
        hp: MATCH.maxHp,
        maxHp: MATCH.maxHp,
        fuel: MATCH.maxFuel,
        alive: true,
        moving: false,
        move: 0,
      });
    });
    this.queue = new TurnQueue(players.map((p) => ({ id: p.id, team: p.team })), settings.mode);
    this.beginTurn();
  }

  get current(): string | null {
    return this.currentId;
  }

  /** The current player's held direction. Ignored from anyone else. */
  setMove(playerId: string, move: -1 | 0 | 1): boolean {
    if (playerId !== this.currentId) return false;
    const t = this.tanks.get(playerId);
    if (!t || !t.alive) return false;
    t.move = move;
    return true;
  }

  endTurn(playerId: string): boolean {
    if (playerId !== this.currentId) return false;
    this.beginTurn();
    return true;
  }

  /** A player left. Their tank leaves the battle and the turn passes on if it was theirs. */
  removePlayer(playerId: string): void {
    const t = this.tanks.get(playerId);
    if (!t) return;
    t.alive = false;
    t.moving = false;
    t.move = 0;
    if (this.currentId === playerId) this.beginTurn();
  }

  /** Advances the simulation. Returns true when something visible changed. */
  tick(dt: number): boolean {
    let changed = false;
    const cur = this.currentId ? this.tanks.get(this.currentId) : undefined;
    if (cur?.alive) {
      const was = cur.moving;
      cur.moving = false;
      if (cur.move !== 0 && cur.fuel > 0) this.drive(cur, dt);
      if (cur.moving || was) changed = true;
    }
    if (this.timeLeft !== null && cur) {
      const before = Math.ceil(this.timeLeft);
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.beginTurn();
        return true;
      }
      if (Math.ceil(this.timeLeft) !== before) changed = true;
    }
    return changed;
  }

  snapshot(): MatchSnapshot {
    this.seq += 1;
    return {
      seq: this.seq,
      turn: this.turn,
      currentId: this.currentId,
      timeLeft: this.timeLeft === null ? null : Math.max(0, Math.round(this.timeLeft * 10) / 10),
      wind: this.wind,
      maxFuel: MATCH.maxFuel,
      tanks: [...this.tanks.values()].map(({ move: _move, ...t }) => ({
        ...t,
        x: Math.round(t.x * 100) / 100,
        y: Math.round(t.y * 100) / 100,
        angle: Math.round(t.angle * 1000) / 1000,
        fuel: Math.round(t.fuel * 10) / 10,
      })),
    };
  }

  // -------------------------------------------------------------- internals

  private beginTurn(): void {
    for (const t of this.tanks.values()) {
      t.move = 0;
      t.moving = false;
    }
    const next = this.queue.next((id) => this.tanks.get(id)?.alive === true);
    this.currentId = next?.id ?? null;
    this.turn += 1;
    if (next) this.tanks.get(next.id)!.fuel = MATCH.maxFuel;
    this.wind = this.settings.wind ? Math.round((this.random() * 2 - 1) * MATCH.windMax) : 0;
    this.timeLeft = next && this.settings.turnSeconds > 0 ? this.settings.turnSeconds : null;
  }

  private blocked(self: Tank, nx: number): boolean {
    for (const o of this.tanks.values()) {
      if (o === self || !o.alive) continue;
      const after = Math.abs(nx - o.x);
      if (after < MATCH.tankSpacing && after < Math.abs(self.x - o.x)) return true;
    }
    return false;
  }

  private drive(t: Tank, dt: number): void {
    t.facing = t.move === 1 ? 1 : -1;
    let dist = MATCH.moveSpeed * dt;
    let moved = false;
    while (dist > 1e-6 && t.fuel > 0) {
      const step = Math.min(2, dist);
      const nx = t.x + t.move * step;
      if (nx < MATCH.edgeMargin || nx > WORLD.width - MATCH.edgeMargin) break;
      if (this.blocked(t, nx)) break;
      const slope = surfaceSlope(this.terrain, nx);
      if (-slope * t.move > MATCH.maxClimb) break; // too steep to climb
      const cost = step * Math.sqrt(1 + slope * slope);
      if (cost > t.fuel) {
        t.x += t.move * step * (t.fuel / cost);
        t.fuel = 0;
        moved = true;
        break;
      }
      t.x = nx;
      t.fuel -= cost;
      dist -= step;
      moved = true;
    }
    if (moved) {
      t.y = surfaceY(this.terrain, t.x);
      t.angle = surfaceAngle(this.terrain, t.x);
      t.moving = true;
    }
  }
}
