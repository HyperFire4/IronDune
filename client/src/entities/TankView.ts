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
const WRECK_TINT = 0x37322d;

/** Frame-rate independent smoothing: 0 to 1, how far to move towards the target this frame. */
const ease = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);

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
  private readonly scene: Phaser.Scene;
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly barrel: Phaser.GameObjects.Image;
  private readonly hull: Phaser.GameObjects.Image;
  private readonly tracks: Phaser.GameObjects.Image;
  private readonly turret: Phaser.GameObjects.Image;
  /** White copies laid over the body that flash when it is hit. */
  private readonly flashers: { copy: Phaser.GameObjects.Image; source: Phaser.GameObjects.Image }[] = [];
  private readonly name: Phaser.GameObjects.Text;
  private readonly hpBar: Phaser.GameObjects.Graphics;
  private readonly marker: Phaser.GameObjects.Graphics;
  private readonly crown: Phaser.GameObjects.Graphics;
  private smoke: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private flames: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private aimShown: number;
  private facing: 1 | -1;
  private recoil = 0;
  private flash = 0;
  private winner = false;
  private wrecked = false;
  /** Health bar: the value drawn, and a paler "ghost" that lags behind to show what was just lost. */
  private hpShown: number;
  private hpGhost: number;
  private ghostHold = 0;
  private hpDrawn = -1;
  private ghostDrawn = -1;
  /** The ground height the tank is actually drawn at. It lags the terrain when a crater opens under it. */
  private groundShown: number;
  private fallSpeed = 0;

  constructor(scene: Phaser.Scene, s: TankState, private readonly terrain: number[]) {
    const k = tankKeys(s.colorIndex);
    this.scene = scene;
    this.x = s.x;
    this.ang = surfaceAngle(terrain, s.x);
    this.sx = s.facing * SCALE;
    this.aimShown = s.aim;
    this.facing = s.facing;
    this.groundShown = surfaceY(terrain, s.x);
    this.hpShown = this.hpGhost = s.hp;

    this.shadow = scene.add.image(0, 3, 'tank-shadow').setDisplaySize(104, 16);
    this.barrel = scene.add.image(BARREL_X, BARREL_Y, 'tank-barrel').setOrigin(0, 0.5).setDisplaySize(TANK.barrelLength, 9.5);
    this.hull = scene.add.image(0, HULL_Y, k.hull).setOrigin(0.5, 1).setDisplaySize(66, 24);
    this.tracks = scene.add.image(0, 2, 'tank-tracks').setOrigin(0.5, 1).setDisplaySize(76, 24);
    this.turret = scene.add.image(-4, TURRET_Y, k.turret).setOrigin(0.5, 1).setDisplaySize(38, 21);
    this.body = scene.add.container(s.x, 0, [this.shadow, this.barrel, this.hull, this.tracks, this.turret]);
    this.body.setScale(this.sx, SCALE).setDepth(20);
    for (const source of [this.hull, this.tracks, this.turret]) {
      const copy = scene.add
        .image(source.x, source.y, source.texture.key)
        .setOrigin(source.originX, source.originY)
        .setDisplaySize(source.displayWidth, source.displayHeight)
        .setTintFill(0xfff1d2)
        .setAlpha(0)
        .setVisible(false);
      this.body.add(copy);
      this.flashers.push({ copy, source });
    }

    this.name = scene.add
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
    this.crown = scene.add.graphics().setVisible(false);
    this.crown.fillStyle(0xf5c542, 1).lineStyle(2, 0x12150f, 1);
    this.crown.beginPath().moveTo(-15, 0).lineTo(-15, -17).lineTo(-7, -9).lineTo(0, -21).lineTo(7, -9).lineTo(15, -17).lineTo(15, 0).closePath();
    this.crown.fillPath().strokePath();
    this.overlay = scene.add.container(s.x, 0, [this.hpBar, this.name, this.marker, this.crown]).setDepth(25);
  }

  /** Barrel angle currently drawn, in degrees. */
  get aimDeg(): number {
    return this.aimShown;
  }

  /** Which way the tank faces right now. */
  get facingNow(): 1 | -1 {
    return this.facing;
  }

  get isWreck(): boolean {
    return this.wrecked;
  }

  /** The shell leaves from here. Same formula the server uses. */
  muzzle(): { x: number; y: number } {
    return muzzlePoint(this.terrain, this.x, this.facing, this.aimShown);
  }

  /** Fired: the barrel slides back and eases forward. */
  kick(): void {
    this.recoil = 1;
  }

  /** Struck by a blast: a white flash, stronger for bigger hits, and the health bar's ghost holds for a beat. */
  hit(damage: number): void {
    this.flash = Math.min(1, 0.55 + damage / 60);
    this.ghostHold = 0.55;
  }

  setWinner(on: boolean): void {
    this.winner = on;
  }

  /**
   * `aimOverride` is the local player's own dial. It is followed instantly, then eased,
   * so the barrel glides to it instead of stepping with every pixel of drag.
   */
  update(s: TankState, dt: number, time: number, isCurrent: boolean, aimOverride?: number, stateAgeMs = 0): void {
    // Snapshots come about 20 times a second. While the tank drives, carry it forward at driving
    // speed between them (capped, in case it stopped), so it glides instead of stepping.
    const ahead = s.moving && s.alive ? s.facing * MATCH.moveSpeed * Math.min(stateAgeMs, 90) / 1000 : 0;
    const wantX = s.x + ahead;
    this.x = Math.abs(wantX - this.x) > 90 ? wantX : this.x + (wantX - this.x) * ease(dt, s.moving ? 22 : 14);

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
    this.ang += (surfaceAngle(this.terrain, this.x) - this.ang) * ease(dt, 12);
    const bob = s.moving && s.alive ? Math.sin(time * 0.045) * 0.7 : 0;
    // Stand in the middle of the ground's visible top surface, not on its front edge.
    const oy = ground - MATCH.groundBand * 0.5;

    this.sx += (s.facing * SCALE - this.sx) * ease(dt, 16);
    // A wreck's barrel droops. Everyone else's follows the server; the local player's follows their dial.
    const wantAim = !s.alive ? (s.facing === 1 ? 8 : 172) : (aimOverride ?? s.aim);
    if (s.facing !== this.facing) this.aimShown = wantAim;
    else this.aimShown += (wantAim - this.aimShown) * ease(dt, aimOverride !== undefined ? 34 : 18);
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

    this.updateFlash(dt);
    this.updateWreck(s);
    this.updateOverlay(s, dt, time, isCurrent, oy);
  }

  private updateFlash(dt: number): void {
    this.flash = Math.max(0, this.flash - dt * 3.2);
    for (const { copy, source } of this.flashers) {
      copy.setPosition(source.x, source.y);
      copy.setVisible(this.flash > 0.01).setAlpha(this.flash * 0.85);
    }
  }

  private updateWreck(s: TankState): void {
    if (s.alive || this.wrecked) return;
    this.wrecked = true;
    for (const img of [this.hull, this.tracks, this.turret, this.barrel]) img.setTint(WRECK_TINT);
    this.shadow.setAlpha(0.7);
    this.smoke = this.scene.add
      .particles(0, 0, 'fx-soft', {
        lifespan: { min: 1800, max: 2800 },
        frequency: 150,
        speedY: { min: -42, max: -22 },
        speedX: { min: -8, max: 8 },
        scale: { start: 0.4, end: 1.7 },
        alpha: { start: 0.5, end: 0 },
        tint: 0x2c2926,
        follow: this.body,
        followOffset: { x: 0, y: -22 },
      } as Phaser.Types.GameObjects.Particles.ParticleEmitterConfig)
      .setDepth(26);
    this.flames = this.scene.add
      .particles(0, 0, 'fx-soft', {
        lifespan: { min: 260, max: 460 },
        frequency: 70,
        speedY: { min: -60, max: -30 },
        speedX: { min: -12, max: 12 },
        scale: { start: 0.42, end: 0 },
        alpha: { start: 0.9, end: 0 },
        tint: 0xff8a3b,
        blendMode: 'ADD',
        follow: this.body,
        followOffset: { x: 0, y: -18 },
      } as Phaser.Types.GameObjects.Particles.ParticleEmitterConfig)
      .setDepth(26);
    const flames = this.flames;
    this.scene.time.delayedCall(6000, () => flames.active && flames.stop());
  }

  private updateOverlay(s: TankState, dt: number, time: number, isCurrent: boolean, oy: number): void {
    const show = s.alive;
    this.overlay.setVisible(show || this.winner);
    this.name.setVisible(show);
    this.hpBar.setVisible(show);
    this.marker.setVisible(show && isCurrent);
    this.crown.setVisible(this.winner).setY(-96 + Math.sin(time * 0.005) * 3);
    this.overlay.setPosition(this.x, oy - 4);
    this.marker.setY(-104 + Math.sin(time * 0.006) * 3);

    // Health: the bar eases to the real value, and the ghost follows once the hit has been seen.
    this.hpShown += (s.hp - this.hpShown) * ease(dt, 16);
    if (Math.abs(this.hpShown - s.hp) < 0.1) this.hpShown = s.hp;
    this.ghostHold = Math.max(0, this.ghostHold - dt);
    if (this.ghostHold === 0) this.hpGhost += (this.hpShown - this.hpGhost) * ease(dt, 3.2);
    if (this.hpGhost < this.hpShown) this.hpGhost = this.hpShown;
    if (Math.abs(this.hpGhost - this.hpShown) < 0.1) this.hpGhost = this.hpShown;
    if (show && (this.hpShown !== this.hpDrawn || this.hpGhost !== this.ghostDrawn)) {
      this.hpDrawn = this.hpShown;
      this.ghostDrawn = this.hpGhost;
      const w = 54;
      const pct = Math.max(0, this.hpShown / s.maxHp);
      const ghost = Math.max(0, this.hpGhost / s.maxHp);
      this.hpBar.clear();
      this.hpBar.fillStyle(0x12150f, 0.85).fillRect(-w / 2 - 1.5, -77.5, w + 3, 8);
      this.hpBar.fillStyle(0xf3e6c4, 0.85).fillRect(-w / 2, -76, w * ghost, 5);
      this.hpBar.fillStyle(pct > 0.5 ? 0x8a9a4b : pct > 0.25 ? 0xe8a02b : 0xd0513f, 1).fillRect(-w / 2, -76, w * pct, 5);
    }
  }

  /** Where exhaust dust should spawn: behind the tank, at ground level. */
  dustPoint(facing: 1 | -1): { x: number; y: number } {
    return { x: this.x - facing * 26, y: surfaceY(this.terrain, this.x) - MATCH.groundBand * 0.5 + 2 };
  }

  destroy(): void {
    this.smoke?.destroy();
    this.flames?.destroy();
    this.body.destroy();
    this.overlay.destroy();
  }
}
