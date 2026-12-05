import { AIM, AMMO, BOUNCE, MAPS, MATCH, SHELL, TANK, WORLD, classOf, type AmmoSpec, type TankClassId } from '../constants';
import type { MapId, TankState } from '../types';
import { surfaceAngle, surfaceY } from './terrain';

export interface Vec { x: number; y: number }

export interface Projectile extends Vec { vx: number; vy: number }

/** A circle that stops shells. */
export interface Target extends Vec { r: number }

/** Shell gravity on a map (the moon's is low). */
export const mapGravity = (mapId: MapId): number => SHELL.gravity * MAPS[mapId].rules.gravity;

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Which way a tank faces for a given barrel angle. Straight up keeps the current facing. */
export const facingForAngle = (angle: number, current: 1 | -1): 1 | -1 =>
  angle < 90 ? 1 : angle > 90 ? -1 : current;

/**
 * The line shells fly along and tanks stand on. Drawn tanks sit in the middle of the ground's
 * visible top surface, so that is where collisions happen too.
 */
export const walkY = (terrain: readonly number[], x: number): number =>
  surfaceY(terrain, x) - MATCH.groundBand * 0.5;

/** Anything with a position and (optionally) a class. Classes change a tank's size. */
type Sized = Pick<TankState, 'x'> & { cls?: TankClassId };

/** How big a tank is compared with the standard one. */
export const tankSize = (t: { cls?: TankClassId } | undefined): number => classOf(t).size;

export const tankHitCenter = (terrain: readonly number[], t: Sized): Vec => ({
  x: t.x,
  y: walkY(terrain, t.x) + TANK.hitCenterY * tankSize(t),
});

/** Bigger tanks are bigger targets. */
export const tankHitRadius = (t: { cls?: TankClassId } | undefined): number => SHELL.tankHitRadius * (0.3 + 0.7 * tankSize(t));

export const tankTarget = (terrain: readonly number[], t: Sized): Target => ({
  ...tankHitCenter(terrain, t),
  r: tankHitRadius(t),
});

/** Where the barrel pivots, tilt included. Uses the exact geometry the renderer draws. */
export function barrelPivot(terrain: readonly number[], x: number, facing: 1 | -1, size = 1): Vec {
  const tilt = surfaceAngle(terrain, x);
  const px = facing * TANK.pivotX * TANK.scale * size;
  const py = TANK.pivotY * TANK.scale * size;
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  return { x: x + px * c - py * s, y: walkY(terrain, x) + px * s + py * c };
}

/** Where the barrel tip is, and so where a shell starts. */
export function muzzlePoint(terrain: readonly number[], x: number, facing: 1 | -1, angle: number, size = 1): Vec {
  const pivot = barrelPivot(terrain, x, facing, size);
  const len = TANK.barrelLength * TANK.scale * size;
  const a = rad(angle);
  return { x: pivot.x + Math.cos(a) * len, y: pivot.y - Math.sin(a) * len };
}

/**
 * Rotation (radians) for the barrel image so it points along world angle `aim`, given that its
 * parent is tilted by `tilt` (ground slope) and mirrored by `facing`. The renderer uses this so
 * the barrel always matches the direction the server fires in.
 */
export function barrelRotation(aim: number, tilt: number, facing: 1 | -1): number {
  const a = rad(aim);
  const dx = Math.cos(a);
  const dy = -Math.sin(a);
  const c = Math.cos(-tilt);
  const s = Math.sin(-tilt);
  return Math.atan2(dx * s + dy * c, (dx * c - dy * s) * facing);
}

/** `range` multiplies muzzle speed (the Artillery class shoots further). */
export function launch(from: Vec, angle: number, power: number, range = 1): Projectile {
  const speed = (SHELL.maxSpeed * range * clamp(power, AIM.minPower, AIM.maxPower)) / 100;
  const a = rad(angle);
  return { x: from.x, y: from.y, vx: Math.cos(a) * speed, vy: -Math.sin(a) * speed };
}

/** One physics step (semi-implicit Euler). Mutates and returns p. */
export function stepShell<P extends Projectile>(p: P, wind: number, dt: number = SHELL.step, gravity: number = SHELL.gravity): P {
  p.vx += wind * SHELL.windAccel * dt;
  p.vy += gravity * dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  return p;
}

export const outOfBounds = (p: Vec): boolean => p.x < 0 || p.x > WORLD.width || p.y > WORLD.height + 200;

/** The point where the segment a to b crosses the walking plane, found by bisection. */
export function groundCrossing(terrain: readonly number[], a: Vec, b: Vec): Vec {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 10; i += 1) {
    const m = (lo + hi) / 2;
    const x = a.x + (b.x - a.x) * m;
    const y = a.y + (b.y - a.y) * m;
    if (y >= walkY(terrain, x)) hi = m;
    else lo = m;
  }
  const x = a.x + (b.x - a.x) * hi;
  return { x, y: walkY(terrain, x) };
}

/** Slower than this (units/s, straight down) and a bouncing shell stops bouncing and explodes. */
const MIN_BOUNCE_SPEED = 70;

/**
 * Bounces a shell that has just reached the ground at `at`. Returns false when it is too slow to
 * bounce, so it should explode instead. Server and planner both use this.
 */
export function bounceShell(p: Projectile, at: Vec): boolean {
  if (Math.abs(p.vy) * BOUNCE.keepVy < MIN_BOUNCE_SPEED) return false;
  p.x = at.x;
  p.y = at.y - 1;
  p.vy = -Math.abs(p.vy) * BOUNCE.keepVy;
  p.vx *= BOUNCE.keepVx;
  return true;
}

export type Impact =
  | { kind: 'ground' | 'tank'; x: number; y: number; targetIndex: number; time: number; vx?: number }
  | { kind: 'gone'; x: number; y: number; targetIndex: -1; time: number; vx?: number };

/**
 * Flies one shell to its end and says where it landed. The bot plans with this and the
 * client previews with it. The server steps shells one tick at a time but applies the same rules.
 * `skipFirst` ignores the target at that index for the owner grace period (the firing tank).
 */
export function simulateShell(
  terrain: readonly number[],
  start: Projectile,
  wind: number,
  targets: readonly Target[],
  opts: { dt?: number; skipIndex?: number; maxTime?: number; bounces?: number; gravity?: number } = {},
): Impact {
  const dt = opts.dt ?? SHELL.step;
  const g = opts.gravity ?? SHELL.gravity;
  let bounces = opts.bounces ?? 0;
  const maxTime = opts.maxTime ?? SHELL.maxFlightTime;
  const p: Projectile = { ...start };
  let t = 0;
  while (t < maxTime) {
    const prev = { x: p.x, y: p.y };
    stepShell(p, wind, dt, g);
    t += dt;
    if (outOfBounds(p)) return { kind: 'gone', x: p.x, y: p.y, targetIndex: -1, time: t };
    for (let i = 0; i < targets.length; i += 1) {
      if (i === opts.skipIndex && t < SHELL.ownerGrace) continue;
      const g = targets[i]!;
      if (Math.hypot(p.x - g.x, p.y - g.y) < g.r) return { kind: 'tank', x: p.x, y: p.y, targetIndex: i, time: t };
    }
    if (p.x >= 0 && p.x <= WORLD.width && p.y >= walkY(terrain, p.x)) {
      const c = groundCrossing(terrain, prev, p);
      if (bounces > 0 && bounceShell(p, c)) {
        bounces -= 1;
        continue;
      }
      return { kind: 'ground', x: c.x, y: c.y, targetIndex: -1, time: t, vx: p.vx };
    }
  }
  return { kind: 'gone', x: p.x, y: p.y, targetIndex: -1, time: t };
}

/** Damage for a tank whose centre is `distance` from the blast. */
export function damageAt(distance: number, ammo: AmmoSpec = AMMO.standard): number {
  if (ammo.damage <= 0 || distance >= ammo.blastRadius) return 0;
  if (distance <= ammo.coreRadius) return ammo.damage;
  const k = 1 - (distance - ammo.coreRadius) / (ammo.blastRadius - ammo.coreRadius);
  return Math.max(1, Math.round(ammo.damage * k));
}

/** Points along the first stretch of a shot, for the aiming preview. */
export function previewPath(
  terrain: readonly number[],
  from: Vec,
  angle: number,
  power: number,
  wind: number,
  seconds: number,
  every = 0.06,
  gravity: number = SHELL.gravity,
  range = 1,
): Vec[] {
  const p = launch(from, angle, power, range);
  const out: Vec[] = [];
  let acc = 0;
  for (let t = 0; t < seconds; t += SHELL.step) {
    stepShell(p, wind, SHELL.step, gravity);
    acc += SHELL.step;
    if (outOfBounds(p) || (p.x >= 0 && p.x <= WORLD.width && p.y >= walkY(terrain, p.x))) break;
    if (acc >= every) {
      acc = 0;
      out.push({ x: p.x, y: p.y });
    }
  }
  return out;
}
