import { AIM } from '../constants';
import { clamp } from './ballistics';

/** How far one screen pixel of drag moves the aim. Fingers are less precise than a mouse, so they get a bit more. */
export const AIM_DRAG = {
  mouse: { degPerPx: 0.32, powerPerPx: 0.26 },
  touch: { degPerPx: 0.42, powerPerPx: 0.3 },
  /** Holding Shift makes everything this much slower, for fine adjustments. */
  fine: 0.25,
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
