import { AIM, AMMO, DRILL, SHELL, classOf, type AmmoId } from '../constants';
import {
  facingForAngle, launch, muzzlePoint, simulateShell, tankTarget, type Target,
} from '../gameRules/ballistics';
import type { TankState } from '../types';

export interface ShotPlan {
  angle: number;
  power: number;
  /** Distance from the landing point to the target's centre, plus penalties. Lower is better. */
  score: number;
  /** Where the planned shot lands. */
  impact: { x: number; y: number };
}

/**
 * How far from its landing point a shot can hurt, for keeping clear of yourself and teammates.
 * An airstrike's bombs spread out, so it reaches further than its marker.
 */
export function dangerRadius(ammo: AmmoId): number {
  const spec = AMMO[ammo];
  const b = spec.behaviour;
  if (b?.airstrike) {
    const child = AMMO[b.airstrike.child];
    return (b.airstrike.spacing * (b.airstrike.count - 1)) / 2 + child.blastRadius;
  }
  if (b?.volley) return AMMO[b.volley.child].blastRadius + 40;
  if (b?.splitAtApex) return AMMO[b.splitAtApex.child].blastRadius + 70;
  if (b?.splashOnImpact) return spec.blastRadius + 60;
  return spec.blastRadius;
}

/**
 * Finds the angle and power that land closest to `target`. A coarse sweep over every angle and
 * power, then a fine search around the best cell. `spare` lists tanks the shot should avoid
 * (the shooter and, in team games, teammates).
 */
export function planShot(
  terrain: readonly number[],
  shooter: TankState,
  /** A tank, or (v1.9) any point, such as a supply crate. */
  target: TankState | { x: number; y: number },
  all: readonly TankState[],
  wind: number,
  spare: (t: TankState) => boolean,
  ammo: AmmoId = 'standard',
  gravity: number = SHELL.gravity,
): ShotPlan {
  const reach = dangerRadius(ammo);
  const bounces = AMMO[ammo].behaviour?.bounces ?? 0;
  let impactOf = { x: 0, y: 0 };
  const alive = all.filter((t) => t.alive);
  const targets: Target[] = alive.map((t) => tankTarget(terrain, t));
  const shooterIdx = alive.findIndex((t) => t.id === shooter.id);
  const goal = 'id' in target ? targets[alive.findIndex((t) => t.id === target.id)]! : { x: target.x, y: target.y };
  const spared = alive.map((t) => spare(t));

  const cls = classOf(shooter);
  const drill = cls.drills ? (shooter.armed === 'quake' ? DRILL.quakeDistance : DRILL.distance) : 0;
  const score = (angle: number, power: number): number => {
    const facing = facingForAngle(angle, shooter.facing);
    const from = muzzlePoint(terrain, shooter.x, facing, angle, cls.size);
    const hit = simulateShell(terrain, launch(from, angle, power, cls.range), wind, targets, {
      dt: 1 / 60,
      skipIndex: shooterIdx,
      bounces,
      gravity,
    });
    impactOf = { x: hit.x, y: hit.y };
    let s = Math.hypot(hit.x - goal.x, hit.y - goal.y);
    if (drill > 0 && hit.kind === 'ground') {
      // v1.5 Driller: a shell that lands a little short tunnels the rest of the way.
      const dir = (hit.vx ?? 0) < 0 ? -1 : 1;
      const ahead = (goal.x - hit.x) * dir;
      if (ahead > 0 && ahead < drill - 20) {
        s = Math.min(s, 14 + ahead * 0.04);
        impactOf = { x: goal.x, y: goal.y };
      }
    }
    if (hit.kind === 'gone') s += 400;
    targets.forEach((g, i) => {
      if (!spared[i]) return;
      const d = Math.hypot(hit.x - g.x, hit.y - g.y);
      if (d < reach) s += 160 * (1 - d / reach);
    });
    return s;
  };

  let best: ShotPlan = { angle: 45, power: 60, score: Infinity, impact: { x: 0, y: 0 } };
  const consider = (angle: number, power: number) => {
    const a = Math.min(AIM.maxAngle, Math.max(AIM.minAngle, angle));
    const p = Math.min(AIM.maxPower, Math.max(AIM.minPower, power));
    const sc = score(a, p);
    if (sc < best.score) best = { angle: a, power: p, score: sc, impact: impactOf };
  };

  for (let a = 5; a <= 175; a += 3) for (let p = 12; p <= 100; p += 3) consider(a, p);
  const { angle: a0, power: p0 } = best;
  for (let a = a0 - 2.5; a <= a0 + 2.5; a += 0.5) for (let p = p0 - 2.5; p <= p0 + 2.5; p += 0.5) consider(a, p);
  return best;
}
