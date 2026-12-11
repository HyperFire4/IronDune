import { AIM, BOT_SKILLS, DROPS, MAPS, MATCH, PLAYER_AMMO, WORLD, ammoLockTurns, classOf, type AbilityId, type AmmoId } from '../constants';
import { mapGravity, tankHitCenter } from '../gameRules/ballistics';
import { isVoid, layoutFor, structureAt } from '../gameRules/mapLayout';
import { surfaceY } from '../gameRules/terrain';
import type { BotSkill, MatchSnapshot, TankState } from '../types';
import { dangerRadius, planShot, type ShotPlan } from './aiming';
import type { Match } from './Match';

type Stage = 'think' | 'drive' | 'aim' | 'ready' | 'run' | 'done';

const ANGLE_RATE = 70; // degrees per second, so the barrel visibly swings
const POWER_RATE = 55;
/** Further apart than this (world units) and the bot drives toward its target before shooting. */
const BOT_CLOSE_IN = 3000;
/** The Flamer's guns are short: it drives in until it is about this close. */
const FLAMER_CLOSE_IN = 1700;

/**
 * The computer opponent. Each turn it picks the nearest enemy, maybe repositions, solves the
 * shot with the same physics the server uses, then deliberately makes it imperfect. Its error
 * shrinks every time it shoots at the same target, so it walks its shots in like a person would.
 */
export class BotBrain {
  private turn = -1;
  private stage: Stage = 'done';
  private wait = 0;
  private dir: -1 | 1 = 1;
  private driveFor = 0;
  private targetId: string | null = null;
  private plan: ShotPlan | null = null;
  private attempts = 0;
  private lastTarget: string | null = null;
  private ammo: AmmoId = 'standard';

  constructor(private readonly random: () => number, public skill: BotSkill = 'normal') {}

  private get tune() {
    return BOT_SKILLS[this.skill];
  }

  update(match: Match, botId: string, dt: number): void {
    const s = match.peek();
    if (s.phase === 'flight') this.steerMissile(s, botId, match);
    if (s.currentId !== botId || s.phase !== 'aiming') return;
    if (s.turn !== this.turn) this.begin(s, botId, match);
    if (this.stage === 'run') {
      this.run(s, botId, match, dt);
      return;
    }

    switch (this.stage) {
      case 'think':
        this.wait -= dt;
        if (this.wait <= 0) this.afterThinking(s, botId, match);
        break;
      case 'drive':
        match.setMove(botId, this.dir);
        this.driveFor -= dt;
        if (this.driveFor <= 0) {
          match.setMove(botId, 0);
          this.stage = 'aim';
          this.makePlan(match.peek(), botId, match);
        }
        break;
      case 'aim':
        this.swingBarrel(s, botId, match, dt);
        break;
      case 'ready':
        this.wait -= dt;
        if (this.wait <= 0) {
          if (!match.fire(botId, this.ammo)) match.fire(botId);
          this.stage = 'done';
        }
        break;
      case 'done':
        break;
    }
  }

  // -------------------------------------------------------------- decisions

  private begin(s: MatchSnapshot, botId: string, match: Match): void {
    this.turn = s.turn;
    this.stage = 'think';
    this.wait = 0.6 + this.random() * 0.7;
    this.plan = null;
    const me = s.tanks.find((t) => t.id === botId)!;
    if (me.retreat) {
      this.startRun(s, me, botId, match);
      return;
    }
    const target = this.pickTarget(s, me);
    if (!target) {
      match.endTurn(botId);
      this.stage = 'done';
      return;
    }
    if (this.lastTarget !== target.id) this.attempts = 0;
    this.lastTarget = this.targetId = target.id;
  }

  private afterThinking(s: MatchSnapshot, botId: string, match: Match): void {
    const me = s.tanks.find((t) => t.id === botId)!;
    // Map hazards first: get out of the lava, and away from a drop where a blast could shove it off.
    const escape = this.escapeRoute(s, me, match);
    if (escape && me.fuel > 10) {
      this.dir = escape.dir;
      this.driveFor = escape.dist / (MATCH.moveSpeed * classOf(me).speed);
      this.stage = 'drive';
      return;
    }
    // v1.9: a supply crate within reach is worth the drive, more so when hurt.
    const crate = this.crateRoute(s, me, match);
    if (crate) {
      this.dir = crate.dir;
      this.driveFor = crate.dist / (MATCH.moveSpeed * classOf(me).speed);
      this.stage = 'drive';
      return;
    }
    // v1.3 maps are wider: an enemy hiding far back may be out of reach, so close in first.
    // v1.5: the short-range Flamer has to get much closer.
    const cls = classOf(me);
    const closeIn = cls.ignites ? FLAMER_CLOSE_IN : BOT_CLOSE_IN * Math.min(1, cls.range * cls.range);
    const foe = s.tanks.find((t) => t.id === this.targetId && t.alive);
    if (foe && Math.abs(foe.x - me.x) > closeIn && me.fuel > 30) {
      this.dir = foe.x > me.x ? 1 : -1;
      this.driveFor = Math.min(me.fuel, Math.abs(foe.x - me.x) - closeIn + 200) / (MATCH.moveSpeed * cls.speed);
      this.stage = 'drive';
      return;
    }
    if (this.random() < this.tune.wanderChance && me.fuel > 30) {
      this.dir = this.random() < 0.5 ? -1 : 1;
      this.driveFor = (35 + this.random() * 110) / (MATCH.moveSpeed * classOf(me).speed);
      this.stage = 'drive';
      return;
    }
    this.useAbilities(s, me, botId, match);
    this.stage = 'aim';
    this.makePlan(match.peek(), botId, match);
  }

  /**
   * v1.9: the nearest landed (or landing) crate it can drive to with the fuel it has, with no gap,
   * lava or enemy fire on the way. It always goes when hurt; otherwise often (a hard bot more often).
   */
  private crateRoute(s: MatchSnapshot, me: TankState, match: Match): { dir: -1 | 1; dist: number } | null {
    const crates = s.crates ?? [];
    if (crates.length === 0 || me.bonus || me.fuel < 20) return null;
    const terrain = match.init.terrain;
    const hot = (x: number) => s.lava !== null && surfaceY(terrain, x) > s.lava - 6;
    const range = me.fuel * 0.85;
    const options = crates
      .filter((c) => c.landsIn < 2.2)
      .map((c) => ({ c, d: Math.abs(c.x - me.x) }))
      .filter(({ c, d }) => {
        if (d > range || d < 4) return false;
        const dir = Math.sign(c.x - me.x);
        for (let x = me.x; Math.abs(x - me.x) <= d; x += dir * 8) {
          const i = Math.round(Math.min(WORLD.width, Math.max(0, x)));
          if (isVoid(terrain[i]!) || hot(x)) return false;
          // Another tank parked in the way: it cannot drive through.
          if (s.tanks.some((t) => t.alive && t.id !== me.id && Math.abs(t.x - x) < MATCH.tankSpacing * 0.6)) return false;
        }
        return true;
      })
      .sort((a, b) => a.d - b.d);
    const best = options[0];
    if (!best) return null;
    const hurt = me.hp < me.maxHp * 0.6;
    const keen = this.skill === 'hard' ? 0.9 : this.skill === 'easy' ? 0.45 : 0.7;
    if (!hurt && this.random() > keen) return null;
    return { dir: best.c.x > me.x ? 1 : -1, dist: best.d + 20 };
  }

  /**
   * v1.9: a landed crate worth a shot this turn. Not one so close a blast would hurt the bot, and
   * not often: a turn spent on a crate is a turn not spent on the enemy. A crate right beside the
   * enemy is never picked this way (shooting the enemy opens it anyway).
   */
  private crateShot(s: MatchSnapshot, me: TankState, target: TankState): { x: number; y: number } | null {
    if (me.bonus || me.armed) return null;
    const crates = (s.crates ?? []).filter((c) => c.landsIn <= 0)
      .filter((c) => Math.abs(c.x - me.x) > 220 && Math.abs(c.x - me.x) < 2400 && Math.abs(c.x - target.x) > 160);
    if (crates.length === 0) return null;
    const hurt = me.hp < me.maxHp * 0.5;
    const chance = (this.skill === 'easy' ? 0.15 : this.skill === 'hard' ? 0.3 : 0.25) + (hurt ? 0.2 : 0);
    if (this.random() > chance) return null;
    const c = crates.reduce((a, b) => (Math.abs(a.x - me.x) <= Math.abs(b.x - me.x) ? a : b));
    return { x: c.x, y: c.y };
  }

  /**
   * v2.0 Colosseum: a standing pillar that would topple onto an enemy (and onto nobody it wants to
   * spare). Worth a shot when the pillar is already cracked, now and then otherwise. Returns the
   * point to aim at (the pillar's top), or null.
   */
  private pillarShot(s: MatchSnapshot, me: TankState, match: Match, spare: (t: TankState) => boolean): { x: number; y: number } | null {
    if (!MAPS[match.init.mapId].rules.crush || me.bonus || me.armed) return null;
    const wrecked = match.init.wrecked ?? [];
    for (const st of layoutFor(match.init.mapId).structures) {
      if (!st.topple || wrecked.includes(st.id)) continue;
      const lo = Math.min(st.topple.from, st.from) - 10;
      const hi = Math.max(st.topple.to, st.to) + 10;
      const under = s.tanks.filter((t) => t.alive && t.x >= lo && t.x <= hi);
      if (under.length === 0 || under.some(spare)) continue;
      const mid = (st.from + st.to) / 2;
      if (Math.abs(mid - me.x) < 260 || Math.abs(mid - me.x) > 2600) continue;
      const hp = s.structures[st.id] ?? st.hp;
      const keen = hp <= 40 ? (this.skill === 'easy' ? 0.45 : 0.8) : this.skill === 'hard' ? 0.45 : this.skill === 'easy' ? 0.12 : 0.3;
      if (this.random() > keen) continue;
      return { x: mid, y: st.top(mid) + 30 };
    }
    return null;
  }

  /** True when there is a gap (sky, water, a pit) close beside x, so a shove could knock a tank in. */
  private nearDrop(match: Match, x: number): boolean {
    const t = match.init.terrain;
    for (const dx of [-220, -140, -70, 70, 140, 220]) {
      const c = Math.round(Math.min(WORLD.width, Math.max(0, x + dx)));
      if (isVoid(t[c]!)) return true;
    }
    return false;
  }

  /** Class abilities, used the way a sensible player would. */
  private useAbilities(s: MatchSnapshot, me: TankState, botId: string, match: Match): void {
    if (me.bonus) return;
    const has = (a: AbilityId) => (me.abilities?.[a] ?? 0) > 0;
    const use = (a: AbilityId) => match.useAbility(botId, a);
    const target = s.tanks.find((t) => t.id === this.targetId && t.alive);
    const dist = target ? Math.abs(target.x - me.x) : Infinity;
    if (has('repair') && me.hp <= me.maxHp - 35 && this.random() < 0.85) use('repair');
    if (has('shield') && (me.hp < me.maxHp * 0.6 || dist < 700) && this.random() < 0.5) use('shield');
    if (has('wall') && target && dist < 1100 && this.random() < 0.25 && Math.sign(target.x - me.x) === me.facing) use('wall');
    if (has('double') && this.attempts >= 1 && this.random() < 0.55) use('double');
    if (has('laser') && this.attempts >= 1 && this.random() < 0.45) use('laser');
    if (has('missile') && this.random() < 0.45) use('missile');
    // v1.5: a big fire or a quake shell once it has the range.
    if (has('inferno') && (this.attempts >= 1 || dist < 1200) && this.random() < 0.45) use('inferno');
    if (has('quake') && this.attempts >= 1 && this.random() < 0.5) use('quake');
    // v1.8 Gravity: a magnet shot once it has the range, sooner if the enemy stands near a drop.
    if (has('magnet') && (this.attempts >= 1 || (target && this.nearDrop(match, target.x))) && this.random() < 0.45) use('magnet');
    // Scouts dash away from an enemy that got too close.
    // Scouts sow a mine where an enemy is likely to come.
    if (has('mine') && target && dist < 900 && this.random() < 0.35) use('mine');
    if (has('dash') && target && dist < 650 && Math.sign(me.x - target.x) === me.facing && this.random() < 0.6) use('dash');
  }

  /**
   * Hit and run: after its shot the Scout drives away from the nearest enemy, often dropping a
   * mine behind it first, then ends its turn.
   */
  private startRun(s: MatchSnapshot, me: TankState, botId: string, match: Match): void {
    const foe = this.pickTarget(s, me);
    this.stage = 'run';
    this.dir = foe ? (Math.sign(me.x - foe.x) as -1 | 1) || 1 : this.random() < 0.5 ? -1 : 1;
    if (foe && Math.abs(foe.x - me.x) > 1300) this.dir = (-this.dir) as -1 | 1; // far away: move up instead
    if ((me.abilities?.mine ?? 0) > 0 && this.random() < 0.55) match.useAbility(botId, 'mine');
    this.driveFor = (0.4 + this.random() * 0.4) * Math.min(me.fuel, 220) / (MATCH.moveSpeed * classOf(me).speed);
  }

  private run(s: MatchSnapshot, botId: string, match: Match, dt: number): void {
    const me = s.tanks.find((t) => t.id === botId);
    this.driveFor -= dt;
    if (!me?.retreat || this.driveFor <= 0 || me.fuel <= 0) {
      match.setMove(botId, 0);
      match.endTurn(botId);
      this.stage = 'done';
      return;
    }
    match.setMove(botId, this.dir);
  }

  /** A guided missile in flight: on the way down, the bot turns it toward its target (roughly). */
  private steerMissile(s: MatchSnapshot, botId: string, match: Match): void {
    const m = s.shells.find((v) => v.owner === botId && v.steer);
    if (!m || m.vy < 0) return;
    const target = s.tanks.find((t) => t.id === this.targetId && t.alive);
    if (!target) return;
    const c = tankHitCenter(match.init.terrain, target);
    if (Math.hypot(c.x - m.x, c.y - m.y) > 1400) return;
    const miss = this.noise() * this.tune.angleError * 6;
    match.steer(botId, c.x + miss, c.y + 6);
  }

  private makePlan(s: MatchSnapshot, botId: string, match: Match): void {
    const me = s.tanks.find((t) => t.id === botId)!;
    const target = s.tanks.find((t) => t.id === this.targetId && t.alive) ?? this.pickTarget(s, me);
    if (!target) {
      match.endTurn(botId);
      this.stage = 'done';
      return;
    }
    const spare = (t: TankState) => t.id === me.id || (me.team !== null && t.team === me.team);
    // v2.0 Colosseum: bring a pillar down on an enemy standing where it would fall.
    const pillar = this.pillarShot(s, me, match, spare);
    if (pillar) {
      this.ammo = 'standard';
      const wind = s.wind * (1 + this.noise() * this.tune.windMisread);
      const ideal = planShot(match.init.terrain, me, pillar, s.tanks, wind, spare, 'standard', mapGravity(match.init.mapId));
      const k = Math.max(this.tune.errorFloor, 0.5);
      this.plan = {
        angle: Math.min(AIM.maxAngle, Math.max(AIM.minAngle, ideal.angle + this.noise() * this.tune.angleError * k)),
        power: Math.min(AIM.maxPower, Math.max(AIM.minPower, ideal.power + this.noise() * this.tune.powerError * k)),
        score: ideal.score,
        impact: ideal.impact,
      };
      return;
    }
    // v1.9: now and then it shoots a supply crate open instead (it cannot drive to it).
    const crate = this.crateShot(s, me, target);
    if (crate) {
      this.ammo = 'standard';
      const wind = s.wind * (1 + this.noise() * this.tune.windMisread);
      const aimAt = { x: crate.x, y: crate.y - DROPS.size / 2 };
      const ideal = planShot(match.init.terrain, me, aimAt, s.tanks, wind, spare, 'standard', mapGravity(match.init.mapId));
      const k = Math.max(this.tune.errorFloor, 0.6);
      this.plan = {
        angle: Math.min(AIM.maxAngle, Math.max(AIM.minAngle, ideal.angle + this.noise() * this.tune.angleError * k)),
        power: Math.min(AIM.maxPower, Math.max(AIM.minPower, ideal.power + this.noise() * this.tune.powerError * k)),
        score: ideal.score,
        impact: ideal.impact,
      };
      return;
    }
    this.ammo = this.chooseAmmo(me, target);
    // It reads the wind like a person would: roughly, not exactly.
    const wind = s.wind * (1 + this.noise() * this.tune.windMisread);
    const g = mapGravity(match.init.mapId);
    let ideal = planShot(match.init.terrain, me, target, s.tanks, wind, spare, this.ammo, g);
    if (this.ammo !== 'standard' && this.endangersFriends(ideal, s.tanks, spare)) {
      // Too close for comfort with that one: keep it for later and fire a plain shell.
      this.ammo = 'standard';
      ideal = planShot(match.init.terrain, me, target, s.tanks, wind, spare, 'standard', g);
    }
    // Human-sized error that fades as the bot zeroes in on the same enemy, but never fully (see BOT_SKILLS).
    let k = Math.max(this.tune.errorFloor, 1 - this.tune.zeroIn * this.attempts);
    if (this.random() < this.tune.fumbleChance) k *= 2;
    // A laser sight shows the bot its exact path too.
    if (me.armed === 'laser') k *= 0.3;
    this.attempts += 1;
    this.plan = {
      angle: Math.min(AIM.maxAngle, Math.max(AIM.minAngle, ideal.angle + this.noise() * this.tune.angleError * k)),
      power: Math.min(AIM.maxPower, Math.max(AIM.minPower, ideal.power + this.noise() * this.tune.powerError * k)),
      score: ideal.score,
      impact: ideal.impact,
    };
  }

  private swingBarrel(s: MatchSnapshot, botId: string, match: Match, dt: number): void {
    const me = s.tanks.find((t) => t.id === botId);
    if (!me || !this.plan) return;
    const step = (from: number, to: number, rate: number) => {
      const d = to - from;
      return Math.abs(d) <= rate * dt ? to : from + Math.sign(d) * rate * dt;
    };
    const angle = step(me.aim, this.plan.angle, ANGLE_RATE);
    const power = step(me.power, this.plan.power, POWER_RATE);
    match.setAim(botId, angle, power);
    if (angle === this.plan.angle && power === this.plan.power) {
      this.stage = 'ready';
      this.wait = 0.35 + this.random() * 0.4;
    }
  }

  /**
   * Picks what to fire. About half the time it saves its specials. The nuke waits until the bot
   * has the range (it has shot at this enemy before) and the enemy is far enough away to be safe.
   */
  private chooseAmmo(me: TankState, target: TankState): AmmoId {
    const has = (a: AmmoId) => (me.stock?.[a] ?? 0) > 0 && ammoLockTurns(me, a) === 0;
    const left = PLAYER_AMMO.filter((a) => a !== 'standard' && has(a));
    if (left.length === 0) return 'standard';
    const dist = Math.abs(target.x - me.x);
    if (has('nuke') && this.attempts >= 1 && target.hp >= 45 && dist > dangerRadius('nuke') * 1.4 && this.random() < 0.6) {
      return 'nuke';
    }
    if (this.random() < 1 - this.tune.specialChance) return 'standard';
    // Artillery saves its Bunker Buster for once it has the range.
    const pool = left.filter((a) => a !== 'nuke' && ((a !== 'airstrike' && a !== 'buster') || this.attempts >= 1));
    if (pool.length === 0) return 'standard';
    return pool[Math.floor(this.random() * pool.length)]!;
  }

  /** True when the planned landing point is within reach of the bot itself or a teammate. */
  private endangersFriends(plan: ShotPlan, tanks: readonly TankState[], spare: (t: TankState) => boolean): boolean {
    const reach = dangerRadius(this.ammo) * 1.1;
    return tanks.some((t) => t.alive && spare(t) && Math.hypot(t.x - plan.impact.x, t.y - 20 - plan.impact.y) < reach);
  }

  private pickTarget(s: MatchSnapshot, me: TankState): TankState | null {
    const foes = s.tanks.filter((t) => t.alive && t.id !== me.id && (me.team === null || t.team !== me.team));
    if (foes.length === 0) return null;
    return foes.reduce((a, b) => (Math.abs(a.x - me.x) <= Math.abs(b.x - me.x) ? a : b));
  }

  /**
   * Where to drive to be safe: out of lava (toward the nearer dry ground), or back from the edge
   * of an island or riverbank on maps where blasts shove tanks. Null when it is safe already.
   */
  private escapeRoute(s: MatchSnapshot, me: TankState, match: Match): { dir: -1 | 1; dist: number } | null {
    const terrain = match.init.terrain;
    // v2.0 Lava Lake: the lava will be one step higher next round, so it plans for that.
    const lavaRules = MAPS[match.init.mapId].rules.lava;
    const ahead = lavaRules?.mode === 'rise' && s.lava !== null ? Math.min(lavaRules.rise, s.lava - lavaRules.topY) : 0;
    const hot = (x: number) => s.lava !== null && surfaceY(terrain, x) > s.lava - ahead - 6;
    if (hot(me.x)) {
      for (let d = 10; d < 900; d += 10) {
        for (const dir of [-1, 1] as const) {
          const x = me.x + dir * d;
          if (x > MATCH.edgeMargin && x < WORLD.width - MATCH.edgeMargin && !hot(x)) return { dir, dist: d + 30 };
        }
      }
    }
    // v1.5: out of an enemy's fire, and off ice that is about to give way.
    const fire = (s.fires ?? []).find((f) => Math.abs(me.x - f.x) < f.radius && f.owner !== me.id && !(me.team !== null && s.tanks.find((t) => t.id === f.owner)?.team === me.team));
    if (fire) {
      const dir: -1 | 1 = me.x >= fire.x ? 1 : -1;
      return { dir, dist: fire.radius - Math.abs(me.x - fire.x) + 40 };
    }
    const mapId = match.init.mapId;
    const under = structureAt(mapId, Math.round(me.x), match.init.wrecked ?? []);
    if (under?.kind === 'ice' && (s.structures[under.id] ?? under.hp) < under.hp * 0.6) {
      const ice = layoutFor(mapId).structures.filter((v) => v.kind === 'ice');
      const lo = Math.min(...ice.map((v) => v.from));
      const hi = Math.max(...ice.map((v) => v.to));
      const dir: -1 | 1 = me.x - lo < hi - me.x ? -1 : 1;
      return { dir, dist: Math.min(dir < 0 ? me.x - lo : hi - me.x, 700) + 60 };
    }
    // v2.0 Colosseum: out from under a cracked pillar while an enemy could finish it off.
    if (MAPS[mapId].rules.crush && this.skill !== 'easy') {
      for (const st of layoutFor(mapId).structures) {
        if (!st.topple || (match.init.wrecked ?? []).includes(st.id)) continue;
        if ((s.structures[st.id] ?? st.hp) > st.hp * 0.75) continue;
        const lo = Math.min(st.topple.from, st.from) - 20;
        const hi = Math.max(st.topple.to, st.to) + 20;
        if (me.x < lo || me.x > hi) continue;
        // The stump is a wall behind it, so it drives on past the far end of where the column would land.
        const dir = st.topple.dir;
        return { dir, dist: (dir > 0 ? hi - me.x : me.x - lo) + 30 };
      }
    }
    if (MAPS[match.init.mapId].rules.knockback > 0) {
      const reach = 110;
      const edge = (dir: -1 | 1) => {
        for (let d = 0; d <= reach; d += 5) {
          const c = Math.round(me.x + dir * d);
          if (c >= 0 && c < terrain.length && isVoid(terrain[c]!)) return d;
        }
        return Infinity;
      };
      const left = edge(-1);
      const right = edge(1);
      if (left < reach && left <= right) return { dir: 1, dist: Math.min(reach - left + 10, 140) };
      if (right < reach) return { dir: -1, dist: Math.min(reach - right + 10, 140) };
    }
    return null;
  }

  /** Roughly bell shaped, between -1 and 1. */
  private noise(): number {
    return (this.random() + this.random() + this.random()) / 1.5 - 1;
  }
}
