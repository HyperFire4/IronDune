import * as THREE from 'three';
import type { Quality } from '../game/quality';
import type { Ground } from '../terrain/Ground';
import type { MapArt } from '../terrain/mapArt';

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * Chunks of earth thrown out by explosions. They tumble, bounce on the ground and settle,
 * then sink away. One instanced mesh for all of them.
 */
export class Debris {
  readonly mesh: THREE.InstancedMesh;
  private readonly n: number;
  private readonly p: Float32Array;
  private readonly v: Float32Array;
  private readonly r: Float32Array;
  private readonly w: Float32Array;
  private readonly s: Float32Array;
  private readonly life: Float32Array;
  private readonly age: Float32Array;
  private cursor = 0;
  private live = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly pos = new THREE.Vector3();
  private readonly scl = new THREE.Vector3();
  private readonly colors: THREE.Color[];
  /** Chunks that leave a smoke trail while they fly (set per burst). */
  private readonly smoky: Uint8Array;
  private trailClock = 0;
  /** Called now and then for each smoking chunk still in the air: put a puff of smoke there. */
  onTrail: ((x: number, y: number, z: number) => void) | null = null;

  constructor(private readonly ground: Ground, art: MapArt, quality: Quality) {
    this.n = quality.level === 'high' ? 260 : 100;
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.95 });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.n);
    this.mesh.castShadow = quality.shadows;
    this.mesh.frustumCulled = false;
    this.p = new Float32Array(this.n * 3);
    this.v = new Float32Array(this.n * 3);
    this.r = new Float32Array(this.n * 3);
    this.w = new Float32Array(this.n * 3);
    this.s = new Float32Array(this.n);
    this.life = new Float32Array(this.n);
    this.age = new Float32Array(this.n);
    this.smoky = new Uint8Array(this.n);
    this.colors = [art.rock, art.strata[1]!, art.ground.slope, art.strata[3]!].map((c) => new THREE.Color(c));
    for (let i = 0; i < this.n; i += 1) {
      this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
      this.mesh.setColorAt(i, this.colors[i % this.colors.length]!);
    }
  }

  /** `smokeShare` is the fraction of chunks that trail smoke (burning bits of a big blast). */
  burst(x: number, y: number, count: number, size: number, smokeShare = 0): void {
    for (let k = 0; k < count; k += 1) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.n;
      if (this.life[i]! <= 0) this.live += 1;
      const a = rand(0.25, Math.PI - 0.25);
      const sp = rand(140, 420) * Math.sqrt(size);
      this.p.set([x + rand(-8, 8), y + 4, rand(-16, 16)], i * 3);
      this.v.set([Math.cos(a) * sp, Math.sin(a) * sp, rand(-90, 140)], i * 3);
      this.r.set([rand(0, 6), rand(0, 6), rand(0, 6)], i * 3);
      this.w.set([rand(-12, 12), rand(-12, 12), rand(-12, 12)], i * 3);
      this.s[i] = rand(1.6, 4.6) * Math.min(1.8, Math.sqrt(size));
      this.life[i] = rand(2.5, 4);
      this.age[i] = 0;
      this.smoky[i] = Math.random() < smokeShare ? 1 : 0;
    }
  }

  update(dt: number): void {
    if (this.live === 0) return;
    let live = 0;
    this.trailClock += dt;
    const puff = this.onTrail !== null && this.trailClock > 0.045;
    if (puff) this.trailClock = 0;
    for (let i = 0; i < this.n; i += 1) {
      if (this.life[i]! <= 0) continue;
      const age = (this.age[i] = this.age[i]! + dt);
      const j = i * 3;
      if (age >= this.life[i]!) {
        this.life[i] = 0;
        this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
        continue;
      }
      live += 1;
      this.v[j + 1] -= 900 * dt;
      this.p[j] += this.v[j]! * dt;
      this.p[j + 1] += this.v[j + 1]! * dt;
      this.p[j + 2] += this.v[j + 2]! * dt;
      const floor = this.ground.heightAt(this.p[j]!, this.p[j + 2]!) + this.s[i]! * 0.5;
      if (this.p[j + 1]! < floor && this.p[j + 2]! < 46) {
        this.p[j + 1] = floor;
        if (this.v[j + 1]! < 0) this.v[j + 1] = -this.v[j + 1]! * 0.3;
        this.v[j] *= 0.6;
        this.v[j + 2] *= 0.6;
        this.w[j] *= 0.7;
        this.w[j + 1] *= 0.7;
        this.w[j + 2] *= 0.7;
      }
      this.r[j] += this.w[j]! * dt;
      this.r[j + 1] += this.w[j + 1]! * dt;
      this.r[j + 2] += this.w[j + 2]! * dt;
      if (puff && this.smoky[i] && age < 1.6 && Math.abs(this.v[j + 1]!) + Math.abs(this.v[j]!) > 120) {
        this.onTrail!(this.p[j]!, this.p[j + 1]!, this.p[j + 2]!);
      }
      const fade = Math.min(1, (this.life[i]! - age) / 0.6);
      this.e.set(this.r[j]!, this.r[j + 1]!, this.r[j + 2]!);
      this.q.setFromEuler(this.e);
      this.pos.set(this.p[j]!, this.p[j + 1]! - (1 - fade) * this.s[i]!, this.p[j + 2]!);
      this.scl.setScalar(this.s[i]! * fade);
      this.mesh.setMatrixAt(i, this.m.compose(this.pos, this.q, this.scl));
    }
    this.live = live;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
