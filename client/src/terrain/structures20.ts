import * as THREE from 'three';
import { surfaceY, type Structure } from '@irondune/shared';
import { FRONT_Z, WALK_OFFSET } from '../game/space';
import type { Quality } from '../game/quality';
import { merged, part } from '../render/geometry';
import type { Kit } from './structures15';

/**
 * v2.0 structures: Candy Land's gingerbread house and the Colosseum's marble pillars.
 * A pillar does not sink like a building. It topples over toward the middle of the arena, lands
 * with a crash, and then lies there in drums on top of the mound the server raised where it fell;
 * the drums ride down with that mound as later blasts dig it away.
 */
const up = (yDown: number) => -(yDown - WALK_OFFSET);
const flat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true });

// ------------------------------------------------------------------ gingerbread house

export function buildGingerbread(k: Kit, s: Structure, base: (x: number) => number, quality: Quality): void {
  const w = s.to - s.from + 2;
  const groundUp = Math.min(up(base(s.from)), up(base(s.to)), up(base(k.middle))) - 24;
  const roofUp = up(s.top(k.middle));
  const h = roofUp - groundUp;
  const depth = 140;
  const z = FRONT_Z - 8 - depth / 2;
  const mat = new THREE.MeshStandardMaterial({ color: '#b8743c', roughness: 0.85 });
  k.mats.push(mat);
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), mat);
  body.position.set(k.middle, groundUp + h / 2, z);
  body.castShadow = quality.shadows;
  body.receiveShadow = true;
  k.group.add(body);
  const bits: THREE.BufferGeometry[] = [];
  // A steep gingerbread roof iced with snow-white frosting, gumdrops along the ridge.
  bits.push(part(new THREE.BoxGeometry(w + 26, depth * 0.78, depth * 0.78), '#8a4f24', { y: -4, rx: Math.PI / 4, sz: 1 }));
  bits.push(part(new THREE.BoxGeometry(w + 30, 10, depth * 0.3), '#fff8f0', { y: depth * 0.5, rx: 0 }));
  const gum = ['#ff4f7e', '#5fe07a', '#ffd23f', '#8a6bff', '#4fc8ff'];
  for (let i = 0; i < 6; i += 1) bits.push(part(new THREE.SphereGeometry(8, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.6), gum[i % gum.length]!, { x: -w / 2 + (i + 0.5) * (w / 6), y: depth * 0.5 + 4, sy: 1.2 }));
  // Icing drips along the eaves at the front.
  for (let i = 0; i < 10; i += 1) bits.push(part(new THREE.SphereGeometry(6, 6, 5), '#fff8f0', { x: -w / 2 - 8 + i * ((w + 16) / 9), y: -6 - (i % 2) * 4, z: depth / 2 + 6, sy: 1.8 }));
  // Front wall details: candy-cane door posts, a door, windows with icing frames, a chimney.
  bits.push(part(new THREE.BoxGeometry(30, 52, 3), '#ff4f9a', { y: -h + 26, z: depth / 2 + 1.5 }));
  bits.push(part(new THREE.SphereGeometry(4, 6, 6), '#ffe040', { x: 9, y: -h + 26, z: depth / 2 + 4 }));
  for (const sx of [-1, 1]) {
    for (let j = 0; j < 6; j += 1) bits.push(part(new THREE.CylinderGeometry(3, 3, 9, 6), j % 2 ? '#ffffff' : '#e8283c', { x: sx * 22, y: -h + 4.5 + j * 9, z: depth / 2 + 3 }));
    bits.push(part(new THREE.BoxGeometry(24, 24, 3), '#ffe9a0', { x: sx * (w * 0.32), y: -h * 0.42, z: depth / 2 + 1.5 }));
    bits.push(part(new THREE.BoxGeometry(28, 4, 5), '#ffffff', { x: sx * (w * 0.32), y: -h * 0.42 - 14, z: depth / 2 + 2 }));
    bits.push(part(new THREE.BoxGeometry(2, 24, 4), '#ffffff', { x: sx * (w * 0.32), y: -h * 0.42, z: depth / 2 + 2.4 }));
  }
  bits.push(part(new THREE.BoxGeometry(w + 2, 5, depth + 2), '#fff8f0', { y: -h * 0.16 }));
  bits.push(part(new THREE.CylinderGeometry(12, 12, 60, 8), '#e8283c', { x: w * 0.28, y: depth * 0.36, z: -24 }));
  bits.push(part(new THREE.CylinderGeometry(14, 14, 6, 8), '#fff8f0', { x: w * 0.28, y: depth * 0.36 + 32, z: -24 }));
  const roof = new THREE.Mesh(merged(bits, true), flat());
  k.mats.push(roof.material as THREE.MeshStandardMaterial);
  roof.position.set(k.middle, roofUp, z);
  roof.castShadow = quality.shadows;
  k.group.add(roof);
  k.parts.push({ obj: body, vx: 0, vy: 0, spin: 0, delay: 0 }, { obj: roof, vx: 0, vy: 0, spin: 0, delay: 0 });
}

// ------------------------------------------------------------------ Colosseum pillar

/** A fluted column shaft: a cylinder whose sides go in and out like the grooves in marble. */
function fluted(r: number, h: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r * 1.06, h, 24, 1);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 - 0.06 * (0.5 + 0.5 * Math.cos(a * 12));
    p.setX(i, x * k);
    p.setZ(i, z * k);
  }
  return g;
}

const DRUMS = 5;

/**
 * One marble pillar. `pivot` sits at the foot of the pillar on the side it falls toward; the
 * column hangs off it, so toppling is just turning the pivot.
 */
export class PillarView {
  private readonly pivot = new THREE.Group();
  private readonly drums: THREE.Mesh[] = [];
  private readonly drumX: number[] = [];
  private readonly drumGround: number[] = [];
  private readonly stump: THREE.Mesh;
  private angle = 0;
  private spin = 0;
  private landed = false;
  private readonly height: number;
  private readonly radius: number;
  private readonly z = 0;

  constructor(
    private readonly k: Kit,
    private readonly s: Structure,
    base: (x: number) => number,
    quality: Quality,
    private readonly terrain: readonly number[],
  ) {
    const mid = k.middle;
    const groundUp = Math.min(up(base(s.from)), up(base(s.to)), up(base(mid))) - 10;
    const roofUp = up(s.top(mid));
    this.height = roofUp - groundUp;
    this.radius = (s.to - s.from) / 2 - 3;
    const dir = s.topple?.dir ?? 1;
    const marble = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.02, flatShading: false });
    k.mats.push(marble);
    const r = this.radius;
    const H = this.height;
    // Base (plinth and moulding), shaft, capital with its scroll-ish echinus and square abacus.
    const g: THREE.BufferGeometry[] = [
      part(new THREE.BoxGeometry(r * 2.6, 14, r * 2.6), '#d8ccb4', { y: 7 }),
      part(new THREE.CylinderGeometry(r * 1.2, r * 1.3, 10, 24), '#e2d6c0', { y: 19 }),
      part(fluted(r, H - 62), '#efe7d8', { y: 24 + (H - 62) / 2 }),
      part(new THREE.CylinderGeometry(r * 1.32, r * 1.02, 16, 24), '#e6dcc8', { y: H - 30 }),
      part(new THREE.TorusGeometry(r * 1.1, 4, 6, 24), '#ddd2bc', { y: H - 24, rx: Math.PI / 2 }),
      part(new THREE.BoxGeometry(r * 2.9, 14, r * 2.9), '#e8dfcc', { y: H - 8 }),
      // Weathering: a dark crack and a chipped corner.
      part(new THREE.BoxGeometry(2, H * 0.3, 2), '#8a8070', { x: r * 0.5, y: H * 0.55, z: r * 0.86, rz: 0.2 }),
      part(new THREE.BoxGeometry(r * 0.9, 8, r * 0.9), '#cfc4ae', { x: -r * 1.1, y: H - 2, z: r * 0.9, ry: 0.5 }),
      // Ivy creeping up from the foot.
      part(new THREE.IcosahedronGeometry(r * 0.5, 0), '#4f7a3a', { x: -r * 0.7, y: 30, z: r * 0.8 }),
      part(new THREE.IcosahedronGeometry(r * 0.35, 0), '#5f8a44', { x: -r * 0.9, y: 52, z: r * 0.5 }),
    ];
    const column = new THREE.Mesh(merged(g, true), marble);
    column.castShadow = quality.shadows;
    column.receiveShadow = true;
    // Put the column so its foot's far edge sits on the pivot.
    const edge = dir > 0 ? s.to + 1 : s.from - 1;
    this.pivot.position.set(edge, groundUp, this.z);
    column.position.set(mid - edge, 0, 0);
    this.pivot.add(column);
    k.group.add(this.pivot);
    k.parts.push({ obj: this.pivot, vx: 0, vy: 0, spin: 0, delay: 0 });

    // The stump left standing, shown once the column is down.
    const stumpG = merged([
      part(new THREE.BoxGeometry(r * 2.6, 14, r * 2.6), '#cfc3aa', { y: 7 }),
      part(fluted(r, 34), '#e2d8c6', { y: 31 }),
      part(new THREE.ConeGeometry(r * 0.9, 18, 6), '#e2d8c6', { y: 52, rz: 0.4 }),
    ], true);
    this.stump = new THREE.Mesh(stumpG, marble);
    this.stump.position.set(mid, groundUp, this.z);
    this.stump.visible = false;
    k.group.add(this.stump);

    // The drums it breaks into when it lands (hidden until then).
    const t = s.topple;
    if (t) {
      const len = t.to - t.from;
      for (let i = 0; i < DRUMS; i += 1) {
        const dx = t.from + ((i + 0.5) / DRUMS) * len;
        const drum = new THREE.Mesh(part(fluted(r, len / DRUMS - 3), i % 2 ? '#e8e0d0' : '#efe7d8', { rz: Math.PI / 2 }), marble);
        drum.position.set(dx, 0, this.z);
        drum.rotation.x = (i * 1.7) % 1.2;
        drum.castShadow = quality.shadows;
        drum.visible = false;
        k.group.add(drum);
        this.drums.push(drum);
        this.drumX.push(dx);
        this.drumGround.push(0);
      }
    }
  }

  /** Down already (joined late): just show it lying there. */
  lieNow(): void {
    this.pivot.visible = false;
    this.land();
  }

  private land(): void {
    this.landed = true;
    this.pivot.visible = false;
    this.stump.visible = true;
    this.drums.forEach((d, i) => {
      d.visible = true;
      this.drumGround[i] = surfaceY(this.terrain, this.drumX[i]!);
    });
    this.placeDrums();
  }

  /** Drums sit in the mound; when blasts dig the mound away they sink with it, then are gone. */
  private placeDrums(): void {
    const lying = this.radius;
    this.drums.forEach((d, i) => {
      if (!d.visible) return;
      const now = surfaceY(this.terrain, this.drumX[i]!);
      d.position.y = up(now) - lying * 0.55;
      if (now - this.drumGround[i]! > 30) d.visible = false;
    });
  }

  /** `t`: seconds since it started to fall, or below 0 while it stands. Returns true on the frame it lands. */
  update(dt: number, t: number): boolean {
    if (t < 0) return false;
    if (this.landed) {
      this.placeDrums();
      return false;
    }
    // Tips slowly at first, then faster and faster, like a real tree or tower going over.
    this.spin += (2.6 * Math.sin(this.angle + 0.08)) * dt * 3.2;
    this.angle = Math.min(Math.PI / 2, this.angle + this.spin * dt);
    const dir = this.s.topple?.dir ?? 1;
    this.pivot.rotation.z = -dir * this.angle;
    if (this.angle >= Math.PI / 2 - 0.02) {
      this.land();
      return true;
    }
    return false;
  }
}
