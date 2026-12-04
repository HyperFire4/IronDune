import { WORLD, isVoid, surfaceY, walkY } from '@irondune/shared';
import type { CameraRig } from './CameraRig';

/** How long the pulled-back view holds after the last shell lands, before easing back in. */
const HOLD_SECONDS = 1.1;
/** Never frame more height than this (Moon Base lobs can leave the sky). */
const MAX_SPAN = 2300;

const smoothstep = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Keeps shells and the ground under them in the picture, without the camera "breathing".
 *
 * Phase 10 fix for the mobile zoom in / zoom out: the old camera re-measured the ground straight
 * under the shell every frame. Over Sky Islands gaps, the Junkyard river and rooftops that ground
 * jumps by hundreds of units, and a 300-unit on/off threshold flipped the zoom back and forth.
 * Now, during one volley:
 *  - gaps (no ground) are ignored, and the ground line is smoothed;
 *  - the zoom only ever pulls back, it never pushes in again mid-flight;
 *  - the aim point blends smoothly instead of switching between two formulas;
 *  - after the last shell lands the view holds a moment, then eases back in slowly.
 */
export class FlightFrame {
  private zoom: number | null = null;
  private ground: number | null = null;
  private lastFlight = -1e9;

  /**
   * Called each frame with the shells in the air (may be empty). Returns where to look while shells
   * fly, or null when nothing is flying. Sets the rig's auto zoom either way.
   */
  update(rig: CameraRig, terrain: readonly number[], shells: readonly { x: number; y: number }[], clock: number, dt: number): { x: number; y: number } | null {
    if (!shells.length) {
      if (this.zoom !== null && clock - this.lastFlight > HOLD_SECONDS) this.reset();
      rig.autoZoom = this.zoom;
      return null;
    }
    this.lastFlight = clock;
    const x = shells.reduce((a, s) => a + s.x, 0) / shells.length;
    const top = Math.max(-1400, Math.min(...shells.map((s) => s.y)));

    // Ground under the shells, skipping open sky over gaps.
    let sum = 0;
    let n = 0;
    for (const s of shells) {
      const cx = Math.min(WORLD.width, Math.max(0, s.x));
      if (isVoid(surfaceY(terrain, cx))) continue;
      sum += walkY(terrain, cx);
      n += 1;
    }
    const seen = n ? sum / n : null;
    if (this.ground === null) this.ground = seen ?? Math.min(top + 400, 900);
    else if (seen !== null) this.ground += (seen - this.ground) * (1 - Math.exp(-dt * 2.2));

    const ground = this.ground;
    const span = Math.min(MAX_SPAN, Math.max(0, ground - top));
    const want = rig.fitHeight(span + 160);
    this.zoom = this.zoom === null ? want : Math.min(this.zoom, want);
    rig.autoZoom = this.zoom;

    const w = smoothstep(220, 460, span);
    const low = (top + ground * 0.25) / 1.25;
    const mid = (top + ground) / 2 + 40;
    return { x, y: low + (mid - low) * w };
  }

  reset(): void {
    this.zoom = null;
    this.ground = null;
  }
}
