import { AIM, AMMO, CRATER_MIN_SCALE, MATCH, SHELL, WORLD, type AmmoId, type AmmoSpec } from '../constants';
import {
  clamp, damageAt, facingForAngle, groundCrossing, launch, muzzlePoint, outOfBounds, stepShell,
  tankHitCenter, walkY,
} from '../gameRules/ballistics';
import { carveCrater } from '../gameRules/craters';
import { TurnQueue } from '../gameRules/turns';
import { generateTerrain, spawnPositions, surfaceAngle, surfaceSlope, surfaceY } from '../gameRules/terrain';
import type {
  BlastEvent, BlastHit, Crater, MatchInit, MatchPhase, MatchResult, MatchSnapshot, PlayerStats, RoomSettings, ShellState,
  TankState, TeamId,
} from '../types';

export interface MatchPlayer {
  id: string;
  name: string;
  team: TeamId | null;
  isBot: boolean;
}

interface Tank extends TankState {
  move: -1 | 0 | 1;
}

interface Shell extends ShellState {
  age: number;
}

interface KeptBlast extends BlastEvent {
  age: number;
}

type Stage = 'aiming' | 'flight' | 'settle' | 'over';

/** Every match gets its own number, whatever the random source is doing. */
let nextMatchId = Date.now() % 1_000_000_000;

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
  private stage: Stage = 'aiming';
  private shells: Shell[] = [];
  private blasts: KeptBlast[] = [];
  private nextShellId = 1;
  private nextBlastId = 1;
  private stepAcc = 0;
  private settleLeft = 0;
  private result: MatchResult | null = null;
  private readonly stats = new Map<string, PlayerStats>();
  private elapsed = 0;

  constructor(
    players: readonly MatchPlayer[],
    private readonly settings: RoomSettings,
    private readonly random: () => number = Math.random,
  ) {
    this.terrain = generateTerrain(settings.mapId);
    this.init = {
      matchId: (nextMatchId += 1),
      mapId: settings.mapId,
      width: WORLD.width,
      height: WORLD.height,
      terrain: this.terrain,
      terrainVersion: 0,
      maxFuel: MATCH.maxFuel,
      maxHp: MATCH.maxHp,
    };
    const xs = spawnPositions(this.terrain, players.map((p) => p.team), settings.mode);
    players.forEach((p, i) => {
      this.stats.set(p.id, { id: p.id, shots: 0, hits: 0, damage: 0, taken: 0, kills: 0, selfDamage: 0 });
      const x = xs[i]!;
      const facing: 1 | -1 = x < WORLD.width / 2 ? 1 : -1;
      this.tanks.set(p.id, {
        id: p.id,
        name: p.name,
        team: p.team,
        colorIndex: settings.mode === 'team' ? (p.team === 'red' ? 1 : 0) : i % 8,
        x,
        y: surfaceY(this.terrain, x),
        angle: surfaceAngle(this.terrain, x),
        facing,
        hp: MATCH.maxHp,
        maxHp: MATCH.maxHp,
        fuel: MATCH.maxFuel,
        alive: true,
        moving: false,
        aim: facing === 1 ? AIM.startAngle : 180 - AIM.startAngle,
        power: AIM.startPower,
        move: 0,
      });
    });
    this.queue = new TurnQueue(players.map((p) => ({ id: p.id, team: p.team })), settings.mode);
    this.beginTurn();
  }

  get current(): string | null {
    return this.currentId;
  }

  get phase(): MatchPhase {
    return this.stage === 'aiming' ? 'aiming' : this.stage === 'over' ? 'over' : 'flight';
  }

  /** The current player's held direction. Ignored from anyone else, and once a shot is away. */
  setMove(playerId: string, move: -1 | 0 | 1): boolean {
    const t = this.activeTank(playerId);
    if (!t) return false;
    t.move = move;
    return true;
  }

  /** Barrel angle (degrees) and power. Both are clamped, so any number is safe to send. */
  setAim(playerId: string, angle: number, power: number): boolean {
    const t = this.activeTank(playerId);
    if (!t || !Number.isFinite(angle) || !Number.isFinite(power)) return false;
    t.aim = Math.round(clamp(angle, AIM.minAngle, AIM.maxAngle) * 10) / 10;
    t.power = Math.round(clamp(power, AIM.minPower, AIM.maxPower) * 10) / 10;
    t.facing = facingForAngle(t.aim, t.facing);
    return true;
  }

  /** One shell per turn. The turn passes on by itself once the shell has landed. */
  fire(playerId: string, ammo: AmmoId = 'standard'): boolean {
    if (!(ammo in AMMO)) return false;
    const t = this.activeTank(playerId);
    if (!t) return false;
    t.move = 0;
    t.moving = false;
    this.stats.get(t.id)!.shots += 1;
    const from = muzzlePoint(this.terrain, t.x, t.facing, t.aim);
    const p = launch(from, t.aim, t.power);
    this.shells.push({ id: this.nextShellId++, owner: t.id, x: p.x, y: p.y, vx: p.vx, vy: p.vy, ammo, age: 0 });
    this.stage = 'flight';
    this.stepAcc = 0;
    return true;
  }

  endTurn(playerId: string): boolean {
    if (this.stage !== 'aiming' || playerId !== this.currentId) return false;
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
    if (this.stage === 'over') return;
    if (this.stage === 'aiming') {
      if (this.checkOver()) return;
      if (this.currentId === playerId) this.beginTurn();
    }
    // During flight or settle the turn passes on when the shot has played out.
  }

  /** Advances the simulation. Returns true when something visible changed. */
  tick(dt: number): boolean {
    if (this.stage !== 'over') this.elapsed += dt;
    let changed = this.ageBlasts(dt);
    if (this.stage === 'aiming') return this.tickAiming(dt) || changed;
    if (this.stage === 'flight') {
      this.stepAcc += dt;
      while (this.stepAcc >= SHELL.step && this.stage === 'flight') {
        this.stepAcc -= SHELL.step;
        this.stepShells();
      }
      return true;
    }
    if (this.stage === 'settle') {
      this.settleLeft -= dt;
      if (this.settleLeft <= 0) {
        if (!this.checkOver()) this.beginTurn();
      }
      return true;
    }
    return changed;
  }

  snapshot(): MatchSnapshot {
    this.seq += 1;
    return this.view();
  }

  /** Same data as snapshot() without counting as a sent packet. Bots read this. */
  peek(): MatchSnapshot {
    return this.view();
  }

  // -------------------------------------------------------------- internals

  private view(): MatchSnapshot {
    return {
      seq: this.seq,
      turn: this.turn,
      currentId: this.currentId,
      timeLeft: this.timeLeft === null ? null : Math.max(0, Math.round(this.timeLeft * 10) / 10),
      wind: this.wind,
      maxFuel: MATCH.maxFuel,
      phase: this.phase,
      shells: this.shells.map((s) => ({
        id: s.id,
        owner: s.owner,
        x: Math.round(s.x * 10) / 10,
        y: Math.round(s.y * 10) / 10,
        vx: Math.round(s.vx * 10) / 10,
        vy: Math.round(s.vy * 10) / 10,
        ammo: s.ammo,
      })),
      blasts: this.blasts.map(({ age: _age, ...b }) => b),
      terrainVersion: this.init.terrainVersion,
      result: this.result,
      tanks: [...this.tanks.values()].map(({ move: _move, ...t }) => ({
        ...t,
        x: Math.round(t.x * 100) / 100,
        y: Math.round(t.y * 100) / 100,
        angle: Math.round(t.angle * 1000) / 1000,
        fuel: Math.round(t.fuel * 10) / 10,
      })),
    };
  }

  /** The tank that may act right now, or undefined. */
  private activeTank(playerId: string): Tank | undefined {
    if (this.stage !== 'aiming' || playerId !== this.currentId) return undefined;
    const t = this.tanks.get(playerId);
    return t?.alive ? t : undefined;
  }

  private tickAiming(dt: number): boolean {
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

  private ageBlasts(dt: number): boolean {
    if (this.blasts.length === 0) return false;
    for (const b of this.blasts) b.age += dt;
    const before = this.blasts.length;
    this.blasts = this.blasts.filter((b) => b.age < SHELL.blastKeep);
    return this.blasts.length !== before;
  }

  private stepShells(): void {
    const survivors: Shell[] = [];
    for (const s of this.shells) {
      const prev = { x: s.x, y: s.y };
      stepShell(s, this.wind);
      s.age += SHELL.step;
      if (outOfBounds(s) || s.age > SHELL.maxFlightTime) continue; // flew off the map: a miss
      const hit = this.tankHit(s);
      if (hit) {
        this.explode(s.x, s.y, s.owner, s.ammo);
        continue;
      }
      if (s.x >= 0 && s.x <= WORLD.width && s.y >= walkY(this.terrain, s.x)) {
        const c = groundCrossing(this.terrain, prev, s);
        this.explode(c.x, c.y, s.owner, s.ammo);
        continue;
      }
      survivors.push(s);
    }
    this.shells = survivors;
    if (this.shells.length === 0) {
      this.stage = 'settle';
      this.settleLeft = SHELL.settleTime;
    }
  }

  private tankHit(s: Shell): Tank | undefined {
    for (const t of this.tanks.values()) {
      if (!t.alive) continue;
      if (t.id === s.owner && s.age < SHELL.ownerGrace) continue;
      const c = tankHitCenter(this.terrain, t);
      if (Math.hypot(s.x - c.x, s.y - c.y) < SHELL.tankHitRadius) return t;
    }
    return undefined;
  }

  private explode(x: number, y: number, owner: string, ammoId: AmmoId): void {
    const ammo = AMMO[ammoId];
    const ownerTank = this.tanks.get(owner);
    const hits: BlastHit[] = [];
    const mine = this.stats.get(owner);
    let hurtAnEnemy = false;
    // Damage is worked out against the ground as it was a moment ago, before this blast digs it up.
    for (const t of this.tanks.values()) {
      if (!t.alive) continue;
      const c = tankHitCenter(this.terrain, t);
      let damage = damageAt(Math.hypot(x - c.x, y - c.y), ammo);
      const teammate = t.id !== owner && t.team !== null && t.team === ownerTank?.team;
      if (teammate && !MATCH.friendlyFire) damage = 0;
      if (damage <= 0) continue;
      damage = Math.min(damage, t.hp); // never more than the hit points that were left
      t.hp -= damage;
      const killed = t.hp <= 0;
      if (killed) t.alive = false;
      hits.push({ id: t.id, damage, killed });

      this.stats.get(t.id)!.taken += damage;
      if (t.id === owner) {
        if (mine) mine.selfDamage += damage;
      } else if (!teammate && mine) {
        mine.damage += damage;
        hurtAnEnemy = true;
        if (killed) mine.kills += 1;
      }
    }
    if (hurtAnEnemy && mine) mine.hits += 1;
    const crater = this.dig(x, y, ammo);
    this.blasts.push({
      id: this.nextBlastId++,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      radius: ammo.blastRadius,
      owner,
      ammo: ammo.id,
      hits,
      crater,
      age: 0,
    });
  }

  /**
   * A blast on the ground digs a crater sized by its ammo. One that bursts above the ground (on a
   * tank, say) digs a smaller one, and too high up digs none. Tanks then settle onto the new ground.
   */
  private dig(x: number, y: number, ammo: AmmoSpec): Crater | null {
    const cx = Math.round(Math.min(WORLD.width, Math.max(0, x)) * 10) / 10;
    const ground = walkY(this.terrain, cx);
    const scale = 1 - Math.max(0, ground - y) / ammo.blastRadius;
    if (scale < CRATER_MIN_SCALE) return null;
    const radius = Math.round(ammo.crater.radius * scale * 10) / 10;
    const depth = Math.round(ammo.crater.depth * scale * 10) / 10;
    if (!carveCrater(this.terrain, { x: cx, radius, depth })) return null;
    this.init.terrainVersion += 1;
    for (const t of this.tanks.values()) {
      t.y = surfaceY(this.terrain, t.x);
      t.angle = surfaceAngle(this.terrain, t.x);
    }
    return { n: this.init.terrainVersion, x: cx, y: Math.round(ground * 10) / 10, radius, depth };
  }

  /** Ends the match if one side (or nobody) is left. Returns true when it did. */
  private checkOver(): boolean {
    const alive = [...this.tanks.values()].filter((t) => t.alive);
    let result: Pick<MatchResult, 'winnerId' | 'winnerTeam'> | null = null;
    if (this.settings.mode === 'team') {
      const teams = new Set(alive.map((t) => t.team));
      if (teams.size <= 1) result = { winnerId: null, winnerTeam: (alive[0]?.team ?? null) as TeamId | null };
    } else if (alive.length <= 1) {
      result = { winnerId: alive[0]?.id ?? null, winnerTeam: null };
    }
    if (!result) return false;
    this.result = {
      ...result,
      stats: [...this.stats.values()].map((s) => ({ ...s })),
      turns: this.turn,
      seconds: Math.round(this.elapsed),
    };
    this.stage = 'over';
    this.currentId = null;
    this.timeLeft = null;
    this.shells = [];
    for (const t of this.tanks.values()) {
      t.move = 0;
      t.moving = false;
    }
    return true;
  }

  private beginTurn(): void {
    for (const t of this.tanks.values()) {
      t.move = 0;
      t.moving = false;
    }
    const next = this.queue.next((id) => this.tanks.get(id)?.alive === true);
    this.stage = 'aiming';
    this.shells = [];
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
    const dir = t.move;
    if (t.facing !== dir) {
      // Turning round keeps the barrel at the same elevation, now pointing the other way.
      t.facing = dir === 1 ? 1 : -1;
      t.aim = Math.round((180 - t.aim) * 10) / 10;
    }
    let dist = MATCH.moveSpeed * dt;
    let moved = false;
    while (dist > 1e-6 && t.fuel > 0) {
      const step = Math.min(2, dist);
      const nx = t.x + dir * step;
      if (nx < MATCH.edgeMargin || nx > WORLD.width - MATCH.edgeMargin) break;
      if (this.blocked(t, nx)) break;
      const slope = surfaceSlope(this.terrain, nx);
      if (-slope * dir > MATCH.maxClimb) break; // too steep to climb
      const cost = step * Math.sqrt(1 + slope * slope);
      if (cost > t.fuel) {
        t.x += dir * step * (t.fuel / cost);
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
