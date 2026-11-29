import { AIM, MATCH } from '../constants';
import type { MatchSnapshot, TankState } from '../types';
import { planShot, type ShotPlan } from './aiming';
import type { Match } from './Match';

type Stage = 'think' | 'drive' | 'aim' | 'ready' | 'done';

const ANGLE_RATE = 70; // degrees per second, so the barrel visibly swings
const POWER_RATE = 55;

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

  constructor(private readonly random: () => number) {}

  update(match: Match, botId: string, dt: number): void {
    const s = match.peek();
    if (s.currentId !== botId || s.phase !== 'aiming') return;
    if (s.turn !== this.turn) this.begin(s, botId, match);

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
          match.fire(botId);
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
    if (this.random() < 0.4 && me.fuel > 30) {
      this.dir = this.random() < 0.5 ? -1 : 1;
      this.driveFor = (35 + this.random() * 110) / MATCH.moveSpeed;
      this.stage = 'drive';
      return;
    }
    this.stage = 'aim';
    this.makePlan(s, botId, match);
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
    const ideal = planShot(match.init.terrain, me, target, s.tanks, s.wind, spare);
    // Human-sized error that fades as the bot zeroes in on the same enemy.
    const k = Math.max(0.15, 1 - 0.3 * this.attempts);
    this.attempts += 1;
    this.plan = {
      angle: Math.min(AIM.maxAngle, Math.max(AIM.minAngle, ideal.angle + this.noise() * 5 * k)),
      power: Math.min(AIM.maxPower, Math.max(AIM.minPower, ideal.power + this.noise() * 7 * k)),
      score: ideal.score,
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

  private pickTarget(s: MatchSnapshot, me: TankState): TankState | null {
    const foes = s.tanks.filter((t) => t.alive && t.id !== me.id && (me.team === null || t.team !== me.team));
    if (foes.length === 0) return null;
    return foes.reduce((a, b) => (Math.abs(a.x - me.x) <= Math.abs(b.x - me.x) ? a : b));
  }

  /** Roughly bell shaped, between -1 and 1. */
  private noise(): number {
    return (this.random() + this.random() + this.random()) / 1.5 - 1;
  }
}
