import * as THREE from 'three';
import { AMMO, WORLD, walkY, type AmmoId } from '@irondune/shared';
import { FRONT_Z } from '../game/space';
import type { Quality } from '../game/quality';
import type { Ground } from '../terrain/Ground';
import type { MapArt } from '../terrain/mapArt';
import { Debris } from './debris';
import { fireballMaterial, ringMaterial } from './fireball';
import { Particles } from './particles';
import { Streaks } from './streaks';
import { softDotTexture } from '../render/textures';

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const C = (hex: string | number) => new THREE.Color(hex);

interface Ball { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; t: number; dur: number; s0: number; s1: number; rise: number; on: boolean }
interface Ring { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; t: number; dur: number; size: number; on: boolean }
interface Flash { light: THREE.PointLight; t: number; dur: number; peak: number }
interface Glare { sprite: THREE.Sprite; t: number; dur: number; size: number; on: boolean }
/** A patch of ground that keeps burning for a few seconds after a blast. */
interface Burner { x: number; y: number; spread: number; left: number; clock: number; rate: number; color: THREE.Color }

/** Explosions, fire, smoke, dust and confetti. Gameplay never depends on anything in here. */
export class Effects {
  readonly group = new THREE.Group();
  private readonly glow: Particles;
  private readonly smoke: Particles;
  private readonly debris: Debris;
  private readonly balls: Ball[] = [];
  private readonly rings: Ring[] = [];
  private readonly flashes: Flash[] = [];
  private readonly streaks: Streaks;
  private readonly glares: Glare[] = [];
  /** Shock rings that stand up facing the camera (the air shock), as well as the ones on the ground. */
  private readonly airRings: Ring[] = [];
  private burners: Burner[] = [];
  /** Lightning bolts on screen: a jagged line that flickers out. */
  private bolts: { line: THREE.Line; life: number; max: number }[] = [];
  private readonly pending: { at: number; fn: () => void }[] = [];
  private clock = 0;
  private readonly col = {
    fire: C('#ffb347'), hot: C('#ffd890'), ember: C('#ffd27a'), smoke: C('#3b3835'), smokeLight: C('#8a837c'),
    dust: C('#d9c3a0'), trail: C('#d9cfb8'), fireTrail: C('#ff8a3b'), red: C('#d0402f'), soot: C('#1d1a18'),
    litSmoke: C('#7a4a2a'), spark: C('#ffcf7a'), white: C('#fff6e0'), dirt: C('#6b5440'),
  };

  constructor(ground: Ground, private readonly terrain: number[], art: MapArt, private readonly quality: Quality) {
    this.col.dust.set(art.dust);
    this.glow = new Particles(Math.round(quality.maxParticles * 0.5), true);
    this.smoke = new Particles(Math.round(quality.maxParticles * 0.5), false);
    this.debris = new Debris(ground, art, quality);
    this.col.dirt.set(art.rock).lerp(this.col.dust, 0.35);
    this.streaks = new Streaks(quality.level === 'high' ? 360 : 140);
    this.group.add(this.glow.points, this.smoke.points, this.debris.mesh, this.streaks.mesh);
    if (quality.level === 'high') {
      // Burning chunks of a big blast trail smoke as they fly.
      this.debris.onTrail = (x, y, z) => this.smoke.spawn({
        x, y, z, vx: rand(-6, 6), vy: rand(6, 18), life: rand(0.6, 1.1), size: [5, 18], alpha: [0.42, 0],
        color: this.col.soot, color1: this.col.smoke, drag: 0.6,
      });
    }
    const glareTex = softDotTexture();
    for (let i = 0; i < 4; i += 1) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glareTex, color: '#ffd9a0', transparent: true, depthWrite: false, depthTest: false,
        blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
      }));
      sprite.visible = false;
      sprite.renderOrder = 7;
      this.group.add(sprite);
      this.glares.push({ sprite, t: 0, dur: 1, size: 1, on: false });
    }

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
    for (let i = 0; i < 4; i += 1) {
      const mat = ringMaterial(FRONT_Z + 1000);
      const mesh = new THREE.Mesh(ringFlat, mat);
      mesh.visible = false;
      mesh.renderOrder = 4;
      this.group.add(mesh);
      this.airRings.push({ mesh, mat, t: 0, dur: 1, size: 1, on: false });
    }
    for (let i = 0; i < quality.blastLights; i += 1) {
      const light = new THREE.PointLight('#ffb060', 0, 0, 1.4);
      this.group.add(light);
      this.flashes.push({ light, t: 1, dur: 1, peak: 0 });
    }
  }

  /**
   * Show every pooled explosion piece (true) so the renderer compiles its shader up front,
   * then hide them all again (false). Used once while the battlefield loads.
   */
  prepare(show: boolean): void {
    for (const b of this.balls) b.mesh.visible = show;
    for (const r of this.rings) r.mesh.visible = show;
    for (const r of this.airRings) r.mesh.visible = show;
    for (const g of this.glares) g.sprite.visible = show;
    if (!show) {
      for (const b of this.balls) b.on = false;
      for (const r of [...this.rings, ...this.airRings]) r.on = false;
      for (const g of this.glares) g.on = false;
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

  private ring(x: number, y: number, size: number, dur: number, color: THREE.Color, air = false): void {
    const pool = air ? this.airRings : this.rings;
    const r = pool.find((v) => !v.on) ?? pool.reduce((a, v) => (v.t / v.dur > a.t / a.dur ? v : a));
    r.on = true;
    r.t = 0;
    r.dur = dur;
    r.size = size;
    r.mesh.position.set(x, air ? y : y + 1.5, air ? 2 : 0);
    r.mesh.scale.setScalar(1);
    r.mesh.visible = true;
    (r.mat.uniforms.uColor!.value as THREE.Color).copy(color);
  }

  /** A blinding white-hot glare right at the blast, gone in a blink. */
  private glare(x: number, y: number, size: number, dur: number, color?: THREE.Color): void {
    const g = this.glares.find((v) => !v.on) ?? this.glares.reduce((a, v) => (v.t / v.dur > a.t / a.dur ? v : a));
    g.on = true;
    g.t = 0;
    g.dur = dur;
    g.size = size;
    g.sprite.position.set(x, y, 30);
    g.sprite.scale.setScalar(size * 0.4);
    (g.sprite.material as THREE.SpriteMaterial).color.copy(color ?? this.col.hot);
    g.sprite.visible = true;
  }

  private after(seconds: number, fn: () => void): void {
    this.pending.push({ at: this.clock + seconds, fn });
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
    const q = lo ? 0.55 : 1; // fewer particles on Low, same shapes
    const onGround = craterRadius > 0 || Math.abs(y - gy) < radius;

    // 1. The flash: a white-hot glare and a shock ring racing out through the air.
    this.glare(x, y, radius * (nuke ? 6 : 3.6) * k, nuke ? 0.5 : 0.2, nuke ? this.col.white : tint);
    this.ring(x, y, radius * (nuke ? 7 : 3.2) * k, nuke ? 0.9 : 0.32, this.col.white, true);
    this.flash(x, y, (nuke ? 9 : 4) * size * k, C(ammo === 'standard' ? '#ffb060' : AMMO[ammo].look.tint), nuke ? 0.7 : 0.35);

    // 2. The fireball: a quick bright core, then the rolling ball that cools into smoke.
    this.fireball(x, y, 0, radius * 0.1, radius * 0.45 * k, 0.32, 0, this.col.white);
    this.fireball(x, y, 0, radius * 0.2, radius * 0.75 * k, 0.9 + size * 0.3, 20, tint);
    if (big || size > 1.3) {
      this.fireball(x + rand(-1, 1) * radius * 0.4, y + radius * 0.2, rand(-20, 20), radius * 0.2, radius * 0.6 * k, 1.1, 40, tint);
    }
    if (nuke) this.mushroom(x, y, gy, radius, tint);
    if (onGround) this.ring(x, gy, radius * 2.4 * k, 0.55, tint);

    // 3. Sparks: glowing streaks flung out, falling back in arcs.
    const sparks = Math.round(26 * q * k * Math.sqrt(size));
    for (let i = 0; i < sparks; i += 1) {
      const a = onGround ? rand(0.12, Math.PI - 0.12) : rand(0, Math.PI * 2);
      const sp = rand(260, 720) * Math.sqrt(size);
      this.streaks.spawn({
        x, y, z: rand(-8, 12), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: rand(0.45, 1.15), width: rand(2, 3.6) * Math.min(1.6, Math.sqrt(size)), color: this.col.spark, gravity: -900, drag: 1.1,
      });
    }
    const embers = Math.round(14 * q * k * Math.sqrt(size));
    for (let i = 0; i < embers; i += 1) {
      const a = rand(0.15, Math.PI - 0.15);
      const sp = rand(120, 380) * Math.sqrt(size);
      this.glow.spawn({
        x, y, z: rand(-10, 10),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(-120, 160),
        life: rand(0.8, 1.6), size: [rand(3, 5), 1], alpha: [1, 0], color: this.col.ember, color1: this.col.fire,
        gravity: -420, drag: 0.9, soft: 0.2,
      });
    }
    const flames = Math.round(16 * q * k * size);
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

    // 4. Smoke: lit orange from below at first, then grey, rising and spreading.
    const puffs = Math.round(14 * q * k * Math.sqrt(size));
    for (let i = 0; i < puffs; i += 1) {
      this.smoke.spawn({
        x: x + rand(-0.4, 0.4) * radius, y: y + rand(0, 0.4) * radius, z: rand(-0.4, 0.4) * radius,
        vx: rand(-30, 30), vy: rand(25, 80), vz: rand(-20, 20),
        life: rand(1.8, 3.2), size: [radius * 0.45, radius * 1.5], alpha: [0.62, 0], color: this.col.litSmoke, color1: this.col.smokeLight,
        drag: 0.8,
      });
    }
    // A slow dark plume that hangs over the spot for a while.
    const plume = Math.round(5 * q * k);
    for (let i = 0; i < plume; i += 1) {
      this.smoke.spawn({
        x: x + rand(-0.2, 0.2) * radius, y: y + radius * rand(0.2, 0.6), z: rand(-20, 20),
        vx: rand(-8, 8), vy: rand(30, 55), life: rand(3.2, 4.6), size: [radius * 0.5, radius * 2],
        alpha: [0.26, 0], color: this.col.smoke, color1: this.col.smokeLight, drag: 0.3,
      });
    }

    // 5. The ground: a geyser of dirt, a skirt of dust rolling out, chunks of earth.
    if (onGround) {
      const geyser = Math.round(12 * q * k * Math.sqrt(size));
      for (let i = 0; i < geyser; i += 1) {
        this.smoke.spawn({
          x: x + rand(-0.25, 0.25) * radius, y: gy + 6, z: rand(-14, 14),
          vx: rand(-60, 60) * size, vy: rand(220, 520) * Math.sqrt(size), vz: rand(-20, 20),
          life: rand(0.9, 1.5), size: [radius * 0.25, radius * 0.7], alpha: [0.8, 0], color: this.col.dirt, color1: this.col.dust,
          gravity: -520, drag: 1.1,
        });
      }
      const dust = Math.round(16 * q * k * Math.sqrt(size));
      for (let i = 0; i < dust; i += 1) {
        const dir = Math.random() < 0.5 ? -1 : 1;
        this.smoke.spawn({
          x: x + rand(-0.3, 0.3) * radius, y: gy + 4, z: rand(-30, 30),
          vx: dir * rand(80, 260) * size, vy: rand(8, 50), vz: rand(-40, 40),
          life: rand(1.2, 2.2), size: [radius * 0.3, radius * 1.1], alpha: [0.55, 0], color: this.col.dust, drag: 1.6,
        });
      }
      this.debris.burst(x, gy, Math.round(((lo ? 6 : 12) + craterRadius / (lo ? 6 : 3)) * (big ? 1.5 : 1)), size, big || size > 1.2 ? 0.5 : 0.2);
    }

    // 6. Some fires keep burning where they landed.
    if (ammo === 'ember' || ammo === 'firestorm' || nuke || big) {
      this.burners.push({ x, y: gy, spread: radius * (nuke ? 1.2 : 0.5), left: nuke ? 5 : big ? 3 : 2.2, clock: 0, rate: lo ? 0.12 : 0.06, color: tint });
      if (this.burners.length > 10) this.burners.shift();
    }
  }

  /** The nuke's mushroom cloud: a stem of smoke, a rolling cap, a ring of vapour round it. */
  private mushroom(x: number, y: number, gy: number, radius: number, tint: THREE.Color): void {
    const lo = this.quality.level === 'low';
    this.fireball(x, y + radius * 0.3, 0, radius * 0.3, radius * 0.95, 2.8, radius * 0.9, tint);
    this.after(0.35, () => this.fireball(x, y + radius * 0.6, 0, radius * 0.2, radius * 0.7, 2.4, radius * 1.0, tint));
    const stem = lo ? 16 : 30;
    for (let i = 0; i < stem; i += 1) {
      this.smoke.spawn({
        x: x + rand(-1, 1) * radius * 0.22, y: gy + rand(0, radius * 1.6), z: rand(-30, 30),
        vx: rand(-12, 12), vy: rand(50, 120), vz: rand(-10, 10),
        life: rand(2.8, 4.6), size: [radius * 0.35, radius * 1.0], alpha: [0.6, 0], color: this.col.litSmoke, color1: this.col.smoke, drag: 0.4,
      });
    }
    const cap = lo ? 14 : 26;
    for (let i = 0; i < cap; i += 1) {
      const a = rand(0, Math.PI * 2);
      this.smoke.spawn({
        x: x + Math.cos(a) * radius * 0.5, y: y + radius * 2 + Math.sin(a) * radius * 0.25, z: rand(-40, 40),
        vx: Math.cos(a) * rand(30, 70), vy: rand(40, 80), life: rand(3, 4.8), size: [radius * 0.6, radius * 1.6],
        alpha: [0.55, 0], color: this.col.soot, color1: this.col.smokeLight, drag: 0.5,
      });
    }
    // The vapour ring, and a second shock wave a moment later.
    this.after(0.25, () => this.ring(x, y + radius * 1.6, radius * 5, 1.6, this.col.white, true));
    this.after(0.12, () => this.ring(x, gy, radius * 6, 1.1, this.col.white));
  }

  /**
   * A tank blows up: its ammunition cooks off in a few smaller pops after the main hit.
   * Called by the battle view when a hit kills.
   */
  cookOff(x: number, yDown: number): void {
    const y = -yDown;
    const pops = this.quality.level === 'low' ? 2 : 3;
    for (let i = 0; i < pops; i += 1) {
      this.after(0.3 + i * rand(0.22, 0.4), () => {
        const px = x + rand(-18, 18);
        const py = y + rand(10, 30);
        this.fireball(px, py, rand(-6, 6), 4, rand(18, 28), 0.5, 30);
        this.glare(px, py, 120, 0.12);
        for (let k = 0; k < 8; k += 1) {
          const a = rand(0.3, Math.PI - 0.3);
          const sp = rand(200, 480);
          this.streaks.spawn({ x: px, y: py, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.4, 0.9), width: 2.2, color: this.col.spark });
        }
      });
    }
  }

  /** Volcano: a tank sitting in lava catches fire for a moment. */
  burn(x: number, yDown: number): void {
    const y = -yDown;
    this.fireball(x, y + 10, 0, 6, 34, 0.6, 30, C('#ff7a2a'));
    this.flash(x, y, 2, C('#ff6a20'), 0.5);
    for (let i = 0; i < 24; i += 1) {
      this.glow.spawn({
        x: x + rand(-30, 30), y: y + rand(0, 10), z: rand(-14, 14), vx: rand(-20, 20), vy: rand(60, 160),
        life: rand(0.4, 0.9), size: [rand(10, 22), 2], alpha: [0.9, 0], color: this.col.fire, color1: this.col.fireTrail, drag: 1,
      });
    }
    this.burners.push({ x, y, spread: 26, left: 1.4, clock: 0, rate: this.quality.level === 'low' ? 0.12 : 0.06, color: C('#ff7a2a') });
  }

  // ------------------------------------------------------------ v1.5

  /**
   * One lick of flame from a patch of burning ground (Flamer). The fire view calls this many times
   * a second for each patch; `fade` (0..1) makes a dying fire smaller and thinner.
   */
  flameLick(x: number, yDown: number, spread: number, fade: number, big: boolean): void {
    const y = -yDown;
    const px = x + rand(-1, 1) * spread;
    this.glow.spawn({
      x: px, y: y + rand(-2, 4), z: rand(-26, 30), vx: rand(-10, 10), vy: rand(50, 110) * (big ? 1.3 : 1),
      life: rand(0.35, 0.7), size: [rand(12, 26) * (0.5 + fade * 0.5) * (big ? 1.3 : 1), 3], alpha: [0.9 * (0.4 + fade * 0.6), 0],
      color: this.col.fire, color1: this.col.fireTrail,
    });
    if (Math.random() < 0.18) {
      this.smoke.spawn({
        x: px, y: y + 30, z: rand(-20, 20), vx: rand(-6, 6), vy: rand(30, 60),
        life: rand(1.4, 2.4), size: [12, 46], alpha: [0.3 * fade, 0], color: this.col.soot, color1: this.col.smoke, drag: 0.3,
      });
    }
    if (Math.random() < 0.05) {
      this.streaks.spawn({ x: px, y: y + 6, vx: rand(-40, 40), vy: rand(120, 240), life: rand(0.4, 0.8), width: 1.6, color: this.col.spark, gravity: 200 });
    }
  }

  /** A Flamer shell lands: a whoosh of flame along the ground. */
  ignite(x: number, yDown: number, spread: number): void {
    const y = -yDown;
    this.fireball(x, y + 10, 0, 8, 40, 0.7, 40, C('#ff7a2a'));
    this.flash(x, y, 3, C('#ff7a20'), 0.6);
    for (let i = 0; i < (this.quality.level === 'low' ? 20 : 44); i += 1) {
      this.glow.spawn({
        x: x + rand(-1, 1) * spread, y: y + rand(0, 8), z: rand(-24, 24), vx: rand(-40, 40), vy: rand(80, 220),
        life: rand(0.4, 0.9), size: [rand(14, 30), 3], alpha: [0.95, 0], color: this.col.hot, color1: this.col.fireTrail, drag: 1,
      });
    }
  }

  /** A Driller shell tunnelling: dirt and sparks spray up from the ground above it. */
  drillSpray(x: number, yDown: number, dir: number): void {
    const y = -yDown;
    this.smoke.spawn({
      x: x + rand(-6, 6), y: y + 2, z: rand(-14, 14), vx: -dir * rand(10, 50), vy: rand(30, 90), vz: rand(-15, 15),
      life: rand(0.6, 1.1), size: [10, 34], alpha: [0.6, 0], color: this.col.dirt, color1: this.col.dust, drag: 1.4,
    });
    if (Math.random() < 0.5) {
      this.streaks.spawn({ x: x + rand(-4, 4), y: y + 2, vx: -dir * rand(20, 120), vy: rand(120, 260), life: rand(0.3, 0.6), width: 2, color: this.col.dirt, gravity: 900 });
    }
  }

  /** Something big falls into water (Arctic Base ice): a white burst of spray. */
  splash(from: number, to: number, yDown: number): void {
    const y = -yDown;
    const lo = this.quality.level === 'low';
    const w = to - from;
    const white = C('#eaf6ff');
    for (let i = 0; i < (lo ? 30 : 70); i += 1) {
      const x = from + Math.random() * w;
      this.streaks.spawn({ x, y, vx: rand(-90, 90), vy: rand(200, 520), life: rand(0.5, 1.1), width: rand(2, 4), color: white, gravity: 900, drag: 0.4 });
    }
    for (let i = 0; i < (lo ? 10 : 24); i += 1) {
      this.smoke.spawn({
        x: from + Math.random() * w, y: y + rand(0, 40), z: rand(-40, 30), vx: rand(-40, 40), vy: rand(20, 80),
        life: rand(1, 1.8), size: [24, 90], alpha: [0.55, 0], color: white, color1: C('#b8d4e6'), drag: 1,
      });
    }
  }

  /** A building comes down: a rolling wall of dust and falling chunks along its width. */
  collapse(from: number, to: number, yDown: number, height: number): void {
    const y = -yDown;
    const lo = this.quality.level === 'low';
    const w = to - from;
    const n = Math.round((lo ? 18 : 36) * Math.max(1, w / 100));
    for (let i = 0; i < n; i += 1) {
      const x = from + Math.random() * w;
      this.smoke.spawn({
        x, y: y + rand(0, height), z: rand(-60, 30), vx: rand(-90, 90), vy: rand(-20, 60), vz: rand(-30, 40),
        life: rand(1.6, 3), size: [rand(30, 50), rand(90, 150)], alpha: [0.75, 0], color: this.col.dust, color1: this.col.smokeLight, drag: 1.2,
      });
    }
    for (let k = 0; k < 3; k += 1) this.after(k * 0.35, () => this.debris.burst(from + Math.random() * w, y + height * (0.6 - k * 0.2), lo ? 8 : 16, 1.4, 0.3));
    this.flash((from + to) / 2, y + height / 2, 1.5, C('#ffcf9a'), 0.4);
  }

  /** The volcano erupts: a fountain of fire and a burst of ash from the summit. */
  eruption(x: number, yDown: number): void {
    const y = -yDown;
    const lo = this.quality.level === 'low';
    this.glare(x, y + 40, 900, 0.6, C('#ff8a3a'));
    this.flash(x, y + 60, 12, C('#ff6a20'), 1.2);
    for (let k = 0; k < 4; k += 1) this.after(k * 0.18, () => this.fireball(x + rand(-40, 40), y + 40 + k * 30, rand(-20, 20), 40, rand(120, 180), 1.2, 160, C('#ff7a2a')));
    for (let i = 0; i < (lo ? 40 : 90); i += 1) {
      const a = rand(Math.PI * 0.3, Math.PI * 0.7);
      const sp = rand(300, 900);
      this.streaks.spawn({ x: x + rand(-30, 30), y: y + 20, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.8, 1.8), width: rand(3, 5), color: C('#ffb347'), gravity: -500, drag: 0.5 });
    }
    for (let i = 0; i < (lo ? 20 : 44); i += 1) {
      this.smoke.spawn({
        x: x + rand(-80, 80), y: y + rand(40, 200), z: rand(-60, 30), vx: rand(-40, 40), vy: rand(90, 220), vz: rand(-20, 20),
        life: rand(3, 5), size: [rand(60, 100), rand(220, 360)], alpha: [0.7, 0], color: this.col.soot, color1: this.col.smoke, drag: 0.4,
      });
    }
  }

  /**
   * v1.8 Gravity: a wave of force from a blast. Streaks race outward (push) or rush inward (pull),
   * with an indigo ring and glow.
   */
  gravityWave(x: number, yDown: number, radius: number, pull: boolean): void {
    const y = -yDown;
    const lo = this.quality.level === 'low';
    const c = C(pull ? '#9fb8ff' : '#7aa2ff');
    this.ring(x, y, radius * (pull ? 3.2 : 2.4), pull ? 0.7 : 0.5, c, true);
    this.glare(x, y, radius * 2.2, 0.35, c);
    const n = lo ? 14 : 30;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2 + rand(-0.1, 0.1);
      const r = pull ? radius * rand(2.2, 3) : radius * rand(0.3, 0.6);
      const speed = pull ? -rand(320, 460) : rand(380, 560);
      this.streaks.spawn({
        x: x + Math.cos(a) * r, y: y + Math.abs(Math.sin(a)) * r * 0.6, vx: Math.cos(a) * speed, vy: Math.abs(Math.sin(a)) * speed * 0.6,
        life: rand(0.35, 0.6), width: rand(2, 3.5), color: c, gravity: 0, drag: 0.6,
      });
    }
  }

  /** Ability sparkle: coloured sparks rising around a tank (repair green, shield blue, dash gold). */
  sparkle(x: number, yDown: number, color: string, height = 60): void {
    const y = -yDown;
    const lo = this.quality.level === 'low';
    const c = C(color);
    this.glare(x, y + height * 0.5, 260, 0.45, c);
    for (let i = 0; i < (lo ? 18 : 40); i += 1) {
      this.streaks.spawn({ x: x + rand(-40, 40), y: y + rand(0, height), vx: rand(-30, 30), vy: rand(80, 260), life: rand(0.5, 1.1), width: rand(2, 4), color: c, gravity: 120, drag: 1.2 });
    }
  }

  /** A dust cloud where a Dirt wall rises. */
  wallRise(x: number, yDown: number, radius: number, height: number): void {
    const y = -yDown;
    const lo = this.quality.level === 'low';
    for (let i = 0; i < (lo ? 14 : 30); i += 1) {
      this.smoke.spawn({
        x: x + rand(-radius, radius), y: y + rand(0, height), z: rand(-40, 30), vx: rand(-60, 60), vy: rand(10, 80), vz: rand(-20, 20),
        life: rand(1.2, 2.2), size: [rand(24, 40), rand(70, 120)], alpha: [0.7, 0], color: this.col.dust, color1: this.col.smokeLight, drag: 1.2,
      });
    }
    this.debris.burst(x, y + height * 0.6, lo ? 6 : 12, 0.9, 0);
  }

  /** Lightning: a jagged white bolt from the sky to the ground, a flash and a glare. */
  lightning(x: number, yDown: number): void {
    const y = -yDown;
    const pts: THREE.Vector3[] = [];
    let cx = x + rand(-80, 80);
    const topY = y + 900;
    for (let k = 0; k <= 14; k += 1) {
      const u = k / 14;
      pts.push(new THREE.Vector3(k === 14 ? x : cx, topY + (y - topY) * u, 10));
      cx += rand(-40, 40) * (1 - u) + (x - cx) * 0.25;
    }
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: new THREE.Color('#eef6ff').multiplyScalar(3), transparent: true, opacity: 1, depthWrite: false }),
    );
    this.group.add(line);
    this.bolts.push({ line, life: 0.45, max: 0.45 });
    this.glare(x, y + 60, 1200, 0.5, C('#cfe4ff'));
    this.flash(x, y + 40, 10, C('#bcd8ff'), 0.6);
  }

  private updateBolts(dt: number): void {
    for (let i = this.bolts.length - 1; i >= 0; i -= 1) {
      const b = this.bolts[i]!;
      b.life -= dt;
      const m = b.line.material as THREE.LineBasicMaterial;
      m.opacity = Math.max(0, b.life / b.max) * (0.6 + 0.4 * Math.round(Math.random()));
      if (b.life <= 0) {
        this.group.remove(b.line);
        b.line.geometry.dispose();
        m.dispose();
        this.bolts.splice(i, 1);
      }
    }
  }

  /** A damaged tank smokes; a badly damaged one throws the odd spark too. */
  damageSmoke(p: THREE.Vector3, badly: boolean): void {
    this.smoke.spawn({
      x: p.x + rand(-4, 4), y: p.y, z: p.z + rand(-4, 4), vx: rand(-5, 5), vy: rand(20, 36),
      life: rand(1.2, 2), size: [6, badly ? 30 : 22], alpha: [badly ? 0.45 : 0.3, 0], color: badly ? this.col.soot : this.col.smoke, color1: this.col.smokeLight, drag: 0.4,
    });
    if (badly && Math.random() < 0.25) {
      const a = rand(0.6, Math.PI - 0.6);
      this.streaks.spawn({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * 160, vy: Math.sin(a) * 200, life: 0.4, width: 1.6, color: this.col.spark });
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
    this.clock += dt;
    if (this.pending.length) {
      for (let i = this.pending.length - 1; i >= 0; i -= 1) {
        const p = this.pending[i]!;
        if (p.at > this.clock) continue;
        this.pending.splice(i, 1);
        p.fn();
      }
    }
    this.updateBurners(dt);
    if (this.bolts.length) this.updateBolts(dt);
    this.glow.update(dt);
    this.smoke.update(dt);
    this.debris.update(dt);
    this.streaks.update(dt);
    for (const g of this.glares) {
      if (!g.on) continue;
      g.t += dt;
      const u = g.t / g.dur;
      if (u >= 1) {
        g.on = false;
        g.sprite.visible = false;
        continue;
      }
      g.sprite.scale.setScalar(g.size * (0.55 + 0.45 * Math.min(1, u * 4)));
      g.sprite.material.opacity = 0.7 * (1 - u) * (1 - u);
    }
    for (const r of this.airRings) {
      if (!r.on) continue;
      r.t += dt;
      const u = r.t / r.dur;
      if (u >= 1) {
        r.on = false;
        r.mesh.visible = false;
        continue;
      }
      r.mesh.scale.setScalar(Math.max(0.01, r.size * (1 - (1 - u) ** 2.4)));
      r.mat.uniforms.uAlpha!.value = (1 - u) * (1 - u) * 0.55;
    }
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

  private updateBurners(dt: number): void {
    if (!this.burners.length) return;
    for (const b of this.burners) {
      b.left -= dt;
      b.clock += dt;
      while (b.clock > b.rate) {
        b.clock -= b.rate;
        const fade = Math.min(1, b.left / 1.2);
        this.glow.spawn({
          x: b.x + rand(-1, 1) * b.spread, y: b.y + rand(-2, 4), z: rand(-24, 24), vx: rand(-8, 8), vy: rand(40, 90),
          life: rand(0.3, 0.6), size: [rand(10, 22) * fade, 3], alpha: [0.85 * fade, 0], color: b.color, color1: this.col.fireTrail,
        });
        if (Math.random() < 0.35) {
          this.smoke.spawn({
            x: b.x + rand(-1, 1) * b.spread, y: b.y + 20, z: rand(-20, 20), vx: rand(-6, 6), vy: rand(30, 50),
            life: rand(1.4, 2.2), size: [10, 40], alpha: [0.35 * fade, 0], color: this.col.soot, color1: this.col.smoke, drag: 0.3,
          });
        }
      }
    }
    this.burners = this.burners.filter((b) => b.left > 0);
  }

  dispose(): void {
    this.streaks.dispose();
    for (const g of this.glares) g.sprite.material.dispose();
    this.glares[0]?.sprite.material.map?.dispose();
    for (const r of this.airRings) r.mat.dispose();
    this.glow.dispose();
    this.smoke.dispose();
    this.debris.dispose();
    for (const b of this.balls) b.mat.dispose();
    this.balls[0]?.mesh.geometry.dispose();
    for (const r of this.rings) r.mat.dispose();
    this.rings[0]?.mesh.geometry.dispose();
  }
}
