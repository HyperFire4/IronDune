import * as THREE from 'three';
import {
  ISLANDS, VOID_Y, WORLD, isStanding, isVoid, layoutFor, structureAt, type MapLayout, type MatchInit, type Span,
} from '@irondune/shared';
import { Noise2D, smoothstep } from '../game/noise';
import { FACE_BOTTOM, FRONT_Z, PLAY_HALF_DEPTH, WALK_OFFSET } from '../game/space';
import type { Quality } from '../game/quality';
import type { MapArt } from './mapArt';
import { groundDetail, strataTexture } from './surfaceTextures';

/** Ground mesh reach, left and right of the playable area. */
export const GROUND_X0 = -2200;
export const GROUND_X1 = WORLD.width + 2200;
/** How far back the ground mesh goes. The backdrop takes over from here. */
export const GROUND_BACK = -1500;
/** Junkyard: the river gorge's floor (y down). The water sits a little above it. */
export const GORGE_Y = 1060;

/** Depth rows of the ground mesh, front to back. Dense near the battle line, sparse far away. */
const ROWS = [
  FRONT_Z, 34, 22, 10, 0, -12, -24, -PLAY_HALF_DEPTH, -46, -62, -82, -108, -140, -180, -230, -290, -360, -450, -560,
  -690, -840, -1010, -1200, -1380, GROUND_BACK,
];

const CRATER_FADE = 46;

/**
 * The battlefield in 3D. The heightmap the server sends is the line the tanks drive along (z = 0).
 * The ground is flat from front to back across that line, so craters show as notches in the cut
 * face in front, and fade into bowls behind it. Further back the land turns into the map's own
 * scenery (dunes, peaks or mesas), using the same height function as the far backdrop so they meet.
 *
 * Craters are worked out from how far the ground has dropped below its original shape, so a player
 * joining late sees them without anything extra being sent.
 *
 * Fun maps: on Sky Islands the gaps are left out entirely (open sky), and each island is a strip of
 * land of limited depth with a rocky underside; holes blasted through vanish the same way. In
 * Junkyard City the river gorge is a real channel. Standing buildings and bridges are drawn by
 * StructureViews; the ground under them is the plain lot (or the gorge).
 */
export class Ground {
  readonly group = new THREE.Group();
  private readonly top: THREE.Mesh;
  private readonly face: THREE.Mesh;
  private readonly caps: THREE.Mesh | null = null;
  private readonly step: number;
  private readonly cols: number;
  private readonly xs: Float32Array;
  /** Original surface (y down) per column, and a wide blur of it for the land behind. */
  private readonly s0: Float32Array;
  private readonly blur: Float32Array;
  /** Height (three.js y, up) of the land behind, per row and column, before any craters. */
  private readonly back: Float32Array;
  /** Sky Islands: how deep (behind the battle line) each column's island reaches. */
  private readonly depth: Float32Array | null = null;
  /** 1 where a column has no ground (Sky Islands). */
  private readonly hidden: Uint8Array;
  private readonly profile: (x: number) => number;
  private readonly layout: MapLayout;
  readonly islands: boolean;
  private readonly noise = new Noise2D(1234);
  private readonly avgS: number;
  private readonly col = {
    flat: new THREE.Color(), slope: new THREE.Color(), crest: new THREE.Color(), far: new THREE.Color(),
    scorch: new THREE.Color(), mount: new THREE.Color(), cap: new THREE.Color(), tmp: new THREE.Color(),
  };

  constructor(private readonly init: MatchInit, private readonly art: MapArt, quality: Quality) {
    this.step = quality.groundStep;
    this.layout = layoutFor(init.mapId);
    this.islands = init.mapId === 'islands';
    const base = this.layout.base;
    // Scenery height everywhere: the river gorge is part of it, the islands' gaps are not (they are hidden instead).
    // Junkyard's river, Pirate Cove's bay and the jungle ravines are real channels in the scenery too.
    const channel = init.mapId === 'junkyard' || init.mapId === 'cove' || init.mapId === 'temple' || init.mapId === 'arctic';
    const gap = this.layout.gap;
    this.profile = channel ? (x) => (gap(x - 10) || gap(x + 10) ? GORGE_Y : base(x)) : base;
    this.cols = Math.floor((GROUND_X1 - GROUND_X0) / this.step) + 1;
    this.xs = new Float32Array(this.cols);
    this.s0 = new Float32Array(this.cols);
    this.blur = new Float32Array(this.cols);
    this.hidden = new Uint8Array(this.cols);
    for (let c = 0; c < this.cols; c += 1) {
      const x = GROUND_X0 + c * this.step;
      this.xs[c] = x;
      this.s0[c] = this.profile(x);
      let sum = 0;
      let k = 0;
      for (let d = -320; d <= 320; d += 32) {
        // The jungle ravines stay narrow cuts: blurring them in sank the land beside them into furrows.
        sum += init.mapId === 'temple' ? base(x + d) : this.profile(x + d);
        k += 1;
      }
      this.blur[c] = sum / k;
    }
    let total = 0;
    for (let x = 0; x <= WORLD.width; x += 10) total += this.profile(x);
    this.avgS = total / (WORLD.width / 10 + 1);
    if (this.islands) {
      this.depth = new Float32Array(this.cols);
      for (let c = 0; c < this.cols; c += 1) this.depth[c] = this.islandDepth(this.xs[c]!);
    }
    const g = art.ground;
    this.col.flat.set(g.flat);
    this.col.slope.set(g.slope);
    this.col.crest.set(g.crest);
    this.col.far.set(g.far);
    this.col.scorch.set(g.scorch);
    this.col.mount.set(art.backdrop.near);
    this.col.cap.set(art.backdrop.cap ?? art.backdrop.near);

    this.back = new Float32Array(ROWS.length * this.cols);
    for (let r = 0; r < ROWS.length; r += 1) {
      for (let c = 0; c < this.cols; c += 1) this.back[r * this.cols + c] = this.farHeight(this.xs[c]!, ROWS[r]!, this.blur[c]!);
    }

    const detail = groundDetail(art, quality.level === 'high');
    const topMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: detail.map,
      normalMap: detail.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: art.ground.roughness,
      metalness: 0,
    });
    this.top = new THREE.Mesh(this.buildTop(), topMat);
    this.top.receiveShadow = true;
    this.top.castShadow = quality.shadows;

    const strata = strataTexture(art, quality.level === 'high');
    const faceMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: strata.map,
      normalMap: strata.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 1,
      metalness: 0,
    });
    this.face = new THREE.Mesh(this.buildFace(), faceMat);
    this.face.receiveShadow = true;
    this.group.add(this.top, this.face);

    if (this.islands) {
      // The ends of each island (and of holes blasted through) need walls, or you would see inside.
      const capMat = faceMat.clone();
      capMat.side = THREE.DoubleSide;
      this.caps = new THREE.Mesh(new THREE.BufferGeometry(), capMat);
      this.caps.receiveShadow = true;
      this.group.add(this.caps);
    }
    this.refresh(0, this.cols - 1);
  }

  // ------------------------------------------------------------ heights

  /** True if the battle line has ground at x. Only Sky Islands has places that do not. */
  private solidAt(x: number): boolean {
    if (!this.islands) return true;
    if (x < 0 || x > WORLD.width) return false;
    const c = Math.round(x);
    if (isVoid(this.init.terrain[c]!)) return false;
    return structureAt(this.init.mapId, c, this.init.wrecked ?? []) === null; // rope bridges are drawn on their own
  }

  /** Sky Islands: how far back from the battle line the island at x reaches (world units behind PLAY_HALF_DEPTH). */
  private islandDepth(x: number): number {
    let edge = Infinity;
    for (const [a, b] of ISLANDS) if (x >= a && x <= b) edge = Math.min(x - a, b - x);
    if (edge === Infinity) return 0;
    const wob = 1 + 0.25 * Math.sin(x / 140) + 0.12 * Math.sin(x / 47 + 1);
    return Math.min(260 * wob, 30 + edge * 1.6 * wob);
  }

  /**
   * Ground surface (y down, the server's units) on the battle line, craters included. Under a
   * standing building it is the lot the building stands on; under a bridge, the gap.
   */
  private surface(x: number): number {
    if (x < 0 || x > WORLD.width) return this.profile(x);
    const c = Math.round(x);
    const st = structureAt(this.init.mapId, c, this.init.wrecked ?? []);
    if (st) return isStanding(st.kind) ? this.layout.base(x) : this.gapSurface(x);
    if (isVoid(this.init.terrain[c]!)) return this.gapSurface(x);
    // Never blend with a gap next door: that would pull the edge down into a slope.
    const i = Math.floor(x);
    const j = Math.min(this.init.terrain.length - 1, i + 1);
    const a = this.init.terrain[i]!;
    const b = this.init.terrain[j]!;
    if (isVoid(a)) return b;
    if (isVoid(b)) return a;
    return a + (b - a) * (x - i);
  }

  private gapSurface(x: number): number {
    return this.islands ? VOID_Y : this.profile(x);
  }

  /** Bottom of the cut face: deep rock normally, a jagged underside under a floating island. */
  private faceBottom(x: number, topDown: number): number {
    if (!this.islands) return FACE_BOTTOM;
    const b = this.layout.bottom ? this.layout.bottom(Math.min(WORLD.width, Math.max(0, x))) : topDown + 200;
    const thick = Math.max(60, b - topDown);
    const jag = Math.max(0, Math.sin(x * 0.045) + Math.sin(x * 0.113 + 2)) * 34 + this.noise.noise(x / 18, 3) * 12;
    return topDown + thick * 1.25 + jag;
  }

  /** How much taller the map's scenery is at a point behind the battlefield (world units, up). */
  private sceneryHeight(x: number, z: number): number {
    const n = this.noise;
    const H = this.art.backdrop.height;
    switch (this.art.backdrop.style) {
      case 'dunes': {
        const crest = 1 - Math.abs(n.noise(x / 1500 + 3.1, z / 700));
        return H * (crest * crest * 0.75 + (n.fbm(x / 600, z / 600, 3) + 0.5) * 0.35);
      }
      case 'peaks':
        return H * Math.pow(n.ridged(x / 2400 + 7, z / 2000, 5), 1.5) * 1.7;
      case 'mesas': {
        const v = n.fbm(x / 2600 + 11, z / 2200, 3) + 0.5;
        return H * (smoothstep(0.47, 0.5, v) * 0.7 + smoothstep(0.6, 0.625, v) * 0.45) + (n.fbm(x / 300, z / 300, 2) + 0.5) * 30;
      }
      case 'craters': {
        // Gentle swells with crater rims, and a ring of far mountains.
        const swell = (n.fbm(x / 1400 + 2, z / 1400, 3) + 0.5) * 0.35;
        const cell = n.noise(x / 700 + 9, z / 700 + 4);
        const rim = Math.exp(-(((cell - 0.35) / 0.08) ** 2)) * 0.25 - smoothstep(0.38, 0.6, cell) * 0.2;
        const far = Math.pow(n.ridged(x / 3200 + 5, z / 2600, 4), 2) * 1.4 * smoothstep(3000, 9000, -z);
        return H * (swell + rim + far);
      }
      case 'city':
        return H * (n.fbm(x / 500 + 4, z / 500, 3) + 0.5) * 0.8 + H * smoothstep(0.55, 0.62, n.noise(x / 300, z / 300) + 0.5) * 0.4;
      case 'volcanic':
        return H * Math.pow(n.ridged(x / 2000 + 13, z / 1700, 5), 1.8) * 1.6 + (n.fbm(x / 260, z / 260, 2) + 0.5) * 40;
      case 'islands':
        return 0;
      case 'coast': {
        // Beach and low grassy dunes, then the land drops into the sea; rocky islands further out.
        const shore = smoothstep(1500, 2800, -z);
        const roll = (n.fbm(x / 600, z / 600, 3) + 0.5) * 0.35;
        const isle = smoothstep(0.16, 0.4, n.noise(x / 1300 + 5, z / 1100 + 2)) * (0.75 + (n.fbm(x / 300, z / 300, 2) + 0.5) * 0.5) * 1.7;
        return H * (roll * (1 - shore) + isle * shore) - 560 * shore;
      }
      case 'icefield': {
        // v1.5: a flat frozen sea with low pressure ridges, then glaciers and jagged icy peaks far back.
        const ridges = Math.pow(Math.max(0, n.noise(x / 900 + 2, z / 300) * 2 - 0.6), 2) * 0.06;
        const peaks = Math.pow(n.ridged(x / 2600 + 3, z / 2100, 5), 1.6) * 1.8 * smoothstep(3600, 8000, -z);
        return H * (ridges + (n.fbm(x / 800, z / 800, 2) + 0.5) * 0.02 + peaks);
      }
      case 'metropolis':
        // v1.5: city streets: flat. The buildings themselves are set pieces (see landmarks15.ts).
        return H * (n.fbm(x / 1400, z / 1400, 2) + 0.5) * 0.3;
      case 'candy': {
        // v2.0: soft rounded sugar hills and gumdrop mounds, bigger and rounder further back.
        const roll = (n.fbm(x / 650 + 2, z / 650, 3) + 0.5) * 0.4;
        const drop = Math.pow(Math.max(0, n.noise(x / 820 + 5, z / 700 + 3) * 2 - 0.35), 1.6) * 1.1;
        return H * (roll + drop * smoothstep(1400, 4200, -z));
      }
      case 'arena':
        // v2.0: the arena floor runs on back to the stands (set pieces), then low hills outside.
        return H * smoothstep(3200, 6000, -z) * (n.fbm(x / 1800 + 4, z / 1600, 3) + 0.6) * 0.9;
      case 'lavalake': {
        // v2.0: the lake goes on behind the battlefield, low enough to lie under the lava, with
        // rocky islets; jagged black cliffs rise out of it far back.
        const islet = smoothstep(0.22, 0.42, n.noise(x / 700 + 3, z / 600 + 8)) * 220;
        const cliffs = Math.pow(n.ridged(x / 2300 + 9, z / 1900, 5), 1.7) * 1.6 * H * smoothstep(3800, 9000, -z);
        return islet + cliffs + (n.fbm(x / 260, z / 260, 2) + 0.5) * 30;
      }
      case 'jungle': {
        // Rolling jungle hills, and steep rounded limestone towers (karsts) in the distance.
        const roll = (n.fbm(x / 700 + 3, z / 700, 3) + 0.5) * 0.45;
        const tower = smoothstep(0.08, 0.3, n.noise(x / 760 + 7, z / 640 + 1));
        return H * (roll + tower * tower * 1.5 * smoothstep(2600, 6000, -z));
      }
    }
  }

  /** Height (three.js y, up) of the land behind the battle line, ignoring craters. */
  private farHeight(x: number, z: number, blurred: number): number {
    const behind = -z - PLAY_HALF_DEPTH;
    const settle = smoothstep(0, 1600, behind);
    const base = blurred + (this.avgS - blurred) * settle - WALK_OFFSET;
    const bumps = this.noise.fbm(x / 240, z / 240, 3) * 30 * smoothstep(0, 260, behind);
    const rise = this.sceneryHeight(x, z) * smoothstep(900, 3400, -z);
    // v2.0 Lava Lake: a little way behind the battle line the rock shelves drop away into the lake.
    const sink = this.art.backdrop.style === 'lavalake' ? 330 * smoothstep(220, 900, behind) : 0;
    return -(base + bumps) + rise - sink;
  }

  /** False where there is open sky under a point (Sky Islands), so props and debris know not to stand there. */
  hasGround(x: number, z: number): boolean {
    if (!this.islands) return true;
    if (!this.solidAt(x)) return false;
    if (z > FRONT_Z) return false;
    return -z - PLAY_HALF_DEPTH < this.islandDepth(x) - 20;
  }

  /**
   * Height (three.js y, up) anywhere on the ground, used to stand props and debris on it.
   * Matches the mesh closely but not to the pixel. Open sky reports a long drop.
   */
  heightAt(x: number, z: number): number {
    if (this.islands && !this.hasGround(x, Math.min(z, FRONT_Z - 1))) return -4000;
    const walk = -(this.surface(x) - WALK_OFFSET);
    if (z >= -PLAY_HALF_DEPTH) return walk;
    const c = Math.min(this.cols - 1, Math.max(0, Math.round((x - GROUND_X0) / this.step)));
    const behind = -z - PLAY_HALF_DEPTH;
    const t = smoothstep(0, 230, behind);
    const fade = Math.exp(-((behind / CRATER_FADE) ** 2));
    const near = -(this.s0[c]! - WALK_OFFSET) + (walk + (this.s0[c]! - WALK_OFFSET)) * fade;
    if (this.islands) return near;
    return near + (this.farHeight(x, z, this.blur[c]!) - near) * t;
  }

  /** Same height function the far backdrop uses, so the two meet without a seam. */
  backdropHeight(x: number, z: number): number {
    return this.farHeight(x, z, this.avgS);
  }

  get averageSurface(): number {
    return this.avgS;
  }

  // ------------------------------------------------------------ meshes

  private buildTop(): THREE.BufferGeometry {
    const { cols } = this;
    const rows = ROWS.length;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(cols * rows * 3);
    const uv = new Float32Array(cols * rows * 2);
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const i = r * cols + c;
        pos[i * 3] = this.xs[c]!;
        pos[i * 3 + 2] = ROWS[r]!;
        uv[i * 2] = this.xs[c]! / 210;
        uv[i * 2 + 1] = ROWS[r]! / 210;
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cols * rows * 3), 3));
    geo.setIndex(this.topIndex());
    return geo;
  }

  /** Row r of column c is part of an island (always true on other maps). */
  private onIsland(r: number, c: number): boolean {
    if (!this.depth) return true;
    if (this.hidden[c]) return false;
    const behind = -ROWS[r]! - PLAY_HALF_DEPTH;
    return behind <= this.depth[c]!;
  }

  private topIndex(): number[] {
    const { cols } = this;
    const idx: number[] = [];
    for (let r = 0; r < ROWS.length - 1; r += 1) {
      for (let c = 0; c < cols - 1; c += 1) {
        if (this.depth && !(this.onIsland(r, c) && this.onIsland(r, c + 1) && this.onIsland(r + 1, c) && this.onIsland(r + 1, c + 1))) continue;
        const a = r * cols + c;
        const b = a + 1;
        const d = a + cols;
        const e = d + 1;
        idx.push(a, b, e, a, e, d);
      }
    }
    return idx;
  }

  /** Face rows: the top edge, just under the lip, a little lower, and the bottom. */
  private static readonly FACE_ROWS = [0, 4, 26, 260, -1];

  private buildFace(): THREE.BufferGeometry {
    const { cols } = this;
    const rows = Ground.FACE_ROWS.length;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(cols * rows * 3);
    const color = new Float32Array(cols * rows * 3);
    const shadeRow = this.islands ? [0.9, 0.62, 0.96, 0.8, 0.45] : [0.86, 0.6, 0.96, 0.85, 0.22];
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const i = r * cols + c;
        pos[i * 3] = this.xs[c]!;
        pos[i * 3 + 2] = FRONT_Z;
        color[i * 3] = color[i * 3 + 1] = color[i * 3 + 2] = shadeRow[r]!;
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cols * rows * 2), 2));
    geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(cols * rows * 3).map((_, k) => (k % 3 === 2 ? 1 : 0)), 3));
    geo.setIndex(this.faceIndex());
    return geo;
  }

  private faceIndex(): number[] {
    const { cols } = this;
    const idx: number[] = [];
    for (let r = 0; r < Ground.FACE_ROWS.length - 1; r += 1) {
      for (let c = 0; c < cols - 1; c += 1) {
        if (this.hidden[c] || this.hidden[c + 1]) continue;
        const a = r * cols + c;
        const b = a + 1;
        const d = a + cols;
        const e = d + 1;
        idx.push(a, d, e, a, e, b);
      }
    }
    return idx;
  }

  /** Craters have been dug in this span of world x: reshape that part of the ground. */
  update(span: Span): void {
    const c0 = Math.max(0, Math.floor((span.from - GROUND_X0) / this.step) - 2);
    const c1 = Math.min(this.cols - 1, Math.ceil((span.to - GROUND_X0) / this.step) + 2);
    this.refresh(c0, c1);
  }

  private refresh(c0: number, c1: number): void {
    const { cols } = this;
    let holes = false;
    for (let c = c0; c <= c1; c += 1) {
      const h = this.solidAt(this.xs[c]!) ? 0 : 1;
      if (h !== this.hidden[c]) holes = true;
      this.hidden[c] = h;
    }
    const topGeo = this.top.geometry;
    const tp = topGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let c = c0; c <= c1; c += 1) {
      const x = this.xs[c]!;
      const walkDown = (this.hidden[c] ? this.s0[c]! : this.surface(x)) - WALK_OFFSET;
      const s0Down = this.s0[c]! - WALK_OFFSET;
      const dropped = walkDown - s0Down;
      for (let r = 0; r < ROWS.length; r += 1) {
        const z = ROWS[r]!;
        let y: number;
        if (z >= -PLAY_HALF_DEPTH) y = -walkDown;
        else {
          const behind = -z - PLAY_HALF_DEPTH;
          const fade = Math.exp(-((behind / CRATER_FADE) ** 2));
          const near = -(s0Down + dropped * fade);
          if (this.depth) {
            // The island's back edge rounds down like the front lip.
            y = near - 34 * smoothstep(this.depth[c]! - 70, this.depth[c]!, behind);
          } else y = near + (this.back[r * cols + c]! - near) * smoothstep(0, 230, behind);
        }
        tp.setY(r * cols + c, y);
      }
    }
    tp.needsUpdate = true;
    if (holes) topGeo.setIndex(this.topIndex());
    topGeo.computeVertexNormals();
    topGeo.computeBoundingSphere();
    this.paintTop(Math.max(0, c0 - 1), Math.min(cols - 1, c1 + 1));

    const faceGeo = this.face.geometry;
    const fp = faceGeo.getAttribute('position') as THREE.BufferAttribute;
    const fuv = faceGeo.getAttribute('uv') as THREE.BufferAttribute;
    const fr = Ground.FACE_ROWS;
    for (let c = c0; c <= c1; c += 1) {
      const x = this.xs[c]!;
      const topDown = (this.hidden[c] ? this.s0[c]! : this.surface(x)) - WALK_OFFSET;
      const bottom = this.faceBottom(x, topDown);
      for (let r = 0; r < fr.length; r += 1) {
        const yDown = fr[r]! < 0 ? bottom : Math.min(bottom - 1, topDown + (this.islands && r === 3 ? (bottom - topDown) * 0.55 : fr[r]!));
        const i = r * cols + c;
        fp.setY(i, -yDown);
        fuv.setXY(i, x / 640, 1 - (yDown - 0.62 * this.s0[c]! - 0.38 * this.avgS + 6) / 820);
      }
    }
    fp.needsUpdate = true;
    fuv.needsUpdate = true;
    if (holes) faceGeo.setIndex(this.faceIndex());
    faceGeo.computeBoundingSphere();
    if (this.caps) this.buildCaps();
  }

  /**
   * Sky Islands: side walls where an island ends (and inside any hole blasted through), from the
   * top surface down to the jagged underside, front to back.
   */
  private buildCaps(): void {
    const { cols } = this;
    const pos: number[] = [];
    const uv: number[] = [];
    const color: number[] = [];
    const idx: number[] = [];
    const tp = this.top.geometry.getAttribute('position') as THREE.BufferAttribute;
    const fp = this.face.geometry.getAttribute('position') as THREE.BufferAttribute;
    const bottomRow = (Ground.FACE_ROWS.length - 1) * cols;
    for (let c = 0; c < cols - 1; c += 1) {
      const left = !this.hidden[c] && this.hidden[c + 1];
      const right = this.hidden[c] && !this.hidden[c + 1];
      if (!left && !right) continue;
      const k = left ? c : c + 1;
      const x = this.xs[k]!;
      const yBottom = fp.getY(bottomRow + k);
      const yTop = tp.getY(k); // front row
      const depth = this.depth![k]!;
      const start = pos.length / 3;
      let n = 0;
      for (let r = 0; r < ROWS.length; r += 1) {
        const behind = -ROWS[r]! - PLAY_HALF_DEPTH;
        if (behind > depth) break;
        const z = ROWS[r]!;
        const t = tp.getY(r * cols + k);
        // The underside rises toward the back, like the keel of a boat.
        const u = Math.max(0, behind) / Math.max(1, depth);
        const b = yTop + (yBottom - yTop) * Math.sqrt(Math.max(0, 1 - u * u)) * 0.95 - 4;
        pos.push(x, t, z, x, Math.min(t - 4, b), z);
        uv.push(z / 640, 0.05, z / 640, 0.05 + (t - b) / 820);
        color.push(0.8, 0.8, 0.8, 0.4, 0.4, 0.4);
        n += 1;
      }
      for (let i = 0; i < n - 1; i += 1) {
        const a = start + i * 2;
        // Wind the quads so their front faces look out of the island.
        if (left) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = this.caps!.geometry;
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  }

  private paintTop(c0: number, c1: number): void {
    const geo = this.top.geometry;
    const normal = geo.getAttribute('normal') as THREE.BufferAttribute;
    const color = geo.getAttribute('color') as THREE.BufferAttribute;
    const { col, cols } = this;
    const out = new THREE.Color();
    const W = WORLD.width;
    for (let c = c0; c <= c1; c += 1) {
      const x = this.xs[c]!;
      const dropped = x >= 0 && x <= W && !this.hidden[c] ? this.surface(x) - this.s0[c]! : 0;
      const high = smoothstep(this.avgS + 30, this.avgS - 150, this.s0[c]!);
      for (let r = 0; r < ROWS.length; r += 1) {
        const i = r * cols + c;
        const z = ROWS[r]!;
        const ny = normal.getY(i);
        const steep = 1 - smoothstep(0.72, 0.96, ny);
        out.copy(col.flat).lerp(col.crest, high * 0.55).lerp(col.slope, steep);
        // Far away the land takes the map's scenery colour.
        const behind = -z - PLAY_HALF_DEPTH;
        out.lerp(col.far, smoothstep(40, 600, behind) * (this.islands ? 0.3 : 0.8));
        const rise = smoothstep(500, 1500, -z);
        if (rise > 0 && !this.islands) {
          const y = (geomY(geo, i) + this.avgS) / Math.max(1, this.art.backdrop.height);
          out.lerp(col.mount, rise * smoothstep(0.08, 0.4, y) * 0.9);
          if (this.art.backdrop.cap) out.lerp(col.cap, rise * smoothstep(0.62, 0.75, y) * smoothstep(0.55, 0.85, ny));
        }
        if (this.depth) {
          // Grass gives way to bare earth at the island's rim.
          const edge = smoothstep(this.depth[c]! - 60, this.depth[c]!, behind);
          out.lerp(this.col.tmp.set(this.art.strata[0]!), edge * 0.7);
        }
        // Light and dark patches so big areas never look flat.
        const v = 1 + this.noise.fbm(x / 160, z / 160, 3) * 0.16;
        out.multiplyScalar(v);
        // Craters: burnt, darker the deeper the ground went.
        if (dropped > 0.3 && behind < 120) {
          const fade = behind <= 0 ? 1 : Math.exp(-((behind / CRATER_FADE) ** 2));
          out.lerp(col.scorch, Math.min(0.75, Math.sqrt(dropped / 36) * 0.65) * fade);
        }
        // Outside the playable area: a touch darker, so the edge reads.
        if ((x < 0 || x > W) && behind < 200) out.multiplyScalar(0.86);
        color.setXYZ(i, out.r, out.g, out.b);
      }
    }
    color.needsUpdate = true;
  }

  dispose(): void {
    this.top.geometry.dispose();
    this.face.geometry.dispose();
    this.caps?.geometry.dispose();
  }
}

function geomY(geo: THREE.BufferGeometry, i: number): number {
  return (geo.getAttribute('position') as THREE.BufferAttribute).getY(i);
}
