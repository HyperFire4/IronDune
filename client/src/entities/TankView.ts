import * as THREE from 'three';
import { MATCH, PLAYER_COLORS, TANK, classOf, muzzlePoint, surfaceAngle, walkY, type TankState } from '@irondune/shared';
import { softDotTexture } from '../render/textures';
import { buildTank, type TankParts } from './TankModel';
import { DEFAULT_TANK, TANK_DESIGNS, type TankDesignId } from './tankDesign';

const RECOIL = 7;
const FALL_GRAVITY = 900;

/** Frame-rate independent smoothing: 0 to 1, how far to move towards the target this frame. */
const ease = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);
const rad = (deg: number) => (deg * Math.PI) / 180;

let blobTex: THREE.Texture | null = null;

/**
 * One tank. The physics lives on the server; this is only the picture.
 * Position is smoothed toward the latest snapshot, and height and tilt are re-derived from the
 * terrain locally so motion stays glued to the ground between updates. Turning around is a real
 * 3D swing, and the gun always points exactly where the server will fire.
 */
export class TankView {
  /** Positioned on the ground and tilted with the slope. */
  readonly root = new THREE.Group();
  /** Turns the tank around (facing). */
  private readonly yaw = new THREE.Group();
  private readonly parts: TankParts;
  private readonly blob: THREE.Mesh;
  x: number;
  /** Ground line (y down, server units) the tank stands on right now. */
  y: number;
  private ang: number;
  private aimShown: number;
  private facing: 1 | -1;
  private yawShown: number;
  private recoil = 0;
  private flash = 0;
  private wrecked = false;
  private groundShown: number;
  private fallSpeed = 0;
  /** The turret thrown off by a fatal hit: velocity and spin in the tank's own frame, until it lands. */
  private pop: { vx: number; vy: number; spin: number; landed: boolean } | null = null;
  private sway = 0;
  private swayVel = 0;
  private lastX: number;
  /** Health shown on the label: eased toward the real value, plus a ghost that lags behind. */
  hpShown: number;
  hpGhost: number;
  private ghostHold = 0;
  winner = false;
  readonly id: string;
  /** Class size: 1 is the standard tank. */
  readonly size: number;
  private readonly shieldMesh: THREE.Mesh;
  private shieldShown = 0;

  constructor(s: TankState, private readonly terrain: number[], shadows: boolean, rimColor?: string) {
    this.id = s.id;
    this.x = this.lastX = s.x;
    this.ang = surfaceAngle(terrain, s.x);
    this.aimShown = s.aim;
    this.facing = s.facing;
    this.yawShown = s.facing === 1 ? 0 : -Math.PI;
    this.groundShown = walkY(terrain, s.x);
    this.y = this.groundShown;
    this.hpShown = this.hpGhost = s.hp;

    const color = PLAYER_COLORS[s.colorIndex % PLAYER_COLORS.length]!;
    const cls = classOf(s);
    this.size = cls.size;
    const designId = (cls.id in TANK_DESIGNS ? cls.id : DEFAULT_TANK) as TankDesignId;
    this.parts = buildTank(TANK_DESIGNS[designId], color);
    this.parts.body.scale.setScalar(TANK.scale * this.size);
    if (rimColor) this.parts.rim.value.set(rimColor).multiplyScalar(0.55);
    if (!shadows) this.parts.body.traverse((o) => (o.castShadow = false));
    this.yaw.add(this.parts.body);
    this.root.add(this.yaw);

    blobTex ??= softDotTexture();
    this.blob = new THREE.Mesh(
      new THREE.PlaneGeometry(110, 54),
      new THREE.MeshBasicMaterial({ map: blobTex, color: 0x000000, transparent: true, opacity: shadows ? 0.4 : 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.position.y = 0.8;
    this.blob.renderOrder = 1;
    this.blob.scale.setScalar(this.size);
    this.root.add(this.blob);

    // Shield bubble: a soft glassy dome, hidden until the shield goes up.
    this.shieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(58 * this.size, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshBasicMaterial({ color: 0x6fd3ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
    );
    this.shieldMesh.position.y = 2;
    this.shieldMesh.visible = false;
    this.root.add(this.shieldMesh);
  }

  get aimDeg(): number {
    return this.aimShown;
  }

  get facingNow(): 1 | -1 {
    return this.facing;
  }

  get isWreck(): boolean {
    return this.wrecked;
  }

  /** The shell leaves from here. Same formula the server uses. */
  muzzle(): { x: number; y: number } {
    return muzzlePoint(this.terrain, this.x, this.facing, this.aimShown, this.size);
  }

  /** Where exhaust smoke comes out, in 3D. */
  exhaustPoint(out: THREE.Vector3): THREE.Vector3 {
    return this.parts.body.localToWorld(out.copy(this.parts.exhaust));
  }

  kick(): void {
    this.recoil = 1;
    this.swayVel -= this.facing * 6;
  }

  /**
   * A fatal hit: the turret blows off, spins through the air and lands beside the hull.
   * Only played when the kill is seen live (a late joiner just sees the wreck).
   */
  blowTurret(): void {
    if (this.pop) return;
    const side = Math.random() < 0.5 ? -1 : 1;
    this.pop = { vx: side * (70 + Math.random() * 40), vy: 280 + Math.random() * 80, spin: side * -(5 + Math.random() * 5), landed: false };
  }

  hit(damage: number): void {
    this.flash = Math.min(1, 0.55 + damage / 60);
    this.ghostHold = 0.55;
    this.swayVel += 5;
  }

  /**
   * `aimOverride` is the local player's own dial. It is followed instantly, then eased,
   * so the barrel glides to it instead of stepping with every pixel of drag.
   */
  update(s: TankState, dt: number, time: number, aimOverride?: number, stateAgeMs = 0): void {
    const ahead = s.moving && s.alive ? (s.facing * MATCH.moveSpeed * Math.min(stateAgeMs, 90)) / 1000 : 0;
    const wantX = s.x + ahead;
    // A long jump (a Scout dash) glides quickly instead of snapping; anything huge (a resync) snaps.
    const gap = Math.abs(wantX - this.x);
    this.x = gap > 700 ? wantX : this.x + (wantX - this.x) * ease(dt, gap > 90 ? 9 : s.moving ? 22 : 14);

    // If a crater opens under the tank, it drops into it instead of snapping down.
    const target = walkY(this.terrain, this.x);
    if (this.groundShown < target - 0.5) {
      this.fallSpeed += FALL_GRAVITY * dt;
      this.groundShown = Math.min(target, this.groundShown + this.fallSpeed * dt);
    } else {
      this.groundShown = target;
      this.fallSpeed = 0;
    }
    this.y = this.groundShown;
    this.ang += (surfaceAngle(this.terrain, this.x) - this.ang) * ease(dt, 12);
    const bob = s.moving && s.alive ? Math.sin(time * 0.045) * 0.6 : 0;

    // Turn around through the side facing the camera, so you see the front swing past.
    const wantYaw = s.facing === 1 ? 0 : -Math.PI;
    this.yawShown += (wantYaw - this.yawShown) * ease(dt, 9);
    const wantAim = !s.alive ? (s.facing === 1 ? 6 : 174) : (aimOverride ?? s.aim);
    if (s.facing !== this.facing) this.aimShown = wantAim;
    else this.aimShown += (wantAim - this.aimShown) * ease(dt, aimOverride !== undefined ? 34 : 18);
    this.facing = s.facing;
    this.recoil = Math.max(0, this.recoil - dt * 4.5);

    this.root.position.set(this.x, -this.groundShown, 0);
    this.root.rotation.z = -this.ang;
    this.yaw.rotation.y = this.yawShown;
    this.parts.body.position.y = bob;

    // Elevation inside the tilted, turned tank, so the barrel points along the world angle.
    const world = rad(this.aimShown) + this.ang;
    this.parts.gun.rotation.z = s.facing === 1 ? world : Math.PI - world;
    this.parts.barrel.position.x = -this.recoil * this.recoil * RECOIL;

    // Wheels roll with the ground covered.
    const moved = this.x - this.lastX;
    this.lastX = this.x;
    const spin = (moved * s.facing) / (this.parts.wheelRadius * TANK.scale * this.size);
    for (const w of this.parts.wheels) w.rotation.z -= spin;

    // The antenna whips back when moving off and on firing.
    const accel = s.moving ? -s.facing * 3 : 0;
    this.swayVel += (-this.sway * 60 + accel - this.swayVel * 5) * dt;
    this.sway += this.swayVel * dt;
    if (this.parts.antenna) this.parts.antenna.rotation.z = Math.max(-0.5, Math.min(0.5, this.sway * 0.08)) * s.facing;

    // Shield bubble fades in and out, and shimmers while it is up.
    const wantShield = s.shield && s.alive ? 1 : 0;
    this.shieldShown += (wantShield - this.shieldShown) * ease(dt, 8);
    this.shieldMesh.visible = this.shieldShown > 0.02;
    if (this.shieldMesh.visible) {
      (this.shieldMesh.material as THREE.MeshBasicMaterial).opacity = this.shieldShown * (0.22 + 0.06 * Math.sin(time * 0.006));
      this.shieldMesh.rotation.y = time * 0.0004;
    }

    this.updatePop(dt);
    this.updateFlash(dt);
    this.updateHealth(s, dt);
    if (!s.alive && !this.wrecked) this.wreck();
  }

  private updatePop(dt: number): void {
    const p = this.pop;
    if (!p || p.landed) return;
    const t = this.parts.turret;
    p.vy -= FALL_GRAVITY * dt;
    t.position.x += p.vx * dt;
    t.position.y += p.vy * dt;
    t.rotation.z += p.spin * dt;
    t.rotation.x += p.spin * 0.3 * dt;
    // Lands on the ground beside the hull and rests on its side.
    if (t.position.y < 9 && p.vy < 0) {
      t.position.y = 9;
      t.rotation.z = Math.sign(p.spin) * 2.4;
      t.rotation.x = 0.3;
      p.landed = true;
    }
  }

  private updateFlash(dt: number): void {
    const before = this.flash;
    this.flash = Math.max(0, this.flash - dt * 3.2);
    if (before === 0 && this.flash === 0) return;
    for (const m of this.parts.materials) m.emissive.setRGB(1, 0.92, 0.8).multiplyScalar(this.flash * 0.9);
  }

  private updateHealth(s: TankState, dt: number): void {
    this.hpShown += (s.hp - this.hpShown) * ease(dt, 16);
    if (Math.abs(this.hpShown - s.hp) < 0.1) this.hpShown = s.hp;
    this.ghostHold = Math.max(0, this.ghostHold - dt);
    if (this.ghostHold === 0) this.hpGhost += (this.hpShown - this.hpGhost) * ease(dt, 3.2);
    if (this.hpGhost < this.hpShown) this.hpGhost = this.hpShown;
    if (Math.abs(this.hpGhost - this.hpShown) < 0.1) this.hpGhost = this.hpShown;
  }

  private wreck(): void {
    this.wrecked = true;
    this.parts.rim.value.setRGB(0, 0, 0);
    for (const m of this.parts.materials) {
      m.color.setRGB(0.22, 0.2, 0.19);
      m.roughness = 0.95;
      m.metalness = 0.1;
    }
    if (this.parts.lights) this.parts.lights.color.setRGB(0.05, 0.05, 0.05);
  }

  /** Points for effects: the top of the hull (wreck smoke) and the ground behind each track (dust). */
  smokePoint(out: THREE.Vector3): THREE.Vector3 {
    return this.parts.body.localToWorld(out.set(-6, 32, 0));
  }

  dustPoint(out: THREE.Vector3, side: 1 | -1): THREE.Vector3 {
    return this.root.localToWorld(out.set(-this.facing * 34 * this.size, 2, side * 18 * this.size));
  }

  /** Muzzle, in 3D, for the flash. */
  muzzle3(out: THREE.Vector3): THREE.Vector3 {
    const m = this.muzzle();
    return out.set(m.x, -m.y, 0);
  }

  get hitTimer(): number {
    return this.flash;
  }

  dispose(): void {
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    for (const m of this.parts.materials) m.dispose();
    this.parts.lights?.dispose();
    (this.blob.material as THREE.Material).dispose();
    (this.shieldMesh.material as THREE.Material).dispose();
  }
}
