import * as THREE from 'three';
import { AMMO, SHELL, WORLD, stepShell, walkY, type ShellState } from '@irondune/shared';
import { softDotTexture } from '../render/textures';
import type { Effects } from './effects';

let shellGeo: THREE.BufferGeometry | null = null;
let glowTex: THREE.Texture | null = null;

/** A shell: a lathed body with a pointed nose and a band, pointing along +x. */
function geometry(): THREE.BufferGeometry {
  if (shellGeo) return shellGeo;
  const pts: THREE.Vector2[] = [];
  const L = 22;
  const R = 4.2;
  pts.push(new THREE.Vector2(0, 0));
  pts.push(new THREE.Vector2(R * 0.85, 0));
  pts.push(new THREE.Vector2(R, 1.5));
  pts.push(new THREE.Vector2(R, L * 0.55));
  for (let i = 1; i <= 8; i += 1) {
    const t = i / 8;
    pts.push(new THREE.Vector2(R * Math.cos((t * Math.PI) / 2) ** 0.8, L * 0.55 + L * 0.45 * Math.sin((t * Math.PI) / 2)));
  }
  const g = new THREE.LatheGeometry(pts, 14);
  // Lathe builds along +y; lay it along +x, centred.
  g.rotateZ(-Math.PI / 2);
  g.translate(-L * 0.5, 0, 0);
  shellGeo = g;
  return g;
}

/**
 * One shell in the air. Between snapshots it is flown forward with the same physics the server
 * uses, so it moves smoothly at any network rate. It glows, trails smoke (or fire), and casts a
 * real shadow on High.
 */
export class ShellView {
  x: number;
  y: number;
  readonly group = new THREE.Group();
  private readonly mesh: THREE.Mesh;
  private readonly glow: THREE.Sprite;
  private readonly mat: THREE.MeshStandardMaterial;
  private readonly fiery: boolean;
  private readonly size: number;
  private readonly tint: THREE.Color;
  private trailClock = 0;
  private readonly from = new THREE.Vector3();

  constructor(s: ShellState, private readonly terrain: number[], private readonly effects: Effects, shadows: boolean, private readonly gravity: number = SHELL.gravity) {
    this.x = s.x;
    this.y = s.y;
    const look = AMMO[s.ammo]?.look ?? AMMO.standard.look;
    this.size = look.size;
    this.tint = new THREE.Color(look.tint);
    this.fiery = s.ammo === 'ember' || s.ammo === 'firestorm' || s.ammo === 'lavabomb';
    const special = s.ammo !== 'standard';
    this.mat = new THREE.MeshStandardMaterial({
      color: special ? this.tint.clone().lerp(new THREE.Color('#ffffff'), 0.2) : new THREE.Color('#c8a04e'),
      metalness: 0.75,
      roughness: 0.3,
      emissive: special ? this.tint : new THREE.Color('#ff9a40'),
      emissiveIntensity: special ? 0.9 : 0.25,
    });
    this.mesh = new THREE.Mesh(geometry(), this.mat);
    this.mesh.scale.setScalar(0.8 * look.size);
    this.mesh.castShadow = shadows;
    glowTex ??= softDotTexture();
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex,
      color: this.tint.clone().multiplyScalar(special ? 2.2 : 1.6),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
      fog: false,
    }));
    this.glow.scale.setScalar(46 * look.size);
    this.group.add(this.mesh, this.glow);
    this.group.position.set(s.x, -s.y, 0);
    this.from.copy(this.group.position);
  }

  /** `ageMs` is how long ago the snapshot arrived. */
  update(s: ShellState, ageMs: number, wind: number, dt: number, time: number): void {
    if (s.drilling) {
      this.drill(s, ageMs, dt);
      return;
    }
    const p = { x: s.x, y: s.y, vx: s.vx, vy: s.vy };
    let left = Math.min(ageMs, 200) / 1000;
    while (left > 1e-4) {
      const d = Math.min(SHELL.step, left);
      if (s.guided) {
        p.x += p.vx * d;
        p.y += p.vy * d;
      } else {
        stepShell(p, wind, d, this.gravity);
      }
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
    this.group.position.set(this.x, -this.y, 0);
    this.mesh.rotation.z = Math.atan2(-p.vy, p.vx);
    this.mesh.rotation.x += dt * 9; // a little spin
    this.glow.material.opacity = 0.7 + Math.sin(time * 0.03) * 0.15;

    // Trail: a puff every few units travelled.
    this.trailClock += dt;
    const pos = this.group.position;
    const dist = pos.distanceTo(this.from);
    if (dist > 7 || this.trailClock > 0.05) {
      const n = Math.min(6, Math.max(1, Math.floor(dist / 7)));
      for (let i = 0; i < n; i += 1) {
        const t = (i + 1) / n;
        this.effects.trail(
          this.from.x + (pos.x - this.from.x) * t,
          this.from.y + (pos.y - this.from.y) * t,
          this.size,
          this.fiery,
          this.tint,
        );
      }
      this.from.copy(pos);
      this.trailClock = 0;
    }
  }

  /**
   * v1.5 Driller: the shell is tunnelling under the ground. It is hidden; what you see is a line
   * of dirt and sparks bursting up from the surface above it, racing toward the target.
   */
  private drill(s: ShellState, ageMs: number, dt: number): void {
    const ahead = s.vx * (Math.min(ageMs, 200) / 1000);
    const x = Math.min(WORLD.width, Math.max(0, s.x + ahead));
    const k = Math.min(1, dt * 26);
    this.x += (x - this.x) * k;
    const ground = walkY(this.terrain, Math.min(WORLD.width, Math.max(0, this.x)));
    this.y = ground + 16;
    this.group.position.set(this.x, -this.y, 0);
    this.mesh.visible = false;
    this.glow.material.opacity = 0.35;
    this.glow.position.set(0, 16, 0);
    this.trailClock += dt;
    while (this.trailClock > 0.016) {
      this.trailClock -= 0.016;
      this.effects.drillSpray(this.x, ground, Math.sign(s.vx) || 1);
    }
    this.from.copy(this.group.position);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.mat.dispose();
    this.glow.material.dispose();
  }
}
