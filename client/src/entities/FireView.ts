import * as THREE from 'three';
import { WORLD, surfaceY, walkY, type FireState } from '@irondune/shared';
import type { Quality } from '../game/quality';
import { softDotTexture } from '../render/textures';
import type { Effects } from './effects';

/**
 * v1.5 Flamer fire: patches of burning ground. Each patch is a strip of glowing embers on the
 * ground plus a stream of flame particles, smaller as it burns down. Presentation only: who burns
 * and how much is decided by the match.
 */
export class FireView {
  readonly group = new THREE.Group();
  private readonly tex = softDotTexture();
  private readonly views = new Map<number, { glow: THREE.Mesh; mat: THREE.MeshBasicMaterial; acc: number; fire: FireState; born: number }>();
  private clock = 0;

  constructor(private readonly terrain: number[], private readonly effects: Effects, private readonly quality: Quality) {}

  /** Returns the patches that just appeared, so the battle view can play the whoosh. */
  sync(fires: readonly FireState[]): FireState[] {
    const fresh: FireState[] = [];
    const live = new Set<number>();
    for (const f of fires) {
      live.add(f.id);
      const v = this.views.get(f.id);
      if (v) {
        v.fire = f;
        continue;
      }
      const mat = new THREE.MeshBasicMaterial({ map: this.tex, color: f.big ? '#ff6a1a' : '#ff8a2a', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      glow.rotation.x = -Math.PI / 2;
      glow.renderOrder = 3;
      this.group.add(glow);
      this.views.set(f.id, { glow, mat, acc: 0, fire: f, born: this.clock });
      fresh.push(f);
    }
    for (const [id, v] of this.views) {
      if (live.has(id)) continue;
      this.group.remove(v.glow);
      v.glow.geometry.dispose();
      v.mat.dispose();
      this.views.delete(id);
    }
    return fresh;
  }

  update(dt: number): void {
    this.clock += dt;
    const rate = this.quality.level === 'low' ? 10 : this.quality.level === 'high' ? 30 : 18;
    for (const v of this.views.values()) {
      const f = v.fire;
      const x = Math.min(WORLD.width, Math.max(0, f.x));
      const fade = Math.min(1, 0.35 + f.turns / 3);
      const flicker = 0.85 + Math.sin(this.clock * 9 + f.id) * 0.08 + Math.sin(this.clock * 23 + f.id * 3) * 0.06;
      v.glow.position.set(x, -surfaceY(this.terrain, x) + 15 + 1.5, -2);
      v.glow.scale.set(f.radius * 2.4, 110, 1);
      v.mat.opacity = Math.min(1, (this.clock - v.born) * 3) * 0.75 * fade * flicker;
      v.acc += dt * rate * (f.radius / 70);
      while (v.acc >= 1) {
        v.acc -= 1;
        const px = x + (Math.random() * 2 - 1) * f.radius;
        this.effects.flameLick(px, walkY(this.terrain, Math.min(WORLD.width, Math.max(0, px))), 6, fade, f.big === true);
      }
    }
  }

  dispose(): void {
    for (const v of this.views.values()) {
      v.glow.geometry.dispose();
      v.mat.dispose();
    }
    this.views.clear();
    this.tex.dispose();
  }
}
