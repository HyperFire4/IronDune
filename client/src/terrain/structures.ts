import * as THREE from 'three';
import { isStanding, layoutFor, surfaceY, type MapId, type Structure } from '@irondune/shared';
import { mulberry32 } from '../game/rng';
import { FRONT_Z, PLAY_HALF_DEPTH, WALK_OFFSET } from '../game/space';
import type { Quality } from '../game/quality';
import { merged, part } from '../render/geometry';
import { canvasTexture } from '../render/textures';
import { buildBuilding, buildHut, buildIce, buildWalkway } from './structures15';
import { PillarView, buildGingerbread } from './structures20';

/** Three.js height (up) of a ground line given in the server's units (y down). */
const up = (yDown: number) => -(yDown - WALK_OFFSET);

/**
 * A building or bridge from the map layout. It stands until the server says it is wrecked, looks
 * more battered as it loses hit points, then plays its collapse: a tower sinks into a cloud of
 * dust, a bridge breaks in the middle and its pieces fall away.
 */
export interface FallingPart { obj: THREE.Object3D; vx: number; vy: number; spin: number; delay: number }

/**
 * A post or pier at the end of a bridge. It stays on the bank while the bridge stands, sinks with
 * the bank if a blast digs it away, and goes down with the bridge when the bridge falls (v1.5:
 * before, the supports were left floating in mid-air).
 */
interface Support { obj: THREE.Object3D; x: number; y0: number; groundUp: number }

class StructureView {
  readonly group = new THREE.Group();
  private readonly parts: FallingPart[] = [];
  private readonly mats: THREE.MeshStandardMaterial[] = [];
  private readonly supports: Support[] = [];
  /** v1.5 ice: crack overlays that show more as the slab takes damage. */
  private readonly cracks: THREE.MeshBasicMaterial[] = [];
  private fallT = -1;
  private shown = 1;
  private hp: number;
  private smokeClock = 0;
  down = false;
  /** v2.0 Colosseum: pillars topple over instead of sinking. */
  private pillar: PillarView | null = null;
  private fx: StructureEffects | null = null;

  constructor(
    readonly s: Structure,
    quality: Quality,
    base: (x: number) => number,
    private readonly rnd: () => number,
    private readonly terrain: readonly number[],
  ) {
    this.hp = s.hp;
    if (s.kind === 'tower') this.buildTower(base, quality);
    else if (s.kind === 'bridge') this.buildBridge(quality);
    else if (s.kind === 'ship') this.buildShip(quality);
    else if (s.kind === 'tomb' || s.kind === 'crypt' || s.kind === 'shrine') this.buildStone(base, quality);
    else if (s.kind === 'ice') buildIce(this.kit(), s, quality, rnd);
    else if (s.kind === 'building') buildBuilding(this.kit(), s, base, quality, rnd);
    else if (s.kind === 'walkway') buildWalkway(this.kit(), s, quality);
    else if (s.kind === 'hut') buildHut(this.kit(), s, base, quality);
    else if (s.kind === 'gingerbread') buildGingerbread(this.kit(), s, base, quality);
    else if (s.kind === 'pillar') this.pillar = new PillarView(this.kit(), s, base, quality, terrain);
    else this.buildRope(quality);
  }

  /** What the v1.5 builders (structures15.ts) add their pieces to. */
  private kit() {
    return { group: this.group, parts: this.parts, mats: this.mats, cracks: this.cracks, middle: this.middle };
  }

  /** Remembers a bridge support, so it can follow the bank down and fall with the bridge. */
  private support(obj: THREE.Object3D, x: number): void {
    const c = Math.round(Math.min(this.terrain.length - 1, Math.max(0, x)));
    this.supports.push({ obj, x: c, y0: obj.position.y, groundUp: up(surfaceY(this.terrain, c)) });
  }

  /** Buildings, tombs and huts sink into their dust; bridges, ships, ice and walkways break and fall. */
  private get sinks(): boolean {
    return isStanding(this.s.kind);
  }

  // ---------------------------------------------------------------- Phase 11 pieces

  /** Graveyard tombstones and crypt, and the jungle temple's shrine: carved stone blocks. */
  private buildStone(base: (x: number) => number, quality: Quality): void {
    const s = this.s;
    const w = s.to - s.from + 2;
    const groundUp = Math.min(up(base(s.from)), up(base(s.to)), up(base(this.middle))) - 20;
    const roofUp = up(s.top(this.middle));
    const h = roofUp - groundUp;
    const kind = s.kind;
    const depth = kind === 'tomb' ? 26 : 110;
    const stone = kind === 'shrine' ? '#8f8a6a' : kind === 'crypt' ? '#6c6a72' : '#8a8a90';
    const mat = new THREE.MeshStandardMaterial({ color: stone, roughness: 0.95, flatShading: true });
    mat.userData.base = new THREE.Color(stone);
    this.mats.push(mat);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), mat);
    const z = kind === 'tomb' ? FRONT_Z - 30 : FRONT_Z - 6 - depth / 2;
    body.position.set(this.middle, groundUp + h / 2, z);
    body.castShadow = quality.shadows;
    body.receiveShadow = true;
    this.group.add(body);
    const bits: THREE.BufferGeometry[] = [];
    if (kind === 'tomb') {
      // A rounded headstone top, a cross on the tall ones, moss and a carved plaque.
      bits.push(part(new THREE.CylinderGeometry(w / 2, w / 2, depth, 12, 1, false, 0, Math.PI), stone, { rx: Math.PI / 2, rz: 0, y: 0 }));
      if (h > 50) {
        bits.push(part(new THREE.BoxGeometry(5, 26, 5), '#76767c', { y: w / 2 + 10 }));
        bits.push(part(new THREE.BoxGeometry(16, 5, 5), '#76767c', { y: w / 2 + 14 }));
      }
      bits.push(part(new THREE.BoxGeometry(w * 0.6, h * 0.35, 1), '#5d5d63', { y: -h * 0.3, z: depth / 2 + 0.6 }));
      bits.push(part(new THREE.BoxGeometry(w + 2, 4, depth + 2), '#556b45', { y: -h + 2 }));
    } else if (kind === 'crypt') {
      // A pointed roof, a heavy door with a faint green glow and two little spires.
      const roof = new THREE.ConeGeometry(w * 0.62, 70, 4, 1);
      roof.rotateY(Math.PI / 4);
      bits.push(part(roof, '#3d3a44', { y: 35, sz: depth / (w * 0.88) }));
      for (const sx of [-1, 1]) {
        bits.push(part(new THREE.BoxGeometry(12, 50, 12), '#5a5862', { x: sx * (w / 2 - 6), y: 25 }));
        bits.push(part(new THREE.ConeGeometry(8, 22, 4), '#3d3a44', { x: sx * (w / 2 - 6), y: 61 }));
      }
      bits.push(part(new THREE.BoxGeometry(34, 56, 2), '#2a2730', { y: -h + 28, z: depth / 2 + 1 }));
      bits.push(part(new THREE.BoxGeometry(26, 46, 1), '#5fbf7a', { y: -h + 26, z: depth / 2 + 2.2 }));
      bits.push(part(new THREE.BoxGeometry(4, 30, 4), '#76767c', { y: 86 }));
      bits.push(part(new THREE.BoxGeometry(18, 4, 4), '#76767c', { y: 92 }));
    } else {
      // Temple shrine: stepped roof, carved band and a golden idol on top.
      bits.push(part(new THREE.BoxGeometry(w + 12, 10, depth + 12), '#7a7558', { y: 5 }));
      bits.push(part(new THREE.BoxGeometry(w - 10, 12, depth - 10), '#6f6a50', { y: 16 }));
      bits.push(part(new THREE.BoxGeometry(w - 34, 12, depth - 34), '#665f47', { y: 28 }));
      bits.push(part(new THREE.SphereGeometry(8, 8, 6), '#e8c040', { y: 42 }));
      bits.push(part(new THREE.BoxGeometry(w + 2, 6, depth + 2), '#4f7a3a', { y: -h * 0.45 }));
      bits.push(part(new THREE.BoxGeometry(22, 34, 2), '#2b2a20', { y: -h + 17, z: depth / 2 + 1 }));
    }
    const top = new THREE.Mesh(merged(bits, true), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true }));
    this.mats.push(top.material as THREE.MeshStandardMaterial);
    top.position.set(this.middle, roofUp, z);
    top.castShadow = quality.shadows;
    this.group.add(top);
    this.parts.push({ obj: body, vx: 0, vy: 0, spin: 0, delay: 0 }, { obj: top, vx: 0, vy: 0, spin: 0, delay: 0 });
  }

  /** Pirate Cove's ship, moored across the bay: a wooden hull with masts and sails that splits and sinks. */
  private buildShip(quality: Quality): void {
    const s = this.s;
    const half = (s.to - s.from + 2) / 2;
    const z0 = FRONT_Z - 8;
    const z1 = -PLAY_HALF_DEPTH - 40;
    const zMid = (z0 + z1) / 2;
    const beam = z0 - z1;
    const wood = '#6b4529';
    const dark = '#3e2716';
    const deckY = up(s.top(this.middle));
    for (const dirX of [1, -1]) {
      const g: THREE.BufferGeometry[] = [];
      const len = half;
      // Deck planks, hull sides that curve down into the water, a gunwale with cannon ports.
      g.push(part(new THREE.BoxGeometry(len, 8, beam), '#9a6e45', { x: (dirX * len) / 2, y: -4 }));
      g.push(part(new THREE.BoxGeometry(len, 90, beam * 0.9), wood, { x: (dirX * len) / 2, y: -53 }));
      g.push(part(new THREE.BoxGeometry(len, 10, beam + 6), dark, { x: (dirX * len) / 2, y: -96 }));
      for (const zz of [beam / 2, -beam / 2]) {
        g.push(part(new THREE.BoxGeometry(len, 14, 4), dark, { x: (dirX * len) / 2, y: 7, z: zz }));
        for (let k = 1; k < 5; k += 1) g.push(part(new THREE.BoxGeometry(10, 9, 2), '#1c120a', { x: dirX * (k / 5) * len, y: -24, z: zz * 0.9 + Math.sign(zz) * 1.2 }));
      }
      // A raised castle at each end (stern left, bow right), clear of where tanks drive.
      g.push(part(new THREE.BoxGeometry(70, 46, beam * 0.9), wood, { x: dirX * (len - 20), y: -30 + 46, z: -beam * 0.35, sz: 0.3 }));
      const mesh = new THREE.Mesh(merged(g, true), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }));
      this.mats.push(mesh.material as THREE.MeshStandardMaterial);
      // The hull sits level at deck height (gangplanks at the ends are part of the deck line).
      const hingeX = dirX > 0 ? s.from - 1 : s.to + 1;
      mesh.position.set(hingeX, deckY, zMid);
      mesh.castShadow = quality.shadows;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.parts.push({ obj: mesh, vx: 0, vy: 0, spin: -dirX * 0.9, delay: dirX > 0 ? 0 : 0.1 });
    }
    // Gangplanks from each beach up to the deck.
    for (const [x0, x1] of [[s.from - 4, s.from + 92], [s.to - 92, s.to + 4]] as const) {
      const ya = up(s.top(Math.max(s.from, x0)));
      const yb = up(s.top(Math.min(s.to, x1)));
      const len = Math.hypot(x1 - x0, yb - ya);
      const plank = new THREE.Mesh(new THREE.BoxGeometry(len, 5, 60), new THREE.MeshStandardMaterial({ color: '#9a6e45', roughness: 0.9 }));
      (plank.material as THREE.MeshStandardMaterial).userData.base = new THREE.Color('#9a6e45');
      this.mats.push(plank.material as THREE.MeshStandardMaterial);
      plank.position.set((x0 + x1) / 2, (ya + yb) / 2 - 2, FRONT_Z - 40);
      plank.rotation.z = Math.atan2(yb - ya, x1 - x0);
      this.group.add(plank);
      this.parts.push({ obj: plank, vx: 0, vy: 0, spin: 0.5, delay: 0 });
    }
    // Two masts with square sails and a black flag, set behind the deck so they never hide tanks.
    for (const [mx, h] of [[this.middle - half * 0.45, 380], [this.middle + half * 0.3, 320]] as const) {
      const g: THREE.BufferGeometry[] = [
        part(new THREE.CylinderGeometry(4, 6, h, 8), dark, { y: h / 2 }),
        part(new THREE.BoxGeometry(150, 5, 5), dark, { y: h * 0.62 }),
        part(new THREE.BoxGeometry(120, 5, 5), dark, { y: h * 0.9 }),
        part(new THREE.BoxGeometry(140, h * 0.26, 2), '#e9dfc4', { y: h * 0.48, z: 6, sx: 1 }),
        part(new THREE.BoxGeometry(110, h * 0.2, 2), '#e3d6b6', { y: h * 0.79, z: 6 }),
        part(new THREE.BoxGeometry(40, 24, 1), '#141414', { x: 20, y: h + 4 }),
        part(new THREE.SphereGeometry(5, 6, 4), '#f1e4c2', { x: 18, y: h + 6, z: 1 }),
      ];
      const mast = new THREE.Mesh(merged(g, true), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }));
      this.mats.push(mast.material as THREE.MeshStandardMaterial);
      mast.position.set(mx, deckY, z1 + 20);
      mast.castShadow = quality.shadows;
      this.group.add(mast);
      this.parts.push({ obj: mast, vx: (mx - this.middle) * 0.2, vy: 30, spin: (mx < this.middle ? 1 : -1) * 0.8, delay: 0.2 });
    }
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
      this.support(pier, x);
    }
  }

  private buildRope(quality: Quality): void {
    const s = this.s;
    const z0 = FRONT_Z - 12;
    const z1 = -PLAY_HALF_DEPTH - 18;
    const planks = Math.round((s.to - s.from) / 9);
    const wood = new THREE.MeshStandardMaterial({ color: '#8b6440', roughness: 0.9 });
    wood.userData.base = new THREE.Color('#8b6440');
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
    rope.userData.base = new THREE.Color('#c7a46a');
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
        this.support(post, x);
      }
    }
  }

  // ---------------------------------------------------------------- state

  setHp(hp: number, effects: StructureEffects, dt: number): void {
    this.fx = effects;
    if (this.down) return;
    const hit = hp < this.hp;
    if (hit) {
      this.shake = 0.35;
      if (this.s.kind === 'ice') effects.crack?.(this.middle, this.s.top(this.middle));
    }
    this.hp = hp;
    // Ice cracks show more and more as the slab takes damage.
    for (const c of this.cracks) c.opacity = Math.min(1, (1 - this.health) * 1.4);
    if (this.s.kind === 'ice') return;
    // Scorched and darker the more it has taken.
    const k = 0.55 + 0.45 * this.health;
    for (const m of this.mats) {
      // Remember each material's own colour the first time, then darken from it (never from white).
      const base = (m.userData.base as THREE.Color | undefined) ?? (m.userData.base = m.color.clone());
      m.color.copy(base).multiplyScalar(k);
    }
    if (this.health < 0.75 && (this.s.kind === 'tower' || this.s.kind === 'crypt' || this.s.kind === 'shrine' || this.s.kind === 'building' || this.s.kind === 'gingerbread' || this.s.kind === 'pillar')) {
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

  /** Already down when we arrived (late join): just hide it, supports and all. */
  hideNow(): void {
    this.down = true;
    if (this.pillar) {
      this.pillar.lieNow();
      this.fallT = 99;
      return;
    }
    for (const p of this.parts) p.obj.visible = false;
    for (const sp of this.supports) sp.obj.visible = false;
    this.fallT = 99;
  }

  /** Supports ride down with the bank under them; once the bridge is down they topple and drop. */
  private updateSupports(dt: number): void {
    for (const sp of this.supports) {
      if (!sp.obj.visible) continue;
      if (this.down) {
        if (this.fallT < 0.15) continue;
        const v = (sp.obj.userData.vy as number | undefined) ?? 0;
        sp.obj.userData.vy = v - 900 * dt;
        sp.obj.position.y += sp.obj.userData.vy * dt;
        sp.obj.rotation.z += (sp.x < this.middle ? 1 : -1) * 1.2 * dt;
        if (sp.obj.position.y < sp.y0 - 2600) sp.obj.visible = false;
        continue;
      }
      const g = up(surfaceY(this.terrain, sp.x));
      sp.obj.position.y = sp.y0 + Math.min(0, g - sp.groundUp);
    }
  }

  update(dt: number): void {
    this.updateSupports(dt);
    if (this.shake > 0 && !this.down) {
      this.shake = Math.max(0, this.shake - dt);
      this.group.position.x = Math.sin(this.shake * 80) * this.shake * 6;
    }
    if (this.pillar) {
      if (this.fallT >= 0) this.fallT += dt;
      if (this.pillar.update(dt, this.fallT) && this.s.topple) {
        const t = this.s.topple;
        this.fx?.impact?.(t.from, t.to, surfaceY(this.terrain, (t.from + t.to) / 2));
      }
      return;
    }
    if (this.fallT < 0 || this.fallT > 6) return;
    this.fallT += dt;
    if (this.sinks) {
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
      if (this.s.kind === 'bridge' || this.s.kind === 'ship' || this.s.kind === 'walkway') p.obj.rotation.z += p.spin * dt * Math.min(1, this.fallT * 2);
      if (this.s.kind === 'ice') {
        // Broken ice tips up and slides under the water.
        p.obj.rotation.z += p.spin * dt * Math.max(0, 1 - this.fallT);
        p.vy -= 160 * dt;
        p.obj.position.x += p.vx * dt;
        p.obj.position.y += p.vy * dt;
        if (this.fallT > 3.5) p.obj.visible = false;
        continue;
      }
      p.vy -= 900 * dt;
      p.obj.position.x += p.vx * dt;
      p.obj.position.y += p.vy * dt;
      if (this.s.kind === 'rope') p.obj.rotation.z += p.spin * dt;
      if (p.obj.position.y < -2400) p.obj.visible = false;
    }
  }
}

/** What a structure can ask the battle view for: smoke from a damaged building, a crack sound on ice. */
export interface StructureEffects {
  smoke: (x: number, y: number, heavy: boolean) => void;
  crack?: (x: number, y: number) => void;
  /** v2.0: a toppling pillar hit the ground, lying from `from` to `to` (y down: the ground there). */
  impact?: (from: number, to: number, y: number) => void;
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

  constructor(mapId: MapId, quality: Quality, wrecked: readonly number[], terrain: readonly number[]) {
    const layout = layoutFor(mapId);
    const rnd = mulberry32(77);
    this.views = layout.structures.map((s) => new StructureView(s, quality, layout.base, rnd, terrain));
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
  sync(hp: readonly number[], wrecked: readonly number[], dt: number, effects: StructureEffects): Structure[] {
    const fell: Structure[] = [];
    for (const v of this.views) {
      if (wrecked.includes(v.s.id) && !v.down) {
        v.collapse();
        fell.push(v.s);
      }
      v.setHp(hp[v.s.id] ?? v.s.hp, effects, dt);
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
