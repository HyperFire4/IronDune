import * as THREE from 'three';
import { layoutFor, type MapId, type Structure } from '@irondune/shared';
import { mulberry32 } from '../game/rng';
import { FRONT_Z, PLAY_HALF_DEPTH, WALK_OFFSET } from '../game/space';
import type { Quality } from '../game/quality';
import { merged, part } from '../render/geometry';
import { canvasTexture } from '../render/textures';

/** Three.js height (up) of a ground line given in the server's units (y down). */
const up = (yDown: number) => -(yDown - WALK_OFFSET);

/**
 * A building or bridge from the map layout. It stands until the server says it is wrecked, looks
 * more battered as it loses hit points, then plays its collapse: a tower sinks into a cloud of
 * dust, a bridge breaks in the middle and its pieces fall away.
 */
class StructureView {
  readonly group = new THREE.Group();
  private readonly parts: { obj: THREE.Object3D; vx: number; vy: number; spin: number; delay: number }[] = [];
  private readonly mats: THREE.MeshStandardMaterial[] = [];
  private fallT = -1;
  private shown = 1;
  private hp: number;
  private smokeClock = 0;
  down = false;

  constructor(readonly s: Structure, quality: Quality, base: (x: number) => number, private readonly rnd: () => number) {
    this.hp = s.hp;
    if (s.kind === 'tower') this.buildTower(base, quality);
    else if (s.kind === 'bridge') this.buildBridge(quality);
    else this.buildRope(quality);
  }

  get middle(): number {
    return (this.s.from + this.s.to) / 2;
  }

  /** Hit points shown, 0..1. */
  get health(): number {
    return this.hp / this.s.hp;
  }

  // ---------------------------------------------------------------- towers

  private buildTower(base: (x: number) => number, quality: Quality): void {
    const s = this.s;
    const w = s.to - s.from + 2;
    const groundUp = Math.min(up(base(s.from)), up(base(s.to)), up(base(this.middle))) - 30;
    const roofUp = up(s.top(this.middle));
    const h = roofUp - groundUp;
    const depth = 120;
    const floors = Math.max(3, Math.round(h / 34));
    const tex = facadeTexture(Math.round(w / 30), floors, this.rnd);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    const facade = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0.05 });
    const side = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, color: '#b9aea4' });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#4a423d', roughness: 1 });
    this.mats.push(facade, side, roofMat);
    // Box faces: +x, -x, +y (roof), -y, +z (front), -z.
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), [side, side, roofMat, roofMat, facade, facade]);
    body.position.set(this.middle, groundUp + h / 2, FRONT_Z - 6 - depth / 2);
    body.castShadow = quality.shadows;
    body.receiveShadow = true;
    this.group.add(body);
    // A broken parapet, a water tank and an antenna on the roof, so the skyline reads as ruined towers.
    const bits: THREE.BufferGeometry[] = [
      part(new THREE.BoxGeometry(w + 6, 8, depth + 6), '#5c534c', { y: 4 }),
      part(new THREE.CylinderGeometry(13, 13, 26, 10), '#6f4b36', { x: -w * 0.22, y: 34, z: -18 }),
      part(new THREE.ConeGeometry(15, 10, 10), '#5a3a28', { x: -w * 0.22, y: 52, z: -18 }),
      part(new THREE.CylinderGeometry(1.2, 1.2, 60, 5), '#2c2a28', { x: w * 0.28, y: 38, z: -30 }),
      part(new THREE.BoxGeometry(18, 10, 16), '#3d3833', { x: w * 0.2, y: 13, z: 20, rz: 0.2 }),
    ];
    for (const leg of [-1, 1]) bits.push(part(new THREE.BoxGeometry(2, 22, 2), '#3b302a', { x: -w * 0.22 + leg * 9, y: 14, z: -18 }));
    const roofBits = new THREE.Mesh(merged(bits, true), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }));
    this.mats.push(roofBits.material as THREE.MeshStandardMaterial);
    roofBits.position.set(this.middle, roofUp, FRONT_Z - 6 - depth / 2);
    roofBits.castShadow = quality.shadows;
    this.group.add(roofBits);
    this.parts.push({ obj: body, vx: 0, vy: 0, spin: 0, delay: 0 }, { obj: roofBits, vx: 0, vy: 0, spin: 0, delay: 0 });
  }

  // ---------------------------------------------------------------- bridges

  private buildBridge(quality: Quality): void {
    const s = this.s;
    const rust = '#8a3d27';
    const dark = '#3e2c24';
    const half = (s.to - s.from + 2) / 2;
    const z0 = FRONT_Z - 8;
    const z1 = -PLAY_HALF_DEPTH - 30;
    const zMid = (z0 + z1) / 2;
    const deckDepth = z0 - z1;
    // Two halves, each hinged at its bank, so it can break in the middle.
    for (const dirX of [1, -1]) {
      // dirX 1: the left half, hinged on the left bank, reaching right to the middle. -1: the right half.
      const g: THREE.BufferGeometry[] = [];
      const len = half;
      g.push(part(new THREE.BoxGeometry(len, 12, deckDepth), '#4b4440', { x: (dirX * len) / 2, y: -6, z: 0 }));
      for (const zz of [deckDepth / 2 - 2, -deckDepth / 2 + 2]) {
        g.push(part(new THREE.BoxGeometry(len, 4, 4), rust, { x: (dirX * len) / 2, y: 52, z: zz }));
        g.push(part(new THREE.BoxGeometry(len, 5, 4), rust, { x: (dirX * len) / 2, y: 2, z: zz }));
        for (let k = 0; k <= 6; k += 1) {
          const xx = dirX * (k / 6) * len;
          g.push(part(new THREE.BoxGeometry(3, 50, 3), rust, { x: xx, y: 27, z: zz }));
          if (k < 6) {
            const nx = dirX * ((k + 1) / 6) * len;
            const diag = Math.hypot(nx - xx, 50);
            g.push(part(new THREE.BoxGeometry(diag, 2.4, 2.4), dark, { x: (xx + nx) / 2, y: 27, z: zz, rz: Math.atan2(50, nx - xx) * (k % 2 ? 1 : -1) }));
          }
        }
      }
      const mesh = new THREE.Mesh(merged(g, true), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.35, flatShading: true }));
      this.mats.push(mesh.material as THREE.MeshStandardMaterial);
      const hingeX = dirX > 0 ? s.from - 1 : s.to + 1;
      mesh.position.set(hingeX, up(s.top(Math.min(s.to, Math.max(s.from, hingeX)))), zMid);
      const tilt = Math.atan2(up(s.top(this.middle)) - mesh.position.y, Math.abs(this.middle - hingeX));
      mesh.rotation.z = dirX * tilt;
      mesh.castShadow = quality.shadows;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.parts.push({ obj: mesh, vx: 0, vy: 0, spin: -dirX * 1.6, delay: dirX > 0 ? 0 : 0.08 });
    }
    // Concrete piers on each bank stay when the deck goes.
    for (const x of [s.from - 6, s.to + 6]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(22, 420, deckDepth + 10), new THREE.MeshStandardMaterial({ color: '#7d746b', roughness: 1 }));
      this.mats.push(pier.material as THREE.MeshStandardMaterial);
      pier.position.set(x, up(s.top(x)) - 210 - 8, zMid);
      pier.receiveShadow = true;
      this.group.add(pier);
    }
  }

  private buildRope(quality: Quality): void {
    const s = this.s;
    const z0 = FRONT_Z - 12;
    const z1 = -PLAY_HALF_DEPTH - 18;
    const planks = Math.round((s.to - s.from) / 9);
    const wood = new THREE.MeshStandardMaterial({ color: '#8b6440', roughness: 0.9 });
    this.mats.push(wood);
    const geo = new THREE.BoxGeometry(7, 4, z0 - z1);
    for (let i = 0; i <= planks; i += 1) {
      const x = s.from + ((s.to - s.from) * i) / planks;
      const p = new THREE.Mesh(geo, wood);
      const slope = (s.top(x + 2) - s.top(x - 2)) / 4;
      p.position.set(x, up(s.top(x)) - 2, (z0 + z1) / 2);
      p.rotation.z = -Math.atan(slope) + (this.rnd() - 0.5) * 0.08;
      p.castShadow = quality.shadows;
      this.group.add(p);
      this.parts.push({ obj: p, vx: (this.rnd() - 0.5) * 40, vy: 0, spin: (this.rnd() - 0.5) * 6, delay: Math.abs(x - this.middle) / 260 + this.rnd() * 0.1 });
    }
    // Hand ropes and the posts at each end.
    const rope = new THREE.MeshStandardMaterial({ color: '#c7a46a', roughness: 1 });
    this.mats.push(rope);
    for (const z of [z0, z1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i += 1) {
        const x = s.from - 6 + ((s.to - s.from + 12) * i) / 24;
        pts.push(new THREE.Vector3(x, up(s.top(Math.min(s.to, Math.max(s.from, x)))) + 26 - Math.sin((Math.PI * i) / 24) * 6, z));
      }
      const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 1.2, 4), rope);
      this.group.add(line);
      this.parts.push({ obj: line, vx: 0, vy: 0, spin: 0, delay: 0.05 });
      for (const x of [s.from - 6, s.to + 6]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 44, 6), wood);
        post.position.set(x, up(s.top(Math.min(s.to, Math.max(s.from, x)))) + 12, z);
        post.castShadow = quality.shadows;
        this.group.add(post);
      }
    }
  }

  // ---------------------------------------------------------------- state

  setHp(hp: number, effects: { smoke: (x: number, y: number, heavy: boolean) => void }, dt: number): void {
    if (this.down) return;
    if (hp < this.hp) this.shake = 0.35;
    this.hp = hp;
    // Scorched and darker the more it has taken.
    const k = 0.55 + 0.45 * this.health;
    for (const m of this.mats) m.color.setScalar(1).multiplyScalar(k);
    if (this.health < 0.75 && this.s.kind === 'tower') {
      this.smokeClock -= dt;
      if (this.smokeClock <= 0) {
        this.smokeClock = this.health < 0.4 ? 0.18 : 0.4;
        const top = up(this.s.top(this.middle));
        effects.smoke(this.s.from + this.rnd() * (this.s.to - this.s.from), top + 6, this.health < 0.4);
      }
    }
  }

  private shake = 0;

  collapse(): void {
    if (this.down) return;
    this.down = true;
    this.fallT = 0;
  }

  /** Already down when we arrived (late join): just hide it. */
  hideNow(): void {
    this.down = true;
    for (const p of this.parts) p.obj.visible = false;
    this.fallT = 99;
  }

  update(dt: number): void {
    if (this.shake > 0 && !this.down) {
      this.shake = Math.max(0, this.shake - dt);
      this.group.position.x = Math.sin(this.shake * 80) * this.shake * 6;
    }
    if (this.fallT < 0 || this.fallT > 6) return;
    this.fallT += dt;
    if (this.s.kind === 'tower') {
      // Sinks straight down, shuddering, into its own dust.
      const t = Math.min(1, this.fallT / 1.6);
      this.shown = 1 - t * t;
      for (const p of this.parts) {
        p.obj.scale.y = Math.max(0.001, this.shown);
        p.obj.position.x += Math.sin(this.fallT * 60) * 0.6;
        if (this.shown < 0.02) p.obj.visible = false;
      }
      const body = this.parts[0]!.obj;
      const roof = this.parts[1]!.obj;
      const geo = (body as THREE.Mesh).geometry as THREE.BoxGeometry;
      const h = geo.parameters.height;
      const bottom = body.userData.bottom ?? (body.userData.bottom = body.position.y - h / 2);
      body.position.y = bottom + (h * this.shown) / 2;
      roof.position.y = bottom + h * this.shown;
      roof.scale.y = 1;
      return;
    }
    for (const p of this.parts) {
      if (this.fallT < p.delay) continue;
      if (this.s.kind === 'bridge') p.obj.rotation.z += p.spin * dt * Math.min(1, this.fallT * 2);
      p.vy -= 900 * dt;
      p.obj.position.x += p.vx * dt;
      p.obj.position.y += p.vy * dt;
      if (this.s.kind === 'rope') p.obj.rotation.z += p.spin * dt;
      if (p.obj.position.y < -2400) p.obj.visible = false;
    }
  }
}

/** Windows on a concrete face: dark, a few lit, some smashed; streaks of grime and rust. */
function facadeTexture(cols: number, floors: number, rnd: () => number): THREE.CanvasTexture {
  const W = 256;
  const H = 512;
  return canvasTexture(W, H, (c) => {
    c.fillStyle = '#a39686';
    c.fillRect(0, 0, W, H);
    for (let i = 0; i < 900; i += 1) {
      c.fillStyle = `rgba(${rnd() < 0.5 ? '60,50,44' : '190,180,165'},${0.05 + rnd() * 0.08})`;
      c.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 8, 2 + rnd() * 8);
    }
    const cw = W / Math.max(2, cols);
    const fh = H / floors;
    for (let f = 0; f < floors; f += 1) {
      c.fillStyle = 'rgba(70,60,52,0.5)';
      c.fillRect(0, f * fh + fh - 4, W, 4);
      for (let k = 0; k < cols; k += 1) {
        const x = k * cw + cw * 0.18;
        const y = f * fh + fh * 0.22;
        const r = rnd();
        c.fillStyle = r < 0.08 ? '#f3c46e' : r < 0.25 ? '#1b1d22' : '#2c333b';
        c.fillRect(x, y, cw * 0.64, fh * 0.55);
        if (r > 0.85) {
          // Smashed: a jagged hole.
          c.fillStyle = '#0d0d0f';
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x + cw * 0.64, y + fh * 0.1);
          c.lineTo(x + cw * 0.3, y + fh * 0.55);
          c.fill();
        }
      }
    }
    for (let i = 0; i < 14; i += 1) {
      const x = rnd() * W;
      const g = c.createLinearGradient(x, 0, x, H);
      g.addColorStop(0, 'rgba(110,60,30,0.35)');
      g.addColorStop(1, 'rgba(110,60,30,0)');
      c.fillStyle = g;
      c.fillRect(x, rnd() * H * 0.5, 3 + rnd() * 6, H * 0.5);
    }
  });
}

/** Every building and bridge on the map, kept in step with the snapshots. */
export class Structures {
  readonly group = new THREE.Group();
  private readonly views: StructureView[];

  constructor(mapId: MapId, quality: Quality, wrecked: readonly number[]) {
    const layout = layoutFor(mapId);
    const rnd = mulberry32(77);
    this.views = layout.structures.map((s) => new StructureView(s, quality, layout.base, rnd));
    for (const v of this.views) {
      this.group.add(v.group);
      if (wrecked.includes(v.s.id)) v.hideNow();
    }
  }

  get count(): number {
    return this.views.length;
  }

  /**
   * `hp` from the snapshot, `wrecked` from the terrain sync. Returns structures that just came down,
   * so the battle view can throw up dust and play the crash.
   */
  sync(hp: readonly number[], wrecked: readonly number[], dt: number, smoke: (x: number, y: number, heavy: boolean) => void): Structure[] {
    const fell: Structure[] = [];
    for (const v of this.views) {
      if (wrecked.includes(v.s.id) && !v.down) {
        v.collapse();
        fell.push(v.s);
      }
      v.setHp(hp[v.s.id] ?? v.s.hp, { smoke }, dt);
      v.update(dt);
    }
    return fell;
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          (mat as THREE.MeshStandardMaterial).map?.dispose();
          mat.dispose();
        }
      }
    });
  }
}
