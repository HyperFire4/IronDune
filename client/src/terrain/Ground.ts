import * as THREE from 'three';
import { WORLD, surfaceY, terrainProfile, type MatchInit, type Span } from '@irondune/shared';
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
 */
export class Ground {
  readonly group = new THREE.Group();
  private readonly top: THREE.Mesh;
  private readonly face: THREE.Mesh;
  private readonly step: number;
  private readonly cols: number;
  private readonly xs: Float32Array;
  /** Original surface (y down) per column, and a wide blur of it for the land behind. */
  private readonly s0: Float32Array;
  private readonly blur: Float32Array;
  /** Height (three.js y, up) of the land behind, per row and column, before any craters. */
  private readonly back: Float32Array;
  private readonly profile: (x: number) => number;
  private readonly noise = new Noise2D(1234);
  private readonly avgS: number;
  private readonly col = {
    flat: new THREE.Color(), slope: new THREE.Color(), crest: new THREE.Color(), far: new THREE.Color(),
    scorch: new THREE.Color(), mount: new THREE.Color(), cap: new THREE.Color(), tmp: new THREE.Color(),
  };

  constructor(private readonly init: MatchInit, private readonly art: MapArt, quality: Quality) {
    this.step = quality.groundStep;
    this.profile = terrainProfile(init.mapId);
    this.cols = Math.floor((GROUND_X1 - GROUND_X0) / this.step) + 1;
    this.xs = new Float32Array(this.cols);
    this.s0 = new Float32Array(this.cols);
    this.blur = new Float32Array(this.cols);
    for (let c = 0; c < this.cols; c += 1) {
      const x = GROUND_X0 + c * this.step;
      this.xs[c] = x;
      this.s0[c] = this.profile(x);
      let sum = 0;
      let k = 0;
      for (let d = -320; d <= 320; d += 32) {
        sum += this.profile(x + d);
        k += 1;
      }
      this.blur[c] = sum / k;
    }
    let total = 0;
    for (let x = 0; x <= WORLD.width; x += 10) total += this.profile(x);
    this.avgS = total / (WORLD.width / 10 + 1);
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
    this.refresh(0, this.cols - 1);
  }

  // ------------------------------------------------------------ heights

  /** Ground surface (y down, the server's units) on the battle line, craters included. */
  private surface(x: number): number {
    return x >= 0 && x <= WORLD.width ? surfaceY(this.init.terrain, x) : this.profile(x);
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
    }
  }

  /** Height (three.js y, up) of the land behind the battle line, ignoring craters. */
  private farHeight(x: number, z: number, blurred: number): number {
    const behind = -z - PLAY_HALF_DEPTH;
    const settle = smoothstep(0, 1600, behind);
    const base = blurred + (this.avgS - blurred) * settle - WALK_OFFSET;
    const bumps = this.noise.fbm(x / 240, z / 240, 3) * 30 * smoothstep(0, 260, behind);
    const rise = this.sceneryHeight(x, z) * smoothstep(900, 3400, -z);
    return -(base + bumps) + rise;
  }

  /**
   * Height (three.js y, up) anywhere on the ground, used to stand props and debris on it.
   * Matches the mesh closely but not to the pixel.
   */
  heightAt(x: number, z: number): number {
    const walk = -(this.surface(x) - WALK_OFFSET);
    if (z >= -PLAY_HALF_DEPTH) return walk;
    const c = Math.min(this.cols - 1, Math.max(0, Math.round((x - GROUND_X0) / this.step)));
    const behind = -z - PLAY_HALF_DEPTH;
    const t = smoothstep(0, 230, behind);
    const fade = Math.exp(-((behind / CRATER_FADE) ** 2));
    const near = -(this.s0[c]! - WALK_OFFSET) + (walk + (this.s0[c]! - WALK_OFFSET)) * fade;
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
    const idx: number[] = [];
    for (let r = 0; r < rows - 1; r += 1) {
      for (let c = 0; c < cols - 1; c += 1) {
        const a = r * cols + c;
        const b = a + 1;
        const d = a + cols;
        const e = d + 1;
        idx.push(a, b, e, a, e, d);
      }
    }
    geo.setIndex(idx);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cols * rows * 3), 3));
    return geo;
  }

  /** Face rows: the top edge, just under the lip, a little lower, and the bottom. */
  private static readonly FACE_ROWS = [0, 4, 26, 260, -1];

  private buildFace(): THREE.BufferGeometry {
    const { cols } = this;
    const rows = Ground.FACE_ROWS.length;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(cols * rows * 3);
    const color = new Float32Array(cols * rows * 3);
    const shadeRow = [0.86, 0.6, 0.96, 0.85, 0.22];
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const i = r * cols + c;
        pos[i * 3] = this.xs[c]!;
        pos[i * 3 + 2] = FRONT_Z;
        color[i * 3] = color[i * 3 + 1] = color[i * 3 + 2] = shadeRow[r]!;
      }
    }
    const idx: number[] = [];
    for (let r = 0; r < rows - 1; r += 1) {
      for (let c = 0; c < cols - 1; c += 1) {
        const a = r * cols + c;
        const b = a + 1;
        const d = a + cols;
        const e = d + 1;
        idx.push(a, d, e, a, e, b);
      }
    }
    geo.setIndex(idx);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cols * rows * 2), 2));
    geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(cols * rows * 3).map((_, k) => (k % 3 === 2 ? 1 : 0)), 3));
    return geo;
  }

  /** Craters have been dug in this span of world x: reshape that part of the ground. */
  update(span: Span): void {
    const c0 = Math.max(0, Math.floor((span.from - GROUND_X0) / this.step) - 2);
    const c1 = Math.min(this.cols - 1, Math.ceil((span.to - GROUND_X0) / this.step) + 2);
    this.refresh(c0, c1);
  }

  private refresh(c0: number, c1: number): void {
    const { cols } = this;
    const topGeo = this.top.geometry;
    const tp = topGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let c = c0; c <= c1; c += 1) {
      const x = this.xs[c]!;
      const walkDown = this.surface(x) - WALK_OFFSET;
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
          y = near + (this.back[r * cols + c]! - near) * smoothstep(0, 230, behind);
        }
        tp.setY(r * cols + c, y);
      }
    }
    tp.needsUpdate = true;
    topGeo.computeVertexNormals();
    topGeo.computeBoundingSphere();
    this.paintTop(Math.max(0, c0 - 1), Math.min(cols - 1, c1 + 1));

    const faceGeo = this.face.geometry;
    const fp = faceGeo.getAttribute('position') as THREE.BufferAttribute;
    const fuv = faceGeo.getAttribute('uv') as THREE.BufferAttribute;
    const fr = Ground.FACE_ROWS;
    for (let c = c0; c <= c1; c += 1) {
      const x = this.xs[c]!;
      const topDown = this.surface(x) - WALK_OFFSET;
      for (let r = 0; r < fr.length; r += 1) {
        const yDown = fr[r]! < 0 ? FACE_BOTTOM : topDown + fr[r]!;
        const i = r * cols + c;
        fp.setY(i, -yDown);
        fuv.setXY(i, x / 640, 1 - (yDown - 0.62 * this.s0[c]! - 0.38 * this.avgS + 6) / 820);
      }
    }
    fp.needsUpdate = true;
    fuv.needsUpdate = true;
    faceGeo.computeBoundingSphere();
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
      const dropped = x >= 0 && x <= W ? this.surface(x) - this.s0[c]! : 0;
      const high = smoothstep(this.avgS + 30, this.avgS - 150, this.s0[c]!);
      for (let r = 0; r < ROWS.length; r += 1) {
        const i = r * cols + c;
        const z = ROWS[r]!;
        const ny = normal.getY(i);
        const steep = 1 - smoothstep(0.72, 0.96, ny);
        out.copy(col.flat).lerp(col.crest, high * 0.55).lerp(col.slope, steep);
        // Far away the land takes the map's scenery colour.
        const behind = -z - PLAY_HALF_DEPTH;
        out.lerp(col.far, smoothstep(40, 600, behind) * 0.8);
        const rise = smoothstep(500, 1500, -z);
        if (rise > 0) {
          const y = (geomY(geo, i) + this.avgS) / Math.max(1, this.art.backdrop.height);
          out.lerp(col.mount, rise * smoothstep(0.08, 0.4, y) * 0.9);
          if (this.art.backdrop.cap) out.lerp(col.cap, rise * smoothstep(0.62, 0.75, y) * smoothstep(0.55, 0.85, ny));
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
  }
}

function geomY(geo: THREE.BufferGeometry, i: number): number {
  return (geo.getAttribute('position') as THREE.BufferAttribute).getY(i);
}
