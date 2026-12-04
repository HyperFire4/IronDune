import { AIM } from '../constants';
import { clamp } from './ballistics';

/** How far one screen pixel of drag moves the aim. Fingers are less precise than a mouse, so they get a bit more. */
export const AIM_DRAG = {
  mouse: { degPerPx: 0.32, powerPerPx: 0.26 },
  /** Touch was 0.42 / 0.3 before Phase 6; a little calmer now so a thumb can be precise. */
  touch: { degPerPx: 0.34, powerPerPx: 0.27 },
  /** Holding Shift makes everything this much slower, for fine adjustments. */
  fine: 0.25,
  /**
   * Pixels a drag must travel along an axis before that axis starts to change. Stops a tap, or the
   * first wobble of a thumb, from nudging the aim. Each axis wakes up on its own.
   */
  deadZone: { mouse: 3, touch: 9 },
  /**
   * Touch only: "rails". When a thumb moves mostly up and down, the small sideways wobble is
   * ignored (and the other way round). Below `from` (minor / major movement) the minor axis is
   * dropped; above `to` it counts fully; in between it fades in. Real diagonals still work.
   */
  rails: { from: 0.22, to: 0.5 },
} as const;

export interface DragAimInput {
  angle: number;
  power: number;
  facing: 1 | -1;
  /** Pointer movement in screen pixels since the last event. Screen y grows downwards. */
  dx: number;
  dy: number;
  touch: boolean;
  fine: boolean;
}

/**
 * Drag to aim. Moving the pointer up raises the barrel and down lowers it. Moving it forward
 * (the way the tank faces) adds power and backward takes it away. Elevation stays between level
 * and straight up on the side the tank faces; to shoot the other way, drive that way.
 */
export function applyAimDrag(i: DragAimInput): { angle: number; power: number } {
  const k = (i.touch ? AIM_DRAG.touch : AIM_DRAG.mouse);
  const slow = i.fine ? AIM_DRAG.fine : 1;
  const elevation = i.facing === 1 ? i.angle : 180 - i.angle;
  const nextElevation = clamp(elevation - i.dy * k.degPerPx * slow, 0, 90);
  return {
    angle: i.facing === 1 ? nextElevation : 180 - nextElevation,
    power: clamp(i.power + i.dx * i.facing * k.powerPerPx * slow, AIM.minPower, AIM.maxPower),
  };
}

const smoothstep = (lo: number, hi: number, v: number) => {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * One drag, from finger (or button) down to up. Feed it each pointer movement and it hands back the
 * movement that should reach the aim: nothing until the drag has really started, and on touch
 * with the accidental cross-axis wobble taken out. Pure maths, so it is tested in shared/.
 */
export class AimDragGesture {
  private readonly slack = { x: 0, y: 0 };
  private readonly awake = { x: false, y: false };
  private readonly recent = { x: 0, y: 0 };

  constructor(private readonly touch: boolean) {}

  filter(dx: number, dy: number): { dx: number; dy: number } {
    const dz = this.touch ? AIM_DRAG.deadZone.touch : AIM_DRAG.deadZone.mouse;
    const wake = (axis: 'x' | 'y', d: number): number => {
      if (this.awake[axis]) return d;
      this.slack[axis] += d;
      if (Math.abs(this.slack[axis]) <= dz) return 0;
      this.awake[axis] = true;
      return this.slack[axis] - Math.sign(this.slack[axis]) * dz;
    };
    let ox = wake('x', dx);
    let oy = wake('y', dy);
    if (this.touch) {
      // Recent movement on each axis, smoothed over a few events so one noisy event cannot flip it.
      this.recent.x = this.recent.x * 0.75 + Math.abs(dx) * 0.25;
      this.recent.y = this.recent.y * 0.75 + Math.abs(dy) * 0.25;
      const { from, to } = AIM_DRAG.rails;
      const big = Math.max(this.recent.x, this.recent.y, 1e-6);
      ox *= smoothstep(from, to, this.recent.x / big);
      oy *= smoothstep(from, to, this.recent.y / big);
    }
    return { dx: ox, dy: oy };
  }
}
