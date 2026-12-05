import * as THREE from 'three';
import { WORLD } from '@irondune/shared';
import { FOV } from '../render/Stage';

const WORLD_TOP = -1500;
const WORLD_BOTTOM = 1000;
const MAX_ZOOM = 2.4;
/** The camera looks slightly down at the battlefield, so you see the ground's top and its 3D shape. */
const PITCH = (9 * Math.PI) / 180;
const TAN = Math.tan(((FOV / 2) * Math.PI) / 180);

/**
 * A side-on camera, like the 2D one before it: it follows a point on the battle plane and zooms.
 * "Zoom" keeps its old meaning (screen pixels per world unit at the battle line), so the HUD's
 * zoom buttons and pinch work as they did.
 */
export class CameraRig {
  zoom = 1;
  zoomTarget = 1;
  /** Point on the battle plane the camera looks at (server units, y down). */
  x = WORLD.width / 2;
  /** World x range the camera may show (plus WORLD.margin). Sky Islands is narrower than the world. */
  private lo = 0;
  private hi: number = WORLD.width;
  y = 560;
  /** Shows the target this fraction of half the view to the right of centre (the home screen's menu sits on the left). */
  shift = 0;
  private trauma = 0;
  private shakeTime = 0;
  private readonly look = new THREE.Vector3();

  constructor(private readonly camera: THREE.PerspectiveCamera, private width: number, private height: number) {}

  resize(w: number, h: number): void {
    this.width = w;
    this.height = h;
    this.zoomTarget = Math.max(this.minZoom(), this.zoomTarget);
  }

  /** While shells fly, the camera may pull back further than the player's zoom to keep them and the ground in view. */
  autoZoom: number | null = null;

  setSpan(lo: number, hi: number): void {
    this.lo = lo;
    this.hi = hi;
    this.x = (lo + hi) / 2;
  }

  minZoom(): number {
    return Math.max(this.width / (this.hi - this.lo + WORLD.margin * 2), this.height / 1300);
  }

  /** Zoom that fits a span of world height (y units) on screen with some room. */
  fitHeight(span: number): number {
    return Math.max(this.width / (this.hi - this.lo + WORLD.margin * 2) * 0.8, this.height / (span * 1.35));
  }

  defaultZoom(): number {
    return Math.min(MAX_ZOOM, Math.max(this.minZoom(), this.width / 1350, this.height / 680));
  }

  zoomBy(factor: number): void {
    this.zoomTarget = Math.min(MAX_ZOOM, Math.max(this.minZoom(), this.zoomTarget * factor));
  }

  /** Distance from the camera to the battle plane. */
  get distance(): number {
    return this.height / (this.zoom * 2 * TAN);
  }

  /** Half the visible width at the battle plane, in world units. */
  get halfWidth(): number {
    return this.width / this.zoom / 2;
  }

  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  snap(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.clamp();
  }

  /** Eases toward a target point; `speed` is how eagerly. */
  follow(x: number, y: number, speed: number, dt: number): void {
    const k = 1 - Math.exp(-dt * speed);
    this.x += (x - this.x) * k;
    this.y += (y - this.y) * k;
    this.clamp();
  }

  private clamp(): void {
    const hw = this.width / this.zoom / 2;
    const hh = this.height / this.zoom / 2;
    const left = this.lo - WORLD.margin + hw;
    const right = this.hi + WORLD.margin - hw;
    this.x = left > right ? (this.lo + this.hi) / 2 : Math.min(right, Math.max(left, this.x));
    // The target sits a little below the middle of the screen, as before.
    const top = WORLD_TOP + hh * 1.16;
    const bottom = WORLD_BOTTOM - hh * 0.84;
    this.y = top > bottom ? (WORLD_TOP + WORLD_BOTTOM) / 2 : Math.min(bottom, Math.max(top, this.y));
  }

  update(dt: number): void {
    const want = this.autoZoom !== null ? Math.min(this.zoomTarget, this.autoZoom) : this.zoomTarget;
    // Pull back briskly, come back in gently (a fast push-in reads as the camera "pumping").
    this.zoom += (want - this.zoom) * (1 - Math.exp(-dt * (want < this.zoom ? 4 : 1.8)));
    this.clamp();
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    this.shakeTime += dt;
    const d = this.distance;
    const s = this.trauma * this.trauma;
    const t = this.shakeTime * 40;
    const sx = s * (Math.sin(t * 1.3) + Math.sin(t * 2.9) * 0.5) * 9 / this.zoom;
    const sy = s * (Math.sin(t * 1.7 + 1) + Math.sin(t * 3.1) * 0.5) * 9 / this.zoom;
    // Look at a point a little above the target, so the target sits below the middle (like before).
    const lookY = -this.y + (this.height / this.zoom) * 0.08;
    this.look.set(this.x + sx - this.shift * this.halfWidth, lookY + sy, 0);
    this.camera.position.set(this.look.x, this.look.y + Math.sin(PITCH) * d, Math.cos(PITCH) * d);
    this.camera.lookAt(this.look);
    this.camera.near = Math.max(10, d * 0.05);
    this.camera.far = d + 60000;
    this.camera.updateProjectionMatrix();
  }

  /** Where the camera looks, in 3D. */
  get center(): THREE.Vector3 {
    return this.look;
  }
}
