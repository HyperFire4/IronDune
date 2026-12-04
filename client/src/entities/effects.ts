import * as THREE from 'three';
import { AMMO, WORLD, walkY, type AmmoId } from '@irondune/shared';
import { FRONT_Z } from '../game/space';
import type { Quality } from '../game/quality';
import type { Ground } from '../terrain/Ground';
import type { MapArt } from '../terrain/mapArt';
import { Debris } from './debris';
import { fireballMaterial, ringMaterial } from './fireball';
import { Particles } from './particles';

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const C = (hex: string | number) => new THREE.Color(hex);

interface Ball { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; t: number; dur: number; s0: number; s1: number; rise: number; on: boolean }
interface Ring { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; t: number; dur: number; size: number; on: boolean }
interface Flash { light: THREE.PointLight; t: number; dur: number; peak: number }

/** Explosions, fire, smoke, dust and confetti. Gameplay never depends on anything in here. */
export class Effects {
  readonly group = new THREE.Group();
  private readonly glow: Particles;
  private readonly smoke: Particles;
  private readonly debris: Debris;
  private readonly balls: Ball[] = [];
  private readonly rings: Ring[] = [];
  private readonly flashes: Flash[] = [];
  private readonly col = {
    fire: C('#ffb347'), hot: C('#ffd890'), ember: C('#ffd27a'), smoke: C('#3b3835'), smokeLight: C('#8a837c'),
    dust: C('#d9c3a0'), trail: C('#d9cfb8'), fireTrail: C('#ff8a3b'), red: C('#d0402f'), soot: C('#1d1a18'),
  };

  constructor(ground: Ground, private readonly terrain: number[], art: MapArt, private readonly quality: Quality) {
    this.col.dust.set(art.dust);
    this.glow = new Particles(Math.round(quality.maxParticles * 0.5), true);
    this.smoke = new Particles(Math.round(quality.maxParticles * 0.5), false);
    this.debris = new Debris(ground, art, quality);
    this.group.add(this.glow.points, this.smoke.points, this.debris.mesh);

    const ballGeo = new THREE.IcosahedronGeometry(1, quality.level === 'high' ? 4 : 2);
    for (let i = 0; i < (quality.level === 'high' ? 14 : 7); i += 1) {
      const mat = fireballMaterial();
      const mesh = new THREE.Mesh(ballGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 5;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.balls.push({ mesh, mat, t: 0, dur: 1, s0: 1, s1: 1, rise: 0, on: false });
    }
    const ringFlat = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 6; i += 1) {
      const mat = ringMaterial(FRONT_Z);
      const mesh = new THREE.Mesh(ringFlat, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 4;
      this.group.add(mesh);
      this.rings.push({ mesh, mat, t: 0, dur: 1, size: 1, on: false });
    }
    for (let i = 0; i < quality.blastLights; i += 1) {
      const light = new THREE.PointLight('#ffb060', 0, 0, 1.4);
      this.group.add(light);
      this.flashes.push({ light, t: 1, dur: 1, peak: 0 });
    }
  }

  /** Tell the particle shaders how big one world unit is on screen at distance one. */
  setScale(s: number): void {
    this.glow.setScale(s);
    this.smoke.setScale(s);
  }

  /** Height (3D, up) of the battle line at x. */
  private ground3(x: number): number {
    return -walkY(this.terrain, Math.min(WORLD.width, Math.max(0, x)));
  }

  private fireball(x: number, y: number, z: number, s0: number, s1: number, dur: number, rise = 0, hot?: THREE.Color): void {
    const b = this.balls.find((v) => !v.on) ?? this.balls.reduce((a, v) => (v.t / v.dur > a.t / a.dur ? v : a));
    b.on = true;
    b.t = 0;
    b.dur = dur;
    b.s0 = s0;
    b.s1 = s1;
    b.rise = rise;
    b.mesh.position.set(x, y, z);
    b.mesh.rotation.set(Math.random() * 6, Math.random() * 6, 0);
    b.mesh.scale.setScalar(s0);
    b.mesh.visible = true;
    b.mat.uniforms.uSeed!.value = Math.random() * 50;
    b.mat.uniforms.uT!.value = 0;
    (b.mat.uniforms.uHot!.value as THREE.Color).copy(hot ?? this.col.hot);
  }

  private ring(x: number, y: number, size: number, dur: number, color: THREE.Color): void {
    const r = this.rings.find((v) => !v.on) ?? this.rings[0]!;
    r.on = true;
    r.t = 0;
    r.dur = dur;
    r.size = size;
    r.mesh.position.set(x, y + 1.5, 0);
    r.mesh.scale.setScalar(1);
    r.mesh.visible = true;
    (r.mat.uniforms.uColor!.value as THREE.Color).copy(color);
  }

  private flash(x: number, y: number, power: number, color: THREE.Color, dur = 0.35): void {
    if (!this.flashes.length) return;
    const f = this.flashes.reduce((a, v) => (v.t / v.dur > a.t / a.dur ? v : a));
    f.t = 0;
    f.dur = dur;
    f.peak = power;
    f.light.color.copy(color);
    f.light.position.set(x, y + 30, 70);
  }

  /**
   * `craterRadius` is 0 when the blast dug nothing. The dirt thrown up grows with the hole,
   * so a nuke throws a lot more than a shell. Coordinates are the server's (y down).
   */
  explosion(x: number, yDown: number, radius: number, big: boolean, craterRadius = 0, ammo: AmmoId = 'standard'): void {
    const y = -yDown;
    const gy = this.ground3(x);
    const tint = ammo === 'standard' ? this.col.hot : C(AMMO[ammo].look.tint).lerp(this.col.hot, 0.35);
    const k = big ? 1.6 : 1;
    const size = Math.max(0.6, radius / 76);
    const nuke = ammo === 'nuke';
    const lo = this.quality.level === 'low';

    this.fireball(x, y, 0, radius * 0.2, radius * 0.75 * k, 0.9 + size * 0.3, 20, tint);
    if (big || size > 1.3) {
      this.fireball(x + rand(-1, 1) * radius * 0.4, y + radius * 0.2, rand(-20, 20), radius * 0.2, radius * 0.6 * k, 1.1, 40, tint);
    }
    if (nuke) {
      // A rising mushroom cap over a column of smoke.
      this.fireball(x, y + radius * 0.3, 0, radius * 0.3, radius * 0.9, 2.6, radius * 0.9, tint);
      for (let i = 0; i < 26; i += 1) {
        this.smoke.spawn({
          x: x + rand(-1, 1) * radius * 0.25, y: y + rand(0, radius * 1.2), z: rand(-30, 30),
          vx: rand(-15, 15), vy: rand(40, 110), vz: rand(-10, 10),
          life: rand(2.5, 4.2), size: [radius * 0.4, radius * 1.1], alpha: [0.55, 0], color: this.col.smoke, drag: 0.4,
        });
      }
    }
    this.ring(x, gy, radius * 2.4 * k, 0.55, tint);
    this.flash(x, y, (nuke ? 9 : 4) * size * k, C(ammo === 'standard' ? '#ffb060' : AMMO[ammo].look.tint), nuke ? 0.7 : 0.35);

    const sparks = Math.round((lo ? 10 : 22) * k * Math.sqrt(size));
    for (let i = 0; i < sparks; i += 1) {
      const a = rand(0.15, Math.PI - 0.15);
      const sp = rand(160, 480) * Math.sqrt(size);
      this.glow.spawn({
        x, y, z: rand(-10, 10),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(-120, 160),
        life: rand(0.5, 1.1), size: [rand(3, 6), 1], alpha: [1, 0], color: this.col.ember, color1: this.col.fire,
        gravity: -650, drag: 0.6, soft: 0.2,
      });
    }
    const flames = Math.round((lo ? 8 : 16) * k * size);
    for (let i = 0; i < flames; i += 1) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(20, 160) * size;
      this.glow.spawn({
        x, y, z: rand(-radius * 0.3, radius * 0.3),
        vx: Math.cos(a) * sp, vy: Math.abs(Math.sin(a)) * sp + 30, vz: rand(-40, 40),
        life: rand(0.35, 0.75), size: [radius * 0.4, radius * 0.9], alpha: [0.9, 0], color: tint, color1: this.col.fire,
        drag: 2,
      });
    }
    const puffs = Math.round((lo ? 6 : 12) * k * Math.sqrt(size));
    for (let i = 0; i < puffs; i += 1) {
      this.smoke.spawn({
        x: x + rand(-0.4, 0.4) * radius, y: y + rand(0, 0.4) * radius, z: rand(-0.4, 0.4) * radius,
        vx: rand(-30, 30), vy: rand(25, 80), vz: rand(-20, 20),
        life: rand(1.6, 2.8), size: [radius * 0.45, radius * 1.4], alpha: [0.6, 0], color: this.col.smoke, color1: this.col.smokeLight,
        drag: 0.8,
      });
    }
    // Dust thrown up from the ground, and chunks of earth.
    if (craterRadius > 0 || Math.abs(y - gy) < radius) {
      const dust = Math.round((lo ? 6 : 14) * k * Math.sqrt(size));
      for (let i = 0; i < dust; i += 1) {
        const dir = Math.random() < 0.5 ? -1 : 1;
        this.smoke.spawn({
          x: x + rand(-0.3, 0.3) * radius, y: gy + 4, z: rand(-30, 30),
          vx: dir * rand(60, 200) * size, vy: rand(10, 60), vz: rand(-40, 40),
          life: rand(1, 1.8), size: [radius * 0.3, radius * 0.9], alpha: [0.55, 0], color: this.col.dust, drag: 1.6,
        });
      }
      this.debris.burst(x, gy, Math.round((lo ? 6 : 10) + craterRadius / (lo ? 6 : 3)) * (big ? 1.5 : 1), size);
    }
  }

  /** An airstrike marker: a red smoke flare where the bombs will fall. */
  flare(x: number): void {
    const gy = this.ground3(x);
    for (let i = 0; i < 40; i += 1) {
      this.smoke.spawn({
        x: x + rand(-4, 4), y: gy + 4 + i * 2.5, z: rand(-4, 4),
        vx: rand(-14, 14), vy: rand(50, 90), life: rand(1.2, 2.2), size: [8, 40], alpha: [0.75, 0], color: this.col.red, drag: 0.3,
      });
    }
    this.flash(x, gy, 2, this.col.red, 1.2);
  }

  /** A burst of paper from the winner. */
  confetti(x: number, yDown: number): void {
    const colors = ['#f5c542', '#e8792b', '#efe3c6', '#8a9a4b', '#4c93cf'].map((c) => C(c));
    for (let i = 0; i < 110; i += 1) {
      const a = rand(Math.PI * 0.2, Math.PI * 0.8);
      const sp = rand(200, 520);
      this.smoke.spawn({
        x, y: -yDown + 40, z: rand(-10, 10),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(-150, 150),
        life: rand(2, 3.2), size: [rand(4, 7), rand(3, 6)], alpha: [1, 0.2], color: colors[i % colors.length]!,
        gravity: -420, drag: 1.4, soft: 0,
      });
    }
  }

  muzzleFlash(x: number, yDown: number, angleDeg: number): void {
    const y = -yDown;
    const a = (angleDeg * Math.PI) / 180;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    this.fireball(x + dx * 6, y + dy * 6, 0, 4, 13, 0.22, 0);
    this.flash(x, y, 1.6, this.col.fire, 0.18);
    for (let i = 0; i < 8; i += 1) {
      const sp = rand(140, 320);
      const s = rand(-0.35, 0.35);
      this.glow.spawn({
        x, y, z: rand(-3, 3), vx: (dx - dy * s) * sp, vy: (dy + dx * s) * sp, vz: rand(-40, 40),
        life: rand(0.2, 0.4), size: [3, 1], alpha: [1, 0], color: this.col.ember, gravity: -300, soft: 0.3,
      });
    }
    for (let i = 0; i < 6; i += 1) {
      const sp = rand(30, 110);
      this.smoke.spawn({
        x: x + dx * 8, y: y + dy * 8, z: rand(-4, 4), vx: dx * sp + rand(-15, 15), vy: dy * sp + rand(5, 25), vz: rand(-25, 25),
        life: rand(0.9, 1.5), size: [10, 34], alpha: [0.45, 0], color: this.col.smokeLight, drag: 1.5,
      });
    }
  }

  trail(x: number, y: number, size: number, fiery: boolean, tint: THREE.Color): void {
    if (fiery) {
      this.glow.spawn({ x, y, z: 0, vy: 10, life: 0.45, size: [9 * size, 3], alpha: [0.9, 0], color: this.col.fireTrail, color1: this.col.fire, drag: 1 });
    }
    this.smoke.spawn({
      x, y, z: rand(-1, 1), vx: rand(-4, 4), vy: rand(4, 12), life: rand(0.7, 1.1),
      size: [6 * size, 20 * size], alpha: [0.38, 0], color: fiery ? this.col.smoke : this.col.trail, drag: 0.5,
    });
    if (!fiery && tint.r + tint.g + tint.b < 2.9) {
      this.glow.spawn({ x, y, z: 0, life: 0.25, size: [7 * size, 2], alpha: [0.5, 0], color: tint });
    }
  }

  /** Dust kicked up by tracks. */
  dust(p: THREE.Vector3, dir: number): void {
    this.smoke.spawn({
      x: p.x, y: p.y, z: p.z, vx: dir * rand(10, 40), vy: rand(6, 26), vz: rand(-10, 10),
      life: rand(0.6, 1), size: [6, 22], alpha: [0.45, 0], color: this.col.dust, drag: 1.5,
    });
  }

  exhaust(p: THREE.Vector3, dir: number): void {
    this.smoke.spawn({
      x: p.x, y: p.y, z: p.z, vx: dir * rand(10, 30), vy: rand(15, 30), life: rand(0.6, 1), size: [3, 12], alpha: [0.35, 0], color: this.col.smoke, drag: 1,
    });
  }

  /** A burning wreck: thick smoke, and flames for the first few seconds. */
  wreck(p: THREE.Vector3, burning: boolean): void {
    this.smoke.spawn({
      x: p.x + rand(-6, 6), y: p.y, z: p.z + rand(-6, 6), vx: rand(-6, 6), vy: rand(24, 44),
      life: rand(1.8, 2.8), size: [12, 48], alpha: [0.5, 0], color: this.col.soot, color1: this.col.smoke, drag: 0.2,
    });
    if (burning) {
      this.glow.spawn({
        x: p.x + rand(-8, 8), y: p.y - 4, z: p.z + rand(-8, 8), vx: rand(-10, 10), vy: rand(30, 60),
        life: rand(0.25, 0.5), size: [14, 2], alpha: [0.9, 0], color: this.col.fire, color1: this.col.fireTrail,
      });
    }
  }

  update(dt: number): void {
    this.glow.update(dt);
    this.smoke.update(dt);
    this.debris.update(dt);
    for (const b of this.balls) {
      if (!b.on) continue;
      b.t += dt;
      const u = b.t / b.dur;
      if (u >= 1) {
        b.on = false;
        b.mesh.visible = false;
        continue;
      }
      const grow = 1 - (1 - Math.min(1, u * 2.2)) ** 3;
      b.mesh.scale.setScalar(b.s0 + (b.s1 - b.s0) * grow);
      b.mesh.position.y += b.rise * dt;
      b.mat.uniforms.uT!.value = u;
    }
    for (const r of this.rings) {
      if (!r.on) continue;
      r.t += dt;
      const u = r.t / r.dur;
      if (u >= 1) {
        r.on = false;
        r.mesh.visible = false;
        continue;
      }
      r.mesh.scale.setScalar(Math.max(0.01, r.size * (1 - (1 - u) ** 3)));
      r.mat.uniforms.uAlpha!.value = (1 - u) * 0.9;
    }
    for (const f of this.flashes) {
      f.t += dt;
      const u = Math.min(1, f.t / f.dur);
      f.light.intensity = u >= 1 ? 0 : f.peak * 5000 * (1 - u) ** 2;
    }
  }

  dispose(): void {
    this.glow.dispose();
    this.smoke.dispose();
    this.debris.dispose();
    for (const b of this.balls) b.mat.dispose();
    this.balls[0]?.mesh.geometry.dispose();
    for (const r of this.rings) r.mat.dispose();
    this.rings[0]?.mesh.geometry.dispose();
  }
}
