import {
  ABILITIES, ABILITY, AIM, AIRSTRIKE, DRILL, DROPS, FIRE, GRAVITY, LIGHTNING, AMMO, AMMO_STOCK, CRATER_MIN_SCALE, HAZARD_OWNER, MAPS, MATCH, OVERTIME, SHELL, SOFT_DEPTH,
  TANK_CLASSES, WORLD, ammoLockTurns, classOf, isPlayerAmmo,
  type AbilityId, type AmmoId, type AmmoSpec, type MapRules, type TankClassId,
} from '../constants';
import {
  bounceShell, clamp, damageAt, facingForAngle, groundCrossing, launch, mapGravity, muzzlePoint, outOfBounds, stepShell,
  tankHitCenter, tankHitRadius, walkY,
} from '../gameRules/ballistics';
import { carveCrater, digRules, wreckStructure } from '../gameRules/craters';
import { isStanding, isVoid, layoutFor, structureAt, type Structure } from '../gameRules/mapLayout';
import { TurnQueue } from '../gameRules/turns';
import { SupplyDrops, type Crate } from './supplyDrops';
import { generateTerrain, mapWind, spawnPositions, surfaceAngle, surfaceSlope, surfaceY } from '../gameRules/terrain';
import type {
  BlastEvent, BlastHit, Crater, FireState, MatchInit, MatchPhase, MatchResult, MatchSnapshot, MineState, PlayerStats, RoomSettings, ShellState,
  TankState, TeamId,
} from '../types';

export interface MatchPlayer {
  id: string;
  name: string;
  team: TeamId | null;
  isBot: boolean;
  /** Tank class. Missing means the default class. */
  tankClass?: TankClassId;
}

interface Tank extends TankState {
  move: -1 | 0 | 1;
}

interface Shell extends ShellState {
  age: number;
  /** Ground bounces left (Bouncer). */
  bounces: number;
  /** Cannot hit any tank until this age. Pieces thrown out of a blast get a moment to clear it. */
  armAt: number;
  /** A guided missile after its turn: flies straight, no gravity or wind. */
  guided?: boolean;
  /** v1.5 Driller: how far it may still tunnel (0 = an ordinary shell), and which way it digs. */
  drill: number;
  dir: 1 | -1;
  /** v1.5: fired with Quake (bigger blast) or Inferno (bigger fire). */
  quake?: boolean;
  inferno?: boolean;
  /** v1.8 Gravity: fired with Magnet, so the blast pulls instead of pushing. */
  magnet?: boolean;
}

/** v1.5: a fire patch, with how hard it burns. */
interface Fire extends FireState {
  burn: number;
}

interface KeptBlast extends BlastEvent {
  age: number;
}

type Stage = 'aiming' | 'flight' | 'settle' | 'overtime' | 'over';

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
  /** Who fired the shot in the air, and whether any part of it has hurt an enemy yet. */
  private shooter: string | null = null;
  private shotHit = false;
  private elapsed = 0;
  private readonly rules: MapRules;
  private readonly gravity: number;
  private readonly structures: readonly Structure[];
  /** Hit points left per structure id. */
  private readonly structureHp: number[];
  /** Structure ids already down. Shared with init, so late joiners get it. */
  private readonly wrecked: number[] = [];
  private lavaY: number | null = null;
  private turnsSinceEruption = 0;
  private erupting = false;
  /** Whose bonus shot (Double) comes once the current shot has landed. */
  private bonusFor: string | null = null;
  /** Scout mines on the ground. */
  private mines: MineState[] = [];
  private nextMineId = 1;
  /** v1.4 match clock: seconds left, or null with no time limit. */
  private clock: number | null = null;
  /** Overtime: seconds until the next drain tick is reported (the health itself drains every frame). */
  private drainIn = 0;
  /** Overtime health lost since the last report, per tank. */
  private drainHits: BlastHit[] = [];
  /** v1.5: burning ground (Flamer). */
  private fires: Fire[] = [];
  private nextFireId = 1;
  /** v1.9: supply crates. */
  private readonly drops: SupplyDrops;
  /** v1.9: the tank whose shot in the air hits double (a Double damage crate). */
  private boosted: string | null = null;

  constructor(
    players: readonly MatchPlayer[],
    private readonly settings: RoomSettings,
    private readonly random: () => number = Math.random,
  ) {
    this.terrain = generateTerrain(settings.mapId);
    this.rules = MAPS[settings.mapId].rules;
    this.gravity = mapGravity(settings.mapId);
    this.structures = layoutFor(settings.mapId).structures;
    this.structureHp = this.structures.map((st) => st.hp);
    this.lavaY = this.rules.lava?.startY ?? null;
    this.drops = new SupplyDrops(settings.drops, this.terrain, settings.mapId, this.random);
    this.init = {
      matchId: (nextMatchId += 1),
      mapId: settings.mapId,
      width: WORLD.width,
      height: WORLD.height,
      terrain: this.terrain,
      terrainVersion: 0,
      wrecked: this.wrecked,
      maxFuel: MATCH.maxFuel,
      maxHp: MATCH.maxHp,
    };
    const stockScale = settings.ammoPreset === 'abundant' ? 2 : 1;
    // Everyone gets the normal specials; some classes (Artillery) carry extra shells of their own.
    const stock = (extra: Partial<Record<AmmoId, number>> = {}): Partial<Record<AmmoId, number>> =>
      Object.fromEntries(Object.entries({ ...AMMO_STOCK, ...extra }).map(([k, n]) => [k, (n ?? 0) * stockScale]));
    const xs = spawnPositions(this.terrain, players.map((p) => p.team), settings.mode, settings.mapId);
    players.forEach((p, i) => {
      this.stats.set(p.id, { id: p.id, shots: 0, hits: 0, damage: 0, taken: 0, kills: 0, selfDamage: 0 });
      const x = xs[i]!;
      const facing: 1 | -1 = x < WORLD.width / 2 ? 1 : -1;
      // Classes off, or a player with no class (tests, old clients): the classic tank.
      const cls = settings.classes === false || !p.tankClass ? TANK_CLASSES.standard : TANK_CLASSES[p.tankClass] ?? TANK_CLASSES.standard;
      const fuelMax = Math.round(MATCH.maxFuel * cls.fuel);
      this.tanks.set(p.id, {
        id: p.id,
        name: p.name,
        team: p.team,
        colorIndex: settings.mode === 'team' ? (p.team === 'red' ? 1 : 0) : i % 8,
        x,
        y: surfaceY(this.terrain, x),
        angle: surfaceAngle(this.terrain, x),
        facing,
        hp: cls.hp,
        maxHp: cls.hp,
        fuel: fuelMax,
        fuelMax,
        cls: cls.id,
        abilities: { ...cls.abilities },
        shield: false,
        armed: null,
        bonus: false,
        retreat: false,
        turnsTaken: 0,
        perks: {},
        alive: true,
        moving: false,
        aim: facing === 1 ? AIM.startAngle : 180 - AIM.startAngle,
        power: AIM.startPower,
        stock: stock(cls.stock),
        move: 0,
      });
    });
    this.queue = new TurnQueue(players.map((p) => ({ id: p.id, team: p.team })), settings.mode);
    const minutes = settings.timeLimit ?? 0;
    this.clock = minutes > 0 ? minutes * 60 : null;
    this.beginTurn();
  }

  get current(): string | null {
    return this.currentId;
  }

  get phase(): MatchPhase {
    return this.stage === 'aiming' ? 'aiming' : this.stage === 'over' ? 'over' : this.stage === 'overtime' ? 'overtime' : 'flight';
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

  /**
   * One shot per turn, with any ammo the player has left (standard is unlimited).
   * The turn passes on by itself once everything the shot became has landed.
   */
  fire(playerId: string, ammo: AmmoId = 'standard'): boolean {
    if (!isPlayerAmmo(ammo)) return false;
    const t = this.activeTank(playerId);
    if (!t || t.retreat) return false;
    if (ammo !== 'standard') {
      if ((t.stock[ammo] ?? 0) <= 0 || ammoLockTurns(t, ammo) > 0) return false;
      t.stock[ammo] = (t.stock[ammo] ?? 0) - 1;
    }
    t.move = 0;
    t.moving = false;
    // v1.9: a Double damage crate powers up this one shot (every piece of it).
    this.boosted = null;
    if (t.perks?.power) {
      t.perks.power = false;
      this.boosted = t.id;
    }
    this.stats.get(t.id)!.shots += 1;
    this.shooter = t.id;
    this.shotHit = false;
    const cls = classOf(t);
    const from = muzzlePoint(this.terrain, t.x, t.facing, t.aim, cls.size);
    const volley = AMMO[ammo].behaviour?.volley;
    const firstShell = this.shells.length;
    if (t.armed === 'missile') {
      // The Rocket's guided missile replaces this shot (the picked ammo is kept for later).
      if (ammo !== 'standard') t.stock[ammo] = (t.stock[ammo] ?? 0) + 1;
      this.spawn(t.id, 'missile', launch(from, t.aim, t.power, cls.range), 0);
      this.shells[this.shells.length - 1]!.steer = true;
    } else if (volley) {
      for (let k = 0; k < volley.count; k += 1) {
        const off = (k - (volley.count - 1) / 2) * volley.spread;
        this.spawn(t.id, volley.child, launch(from, t.aim + off, t.power, cls.range), 0);
      }
    } else {
      this.spawn(t.id, ammo, launch(from, t.aim, t.power, cls.range), 0);
    }
    // v1.5: Driller shells tunnel, and Quake / Inferno power up this shot.
    for (const sh of this.shells.slice(firstShell)) {
      if (cls.drills) {
        sh.drill = t.armed === 'quake' ? DRILL.quakeDistance : DRILL.distance;
        sh.dir = t.facing;
      }
      if (t.armed === 'quake') sh.quake = true;
      if (t.armed === 'inferno') sh.inferno = true;
      if (t.armed === 'magnet') sh.magnet = true;
    }
    if (t.armed === 'double') this.bonusFor = t.id;
    t.armed = null;
    t.bonus = false;
    this.stage = 'flight';
    this.stepAcc = 0;
    return true;
  }

  endTurn(playerId: string): boolean {
    if (this.stage !== 'aiming' || playerId !== this.currentId) return false;
    this.advance();
    return true;
  }

  /**
   * Uses one of the current player's class abilities. Shield, dash, repair and wall happen at
   * once; double, laser and missile arm this turn's shot. Not during a bonus shot. While a Scout
   * runs after its shot it can still dash and lay mines.
   */
  useAbility(playerId: string, ability: AbilityId): boolean {
    const t = this.activeTank(playerId);
    if (!t || t.bonus || (t.abilities[ability] ?? 0) <= 0) return false;
    const spec = ABILITIES[ability];
    if (spec.arms && (t.armed || t.retreat)) return false; // one armed ability per shot, and no shot while running
    switch (ability) {
      case 'shield':
        if (t.shield) return false;
        t.shield = true;
        break;
      case 'dash':
        if (!this.dash(t)) return false;
        break;
      case 'repair':
        if (t.hp >= t.maxHp) return false;
        break;
      case 'wall':
        break;
      case 'mine':
        if (!this.layMine(t)) return false;
        break;
      default:
        t.armed = ability;
    }
    t.abilities[ability] = (t.abilities[ability] ?? 0) - 1;
    t.move = 0;
    let crater: Crater | null = null;
    let heal: number | undefined;
    if (ability === 'repair') {
      heal = Math.min(ABILITY.repairHp, t.maxHp - t.hp);
      t.hp += heal;
    }
    if (ability === 'wall') crater = this.raiseWall(t);
    if (ability === 'dash' && this.checkMines()) this.afterMine();
    if (!spec.arms && ability !== 'mine') {
      const ev: KeptBlast = {
        id: this.nextBlastId++,
        x: Math.round(t.x * 10) / 10,
        y: Math.round(walkY(this.terrain, t.x) * 10) / 10,
        radius: 0,
        owner: t.id,
        ammo: ability as AmmoId,
        hits: [],
        crater,
        age: 0,
      };
      if (heal !== undefined) ev.heal = heal;
      if (crater) ev.x = crater.x;
      this.blasts.push(ev);
    }
    return true;
  }

  /** Steers the player's guided missile toward a world point. Once per missile. */
  steer(playerId: string, x: number, y: number): boolean {
    if (this.stage !== 'flight' || !Number.isFinite(x) || !Number.isFinite(y)) return false;
    const s = this.shells.find((v) => v.owner === playerId && v.steer && v.age >= ABILITY.steerAfter);
    if (!s) return false;
    const dx = x - s.x;
    const dy = y - s.y;
    const d = Math.hypot(dx, dy);
    if (d < 1) return false;
    const speed = Math.max(ABILITY.missileSpeed, Math.hypot(s.vx, s.vy));
    s.vx = (dx / d) * speed;
    s.vy = (dy / d) * speed;
    s.steer = false;
    s.guided = true;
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
      if (this.currentId === playerId) this.advance();
    }
    // During flight or settle the turn passes on when the shot has played out.
  }

  /** Advances the simulation. Returns true when something visible changed. */
  tick(dt: number): boolean {
    if (this.stage !== 'over') this.elapsed += dt;
    let changed = this.ageBlasts(dt);
    if (this.drops.enabled && this.stage !== 'over') {
      if (this.drops.tick(dt)) changed = true;
      this.drops.settle((x) => this.inLava(x));
    }
    if (this.clock !== null && this.clock > 0 && this.stage !== 'over') {
      const before = Math.ceil(this.clock);
      this.clock = Math.max(0, this.clock - dt);
      if (Math.ceil(this.clock) !== before) changed = true;
      // Time is up. A turn being aimed stops at once; a shot in the air lands first (see settle).
      if (this.clock === 0 && this.stage === 'aiming') {
        this.startOvertime();
        return true;
      }
    }
    if (this.stage === 'overtime') return this.tickOvertime(dt) || changed;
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
        if (this.erupting) {
          // The eruption is over: the lava creeps up.
          this.erupting = false;
          const lava = this.rules.lava;
          if (lava) this.lavaY = Math.max(lava.topY, (this.lavaY ?? lava.startY) - lava.rise);
        }
        // Knockback or a crater may have rolled a tank onto a mine, or onto a crate.
        this.checkMines();
        this.grabCrates();
        const over = this.checkOver();
        if (!over && this.timeUp) this.startOvertime();
        else if (!over) {
          const bonus = this.bonusFor ? this.tanks.get(this.bonusFor) : undefined;
          this.bonusFor = null;
          const runner = this.shooter ? this.tanks.get(this.shooter) : undefined;
          if (bonus?.alive && !this.erupting) this.bonusShot(bonus);
          else if (runner && this.canRetreat(runner)) this.retreatStage(runner);
          else this.advance();
        }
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
        ...(s.steer ? { steer: true } : {}),
        ...(s.guided ? { guided: true } : {}),
        ...(s.drilling ? { drilling: true } : {}),
      })),
      blasts: this.blasts.map(({ age: _age, ...b }) => b),
      terrainVersion: this.init.terrainVersion,
      lava: this.lavaY,
      eruption: this.erupting,
      structures: [...this.structureHp],
      mines: this.mines.map((m) => ({ ...m })),
      clock: this.clock === null ? null : Math.round(this.clock * 10) / 10,
      fires: this.fires.map(({ burn: _burn, ...f }) => ({ ...f })),
      crates: this.drops.viewCrates(),
      pickups: this.drops.viewPickups(),
      result: this.result,
      tanks: [...this.tanks.values()].map(({ move: _move, ...t }) => ({
        ...t,
        stock: { ...t.stock },
        abilities: { ...t.abilities },
        perks: { ...t.perks },
        // Overtime drains health smoothly, so it can be fractional. Never show a live tank at 0.
        hp: Math.ceil(t.hp * 10) / 10,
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
      if (cur.moving && this.checkMines()) {
        this.afterMine();
        return true;
      }
      // v1.9: drove into a supply crate.
      const crate = cur.moving ? this.drops.touching(cur) : undefined;
      if (crate) {
        this.openCrate(crate, cur, false, cur.id);
        this.afterMine();
        return true;
      }
    }
    if (this.timeLeft !== null && cur) {
      const before = Math.ceil(this.timeLeft);
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.advance();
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

  private spawn(owner: string, ammo: AmmoId, p: { x: number; y: number; vx: number; vy: number }, age: number, armAt = 0): void {
    this.shells.push({
      id: this.nextShellId++, owner, ammo, x: p.x, y: p.y, vx: p.vx, vy: p.vy, age, armAt,
      bounces: AMMO[ammo].behaviour?.bounces ?? 0,
      drill: 0,
      dir: p.vx < 0 ? -1 : 1,
    });
  }

  private stepShells(): void {
    const flying = this.shells;
    this.shells = []; // anything spawned during this step (bomblets, embers, bombs) lands here
    const survivors: Shell[] = [];
    for (const s of flying) {
      if (s.drilling) {
        if (this.stepDrill(s)) survivors.push(s);
        continue;
      }
      const prev = { x: s.x, y: s.y };
      const wasRising = s.vy < 0;
      if (s.guided) {
        s.x += s.vx * SHELL.step;
        s.y += s.vy * SHELL.step;
      } else {
        stepShell(s, this.wind, SHELL.step, this.gravity);
      }
      s.age += SHELL.step;
      if (outOfBounds(s) || s.age > SHELL.maxFlightTime) continue; // flew off the map: a miss
      const behaviour = AMMO[s.ammo].behaviour;
      const split = behaviour?.splitAtApex;
      if (split && wasRising && s.vy >= 0) {
        // Top of the arc: the casing opens and the bomblets fan out sideways.
        for (let k = 0; k < split.count; k += 1) {
          const f = split.count === 1 ? 0 : (k / (split.count - 1)) * 2 - 1;
          this.spawn(s.owner, split.child, { x: s.x, y: s.y, vx: s.vx + f * split.spread, vy: s.vy }, s.age);
        }
        continue;
      }
      if (this.tankHit(s)) {
        this.detonate(s, s.x, s.y);
        continue;
      }
      if (s.x >= 0 && s.x <= WORLD.width && s.y >= walkY(this.terrain, s.x)) {
        const c = groundCrossing(this.terrain, prev, s);
        if (s.bounces > 0 && bounceShell(s, c)) {
          s.bounces -= 1;
          survivors.push(s);
          continue;
        }
        const drill = s.drill > 0 ? this.startDrill(s, c.x) : 'no';
        if (drill === 'drilling') survivors.push(s);
        if (drill !== 'no') continue;
        this.detonate(s, c.x, c.y);
        continue;
      }
      survivors.push(s);
    }
    this.shells = [...survivors, ...this.shells];
    if (this.shells.length === 0) {
      this.stage = 'settle';
      this.settleLeft = SHELL.settleTime;
      if (this.shotHit && this.shooter) {
        const st = this.stats.get(this.shooter);
        if (st) st.hits += 1;
      }
      this.shotHit = false;
      this.boosted = null;
    }
  }

  /** A shell explodes, and whatever it carries comes out. */
  private detonate(s: Shell, x: number, y: number, underground = false): void {
    const shover = this.tanks.get(s.owner);
    const force = shover && classOf(shover).shoves ? (s.magnet ? 'pull' : 'push') : null;
    this.explode(x, y, s.owner, s.ammo, s.quake === true, underground, force);
    // Flamer: the ground where it lands catches fire.
    const owner = this.tanks.get(s.owner);
    if (owner && classOf(owner).ignites) this.ignite(x, s.owner, s.inferno === true, AMMO[s.ammo].blastRadius / AMMO.standard.blastRadius);
    const b = AMMO[s.ammo].behaviour;
    if (b?.splashOnImpact) {
      const { count, speed, child } = b.splashOnImpact;
      for (let k = 0; k < count; k += 1) {
        // Fan from low left to low right, faster towards the sides so they spread wide.
        const f = count === 1 ? 0.5 : k / (count - 1);
        const a = ((30 + f * 120) * Math.PI) / 180;
        const v = speed * (0.75 + 0.35 * Math.abs(f * 2 - 1));
        this.spawn(s.owner, child, { x, y: y - 6, vx: Math.cos(a) * v, vy: -Math.sin(a) * v }, SHELL.ownerGrace, 0.12);
      }
    }
    if (b?.airstrike) {
      const { count, spacing, child } = b.airstrike;
      for (let k = 0; k < count; k += 1) {
        const bx = x + (k - (count - 1) / 2) * spacing;
        // Staggered heights, so the bombs land one after another, left to right.
        const p = { x: bx, y: AIRSTRIKE.startY - k * AIRSTRIKE.stagger, vx: 0, vy: AIRSTRIKE.speed };
        this.spawn(s.owner, child, p, SHELL.ownerGrace);
      }
    }
  }

  private tankHit(s: Shell): Tank | undefined {
    if (s.age < s.armAt) return undefined;
    for (const t of this.tanks.values()) {
      if (!t.alive) continue;
      if (t.id === s.owner && s.age < SHELL.ownerGrace) continue;
      const c = tankHitCenter(this.terrain, t);
      if (Math.hypot(s.x - c.x, s.y - c.y) < tankHitRadius(t)) return t;
    }
    return undefined;
  }

  private explode(x: number, y: number, owner: string, ammoId: AmmoId, quake = false, underground = false, force: 'push' | 'pull' | null = null): void {
    let ammo = this.ownerAmmo(owner, AMMO[ammoId]);
    // v1.8: a Driller shell that goes off underground hits about a quarter softer.
    if (underground) ammo = { ...ammo, damage: Math.round(ammo.damage * DRILL.undergroundDamage) };
    const boost = this.boosted !== null && owner === this.boosted && ammoId !== 'trap' && ammo.damage > 0;
    if (boost) ammo = { ...ammo, damage: Math.round(ammo.damage * DROPS.damageBoost) };
    if (quake) {
      ammo = {
        ...ammo,
        damage: Math.round(ammo.damage * DRILL.quakeDamage),
        coreRadius: ammo.coreRadius * DRILL.quakeBlast,
        blastRadius: ammo.blastRadius * DRILL.quakeBlast,
        crater: { radius: ammo.crater.radius * DRILL.quakeBlast, depth: ammo.crater.depth * 1.2 },
      };
    }
    const hits: BlastHit[] = [];
    // Damage is worked out against the ground as it was a moment ago, before this blast digs it up.
    const hurtNow: { t: Tank; damage: number }[] = [];
    for (const t of this.tanks.values()) {
      if (!t.alive) continue;
      const c = tankHitCenter(this.terrain, t);
      const damage = damageAt(Math.hypot(x - c.x, y - c.y), ammo);
      if (damage > 0 && this.hurt(t, damage, owner, hits) > 0) hurtNow.push({ t, damage });
    }
    const wreck = this.damageStructures(x, y, ammo);
    const before = this.rules.fallDamage ? new Map([...this.tanks.values()].map((t) => [t.id, t.y])) : null;
    const crater = this.dig(x, y, ammo, wreck);
    if (before) this.fallHurt(before, owner, hits);
    if (wreck.length && this.rules.crush) this.crush(wreck, owner, hits);
    // Fun maps: the blast shoves the tanks it hurt. A shove over an edge is a fall.
    if (this.rules.knockback > 0) {
      for (const { t, damage } of hurtNow) {
        if (!t.alive) continue;
        const dir = t.x === x ? -t.facing : Math.sign(t.x - x);
        this.slide(t, dir as 1 | -1, this.rules.knockback * Math.min(1.6, damage / AMMO.standard.damage));
      }
    }
    // v1.8 Gravity: the blast shoves (or with Magnet, pulls) every tank in reach.
    if (force) this.gravityForce(x, y, owner, ammo, force);
    this.checkFalls(owner, hits);
    this.blasts.push({
      id: this.nextBlastId++,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      radius: Math.round(ammo.blastRadius),
      owner,
      ammo: ammo.id,
      hits,
      crater,
      age: 0,
      ...(force ? { force } : {}),
      ...(boost ? { boost: true } : {}),
    });
    // v1.9: a blast that reaches a supply crate opens it, for whoever fired (a hazard just smashes it).
    if (ammo.damage > 0) {
      for (const c of this.drops.inBlast(x, y, ammo.blastRadius)) {
        if (!this.drops.crates.includes(c)) continue; // a trap going off a moment ago took it already
        this.openCrate(c, owner === HAZARD_OWNER ? undefined : this.tanks.get(owner), true, owner);
      }
    }
  }

  // -------------------------------------------------------------- v1.9 supply drops

  /** Tanks sitting on a landed crate (shoved there, or it came down next to them) open it. */
  private grabCrates(): void {
    for (const t of this.tanks.values()) {
      const c = this.drops.touching(t);
      if (c) this.openCrate(c, t, false, t.id);
    }
  }

  /**
   * Opens a crate for tank `t` (undefined: nobody gets it, it is just smashed). A booby trap
   * blows up where it is: driven into, it is the map's doing; shot, the shooter owns the blast.
   */
  private openCrate(c: Crate, t: Tank | undefined, shot: boolean, owner: string): void {
    const shotFlag = shot ? { shot: true } : {};
    if (c.kind === 'trap') {
      const at = this.drops.centre(c);
      this.drops.open(c, { by: t?.id ?? null, ...shotFlag });
      this.explode(c.x, Math.min(at.y + DROPS.size / 2 - 6, walkY(this.terrain, c.x) - 6), shot ? owner : HAZARD_OWNER, 'trap');
      return;
    }
    if (!t?.alive) {
      this.drops.open(c, { by: null, ...shotFlag });
      return;
    }
    const perks = (t.perks ??= {});
    switch (c.kind) {
      case 'repair': {
        const heal = Math.min(DROPS.repairHp, t.maxHp - t.hp);
        t.hp += heal;
        this.drops.open(c, { by: t.id, heal: Math.round(heal), ...shotFlag });
        return;
      }
      case 'shell': {
        const { ammo, count } = this.drops.rollShell();
        t.stock[ammo] = (t.stock[ammo] ?? 0) + count;
        this.drops.open(c, { by: t.id, ammo, count, ...shotFlag });
        return;
      }
      case 'shield':
        perks.block = true;
        break;
      case 'fuel':
        perks.fuel = true;
        break;
      case 'power':
        perks.power = true;
        break;
    }
    this.drops.open(c, { by: t.id, ...shotFlag });
  }

  /**
   * v1.8 Gravity: tanks near the blast slide away from it (push) or toward it (pull), more the
   * closer they are. Teammates are spared. Nearest tanks move first, so they do not block the rest.
   */
  private gravityForce(x: number, y: number, owner: string, ammo: AmmoSpec, force: 'push' | 'pull'): void {
    const ownerTank = this.tanks.get(owner);
    const reach = ammo.blastRadius * (force === 'pull' ? GRAVITY.magnetReach : GRAVITY.reach);
    const caught = [...this.tanks.values()]
      .filter((t) => t.alive && (t.id === owner || t.team === null || t.team !== ownerTank?.team))
      .map((t) => {
        const c = tankHitCenter(this.terrain, t);
        return { t, d: Math.hypot(c.x - x, c.y - y) };
      })
      .filter((o) => o.d < reach)
      .sort((a, b) => a.d - b.d);
    for (const { t, d } of caught) {
      const k = 1 - d / reach;
      if (force === 'push') {
        const dir = Math.abs(t.x - x) < 1 ? -t.facing : Math.sign(t.x - x);
        this.slide(t, dir as 1 | -1, GRAVITY.push * (0.35 + 0.65 * k));
      } else {
        const gap = Math.abs(x - t.x);
        if (gap < 4) continue;
        this.slide(t, Math.sign(x - t.x) as 1 | -1, Math.min(gap, GRAVITY.pull * (0.35 + 0.65 * k)));
      }
    }
  }

  /** A class changes how hard and how wide its shells hit (the Sniper's are small and deadly). */
  private ownerAmmo(owner: string, ammo: AmmoSpec): AmmoSpec {
    const t = this.tanks.get(owner);
    if (!t) return ammo;
    const c = classOf(t);
    if (c.damage === 1 && c.blast === 1) return ammo;
    return {
      ...ammo,
      damage: Math.round(ammo.damage * c.damage),
      coreRadius: ammo.coreRadius * c.blast,
      blastRadius: ammo.blastRadius * c.blast,
      crater: { radius: ammo.crater.radius * Math.sqrt(c.blast), depth: ammo.crater.depth * Math.sqrt(c.blast) },
    };
  }

  /**
   * Takes hit points off a tank and books it in the stats. Returns the damage actually done.
   * A fall takes whatever is left and is marked as one.
   */
  private hurt(t: Tank, amount: number, owner: string, hits: BlastHit[], fell = false): number {
    const ownerTank = this.tanks.get(owner);
    const teammate = t.id !== owner && t.team !== null && t.team === ownerTank?.team;
    if (teammate && !MATCH.friendlyFire && !fell) return 0;
    // v1.9 crate shield: the next hit does nothing at all (not falls, not the overtime drain).
    if (t.perks?.block && !fell && amount > 0 && this.stage !== 'overtime') {
      t.perks.block = false;
      if (!hits.some((h) => h.id === t.id)) hits.push({ id: t.id, damage: 0, killed: false, blocked: true });
      return 0;
    }
    if (t.shield && !fell) amount = Math.max(1, Math.round(amount * ABILITY.shieldTakes));
    const damage = Math.min(amount, t.hp); // never more than the hit points that were left
    if (damage <= 0) return 0;
    t.hp -= damage;
    const killed = t.hp <= 0;
    if (killed) {
      t.alive = false;
      t.move = 0;
      t.moving = false;
    }
    const prior = hits.find((h) => h.id === t.id);
    if (prior) {
      prior.damage += damage;
      prior.killed = killed;
      if (fell) prior.fell = true;
    } else {
      hits.push(fell ? { id: t.id, damage, killed, fell } : { id: t.id, damage, killed });
    }
    this.stats.get(t.id)!.taken += damage;
    const mine = this.stats.get(owner);
    if (t.id === owner) {
      if (mine) mine.selfDamage += damage;
    } else if (!teammate && mine) {
      mine.damage += damage;
      this.shotHit = true;
      if (killed) mine.kills += 1;
    }
    return damage;
  }

  /** Any tank with nothing under it falls out of the battle. */
  private checkFalls(owner: string, hits: BlastHit[]): void {
    for (const t of this.tanks.values()) {
      if (!t.alive) continue;
      const c = Math.round(Math.min(WORLD.width, Math.max(0, t.x)));
      if (!isVoid(this.terrain[c]!)) continue;
      this.hurt(t, t.hp, owner, hits, true);
      t.y = surfaceY(this.terrain, t.x);
    }
  }

  /** Buildings and bridges in reach lose hit points. Returns the ones that collapse. */
  private damageStructures(x: number, y: number, ammo: AmmoSpec): number[] {
    const down: number[] = [];
    if (ammo.damage <= 0) return down;
    for (const st of this.structures) {
      if (this.wrecked.includes(st.id)) continue;
      const cx = Math.min(st.to, Math.max(st.from, x));
      const dx = Math.abs(x - cx);
      const dy = Math.max(0, st.top(cx) - y - 6); // a burst above the roof is further away
      const dmg = damageAt(Math.hypot(dx, dy), ammo);
      if (dmg <= 0) continue;
      if (st.minHit && dmg < st.minHit) continue; // v1.5: too light to hurt it
      this.structureHp[st.id] = Math.max(0, this.structureHp[st.id]! - dmg);
      if (this.structureHp[st.id] === 0) down.push(st.id);
    }
    return this.withDependents(down);
  }

  /** v1.5: whatever hangs off a structure that is coming down (city walkways) comes down with it. */
  private withDependents(down: number[]): number[] {
    if (down.length === 0) return down;
    for (const st of this.structures) {
      if (down.includes(st.id) || this.wrecked.includes(st.id)) continue;
      if (st.dependsOn?.some((id) => down.includes(id))) {
        this.structureHp[st.id] = 0;
        down.push(st.id);
      }
    }
    return down;
  }

  /**
   * v1.5 City Rooftops: tanks that dropped a long way because the roof (or walkway) under them
   * gave way take damage from the fall, booked to whoever brought it down.
   */
  private fallHurt(before: Map<string, number>, owner: string, hits: BlastHit[]): void {
    for (const t of this.tanks.values()) {
      if (!t.alive) continue;
      const drop = t.y - (before.get(t.id) ?? t.y);
      if (drop <= MATCH.safeDrop) continue;
      this.hurt(t, Math.min(35, Math.round((drop - MATCH.safeDrop) / 6)), owner, hits, true);
    }
  }

  /**
   * v2.0 Colosseum: a pillar that comes down topples over, and lands on any tank beside it on
   * that side. Booked to whoever brought it down.
   */
  private crush(wreck: readonly number[], owner: string, hits: BlastHit[]): void {
    for (const id of wreck) {
      const st = this.structures.find((v) => v.id === id);
      if (!st?.topple) continue;
      const lo = Math.min(st.topple.from, st.from);
      const hi = Math.max(st.topple.to, st.to);
      for (const t of this.tanks.values()) {
        if (!t.alive || t.x < lo - 18 || t.x > hi + 18) continue;
        const already = hits.find((h) => h.id === t.id);
        if (already?.killed) continue;
        this.hurt(t, this.rules.crush!, owner, hits);
      }
    }
  }

  /** Pushes a tank along the ground (knockback). Stops at walls, other tanks and the map edge. */
  private slide(t: Tank, dir: 1 | -1, dist: number): void {
    let left = dist;
    while (left > 0) {
      const step = Math.min(2, left);
      const nx = t.x + dir * step;
      if (nx < MATCH.edgeMargin || nx > WORLD.width - MATCH.edgeMargin) break;
      if (this.blocked(t, nx)) break;
      const rise = surfaceY(this.terrain, t.x) - surfaceY(this.terrain, nx);
      if (rise > step * MATCH.maxClimb * 1.5) break; // a wall
      t.x = nx;
      left -= step;
      if (isVoid(this.terrain[Math.round(nx)]!)) break; // over the edge
    }
    t.y = surfaceY(this.terrain, t.x);
    t.angle = surfaceAngle(this.terrain, t.x);
  }

  /**
   * A blast on the ground digs a crater sized by its ammo. One that bursts above the ground (on a
   * tank, say) digs a smaller one, and too high up digs none. Buildings it brought down collapse.
   * Tanks then settle onto the new ground.
   */
  private dig(x: number, y: number, ammo: AmmoSpec, wreck: number[]): Crater | null {
    const cx = Math.round(Math.min(WORLD.width, Math.max(0, x)) * 10) / 10;
    const ground = walkY(this.terrain, cx);
    let radius = 0;
    let depth = 0;
    if (ammo.crater.radius > 0 && ammo.crater.depth !== 0) {
      const scale = 1 - Math.max(0, ground - y) / ammo.blastRadius;
      if (scale >= CRATER_MIN_SCALE) {
        // v2.0 Candy Land: soft ground digs wider, and deeper still (not mounds, which build up).
        const soft = ammo.crater.depth > 0 ? this.rules.softGround ?? 1 : 1;
        const deeper = soft > 1 ? soft * SOFT_DEPTH : 1;
        radius = Math.round(ammo.crater.radius * scale * soft * 10) / 10;
        depth = Math.round(ammo.crater.depth * scale * deeper * 10) / 10;
      }
    }
    const rules = digRules(this.init.mapId, this.wrecked);
    const dug = radius > 0 ? carveCrater(this.terrain, { x: cx, radius, depth }, rules) : null;
    if (!dug && wreck.length === 0) return null;
    for (const id of wreck) {
      this.wrecked.push(id);
      wreckStructure(this.terrain, this.init.mapId, id);
    }
    this.init.terrainVersion += 1;
    for (const t of this.tanks.values()) {
      if (!t.alive) continue;
      t.y = surfaceY(this.terrain, t.x);
      t.angle = surfaceAngle(this.terrain, t.x);
    }
    const out: Crater = {
      n: this.init.terrainVersion,
      x: cx,
      y: Math.round(Math.min(ground, WORLD.height) * 10) / 10,
      radius: dug ? radius : 0,
      depth: dug ? depth : 0,
    };
    if (wreck.length) out.wreck = [...wreck];
    return out;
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
      stats: [...this.stats.values()].map((s) => ({
        ...s,
        damage: Math.round(s.damage),
        taken: Math.round(s.taken),
        selfDamage: Math.round(s.selfDamage),
      })),
      turns: this.turn,
      seconds: Math.round(this.elapsed),
    };
    this.stage = 'over';
    this.currentId = null;
    this.timeLeft = null;
    this.shells = [];
    this.drops.clear();
    for (const t of this.tanks.values()) {
      t.move = 0;
      t.moving = false;
    }
    return true;
  }

  private get timeUp(): boolean {
    return this.clock === 0;
  }

  /**
   * v1.4: the match clock ran out. Nobody's turn any more: everyone freezes, shields drop, and
   * from here every tank loses the same health at the same moments until one side is left.
   */
  private startOvertime(): void {
    this.stage = 'overtime';
    this.currentId = null;
    this.timeLeft = null;
    this.shells = [];
    this.bonusFor = null;
    this.drainIn = OVERTIME.every;
    this.drainHits = [];
    for (const t of this.tanks.values()) {
      t.move = 0;
      t.moving = false;
      t.shield = false;
      t.armed = null;
      t.bonus = false;
      t.retreat = false;
      t.perks = {};
    }
    this.drops.clear();
  }

  /**
   * v1.5: every tank loses OVERTIME.drain health per second, continuously (a little every frame,
   * not in steps). Once a second, or the moment a tank runs out, the loss is reported as one event
   * so the HUD can tick and the kill feed can say who ran out of time.
   */
  private tickOvertime(dt: number): boolean {
    const amount = OVERTIME.drain * dt;
    for (const t of this.tanks.values()) if (t.alive) this.hurt(t, amount, HAZARD_OWNER, this.drainHits);
    this.drainIn -= dt;
    const out = this.drainHits.some((h) => h.killed);
    if ((this.drainIn <= 0 || out) && this.drainHits.length) {
      this.drainIn = OVERTIME.every;
      const hits = this.drainHits.map((h) => ({ ...h, damage: Math.max(1, Math.round(h.damage)) }));
      this.drainHits = [];
      this.blasts.push({ id: this.nextBlastId++, x: 0, y: 0, radius: 0, owner: HAZARD_OWNER, ammo: 'overtime', hits, crater: null, age: 0 });
    }
    // Tanks that went down together leave nobody: a draw (checkOver gives no winner).
    this.checkOver();
    return true;
  }

  /** A turn is over: the volcano may erupt, otherwise the next player goes. */
  private advance(): void {
    if (this.timeUp) {
      this.startOvertime();
      return;
    }
    const lava = this.rules.lava;
    if (lava?.mode === 'rise') {
      // v2.0 Lava Lake: once every tank still in the fight has had its turn, the lava rises.
      const alive = [...this.tanks.values()].filter((t) => t.alive).length;
      if (this.turnsSinceEruption >= Math.max(1, alive)) {
        this.turnsSinceEruption = 0;
        this.lavaY = Math.max(lava.topY, (this.lavaY ?? lava.startY) - lava.rise);
      }
    } else if (lava && this.turnsSinceEruption >= lava.every) {
      this.erupt();
      return;
    }
    const storm = this.rules.storm;
    if (storm && this.turnsSinceEruption >= storm.every) {
      this.strike();
      return;
    }
    this.beginTurn();
  }

  private beginTurn(): void {
    // v1.8: the tank whose turn just ended has finished one more turn (Nuke unlock).
    const prev = this.currentId ? this.tanks.get(this.currentId) : undefined;
    if (prev) prev.turnsTaken += 1;
    for (const t of this.tanks.values()) {
      t.move = 0;
      t.moving = false;
    }
    const next = this.queue.next((id) => this.tanks.get(id)?.alive === true);
    this.stage = 'aiming';
    this.shells = [];
    this.currentId = next?.id ?? null;
    this.turn += 1;
    this.turnsSinceEruption += 1;
    if (next) {
      const t = this.tanks.get(next.id)!;
      // v1.9: a Fuel can crate doubles this turn's fuel.
      t.fuel = t.fuelMax * (t.perks?.fuel ? DROPS.fuelBoost : 1);
      if (t.perks?.fuel) t.perks.fuel = false;
      t.shield = false; // a shield lasts until its owner's next turn
      t.armed = null;
      t.bonus = false;
    }
    for (const o of this.tanks.values()) o.retreat = false;
    this.bonusFor = null;
    this.wind = this.settings.wind ? mapWind(this.init.mapId, this.random) : 0;
    this.timeLeft = next && this.settings.turnSeconds > 0 ? this.settings.turnSeconds : null;
    // v1.5: fires burn down a turn (and melt ice under them).
    this.ageFires();
    if (this.checkOver()) return;
    // v1.9: every few rounds a supply crate parachutes in.
    this.drops.onTurn([...this.tanks.values()], (x) => this.inLava(x));
    // Starting a turn in lava or fire burns. If that finishes the tank, the turn moves on.
    if (next) {
      const t = this.tanks.get(next.id)!;
      if (!t.alive || this.burn(t) || this.fireBurn(t)) {
        if (!this.checkOver()) this.beginTurn();
      }
    }
  }

  // -------------------------------------------------------------- v1.5 Flamer fire

  /** A Flamer shell landed: the ground there catches fire (not over water or a gap). */
  private ignite(x: number, owner: string, big: boolean, scale: number): void {
    const cx = Math.min(WORLD.width, Math.max(0, x));
    if (isVoid(this.terrain[Math.round(cx)]!)) return;
    const k = Math.min(1.25, Math.max(0.6, scale));
    const radius = Math.round((big ? FIRE.infernoRadius : FIRE.radius) * k);
    const turns = big ? FIRE.infernoTurns : FIRE.turns;
    const burn = big ? FIRE.infernoBurn : FIRE.burn;
    // Landing on its own fire again just stokes it.
    const same = this.fires.find((f) => f.owner === owner && Math.abs(f.x - cx) < Math.max(f.radius, radius) * 0.6);
    if (same) {
      same.turns = Math.max(same.turns, turns);
      same.radius = Math.max(same.radius, radius);
      same.burn = Math.max(same.burn, burn);
      return;
    }
    this.fires.push({ id: this.nextFireId++, x: Math.round(cx * 10) / 10, radius, turns, owner, burn, ...(big ? { big: true } : {}) });
    while (this.fires.length > FIRE.maxPatches) this.fires.shift();
  }

  /** Each turn every fire burns down a little, goes out over water, and melts any ice under it. */
  private ageFires(): void {
    if (this.fires.length === 0) return;
    for (const f of this.fires) f.turns -= 1;
    this.fires = this.fires.filter((f) => f.turns > 0 && !isVoid(this.terrain[Math.round(f.x)]!));
    for (const f of [...this.fires]) {
      const melted: number[] = [];
      for (const st of this.structures) {
        if (st.kind !== 'ice' || this.wrecked.includes(st.id)) continue;
        if (st.to < f.x - f.radius || st.from > f.x + f.radius) continue;
        this.structureHp[st.id] = Math.max(0, this.structureHp[st.id]! - FIRE.melt);
        if (this.structureHp[st.id] === 0) melted.push(st.id);
      }
      if (melted.length === 0) continue;
      // The ice gives way: anyone on it goes into the lake.
      const hits: BlastHit[] = [];
      const y = walkY(this.terrain, f.x);
      const crater = this.dig(f.x, y, AMMO.fire, this.withDependents(melted));
      this.checkFalls(f.owner, hits);
      this.blasts.push({ id: this.nextBlastId++, x: f.x, y: Math.round(y * 10) / 10, radius: 0, owner: f.owner, ammo: 'fire', hits, crater, age: 0 });
    }
    this.fires = this.fires.filter((f) => !isVoid(this.terrain[Math.round(f.x)]!));
  }

  /** The fire a tank is standing in, if an enemy lit it. */
  fireAt(t: { id: string; x: number; team: TeamId | null }): FireState | undefined {
    return this.fires.find((f) => {
      if (Math.abs(t.x - f.x) > f.radius) return false;
      if (f.owner === t.id) return false;
      const lit = this.tanks.get(f.owner);
      return !(t.team !== null && lit?.team === t.team);
    });
  }

  /** A tank starting its turn in an enemy's fire gets burned. Returns true if that destroyed it. */
  private fireBurn(t: Tank): boolean {
    if (!t.alive) return false;
    const f = this.fireAt(t) as Fire | undefined;
    if (!f) return false;
    const hits: BlastHit[] = [];
    this.hurt(t, f.burn, f.owner, hits);
    this.blasts.push({
      id: this.nextBlastId++,
      x: Math.round(t.x * 10) / 10,
      y: Math.round(walkY(this.terrain, t.x) * 10) / 10,
      radius: 0,
      owner: f.owner,
      ammo: 'fire',
      hits,
      crater: null,
      age: 0,
    });
    return !t.alive;
  }

  // -------------------------------------------------------------- v1.5 Driller

  /** Where a tunnelling shell runs: under the ground, or under a tomb, hut or tower standing on it. */
  private drillGround(x: number): number {
    const c = Math.round(Math.min(WORLD.width, Math.max(0, x)));
    const st = structureAt(this.init.mapId, c, this.wrecked);
    if (st && isStanding(st.kind) && st.kind !== 'building') return layoutFor(this.init.mapId).base(x) - MATCH.groundBand * 0.5;
    return walkY(this.terrain, x);
  }

  /**
   * A Driller shell hit the ground: it starts tunnelling, in the direction it was flying.
   * 'no' means it could not (it hit water or a gap) and should just explode.
   */
  private startDrill(s: Shell, x: number): 'drilling' | 'boom' | 'no' {
    const c = Math.round(Math.min(WORLD.width, Math.max(0, x)));
    if (isVoid(this.terrain[c]!)) return 'no';
    if (Math.abs(s.vx) > 20) s.dir = s.vx < 0 ? -1 : 1;
    s.drilling = true;
    s.x = x;
    s.y = this.drillGround(x) + DRILL.depth;
    s.vx = s.dir * DRILL.speed;
    s.vy = 0;
    // Landed right on top of an enemy's spot: no need to dig any further.
    if (this.drillVictim(s)) {
      this.detonate(s, s.x, this.drillGround(s.x) + 4, true);
      return 'boom';
    }
    return 'drilling';
  }

  /** An enemy tank sitting right above the tunnelling shell. */
  private drillVictim(s: Shell): Tank | undefined {
    const owner = this.tanks.get(s.owner);
    for (const t of this.tanks.values()) {
      if (!t.alive || t.id === s.owner) continue;
      if (owner && t.team !== null && t.team === owner.team) continue;
      if (Math.abs(t.x - s.x) < tankHitRadius(t) * 0.7) return t;
    }
    return undefined;
  }

  /** One step underground. Returns false once the shell has blown up. */
  private stepDrill(s: Shell): boolean {
    const step = DRILL.speed * SHELL.step;
    const nx = s.x + s.dir * step;
    s.age += SHELL.step;
    s.drill -= step;
    const c = Math.round(nx);
    if (nx < 0 || nx > WORLD.width || isVoid(this.terrain[c]!)) {
      // Dug out into a gap or off the map: it blows where it is.
      this.detonate(s, s.x, this.drillGround(s.x) + 4, true);
      return false;
    }
    s.x = nx;
    s.y = this.drillGround(nx) + DRILL.depth;
    if (this.drillVictim(s) || s.drill <= 0) {
      this.detonate(s, s.x, this.drillGround(s.x) + 4, true);
      return false;
    }
    return true;
  }

  /** True if ground at x is under the lava. */
  inLava(x: number): boolean {
    return this.lavaY !== null && surfaceY(this.terrain, x) > this.lavaY + 1;
  }

  /** Lava burns a tank standing in it. Returns true if that destroyed it. */
  private burn(t: Tank): boolean {
    const lava = this.rules.lava;
    if (!lava || !t.alive || !this.inLava(t.x)) return false;
    const hits: BlastHit[] = [];
    this.hurt(t, lava.burn, HAZARD_OWNER, hits);
    this.blasts.push({
      id: this.nextBlastId++,
      x: Math.round(t.x * 10) / 10,
      y: Math.round(walkY(this.terrain, t.x) * 10) / 10,
      radius: 0,
      owner: HAZARD_OWNER,
      ammo: 'burn',
      hits,
      crater: null,
      age: 0,
    });
    return !t.alive;
  }

  /** The volcano throws lava bombs across the map. Nobody's turn until they land. */
  private erupt(): void {
    const lava = this.rules.lava!;
    for (const t of this.tanks.values()) {
      t.move = 0;
      t.moving = false;
    }
    this.turnsSinceEruption = 0;
    this.erupting = true;
    this.stage = 'flight';
    this.currentId = null;
    this.timeLeft = null;
    this.shooter = null;
    this.shotHit = false;
    this.stepAcc = 0;
    const cx = WORLD.width / 2;
    const top = surfaceY(this.terrain, cx) - 40;
    for (let k = 0; k < lava.bombs; k += 1) {
      const side = k % 2 === 0 ? 1 : -1;
      const angle = 90 - side * (14 + this.random() * 40);
      const speed = 380 + this.random() * 330;
      this.spawn(HAZARD_OWNER, 'lavabomb', launch({ x: cx + side * 10, y: top }, angle, (speed / SHELL.maxSpeed) * 100), 0);
    }
  }

  /** Thunderstorm: lightning bolts drop near the tanks. Nobody's turn until they land. */
  private strike(): void {
    const storm = this.rules.storm!;
    for (const t of this.tanks.values()) {
      t.move = 0;
      t.moving = false;
    }
    this.turnsSinceEruption = 0;
    this.erupting = true;
    this.stage = 'flight';
    this.currentId = null;
    this.timeLeft = null;
    this.shooter = null;
    this.shotHit = false;
    this.stepAcc = 0;
    const alive = [...this.tanks.values()].filter((t) => t.alive);
    for (let k = 0; k < storm.bolts; k += 1) {
      const near = alive.length && this.random() < 0.75 ? alive[Math.floor(this.random() * alive.length)]!.x : this.random() * WORLD.width;
      const x = Math.min(WORLD.width - 30, Math.max(30, near + (this.random() * 2 - 1) * 170));
      this.spawn(HAZARD_OWNER, 'bolt', { x, y: LIGHTNING.startY - k * LIGHTNING.stagger, vx: 0, vy: LIGHTNING.speed }, 0);
    }
  }

  /** Double: the same tank aims again straight away, without driving. */
  private bonusShot(t: Tank): void {
    this.stage = 'aiming';
    this.shells = [];
    this.currentId = t.id;
    this.turn += 1;
    t.bonus = true;
    t.armed = null;
    t.fuel = 0;
    t.move = 0;
    this.timeLeft = this.settings.turnSeconds > 0 ? ABILITY.bonusSeconds : null;
  }

  /** Hit and run: the Scout may drive off after its shot, if it is alive, has fuel and nothing else is going on. */
  private canRetreat(t: Tank): boolean {
    return t.alive && !t.retreat && !this.erupting && classOf(t).hitAndRun === true && t.fuel >= ABILITY.retreatMinFuel;
  }

  /** The Scout gets a few seconds, always timed, to drive away with the fuel it has left. */
  private retreatStage(t: Tank): void {
    this.stage = 'aiming';
    this.shells = [];
    this.currentId = t.id;
    this.turn += 1;
    t.retreat = true;
    t.armed = null;
    t.move = 0;
    this.timeLeft = ABILITY.retreatSeconds;
  }

  /** Scout mine: dropped where the tank stands. Not on top of another mine, and not over a gap. */
  private layMine(t: Tank): boolean {
    const x = Math.round(t.x * 10) / 10;
    if (this.mines.some((m) => Math.abs(m.x - x) < ABILITY.mineTrigger * 1.5)) return false;
    if (isVoid(this.terrain[Math.round(x)]!)) return false;
    this.mines.push({ id: this.nextMineId++, x, owner: t.id });
    return true;
  }

  /**
   * Sets off every mine an enemy tank is sitting on. Mines over a gap fall away.
   * Returns true when one went off.
   */
  private checkMines(): boolean {
    let boom = false;
    for (const m of [...this.mines]) {
      if (!this.mines.includes(m)) continue;
      if (isVoid(this.terrain[Math.round(m.x)]!)) {
        this.mines = this.mines.filter((o) => o !== m);
        continue;
      }
      const owner = this.tanks.get(m.owner);
      const victim = [...this.tanks.values()].find(
        (t) => t.alive && t.id !== m.owner && (t.team === null || t.team !== owner?.team) && Math.abs(t.x - m.x) < ABILITY.mineTrigger,
      );
      if (!victim) continue;
      this.mines = this.mines.filter((o) => o !== m);
      this.explode(m.x, walkY(this.terrain, m.x) - 4, m.owner, 'mine');
      boom = true;
    }
    return boom;
  }

  /** A mine went off during someone's turn: the match may be over, or the driver may be gone. */
  private afterMine(): void {
    if (this.checkOver()) return;
    const cur = this.currentId ? this.tanks.get(this.currentId) : undefined;
    if (!cur?.alive) this.advance();
  }

  /** Scout dash: a quick run forward, stopping at walls, edges, other tanks and lava. Free of fuel. */
  private dash(t: Tank): boolean {
    const dir = t.facing;
    const start = t.x;
    let left: number = ABILITY.dashDistance;
    while (left > 0) {
      const step = Math.min(2, left);
      const nx = t.x + dir * step;
      if (nx < MATCH.edgeMargin || nx > WORLD.width - MATCH.edgeMargin) break;
      if (this.blocked(t, nx)) break;
      const ahead = Math.round(Math.min(WORLD.width, Math.max(0, nx + dir * 16)));
      if (isVoid(this.terrain[ahead]!) || isVoid(this.terrain[Math.round(nx)]!)) break;
      if (this.inLava(nx) && surfaceY(this.terrain, nx) > surfaceY(this.terrain, t.x)) break;
      const rise = surfaceY(this.terrain, t.x) - surfaceY(this.terrain, nx);
      if (rise > step * MATCH.maxClimb * 1.6) break;
      t.x = nx;
      left -= step;
    }
    if (Math.abs(t.x - start) < 6) {
      t.x = start;
      return false;
    }
    t.y = surfaceY(this.terrain, t.x);
    t.angle = surfaceAngle(this.terrain, t.x);
    return true;
  }

  /** Engineer wall: a mound of earth in front of the tank. Sent to clients like a crater. */
  private raiseWall(t: Tank): Crater | null {
    const x = Math.round(Math.min(WORLD.width - 20, Math.max(20, t.x + t.facing * ABILITY.wallAhead)) * 10) / 10;
    const rules = digRules(this.init.mapId, this.wrecked);
    const dug = carveCrater(this.terrain, { x, radius: ABILITY.wallRadius, depth: -ABILITY.wallHeight }, rules);
    if (!dug) return null;
    this.init.terrainVersion += 1;
    for (const o of this.tanks.values()) {
      if (!o.alive) continue;
      o.y = surfaceY(this.terrain, o.x);
      o.angle = surfaceAngle(this.terrain, o.x);
    }
    return { n: this.init.terrainVersion, x, y: Math.round(walkY(this.terrain, x) * 10) / 10, radius: ABILITY.wallRadius, depth: -ABILITY.wallHeight };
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
    let dist = MATCH.moveSpeed * classOf(t).speed * dt;
    let moved = false;
    while (dist > 1e-6 && t.fuel > 0) {
      const step = Math.min(2, dist);
      const nx = t.x + dir * step;
      if (nx < MATCH.edgeMargin || nx > WORLD.width - MATCH.edgeMargin) break;
      if (this.blocked(t, nx)) break;
      // Never drive off an island or a riverbank: stop at the edge.
      const ahead = Math.round(Math.min(WORLD.width, Math.max(0, nx + dir * 16)));
      if (isVoid(this.terrain[ahead]!) || isVoid(this.terrain[Math.round(nx)]!)) break;
      // Nor down into lava (driving out of it is fine).
      if (this.inLava(nx) && surfaceY(this.terrain, nx) > surfaceY(this.terrain, t.x)) break;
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
