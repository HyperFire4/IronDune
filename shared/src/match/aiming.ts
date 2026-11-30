import { AIM, AMMO } from '../constants';
import {
  facingForAngle, launch, muzzlePoint, simulateShell, tankTarget, type Target,
} from '../gameRules/ballistics';
import type { TankState } from '../types';

export interface ShotPlan {
  angle: number;
  power: number;
  /** Distance from the landing point to the target's centre, plus penalties. Lower is better. */
  score: number;
}

/**
 * Finds the angle and power that land closest to `target`. A coarse sweep over every angle and
 * power, then a fine search around the best cell. `spare` lists tanks the shot should avoid
 * (the shooter and, in team games, teammates).
 */
export function planShot(
  terrain: readonly number[],
  shooter: TankState,
  target: TankState,
  all: readonly TankState[],
  wind: number,
  spare: (t: TankState) => boolean,
): ShotPlan {
  const alive = all.filter((t) => t.alive);
  const targets: Target[] = alive.map((t) => tankTarget(terrain, t));
  const shooterIdx = alive.findIndex((t) => t.id === shooter.id);
  const goal = targets[alive.findIndex((t) => t.id === target.id)]!;
  const spared = alive.map((t) => spare(t));

  const score = (angle: number, power: number): number => {
    const facing = facingForAngle(angle, shooter.facing);
    const from = muzzlePoint(terrain, shooter.x, facing, angle);
    const hit = simulateShell(terrain, launch(from, angle, power), wind, targets, {
      dt: 1 / 60,
      skipIndex: shooterIdx,
    });
    let s = Math.hypot(hit.x - goal.x, hit.y - goal.y);
    if (hit.kind === 'gone') s += 400;
    targets.forEach((g, i) => {
      if (!spared[i]) return;
      const d = Math.hypot(hit.x - g.x, hit.y - g.y);
      if (d < AMMO.standard.blastRadius) s += 160 * (1 - d / AMMO.standard.blastRadius);
    });
    return s;
  };

  let best: ShotPlan = { angle: 45, power: 60, score: Infinity };
  const consider = (angle: number, power: number) => {
    const a = Math.min(AIM.maxAngle, Math.max(AIM.minAngle, angle));
    const p = Math.min(AIM.maxPower, Math.max(AIM.minPower, power));
    const sc = score(a, p);
    if (sc < best.score) best = { angle: a, power: p, score: sc };
  };

  for (let a = 5; a <= 175; a += 3) for (let p = 12; p <= 100; p += 3) consider(a, p);
  const { angle: a0, power: p0 } = best;
  for (let a = a0 - 2.5; a <= a0 + 2.5; a += 0.5) for (let p = p0 - 2.5; p <= p0 + 2.5; p += 0.5) consider(a, p);
  return best;
}
