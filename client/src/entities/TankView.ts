import Phaser from 'phaser';
import { MATCH, TANK, barrelRotation, muzzlePoint, surfaceAngle, surfaceY, type TankState } from '@irondune/shared';
import { tankKeys } from './tankTextures';

const SCALE = TANK.scale;
const HULL_Y = -7;
const TURRET_Y = -26;
const BARREL_X = TANK.pivotX;
const BARREL_Y = TANK.pivotY;
const RECOIL = 7;
const FALL_GRAVITY = 900;

/**
 * One tank. The physics body lives on the server; this is only the picture.
 * Position is smoothed toward the latest snapshot, and height and tilt are re-derived
 * from the terrain locally so motion stays glued to the ground between updates.
 */
export class TankView {
  readonly body: Phaser.GameObjects.Container;
  readonly overlay: Phaser.GameObjects.Container;
  x: number;
  private ang: number;
  private sx: number;
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly barrel: Phaser.GameObjects.Image;
  private readonly hull: Phaser.GameObjects.Image;
  private readonly tracks: Phaser.GameObjects.Image;
  private readonly turret: Phaser.GameObjects.Image;
  private readonly hpBar: Phaser.GameObjects.Graphics;
  private readonly marker: Phaser.GameObjects.Graphics;
  private lastHp = -1;
  private aimShown: number;
  private facing: 1 | -1;
  private recoil = 0;
  /** The ground height the tank is actually drawn at. It lags the terrain when a crater opens under it. */
  private groundShown: number;
  private fallSpeed = 0;

  constructor(scene: Phaser.Scene, s: TankState, private readonly terrain: number[]) {
    const k = tankKeys(s.colorIndex);
    this.x = s.x;
    this.ang = surfaceAngle(terrain, s.x);
    this.sx = s.facing * SCALE;
    this.aimShown = s.aim;
    this.facing = s.facing;
    this.groundShown = surfaceY(terrain, s.x);

    this.shadow = scene.add.image(0, 3, 'tank-shadow').setDisplaySize(104, 16);
    this.barrel = scene.add.image(BARREL_X, BARREL_Y, 'tank-barrel').setOrigin(0, 0.5).setDisplaySize(TANK.barrelLength, 9.5);
    this.hull = scene.add.image(0, HULL_Y, k.hull).setOrigin(0.5, 1).setDisplaySize(66, 24);
    this.tracks = scene.add.image(0, 2, 'tank-tracks').setOrigin(0.5, 1).setDisplaySize(76, 24);
    this.turret = scene.add.image(-4, TURRET_Y, k.turret).setOrigin(0.5, 1).setDisplaySize(38, 21);
    this.body = scene.add.container(s.x, 0, [this.shadow, this.barrel, this.hull, this.tracks, this.turret]);
    this.body.setScale(this.sx, SCALE).setDepth(20);

    const name = scene.add
      .text(0, -80, s.name, {
        fontFamily: '"Barlow Condensed", sans-serif',
        fontSize: '17px',
        fontStyle: '700',
        color: '#efe3c6',
        stroke: '#12150f',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 1)
      .setResolution(2);
    this.hpBar = scene.add.graphics();
    this.marker = scene.add.graphics();
    this.marker.fillStyle(0xe8792b, 1).fillTriangle(-10, -15, 10, -15, 0, 0);
    this.marker.lineStyle(2, 0x12150f, 1).strokeTriangle(-10, -15, 10, -15, 0, 0);
    this.marker.setY(-104);
    this.overlay = scene.add.container(s.x, 0, [this.hpBar, name, this.marker]).setDepth(25);
  }

  /** Barrel angle currently drawn, in degrees. */
  get aimDeg(): number {
    return this.aimShown;
  }

  /** The shell leaves from here. Same formula the server uses. */
  muzzle(): { x: number; y: number } {
    return muzzlePoint(this.terrain, this.x, this.facing, this.aimShown);
  }

  /** Fired: the barrel slides back and eases forward. */
  kick(): void {
    this.recoil = 1;
  }

  /**
   * `aimOverride` is the local player's own dial, so their barrel answers instantly
   * instead of waiting for the server to echo the number back.
   */
  update(s: TankState, dt: number, time: number, isCurrent: boolean, aimOverride?: number): void {
    const k = Math.min(1, dt * 14);
    this.x = Math.abs(s.x - this.x) > 90 ? s.x : this.x + (s.x - this.x) * k;
    // If a crater has opened under the tank, it drops into it instead of snapping down.
    const target = surfaceY(this.terrain, this.x);
    if (this.groundShown < target - 0.5) {
      this.fallSpeed += FALL_GRAVITY * dt;
      this.groundShown = Math.min(target, this.groundShown + this.fallSpeed * dt);
    } else {
      this.groundShown = target;
      this.fallSpeed = 0;
    }
    const ground = this.groundShown;
    this.ang += (surfaceAngle(this.terrain, this.x) - this.ang) * Math.min(1, dt * 12);
    const bob = s.moving ? Math.sin(time * 0.045) * 0.7 : 0;
    // Stand in the middle of the ground's visible top surface, not on its front edge.
    const oy = ground - MATCH.groundBand * 0.5;

    this.sx += (s.facing * SCALE - this.sx) * Math.min(1, dt * 16);
    const wantAim = aimOverride ?? s.aim;
    if (s.facing !== this.facing || aimOverride !== undefined) this.aimShown = wantAim;
    else this.aimShown += (wantAim - this.aimShown) * Math.min(1, dt * 18);
    this.facing = s.facing;
    this.recoil = Math.max(0, this.recoil - dt * 4.5);
    this.body.setPosition(this.x, oy).setRotation(this.ang).setScale(this.sx, SCALE);
    this.shadow.x = 16 * s.facing;
    this.hull.y = HULL_Y + bob;
    this.turret.y = TURRET_Y + bob;
    // Point the barrel at the world angle, whatever the ground tilt and facing do to its parent.
    const rot = barrelRotation(this.aimShown, this.ang, s.facing);
    const kick = this.recoil * this.recoil * RECOIL;
    this.barrel.setRotation(rot);
    this.barrel.setPosition(BARREL_X - Math.cos(rot) * kick, BARREL_Y + bob - Math.sin(rot) * kick);

    this.overlay.setPosition(this.x, oy - 4);
    this.marker.setVisible(isCurrent).setY(-104 + Math.sin(time * 0.006) * 3);

    if (s.hp !== this.lastHp) {
      this.lastHp = s.hp;
      const w = 54;
      const pct = Math.max(0, s.hp / s.maxHp);
      this.hpBar.clear();
      this.hpBar.fillStyle(0x12150f, 0.85).fillRect(-w / 2 - 1.5, -77.5, w + 3, 8);
      this.hpBar.fillStyle(pct > 0.5 ? 0x8a9a4b : pct > 0.25 ? 0xe8a02b : 0xd0513f, 1).fillRect(-w / 2, -76, w * pct, 5);
    }
    const alive = s.alive;
    this.body.setVisible(alive);
    this.overlay.setVisible(alive);
  }

  /** Where exhaust dust should spawn: behind the tank, at ground level. */
  dustPoint(facing: 1 | -1): { x: number; y: number } {
    return { x: this.x - facing * 26, y: surfaceY(this.terrain, this.x) - MATCH.groundBand * 0.5 + 2 };
  }

  destroy(): void {
    this.body.destroy();
    this.overlay.destroy();
  }
}
