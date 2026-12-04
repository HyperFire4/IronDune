import Phaser from 'phaser';
import { AMMO, WORLD, walkY, type AmmoId } from '@irondune/shared';
import { hexToNumber } from '../game/colors';
import type { MapArt } from '../terrain/mapArt';
import { makeTexture } from './tankTextures';

const FX_DEPTH = 24;

export function ensureFxTextures(scene: Phaser.Scene): void {
  makeTexture(scene, 'fx-soft', 64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 1, 32, 32, 31);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(32, 32, 31, 0, Math.PI * 2); c.fill();
  });
  makeTexture(scene, 'fx-spark', 8, 8, (c) => {
    c.fillStyle = '#fff'; c.beginPath(); c.arc(4, 4, 3, 0, Math.PI * 2); c.fill();
  });
  makeTexture(scene, 'fx-chunk', 10, 10, (c) => {
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(1, 3); c.lineTo(7, 1); c.lineTo(9, 7); c.lineTo(3, 9); c.closePath(); c.fill();
  });
  makeTexture(scene, 'fx-ring', 128, 128, (c) => {
    c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 7;
    c.beginPath(); c.arc(64, 64, 56, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 14;
    c.beginPath(); c.arc(64, 64, 50, 0, Math.PI * 2); c.stroke();
  });
  makeTexture(scene, 'shell', 24, 9, (c) => {
    const g = c.createLinearGradient(0, 1, 0, 8);
    g.addColorStop(0, '#f3dfa0'); g.addColorStop(0.5, '#b88a3b'); g.addColorStop(1, '#4a3416');
    c.fillStyle = g;
    c.beginPath(); c.moveTo(1, 1.5); c.lineTo(15, 1.5); c.quadraticCurveTo(23, 4.5, 15, 7.5); c.lineTo(1, 7.5); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(4, 1.5, 1.6, 6);
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(2, 2.2, 13, 1);
  });
}

/** Explosions, flashes and floating numbers. Gameplay never depends on anything in here. */
export class Effects {
  private readonly fire: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly embers: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly smoke: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly chunks: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly calm: boolean;

  constructor(
    private readonly scene: Phaser.Scene,
    art: MapArt,
    private readonly terrain: number[],
  ) {
    this.calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.fire = scene.add
      .particles(0, 0, 'fx-soft', {
        lifespan: { min: 380, max: 720 },
        speed: { min: 30, max: 190 },
        angle: { min: 0, max: 360 },
        scale: { start: 1.15, end: 0.1 },
        alpha: { start: 1, end: 0 },
        tint: 0xffb347,
        blendMode: 'ADD',
        emitting: false,
      })
      .setDepth(FX_DEPTH);
    this.embers = scene.add
      .particles(0, 0, 'fx-spark', {
        lifespan: { min: 500, max: 1000 },
        speed: { min: 120, max: 380 },
        angle: { min: 200, max: 340 },
        gravityY: 600,
        scale: { start: 0.9, end: 0.1 },
        alpha: { start: 1, end: 0 },
        tint: 0xffd27a,
        blendMode: 'ADD',
        emitting: false,
      })
      .setDepth(FX_DEPTH);
    this.smoke = scene.add
      .particles(0, 0, 'fx-soft', {
        lifespan: { min: 1100, max: 1900 },
        speed: { min: 8, max: 60 },
        angle: { min: 235, max: 305 },
        scale: { start: 0.7, end: 2.3 },
        alpha: { start: 0.55, end: 0 },
        tint: 0x3b3835,
        emitting: false,
      })
      .setDepth(FX_DEPTH + 1);
    this.chunks = scene.add
      .particles(0, 0, 'fx-chunk', {
        lifespan: { min: 700, max: 1200 },
        speed: { min: 110, max: 340 },
        angle: { min: 215, max: 325 },
        gravityY: 760,
        rotate: { min: 0, max: 360 },
        scale: { start: 1.1, end: 0.5 },
        alpha: { start: 1, end: 0.2 },
        tint: hexToNumber(art.dust),
        emitting: false,
      })
      .setDepth(FX_DEPTH);
  }

  /**
   * `craterRadius` is 0 when the blast dug nothing. The dirt thrown up grows with the hole,
   * so a nuke throws a lot more than a shell.
   */
  explosion(x: number, y: number, radius: number, big: boolean, craterRadius = 0, ammo: AmmoId = 'standard'): void {
    const s = this.scene;
    const tint = ammo === 'standard' ? 0xffe3a0 : AMMO[ammo].look.tint;
    const groundY = walkY(this.terrain, Math.min(WORLD.width, Math.max(0, x)));
    const k = big ? 2 : 1;
    const size = Math.max(0.6, radius / 76); // 1 for a standard shell

    // The ground is a receding plane, so the shockwave lies flat on it.
    const ring = s.add.image(x, groundY, 'fx-ring').setDepth(12).setAlpha(0.8).setTint(0xfff0c8).setScale(0.15, 0.04);
    s.tweens.add({
      targets: ring, scaleX: (radius * k) / 52, scaleY: (radius * k) / 52 * 0.28, alpha: 0, duration: 520, ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });

    const flash = s.add.image(x, y, 'fx-soft').setDepth(FX_DEPTH + 2).setBlendMode(Phaser.BlendModes.ADD)
      .setTint(tint).setScale((radius / 28) * k);
    s.tweens.add({ targets: flash, scale: flash.scale * 1.5, alpha: 0, duration: 190, onComplete: () => flash.destroy() });

    this.fire.explode(Math.round((14 + radius / 4) * k), x, y);
    this.embers.explode(Math.round(12 * k * Math.sqrt(size)), x, y);
    this.chunks.explode(Math.round((9 + craterRadius / 5) * k), x, groundY);
    this.smoke.explode(Math.round(7 * k * Math.sqrt(size)), x, y);
  }

  /** An airstrike marker: a red smoke flare where the bombs will fall. */
  flare(x: number, y: number): void {
    const s = this.scene;
    const groundY = walkY(this.terrain, Math.min(WORLD.width, Math.max(0, x)));
    const e = s.add
      .particles(x, groundY - 4, 'fx-soft', {
        lifespan: { min: 900, max: 1500 },
        frequency: 40,
        speedY: { min: -90, max: -50 },
        speedX: { min: -14, max: 14 },
        scale: { start: 0.35, end: 1.3 },
        alpha: { start: 0.75, end: 0 },
        tint: 0xd0402f,
      })
      .setDepth(FX_DEPTH);
    s.time.delayedCall(1400, () => e.stop());
    s.time.delayedCall(3000, () => e.destroy());
    this.popup(x, groundY - 40, 'INCOMING', '#ff8a73', 20);
  }

  /** A burst of paper from the winner. Created, fired and cleaned up in one go. */
  confetti(x: number, y: number): void {
    const s = this.scene;
    for (const tint of [0xf5c542, 0xe8792b, 0xefe3c6, 0x8a9a4b]) {
      const e = s.add
        .particles(x, y, 'fx-chunk', {
          lifespan: { min: 1700, max: 2800 },
          speed: { min: 160, max: 440 },
          angle: { min: 235, max: 305 },
          gravityY: 520,
          rotate: { min: 0, max: 360 },
          scale: { start: 1, end: 0.7 },
          alpha: { start: 1, end: 0 },
          tint,
          emitting: false,
        })
        .setDepth(FX_DEPTH + 3);
      e.explode(22);
      s.time.delayedCall(3200, () => e.destroy());
    }
  }

  muzzleFlash(x: number, y: number): void {
    const s = this.scene;
    const f = s.add.image(x, y, 'fx-soft').setDepth(FX_DEPTH + 2).setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xffd48a).setScale(0.9);
    s.tweens.add({ targets: f, scale: 1.7, alpha: 0, duration: 130, onComplete: () => f.destroy() });
    this.embers.explode(5, x, y);
    this.smoke.explode(3, x, y);
  }

  popup(x: number, y: number, text: string, color: string, size = 26): void {
    const t = this.scene.add
      .text(x, y, text, {
        fontFamily: '"Saira Stencil One", "Barlow Condensed", sans-serif',
        fontSize: `${size}px`,
        color,
        stroke: '#12150f',
        strokeThickness: 5,
      })
      .setOrigin(0.5, 1)
      .setDepth(40)
      .setResolution(2);
    this.scene.tweens.add({
      targets: t, y: y - 54, alpha: { from: 1, to: 0 }, duration: 1300, ease: 'Cubic.easeOut', onComplete: () => t.destroy(),
    });
  }

  /** Camera kick, stronger the closer the blast. Skipped for people who asked for less motion. */
  shake(distance: number, radius: number): void {
    if (this.calm) return;
    const near = Math.max(0, 1 - distance / (radius * 5));
    if (near > 0.05) this.scene.cameras.main.shake(220, 0.0016 + 0.006 * near);
  }
}
