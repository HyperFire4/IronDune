import * as THREE from 'three';
import { pointsMaterial } from '../entities/particles';
import { mulberry32 } from '../game/rng';
import type { MapArt } from './mapArt';

/**
 * Something always moving in the air: falling snow, blowing sand or drifting dust.
 * Particles live in a box that follows the camera, wrapping around its edges, so a few hundred
 * of them fill the screen at any zoom.
 */
export class Weather {
  readonly points: THREE.Points;
  private readonly pos: Float32Array;
  private readonly seed: Float32Array;
  private readonly kind: MapArt['weather'];
  private time = 0;

  constructor(art: MapArt, private count: number) {
    this.kind = art.weather;
    if (this.kind === 'none') count = this.count = 0;
    if (this.kind === 'motes') count = this.count = Math.round(count * 0.5);
    if (this.kind === 'sprinkles' || this.kind === 'petals') count = this.count = Math.round(count * 0.6);
    const rnd = mulberry32(99);
    this.pos = new Float32Array(count * 3);
    this.seed = new Float32Array(count);
    const col = new Float32Array(count * 3);
    const alpha = new Float32Array(count);
    const size = new Float32Array(count);
    const soft = new Float32Array(count);
    const base = new THREE.Color(this.kind === 'rain' ? '#bcd0e6' : this.kind === 'snow' || this.kind === 'motes' ? '#ffffff' : this.kind === 'ash' ? '#8f8580' : art.dust);
    const ember = new THREE.Color('#ff8a3a');
    // v2.0: candy sprinkles in every colour, rose petals in reds and pinks.
    const palette = (this.kind === 'sprinkles' ? ['#ff5fa2', '#ffd84f', '#5fd8ff', '#8cff7a', '#b48cff', '#ffffff', '#ff8a3a']
      : this.kind === 'petals' ? ['#d81e3a', '#f04a6a', '#ff8fa8', '#b8102e', '#ffe0e6'] : []).map((h) => new THREE.Color(h));
    for (let i = 0; i < count; i += 1) {
      this.pos[i * 3] = rnd();
      this.pos[i * 3 + 1] = rnd();
      this.pos[i * 3 + 2] = rnd();
      this.seed[i] = rnd();
      // Volcano: one speck in six is a glowing ember instead of ash.
      const c = palette.length ? palette[Math.floor(this.seed[i]! * 997) % palette.length]! : this.kind === 'ash' && this.seed[i]! < 0.16 ? ember : base;
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      alpha[i] = palette.length ? 0.7 + rnd() * 0.3 : this.kind === 'rain' ? 0.35 + rnd() * 0.3 : this.kind === 'snow' ? 0.6 + rnd() * 0.4 : this.kind === 'motes' ? 0.35 + rnd() * 0.35 : this.kind === 'ash' ? 0.45 + rnd() * 0.4 : 0.18 + rnd() * 0.3;
      size[i] = palette.length ? 2.2 + rnd() * 2 : this.kind === 'rain' ? 1.6 + rnd() * 1.2 : this.kind === 'snow' ? 2.5 + rnd() * 3 : this.kind === 'sand' ? 1.6 + rnd() * 2 : this.kind === 'motes' ? 1.4 + rnd() * 1.6 : 2 + rnd() * 3;
      soft[i] = this.kind === 'snow' || this.kind === 'ash' ? 0.5 : palette.length ? 0.25 : 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('pcolor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('palpha', new THREE.BufferAttribute(alpha, 1));
    geo.setAttribute('psize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('psoft', new THREE.BufferAttribute(soft, 1));
    this.points = new THREE.Points(geo, pointsMaterial(false));
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
  }

  setScale(s: number): void {
    (this.points.material as THREE.ShaderMaterial).uniforms.uScale!.value = s;
  }

  /** `cx, cy` is the middle of the view (3D), `half` its half width in world units. */
  update(dt: number, wind: number, cx: number, cy: number, half: number): void {
    this.time += dt;
    const W = half * 2.4 + 400;
    const H = half * 1.6 + 400;
    const D = 640;
    const fall = this.kind === 'sprinkles' ? 38 : this.kind === 'petals' ? 30 : this.kind === 'rain' ? 900 : this.kind === 'snow' ? 55 : this.kind === 'sand' ? 4 : this.kind === 'ash' ? 22 : this.kind === 'motes' ? -6 : 8;
    const side = this.kind === 'sprinkles' || this.kind === 'petals' ? 14 + wind * 7 : this.kind === 'rain' ? 60 + wind * 30 : this.kind === 'snow' ? 10 + wind * 6 : this.kind === 'sand' ? 70 + wind * 26 : this.kind === 'motes' ? 6 + wind * 5 : 12 + wind * 8;
    const out = this.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = out.array as Float32Array;
    for (let i = 0; i < this.count; i += 1) {
      const s = this.seed[i]!;
      const j = i * 3;
      // Positions are stored as 0..1 fractions of the box, so the box can move and resize freely.
      this.pos[j] = (this.pos[j]! + ((side * (0.7 + s * 0.6)) / W) * dt + 1) % 1;
      this.pos[j + 1] = (this.pos[j + 1]! - ((fall * (0.6 + s * 0.8)) / H) * dt + 1) % 1;
      // Embers rise instead of falling; motes and snow sway.
      const rise = this.kind === 'ash' && s < 0.16 ? (((fall + 60) * (0.6 + s * 0.8)) / H) * dt * 2 : 0;
      if (rise) this.pos[j + 1] = (this.pos[j + 1]! + rise) % 1;
      const sway = this.kind === 'petals' ? Math.sin(this.time * 1.9 + s * 40) * 16
        : this.kind === 'snow' || this.kind === 'motes' || this.kind === 'ash' || this.kind === 'sprinkles' ? Math.sin(this.time * 1.3 + s * 40) * 8 : 0;
      arr[j] = cx + (this.pos[j]! - 0.5) * W + sway;
      arr[j + 1] = cy + (this.pos[j + 1]! - 0.5) * H;
      arr[j + 2] = -600 + this.pos[j + 2]! * D; // never closer to the camera than the front edge
    }
    out.needsUpdate = true;
  }

  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
