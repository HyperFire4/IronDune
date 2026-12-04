import * as THREE from 'three';

export interface StreakSpawn {
  x: number; y: number; z?: number;
  vx: number; vy: number;
  life: number;
  /** Thickness in world units. */
  width: number;
  color: THREE.Color;
  /** Upward acceleration (negative falls). */
  gravity?: number;
  drag?: number;
}

/**
 * Hot sparks drawn as short glowing streaks that stretch along their motion. The camera looks
 * at the battlefield side-on, so each streak is a flat quad in the battle plane. One draw call
 * for all of them; additive, so a streak fades by going dark.
 */
export class Streaks {
  readonly mesh: THREE.Mesh;
  private readonly max: number;
  private cursor = 0;
  private live = 0;
  private readonly p: Float32Array;
  private readonly v: Float32Array;
  private readonly c: Float32Array;
  private readonly life: Float32Array;
  private readonly age: Float32Array;
  private readonly w: Float32Array;
  private readonly g: Float32Array;
  private readonly d: Float32Array;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;

  constructor(max: number) {
    this.max = max;
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 2);
    this.c = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.age = new Float32Array(max);
    this.w = new Float32Array(max);
    this.g = new Float32Array(max);
    this.d = new Float32Array(max);
    this.pos = new Float32Array(max * 4 * 3);
    this.col = new Float32Array(max * 4 * 3);
    const idx = new Uint32Array(max * 6);
    for (let i = 0; i < max; i += 1) {
      const a = i * 4;
      idx.set([a, a + 1, a + 2, a, a + 2, a + 3], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
        fog: false,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }

  spawn(s: StreakSpawn): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    if (this.life[i]! <= 0) this.live += 1;
    this.p[i * 3] = s.x;
    this.p[i * 3 + 1] = s.y;
    this.p[i * 3 + 2] = s.z ?? 0;
    this.v[i * 2] = s.vx;
    this.v[i * 2 + 1] = s.vy;
    this.c[i * 3] = s.color.r;
    this.c[i * 3 + 1] = s.color.g;
    this.c[i * 3 + 2] = s.color.b;
    this.life[i] = s.life;
    this.age[i] = 0;
    this.w[i] = s.width;
    this.g[i] = s.gravity ?? -700;
    this.d[i] = s.drag ?? 1.2;
  }

  update(dt: number): void {
    if (this.live === 0) return;
    let live = 0;
    const P = this.pos;
    const C = this.col;
    for (let i = 0; i < this.max; i += 1) {
      if (this.life[i]! <= 0) continue;
      const age = (this.age[i] = this.age[i]! + dt);
      const o = i * 12;
      if (age >= this.life[i]!) {
        this.life[i] = 0;
        P.fill(0, o, o + 12);
        C.fill(0, o, o + 12);
        continue;
      }
      live += 1;
      const k = Math.max(0, 1 - this.d[i]! * dt);
      let vx = this.v[i * 2]! * k;
      let vy = (this.v[i * 2 + 1]! + this.g[i]! * dt) * k;
      this.v[i * 2] = vx;
      this.v[i * 2 + 1] = vy;
      const x = (this.p[i * 3] = this.p[i * 3]! + vx * dt);
      const y = (this.p[i * 3 + 1] = this.p[i * 3 + 1]! + vy * dt);
      const z = this.p[i * 3 + 2]!;
      // The tail trails behind by a slice of the motion, so faster sparks are longer.
      const sp = Math.hypot(vx, vy) || 1;
      const len = Math.min(70, sp * 0.045);
      vx /= sp;
      vy /= sp;
      const t = age / this.life[i]!;
      const half = this.w[i]! * (1 - t * 0.6) * 0.5;
      const nx = -vy * half;
      const ny = vx * half;
      const tx = x - vx * len;
      const ty = y - vy * len;
      P[o] = x + nx; P[o + 1] = y + ny; P[o + 2] = z;
      P[o + 3] = x - nx; P[o + 4] = y - ny; P[o + 5] = z;
      P[o + 6] = tx; P[o + 7] = ty; P[o + 8] = z;
      P[o + 9] = tx; P[o + 10] = ty; P[o + 11] = z;
      // Head bright, tail dark; everything cools toward the end.
      const heat = (1 - t) * (1 - t);
      const r = this.c[i * 3]! * heat * 1.6;
      const g = this.c[i * 3 + 1]! * heat * 1.6;
      const b = this.c[i * 3 + 2]! * heat * 1.6;
      C[o] = C[o + 3] = r; C[o + 1] = C[o + 4] = g; C[o + 2] = C[o + 5] = b;
      C[o + 6] = C[o + 9] = r * 0.05; C[o + 7] = C[o + 10] = g * 0.03; C[o + 8] = C[o + 11] = 0;
    }
    this.live = live;
    const geo = this.mesh.geometry;
    geo.getAttribute('position').needsUpdate = true;
    geo.getAttribute('color').needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
