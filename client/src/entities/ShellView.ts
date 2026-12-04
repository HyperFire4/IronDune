import Phaser from 'phaser';
import { AMMO, SHELL, WORLD, stepShell, walkY, type ShellState } from '@irondune/shared';

const DEPTH = 23;

/**
 * One shell in the air. Between snapshots it is flown forward with the same physics the server
 * uses, so it moves smoothly at any network rate. A shadow slides along the ground below it:
 * the further the shell is above the ground, the smaller and fainter the shadow, which is what
 * sells the depth.
 */
export class ShellView {
  x: number;
  y: number;
  private angle = 0;
  private readonly sprite: Phaser.GameObjects.Image;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly trail: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor(private readonly scene: Phaser.Scene, s: ShellState, private readonly terrain: number[]) {
    this.x = s.x;
    this.y = s.y;
    this.shadow = scene.add.image(s.x, 0, 'tank-shadow').setDepth(13).setAlpha(0.4);
    // Each ammo has its own size and glow colour (AMMO[...].look), so you can tell them apart in the air.
    const look = AMMO[s.ammo]?.look ?? AMMO.standard.look;
    this.glow = scene.add.image(s.x, s.y, 'fx-soft').setDepth(DEPTH - 1).setBlendMode(Phaser.BlendModes.ADD)
      .setTint(look.tint).setScale(0.55 * look.size).setAlpha(0.75);
    this.sprite = scene.add.image(s.x, s.y, 'shell').setDepth(DEPTH).setDisplaySize(24 * look.size, 9 * look.size);
    if (s.ammo !== 'standard') this.sprite.setTint(look.tint);
    this.trail = scene.add
      .particles(0, 0, 'fx-soft', {
        lifespan: 620,
        frequency: 22,
        speed: 0,
        scale: { start: 0.34 * look.size, end: 0.05 },
        alpha: { start: 0.5, end: 0 },
        tint: s.ammo === 'ember' || s.ammo === 'firestorm' ? 0xff8a3b : 0xd9cfb8,
        follow: this.sprite,
      } as Phaser.Types.GameObjects.Particles.ParticleEmitterConfig)
      .setDepth(DEPTH - 2);
  }

  /** `ageMs` is how long ago the snapshot arrived. */
  update(s: ShellState, ageMs: number, wind: number, dt: number): void {
    const p = { x: s.x, y: s.y, vx: s.vx, vy: s.vy };
    let left = Math.min(ageMs, 200) / 1000;
    while (left > 1e-4) {
      const d = Math.min(SHELL.step, left);
      stepShell(p, wind, d);
      left -= d;
      // Never guess past the ground: the server will say when and where it burst.
      if (p.x >= 0 && p.x <= WORLD.width && p.y >= walkY(this.terrain, p.x)) {
        p.y = walkY(this.terrain, p.x);
        break;
      }
    }
    const k = Math.min(1, dt * 26);
    this.x += (p.x - this.x) * k;
    this.y += (p.y - this.y) * k;
    this.angle = Math.atan2(p.vy, p.vx);
    this.sprite.setPosition(this.x, this.y).setRotation(this.angle);
    this.glow.setPosition(this.x, this.y);

    const gx = Math.min(WORLD.width, Math.max(0, this.x));
    const ground = walkY(this.terrain, gx);
    const alt = Math.max(0, ground - this.y);
    const size = Math.max(0.25, 1 - alt / 800);
    this.shadow.setPosition(this.x, ground + 2).setDisplaySize(46 * size, 8 * size).setAlpha(0.45 * size);
  }

  destroy(): void {
    this.sprite.destroy();
    this.glow.destroy();
    this.shadow.destroy();
    this.trail.stop();
    this.scene.time.delayedCall(700, () => this.trail.destroy());
  }
}
