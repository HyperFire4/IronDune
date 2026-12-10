import * as THREE from 'three';
import { DROPS, surfaceY, type CrateState } from '@irondune/shared';
import type { Project3 } from './Labels';

interface View {
  root: THREE.Group;
  box: THREE.Group;
  chute: THREE.Group;
  beacon: THREE.MeshBasicMaterial;
  tag: HTMLDivElement;
  /** Seconds of fall left, counted here so it floats down smoothly between snapshots. */
  fall: number;
  landed: boolean;
  phase: number;
}

/** The stencilled side of a crate: olive boards, a yellow band and a big white cross. */
function crateFace(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#5d6a34';
  g.fillRect(0, 0, 128, 128);
  // Boards.
  g.strokeStyle = 'rgba(20,24,12,0.55)';
  g.lineWidth = 3;
  for (let y = 32; y < 128; y += 32) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(128, y);
    g.stroke();
  }
  // Frame.
  g.strokeStyle = '#2c3318';
  g.lineWidth = 12;
  g.strokeRect(6, 6, 116, 116);
  // Hazard-yellow band behind the cross.
  g.fillStyle = '#f2b632';
  g.fillRect(12, 50, 104, 28);
  g.fillStyle = '#1d2110';
  for (let x = 6; x < 128; x += 22) {
    g.beginPath();
    g.moveTo(x, 78);
    g.lineTo(x + 11, 50);
    g.lineTo(x + 19, 50);
    g.lineTo(x + 8, 78);
    g.fill();
  }
  // White supply cross.
  g.fillStyle = '#f4efe0';
  g.fillRect(52, 22, 24, 84);
  g.fillRect(22, 52, 84, 24);
  g.strokeStyle = '#1d2110';
  g.lineWidth = 3;
  g.strokeRect(52, 22, 24, 84);
  g.strokeRect(22, 52, 84, 24);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * v1.9 supply crates: an olive crate with a white cross that floats down under an orange and
 * white parachute, a blinking beacon on top, and a "SUPPLY" tag above it so it is easy to spot
 * on a phone. What is inside is a surprise until it opens.
 */
export class Crates {
  readonly group = new THREE.Group();
  private readonly tagRoot: HTMLDivElement;
  private readonly views = new Map<number, View>();
  private readonly faceTex = crateFace();
  private readonly face: THREE.MeshStandardMaterial;
  private readonly side: THREE.MeshStandardMaterial;
  private readonly strap = new THREE.MeshStandardMaterial({ color: 0x2c3318, roughness: 0.8 });
  private readonly canopyA = new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.7, side: THREE.DoubleSide });
  private readonly canopyB = new THREE.MeshStandardMaterial({ color: 0xf4efe0, roughness: 0.7, side: THREE.DoubleSide });
  private readonly cord = new THREE.LineBasicMaterial({ color: 0x3a3a30 });
  private readonly boxGeo: THREE.BoxGeometry;
  private readonly strapGeo: THREE.BoxGeometry;
  private readonly beaconGeo = new THREE.SphereGeometry(3.2, 10, 8);
  private time = 0;
  /** Size the crate is drawn at (a touch bigger than its hit size, so it reads at a distance). */
  private readonly s = DROPS.size * 1.15;

  constructor(host: HTMLElement, private readonly terrain: number[], private readonly shadows: boolean) {
    this.group.name = 'crates';
    this.face = new THREE.MeshStandardMaterial({ map: this.faceTex, roughness: 0.75 });
    this.side = new THREE.MeshStandardMaterial({ color: 0x55602f, roughness: 0.8 });
    this.boxGeo = new THREE.BoxGeometry(this.s, this.s, this.s);
    this.strapGeo = new THREE.BoxGeometry(this.s + 1.5, 4, this.s + 1.5);
    this.tagRoot = document.createElement('div');
    this.tagRoot.className = 'crate-tags';
    host.appendChild(this.tagRoot);
  }

  private build(c: CrateState): View {
    const root = new THREE.Group();
    const box = new THREE.Group();
    const mats = [this.side, this.side, this.side, this.side, this.face, this.face];
    const body = new THREE.Mesh(this.boxGeo, mats);
    body.castShadow = this.shadows;
    box.add(body);
    for (const y of [-this.s * 0.3, this.s * 0.3]) {
      const strap = new THREE.Mesh(this.strapGeo, this.strap);
      strap.position.y = y;
      box.add(strap);
    }
    const beacon = new THREE.MeshBasicMaterial({ color: 0xffe14a });
    const light = new THREE.Mesh(this.beaconGeo, beacon);
    light.position.y = this.s / 2 + 3;
    box.add(light);
    box.position.y = this.s / 2;
    root.add(box);

    // Parachute: striped canopy and four cords down to the crate's top corners.
    const chute = new THREE.Group();
    const r = this.s * 1.7;
    for (let k = 0; k < 8; k += 1) {
      const seg = new THREE.Mesh(
        new THREE.SphereGeometry(r, 4, 6, (k / 8) * Math.PI * 2, Math.PI / 4, 0, Math.PI / 2.4),
        k % 2 === 0 ? this.canopyA : this.canopyB,
      );
      seg.scale.y = 0.6;
      chute.add(seg);
    }
    const h = this.s * 2.2;
    const pts: number[] = [];
    for (const [cx, cz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      pts.push(cx * r * 0.85, 2, cz * r * 0.85, cx * this.s * 0.45, -h + this.s, cz * this.s * 0.45);
    }
    const lines = new THREE.BufferGeometry();
    lines.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    chute.add(new THREE.LineSegments(lines, this.cord));
    chute.position.y = h;
    root.add(chute);
    this.group.add(root);

    const tag = document.createElement('div');
    tag.className = 'crate-tag';
    tag.innerHTML = '<span>SUPPLY</span><i></i>';
    this.tagRoot.appendChild(tag);
    return { root, box, chute, beacon, tag, fall: c.landsIn, landed: c.landsIn <= 0, phase: Math.random() * 6 };
  }

  /**
   * Brings the crates in line with the snapshot. Returns the ones that just appeared (the drop
   * call-out) and the ones gone (opened: the battle view plays what came out).
   */
  sync(crates: readonly CrateState[]): { fresh: CrateState[]; gone: number[] } {
    const fresh: CrateState[] = [];
    const live = new Set<number>();
    for (const c of crates) {
      live.add(c.id);
      let v = this.views.get(c.id);
      if (!v) {
        v = this.build(c);
        this.views.set(c.id, v);
        fresh.push(c);
      }
      // The server says it is down: never float longer than that.
      if (c.landsIn <= 0) v.fall = Math.min(v.fall, 0.05);
      v.root.position.x = c.x;
    }
    const gone: number[] = [];
    for (const [id, v] of this.views) {
      if (live.has(id)) continue;
      this.remove(v);
      this.views.delete(id);
      gone.push(id);
    }
    return { fresh, gone };
  }

  private remove(v: View): void {
    this.group.remove(v.root);
    v.chute.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose();
    });
    v.beacon.dispose();
    v.tag.remove();
  }

  /** Where a crate is now, world y down (it may still be floating), or null once it is gone. */
  heightOf(id: number): { x: number; y: number } | null {
    const v = this.views.get(id);
    return v ? { x: v.root.position.x, y: -v.root.position.y - this.s / 2 } : null;
  }

  /** Moves the crates and their tags. Returns the x of crates that touched down this frame. */
  update(dt: number, project: Project3): number[] {
    this.time += dt;
    const landed: number[] = [];
    for (const v of this.views.values()) {
      const x = v.root.position.x;
      const ground = surfaceY(this.terrain, x);
      if (v.fall > 0) v.fall = Math.max(0, v.fall - dt);
      const u = v.fall / DROPS.fallTime;
      const air = DROPS.fallHeight * u;
      v.root.position.y = -ground + air;
      // Swings a little under the canopy on the way down, then sits square.
      v.box.rotation.z = air > 0 ? Math.sin((this.time + v.phase) * 2.2) * 0.12 * Math.min(1, u * 3) : 0;
      v.chute.rotation.z = v.box.rotation.z * 0.6;
      if (!v.landed && v.fall <= 0) {
        v.landed = true;
        landed.push(x);
      }
      // The chute folds down and away once it has landed.
      const k = v.landed ? Math.max(0, v.chute.scale.x - dt * 2.5) : 1;
      v.chute.scale.set(k, k, k);
      v.chute.visible = k > 0.02;
      const on = Math.sin((this.time + v.phase) * 6) > 0;
      v.beacon.color.setHex(on ? 0xffe14a : 0x6a5a10);
      const p = project(x, v.root.position.y + this.s + 26, 0);
      if (!p) {
        v.tag.style.display = 'none';
        continue;
      }
      v.tag.style.display = '';
      v.tag.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
    }
    return landed;
  }

  dispose(): void {
    for (const v of this.views.values()) this.remove(v);
    this.views.clear();
    this.tagRoot.remove();
    this.faceTex.dispose();
    this.face.dispose();
    this.side.dispose();
    this.strap.dispose();
    this.canopyA.dispose();
    this.canopyB.dispose();
    this.cord.dispose();
    this.boxGeo.dispose();
    this.strapGeo.dispose();
    this.beaconGeo.dispose();
  }
}
