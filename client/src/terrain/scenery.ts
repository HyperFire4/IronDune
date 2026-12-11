import * as THREE from 'three';
import { WORLD } from '@irondune/shared';
import { Noise2D } from '../game/noise';
import { mulberry32 } from '../game/rng';
import type { Quality } from '../game/quality';
import { WALK_OFFSET } from '../game/space';
import { jitter, merged, part } from '../render/geometry';
import { canvasTexture, softDotTexture } from '../render/textures';
import { GORGE_Y, type Ground } from './Ground';
import type { Landmark, MapArt } from './mapArt';
import { buildLandmark11, isLandmark11 } from './landmarks11';
import { buildLandmark11b, isLandmark11b } from './landmarks11b';
import { buildLandmark15, isLandmark15 } from './landmarks15';
import { buildLandmark20, isLandmark20 } from './landmarks20';

const CX = WORLD.width / 2;
const C = (hex: string) => new THREE.Color(hex);

/** Vertex-coloured, flat-shaded material shared by the set pieces. */
const solid = (fog = true) => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0, fog });

/**
 * The world beyond the battlefield: layered mountain silhouettes fading into the haze, and big set
 * pieces (an arch, an observatory, a moon base, a ruined skyline, other floating islands...) that
 * give each map a sense of place. Mostly static meshes, so it costs little to draw; a few things
 * move (smoke from chimneys, a blinking beacon, drifting birds).
 */
export class Scenery {
  readonly group = new THREE.Group();
  readonly movers: ((t: number, dt: number) => void)[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly noise = new Noise2D(5150);
  private time = 0;

  constructor(private readonly art: MapArt, private readonly ground: Ground, private readonly quality: Quality, private readonly mapId: string) {
    const hi = quality.level === 'high';
    this.ranges();
    for (const l of art.landmarks) this.landmark(l, hi);
    if (art.weather !== 'none' && art.weather !== 'snow' && art.weather !== 'ash' && art.weather !== 'sprinkles') this.birds(hi ? 9 : 5);
  }

  /** Height of the far land (three.js y) at a point, so set pieces sit on it. */
  landY(x: number, z: number): number {
    return this.ground.backdropHeight(x, z);
  }

  // ------------------------------------------------------------ silhouettes

  /**
   * Two or three flat ridgelines far behind everything, each paler than the one in front: the
   * classic painted-backdrop trick for depth. They ignore fog and carry their own haze tint.
   */
  private ranges(): void {
    const a = this.art;
    if (a.backdrop.style === 'islands') return;
    const layers = a.backdrop.style === 'city' ? 2 : 3;
    for (let k = 0; k < layers; k += 1) {
      const z = -15000 - k * 6000;
      const haze = 0.45 + k * 0.18;
      const col = C(a.backdrop.far).lerp(C(a.haze), haze);
      if (a.backdrop.style === 'craters') col.lerp(C('#3a3f4c'), 0.3);
      const tall: Partial<Record<string, number>> = { dunes: 900, peaks: 3800, volcanic: 3000, jungle: 2600, coast: 2600, icefield: 4200, metropolis: 2400, candy: 2400, arena: 1500, lavalake: 3600 };
      const h = (tall[a.backdrop.style] ?? 1800) * (1 - k * 0.15);
      const pts: number[] = [];
      const n = 160;
      const x0 = -60000;
      const x1 = 64000;
      const base = -this.ground.averageSurface - 400;
      for (let i = 0; i <= n; i += 1) {
        const x = x0 + ((x1 - x0) * i) / n;
        let y: number;
        switch (a.backdrop.style) {
          case 'coast':
            // Open sea to the horizon, broken by the odd far island (the rest sinks under the water).
            y = Math.max(0, this.noise.fbm(x / 5000 + k * 4, k * 2.3, 3) - 0.08) * h;
            break;
          case 'candy':
            // v2.0: far ranges of big round gumdrop hills.
            y = Math.pow(Math.max(0, this.noise.fbm(x / 3000 + k * 3, k * 1.7, 2) + 0.55), 1.2) * h * (0.75 + 0.25 * Math.abs(Math.sin(x / 2300 + k)));
            break;
          case 'lavalake':
            // v2.0: jagged black ranges.
            y = Math.pow(this.noise.ridged(x / 7000 + k * 3, k * 1.7, 4), 1.9) * h;
            break;
          case 'jungle':
            // Far ranges of steep, rounded limestone hills.
            y = Math.pow(Math.max(0, this.noise.fbm(x / 3800 + k * 3, k * 1.3, 3) + 0.5), 1.4) * h;
            break;
          case 'peaks':
          case 'volcanic':
          case 'icefield':
            y = Math.pow(this.noise.ridged(x / 9000 + k * 3, k * 1.7, 4), 1.6) * h;
            break;
          case 'metropolis': {
            // A far skyline: blocks of towers of every height, with the odd needle.
            const block = Math.floor(x / (420 + k * 160));
            const r = Math.abs(Math.sin(block * 12.9898 + k * 78.233) * 43758.5453) % 1;
            const r2 = Math.abs(Math.sin(block * 3.17 + k * 9.1) * 1234.5) % 1;
            const crowd = (this.noise.fbm(x / 9000 + k, k * 1.9, 2) + 0.6);
            y = (0.18 + r * r * 0.82) * h * crowd * (r2 > 0.93 ? 1.6 : 1);
            break;
          }
          case 'mesas': {
            const v = this.noise.fbm(x / 11000 + k * 5, k, 3) + 0.5;
            y = (v > 0.52 ? 1 : v > 0.45 ? (v - 0.45) / 0.07 : 0) * h * 0.6 + this.noise.fbm(x / 2000, k + 9, 2) * 120;
            break;
          }
          default:
            y = (this.noise.fbm(x / 7000 + k * 4, k * 2.3, 4) + 0.5) * h;
        }
        pts.push(x, base + Math.max(0, y));
      }
      const pos: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= n; i += 1) {
        pos.push(pts[i * 2]!, pts[i * 2 + 1]!, z, pts[i * 2]!, base - 3000, z);
        if (i < n) {
          const v = i * 2;
          idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, fog: false }));
      mesh.renderOrder = -8 + k * -0.1;
      this.group.add(mesh);
      // Snow on far peaks, glowing cracks on far volcanoes: a lighter copy of the very tops.
      if (a.backdrop.cap && (a.backdrop.style === 'peaks' || a.backdrop.style === 'icefield')) {
        const capCol = C(a.backdrop.cap).lerp(C(a.haze), haze * 0.8);
        const cap = mesh.clone();
        cap.material = new THREE.MeshBasicMaterial({ color: capCol, fog: false });
        cap.scale.y = 1;
        cap.position.z = 1;
        const cp = cap.geometry.clone();
        const p = cp.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i <= n; i += 1) p.setY(i * 2 + 1, Math.max(p.getY(i * 2 + 1), p.getY(i * 2) - h * 0.12));
        cap.geometry = cp;
        cap.renderOrder = mesh.renderOrder + 0.05;
        this.group.add(cap);
        // Put the dark range in front of its snow so only the tops show white.
        mesh.position.z = 2;
        const body = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i <= n; i += 1) body.setY(i * 2, body.getY(i * 2) - h * 0.12);
      }
    }
    // A low band of haze where land meets sky softens the horizon line.
    const tex = canvasTexture(4, 128, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.6, 'rgba(255,255,255,0.75)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 4, 128);
    });
    this.textures.push(tex);
    const band = new THREE.Mesh(
      new THREE.PlaneGeometry(130000, 2600),
      new THREE.MeshBasicMaterial({ map: tex, color: a.haze, transparent: true, depthWrite: false, fog: false, opacity: 0.75 }),
    );
    band.position.set(CX, -this.ground.averageSurface + 300, -12000);
    band.renderOrder = -7;
    this.group.add(band);
  }

  // ------------------------------------------------------------ set pieces

  add(geo: THREE.BufferGeometry, x: number, z: number, opts: { s?: number; ry?: number; dy?: number; fog?: boolean; mat?: THREE.Material } = {}): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, opts.mat ?? solid(opts.fog ?? true));
    mesh.position.set(x, this.landY(x, z) + (opts.dy ?? 0), z);
    mesh.scale.setScalar(opts.s ?? 1);
    mesh.rotation.y = opts.ry ?? 0;
    this.group.add(mesh);
    return mesh;
  }

  /** The ground the far scenery stands on, for Phase 11 set pieces. */
  get groundRef(): Ground {
    return this.ground;
  }

  private landmark(kind: Landmark, hi: boolean): void {
    const a = this.art;
    const rnd = mulberry32(kind.length * 991 + 7);
    if (isLandmark11(kind)) {
      buildLandmark11(kind, this, this.art, hi);
      return;
    }
    if (isLandmark11b(kind)) {
      buildLandmark11b(kind, this, this.art, hi);
      return;
    }
    if (isLandmark15(kind)) {
      buildLandmark15(kind, this, this.art, hi);
      return;
    }
    if (isLandmark20(kind)) {
      buildLandmark20(kind, this, this.art, hi);
      return;
    }
    switch (kind) {
      case 'arch': {
        // A natural stone arch on two weathered legs.
        const rock = a.rock;
        const band = a.strata[2] ?? rock;
        const arch = jitter(part(new THREE.TorusGeometry(260, 70, 8, 22, Math.PI), rock, { sz: 0.8 }), 16, 3);
        const legs = [-1, 1].map((s) => jitter(part(new THREE.CylinderGeometry(70, 95, 200, 8), band, { x: s * 260, y: -100, sz: 0.8 }), 12, 4 + s));
        const x = this.mapId === 'canyon' ? 520 : 2750;
        const z = this.mapId === 'canyon' ? -5200 : -4300;
        this.add(merged([arch, ...legs], true), x, z, { s: 1.3, dy: 150, ry: 0.25 });
        break;
      }
      case 'ruins': {
        // Half-buried sandstone columns and the base of an old temple.
        const stone = '#d8b27c';
        const bits: THREE.BufferGeometry[] = [part(new THREE.BoxGeometry(520, 60, 260), shadeHex(stone, -0.12), { y: 20 })];
        for (let i = 0; i < 7; i += 1) {
          const h = i % 3 === 1 ? 60 + rnd() * 60 : 180 + rnd() * 140;
          bits.push(jitter(part(new THREE.CylinderGeometry(24, 28, h, 10), stone, { x: -230 + i * 76, y: 50 + h / 2, z: 90 }), 2, i));
        }
        bits.push(part(new THREE.CylinderGeometry(24, 28, 220, 10), shadeHex(stone, -0.08), { x: 120, y: 75, z: -40, rz: Math.PI / 2 - 0.15 }));
        bits.push(part(new THREE.BoxGeometry(260, 34, 70), stone, { x: -100, y: 340, z: 90 }));
        this.add(merged(bits, true), 700, -3400, { s: 1.1, ry: -0.2, dy: -20 });
        break;
      }
      case 'observatory': {
        const bits = [
          part(new THREE.CylinderGeometry(150, 160, 160, 18), '#d9dfe6', { y: 80 }),
          part(new THREE.SphereGeometry(150, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2), '#eef2f6', { y: 160 }),
          part(new THREE.BoxGeometry(40, 120, 300), '#2b3138', { y: 230, rz: 0.4 }),
          part(new THREE.BoxGeometry(280, 70, 160), '#b9c3cc', { x: 230, y: 35 }),
          part(new THREE.CylinderGeometry(6, 6, 220, 6), '#59636d', { x: 330, y: 150 }),
        ];
        const x = 820;
        const z = -6200;
        this.add(merged(bits, true), x, z, { s: 1.4, dy: -10 });
        this.beacon(x + 330 * 1.4, this.landY(x, z) + 380, z, '#ff3b30');
        break;
      }
      case 'frozenFalls': {
        // A frozen waterfall spilling from a cliff: pale blue ice in long folds.
        const ice = new THREE.MeshStandardMaterial({ color: '#bfe3f7', roughness: 0.25, metalness: 0.1, emissive: '#3a6f8f', emissiveIntensity: 0.25, flatShading: true });
        const cliff = jitter(part(new THREE.BoxGeometry(900, 900, 300), '#6b7d8d', { y: 450 }), 40, 8);
        this.add(merged([cliff], true), 2900, -6800, { dy: -100 });
        const falls: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 6; i += 1) falls.push(jitter(part(new THREE.CylinderGeometry(40 + rnd() * 30, 70 + rnd() * 40, 760, 7), '#ffffff', { x: -160 + i * 64, y: 380, z: 170 }), 10, i));
        this.add(merged(falls, true), 2900, -6800, { dy: -100, mat: ice });
        break;
      }
      case 'spires': {
        const bits: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 9; i += 1) {
          const h = 300 + rnd() * 700;
          const r = 40 + rnd() * 60;
          const x = (rnd() - 0.5) * 2400;
          const z = (rnd() - 0.5) * 900;
          bits.push(jitter(part(new THREE.CylinderGeometry(r * 0.55, r, h, 7), i % 2 ? a.rock : a.strata[1]!, { x, y: h / 2, z }), 10, i));
          bits.push(jitter(part(new THREE.CylinderGeometry(r * 0.8, r * 0.55, h * 0.12, 7), a.strata[4] ?? a.rock, { x, y: h + h * 0.06, z }), 6, i + 20));
        }
        this.add(merged(bits, true), 2700, -4800, { dy: -40 });
        break;
      }
      case 'river': {
        if (this.mapId === 'junkyard') this.gorgeWater();
        else this.farRiver();
        break;
      }
      case 'farDunes':
      case 'farPeaks':
      case 'farMesas':
      case 'farCraters':
        break; // drawn by the ranges and the backdrop
      case 'skyIslands':
        this.skyIslands(hi);
        break;
      case 'cloudSea':
        this.cloudSea();
        break;
      case 'earth':
        this.planet();
        break;
      case 'moonBase':
        this.moonBase();
        break;
      case 'skyline':
        this.skyline(hi);
        break;
      case 'crane': {
        const steel = '#c7752e';
        const bits: THREE.BufferGeometry[] = [];
        for (let k = 0; k < 14; k += 1) {
          bits.push(part(new THREE.BoxGeometry(40, 50, 40), steel, { y: 25 + k * 50 }));
          bits.push(part(new THREE.BoxGeometry(56, 4, 4), '#4a2e1a', { y: 25 + k * 50, rz: 0.9 }));
        }
        bits.push(part(new THREE.BoxGeometry(900, 26, 30), steel, { x: 250, y: 720 }));
        bits.push(part(new THREE.BoxGeometry(80, 60, 50), '#3c3c3c', { x: -150, y: 690 }));
        bits.push(part(new THREE.CylinderGeometry(1.5, 1.5, 360, 4), '#222222', { x: 560, y: 540 }));
        bits.push(part(new THREE.BoxGeometry(70, 50, 50), '#7a2f22', { x: 560, y: 340, rz: 0.2 }));
        this.add(merged(bits, true), 2950, -3300, { ry: 0.35 });
        this.beacon(2950, this.landY(2950, -3300) + 760, -3300, '#ff4a3a');
        break;
      }
      case 'smokestacks': {
        const bits: THREE.BufferGeometry[] = [];
        const tops: [number, number][] = [];
        for (let i = 0; i < 3; i += 1) {
          const h = 600 + i * 140;
          bits.push(part(new THREE.CylinderGeometry(40, 60, h, 10), i === 1 ? '#7d5446' : '#6a6460', { x: i * 160, y: h / 2 }));
          bits.push(part(new THREE.CylinderGeometry(44, 44, 18, 10), '#b03a2a', { x: i * 160, y: h - 60 }));
          tops.push([i * 160, h]);
        }
        bits.push(part(new THREE.BoxGeometry(620, 260, 300), '#5b524c', { x: 160, y: 130, z: 120 }));
        const x = 900;
        const z = -5200;
        this.add(merged(bits, true), x, z);
        const gy = this.landY(x, z);
        for (const [dx, h] of tops) this.chimneySmoke(x + dx, gy + h, z, '#4a4040');
        break;
      }
      case 'farVolcano': {
        const bits: THREE.BufferGeometry[] = [];
        for (const [x, s] of [[-1800, 1], [6200, 0.8]] as const) {
          bits.push(jitter(part(new THREE.ConeGeometry(2600 * s, 2200 * s, 14, 3, true), '#2e2422', { x, y: 1100 * s }), 80, x));
          bits.push(part(new THREE.CylinderGeometry(420 * s, 520 * s, 60, 14), '#ff6a1e', { x, y: 2180 * s }));
        }
        const m = this.add(merged(bits, true), 0, -11000, { dy: -200, fog: false });
        (m.material as THREE.MeshStandardMaterial).emissive = new THREE.Color('#2a0a04');
        for (const [x, s] of [[-1800, 1], [6200, 0.8]] as const) {
          this.glowSprite(x, this.landY(0, -11000) - 200 + 2250 * s, -11000, 2200 * s, '#ff5a1a', 0.55);
          this.chimneySmoke(x, this.landY(0, -11000) - 200 + 2200 * s, -11000, '#3a2a28', 900 * s);
        }
        break;
      }
      case 'ashPlume': {
        // A dark column of ash and steam above the volcano in the middle of the battlefield.
        const top = this.ground.heightAt(CX, 0);
        this.chimneySmoke(CX, top + 40, -160, '#3b302c', 260);
        this.glowSprite(CX, top + 20, -140, 420, '#ff5a18', 0.22);
        break;
      }
      case 'lavaGlow': {
        // Lava glowing in far valleys: soft red light low on the horizon.
        for (const [x, z, size] of [[-900, -6200, 2600], [4400, -5600, 2200], [1500, -9800, 3200]] as const) {
          this.glowSprite(x, this.landY(x, z) + 120, z, size, '#ff4a10', 0.28);
        }
        break;
      }
    }
  }

  /** A blinking warning light. */
  beacon(x: number, y: number, z: number, color: string): void {
    const s = this.sprite(color, 90, 1);
    s.position.set(x, y, z);
    this.movers.push((t) => {
      s.material.opacity = Math.sin(t * 3) > 0.6 ? 1 : 0.08;
    });
  }

  glowSprite(x: number, y: number, z: number, size: number, color: string, opacity: number): THREE.Sprite {
    const s = this.sprite(color, size, opacity);
    s.position.set(x, y, z);
    return s;
  }

  private dot: THREE.Texture | null = null;

  private sprite(color: string, size: number, opacity: number): THREE.Sprite {
    this.dot ??= softDotTexture();
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.dot, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    s.scale.setScalar(size);
    this.group.add(s);
    return s;
  }

  private puff: THREE.Texture | null = null;

  /** A slow rising column of smoke from a chimney or a volcano, as a few looping sprites. */
  chimneySmoke(x: number, y: number, z: number, color: string, size = 140): void {
    this.puff ??= canvasTexture(128, 128, (c) => {
      const rnd = mulberry32(3);
      for (let i = 0; i < 10; i += 1) {
        const px = 40 + rnd() * 48;
        const py = 40 + rnd() * 48;
        const r = 18 + rnd() * 26;
        const g = c.createRadialGradient(px, py, 0, px, py, r);
        g.addColorStop(0, 'rgba(255,255,255,0.55)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, 128, 128);
      }
    });
    const n = this.quality.level === 'high' ? 9 : 5;
    const sprites: THREE.Sprite[] = [];
    for (let i = 0; i < n; i += 1) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.puff, color, transparent: true, depthWrite: false, fog: true }));
      this.group.add(s);
      sprites.push(s);
    }
    this.movers.push((t) => {
      sprites.forEach((s, i) => {
        const u = ((t * 0.06 + i / n) % 1);
        s.position.set(x + u * size * 3.2 + Math.sin(t * 0.4 + i) * size * 0.2, y + u * size * 7, z);
        s.scale.setScalar(size * (0.6 + u * 2.4));
        s.material.opacity = Math.sin(u * Math.PI) * 0.75;
        s.material.rotation = i + t * 0.05;
      });
    });
  }

  /** Junkyard: muddy water at the bottom of the river gorge, running back into the distance. */
  private gorgeWater(): void {
    const mat = new THREE.MeshStandardMaterial({ color: '#3f5a5a', roughness: 0.18, metalness: 0.3, emissive: '#16262a' });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(420, 6000), mat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(1800, -(GORGE_Y - 26 - WALK_OFFSET), -2950);
    this.group.add(water);
    this.movers.push((t) => {
      mat.emissiveIntensity = 0.9 + Math.sin(t * 1.3) * 0.1;
    });
  }

  /** Red Gorge: a silver river winding along the valley far behind. */
  private farRiver(): void {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 16; i += 1) {
      const z = -2400 - i * 500;
      const x = 1900 + Math.sin(i * 0.8) * 900;
      pts.push(new THREE.Vector3(x, this.landY(x, z) + 4, z));
    }
    const ribbon = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 60, 3),
      new THREE.MeshStandardMaterial({ color: '#8fb6c8', roughness: 0.15, metalness: 0.4, emissive: '#3c5a66', emissiveIntensity: 0.6 }),
    );
    ribbon.scale.y = 0.15;
    ribbon.position.y = pts[0]!.y * 0.85;
    this.group.add(ribbon);
  }

  /** Sky Islands: more floating islands out in the haze, some with waterfalls pouring off. */
  private skyIslands(hi: boolean): void {
    const rnd = mulberry32(404);
    const grass = C(this.art.ground.flat);
    const count = hi ? 10 : 6;
    for (let i = 0; i < count; i += 1) {
      const s = 0.5 + rnd() * 1.1;
      const x = -4000 + rnd() * 11600;
      const z = -4200 - rnd() * 10000;
      const y = -this.ground.averageSurface - 200 + (rnd() - 0.5) * 1200 + (-z) * 0.03;
      const r = 420 * s;
      const bits: THREE.BufferGeometry[] = [
        jitter(part(new THREE.CylinderGeometry(r, r * 0.92, 40 * s, 12), grass, { y: 0 }), 10 * s, i),
        jitter(part(new THREE.ConeGeometry(r * 0.95, r * 1.6, 12, 4), this.art.strata[1]!, { y: -20 * s - r * 0.8, rx: Math.PI }), 26 * s, i + 3),
      ];
      for (let k = 0; k < 4; k += 1) {
        const tx = (rnd() - 0.5) * r * 1.2;
        const tz = (rnd() - 0.5) * r * 1.2;
        bits.push(part(new THREE.CylinderGeometry(6 * s, 9 * s, 50 * s, 5), '#6b4a32', { x: tx, y: 40 * s, z: tz }));
        bits.push(jitter(part(new THREE.IcosahedronGeometry(42 * s, 0), '#4f8a3a', { x: tx, y: 90 * s, z: tz }), 4 * s, k));
      }
      const m = new THREE.Mesh(merged(bits, true), solid());
      m.position.set(x, y, z);
      m.rotation.y = rnd() * Math.PI;
      this.group.add(m);
      if (rnd() < 0.6) {
        const fall = new THREE.Mesh(
          new THREE.PlaneGeometry(60 * s, 1600 * s),
          new THREE.MeshBasicMaterial({ color: '#e8f6ff', transparent: true, opacity: 0.55, depthWrite: false, fog: true }),
        );
        fall.position.set(x + r * 0.6, y - 800 * s, z + r * 0.4);
        this.group.add(fall);
      }
    }
  }

  /** Sky Islands: a sea of cloud far below, so falling off has somewhere to fall to. */
  private cloudSea(): void {
    const tex = canvasTexture(512, 512, (c) => {
      const n = new Noise2D(31);
      const img = c.createImageData(512, 512);
      for (let y = 0; y < 512; y += 1) {
        for (let x = 0; x < 512; x += 1) {
          const v = n.fbm(x / 64, y / 64, 5, 8) + 0.5;
          const k = Math.min(1, Math.max(0, (v - 0.35) * 2.2));
          const i = (y * 512 + x) * 4;
          img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
          img.data[i + 3] = Math.round(k * 255);
        }
      }
      c.putImageData(img, 0, 0);
    });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(10, 4);
    this.textures.push(tex);
    for (const [y, op, speed] of [[-1700, 0.85, 0.004], [-1350, 0.4, 0.007]] as const) {
      const t = tex.clone();
      t.needsUpdate = true;
      this.textures.push(t);
      const mat = new THREE.MeshBasicMaterial({ map: t, color: '#ffffff', transparent: true, opacity: op, depthWrite: false, fog: true });
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(60000, 24000), mat);
      sea.rotation.x = -Math.PI / 2;
      sea.position.set(CX, y, -9000);
      this.group.add(sea);
      this.movers.push((time) => {
        t.offset.x = time * speed;
      });
    }
  }

  /** Moon Base: the Earth hanging in the black sky. */
  private planet(): void {
    const tex = canvasTexture(256, 256, (c) => {
      const n = new Noise2D(8);
      const img = c.createImageData(256, 256);
      for (let y = 0; y < 256; y += 1) {
        for (let x = 0; x < 256; x += 1) {
          const dx = (x - 128) / 120;
          const dy = (y - 128) / 120;
          const r = Math.hypot(dx, dy);
          const i = (y * 256 + x) * 4;
          if (r > 1) {
            const glow = Math.max(0, 1 - (r - 1) / 0.06);
            img.data[i] = 120; img.data[i + 1] = 170; img.data[i + 2] = 255; img.data[i + 3] = Math.round(glow * 120);
            continue;
          }
          const land = n.fbm(x / 40, y / 40, 4) > 0.05;
          const cloud = n.fbm(x / 22 + 7, y / 30, 4) > 0.12;
          let col = land ? [70, 130, 70] : [30, 80, 170];
          if (cloud) col = [235, 240, 248];
          // Lit from the right, the night side dark.
          const lit = Math.min(1, Math.max(0.06, dx * 0.9 + 0.35 - dy * 0.2));
          img.data[i] = col[0]! * lit; img.data[i + 1] = col[1]! * lit; img.data[i + 2] = col[2]! * lit; img.data[i + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);
    });
    this.textures.push(tex);
    const earth = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, fog: false, depthWrite: false }));
    earth.scale.setScalar(2600);
    earth.position.set(-2200, 4200, -20000);
    earth.renderOrder = -9;
    this.group.add(earth);
  }

  /** Moon Base: domes, a habitat block with lit windows, a dish and a landing pad behind the battlefield. */
  private moonBase(): void {
    const white = '#dfe3e8';
    const bits: THREE.BufferGeometry[] = [
      part(new THREE.SphereGeometry(180, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2), white, { x: 0 }),
      part(new THREE.SphereGeometry(110, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), white, { x: 330, z: 40 }),
      part(new THREE.CylinderGeometry(26, 26, 200, 10), '#b8bec6', { x: 160, y: 30, rz: Math.PI / 2 }),
      part(new THREE.BoxGeometry(320, 90, 120), '#c9ced4', { x: -330, y: 45 }),
      part(new THREE.CylinderGeometry(160, 170, 12, 20), '#5c5f66', { x: 700, y: 6 }),
      part(new THREE.CylinderGeometry(8, 8, 260, 6), '#8a8f96', { x: -560, y: 130 }),
      part(new THREE.SphereGeometry(70, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#e8ecf0', { x: -560, y: 250, rx: -0.9 }),
    ];
    const x = 1500;
    const z = -3600;
    this.add(merged(bits, true), x, z, { s: 1.2, dy: -8 });
    // Window strip and pad lights.
    const gy = this.landY(x, z);
    for (let i = 0; i < 7; i += 1) this.glowSprite(x - 330 * 1.2 - 150 + i * 50, gy + 60, z + 75, 40, '#ffd27a', 0.9);
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      this.beacon(x + 700 * 1.2 + Math.cos(a) * 190, gy + 20, z + Math.sin(a) * 190, i % 2 ? '#4ad8ff' : '#ffffff');
    }
  }

  /** Junkyard: a ruined city on the horizon, a few windows still lit. */
  private skyline(hi: boolean): void {
    const rnd = mulberry32(2024);
    const bits: THREE.BufferGeometry[] = [];
    const lights: [number, number, number][] = [];
    const n = hi ? 46 : 26;
    for (let i = 0; i < n; i += 1) {
      const x = -5000 + rnd() * 13600;
      const z = -4600 - rnd() * 6000;
      const w = 180 + rnd() * 320;
      const h = 300 + rnd() * 1500 * (1 - Math.abs(x - CX) / 11000);
      const gy = this.landY(x, z);
      const tone = 0.35 + rnd() * 0.25;
      const col = new THREE.Color('#6a5a58').multiplyScalar(tone * 2);
      const g = part(new THREE.BoxGeometry(w, h, w * 0.8), col, { x, y: gy + h / 2 - 20, z, rz: rnd() < 0.15 ? (rnd() - 0.5) * 0.2 : 0 });
      bits.push(g);
      if (rnd() < 0.3) bits.push(part(new THREE.BoxGeometry(w * 0.4, h * 0.25, w * 0.4), col, { x: x - w * 0.15, y: gy + h + h * 0.12 - 20, z }));
      for (let k = 0; k < 3; k += 1) if (rnd() < 0.5) lights.push([x + (rnd() - 0.5) * w * 0.8, gy + rnd() * h, z + w * 0.41]);
    }
    const m = new THREE.Mesh(merged(bits, true), solid());
    this.group.add(m);
    for (const [x, y, z] of lights) this.glowSprite(x, y, z, 26, '#ffcf7a', 0.75);
  }

  /** A few birds gliding in loose loops high over the battlefield. */
  private birds(count: number): void {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-9, 2, 0, 0, 0, 0, 0, 0, 0, 9, 2, 0, 0, 0, 0, 0, -1.5, 0], 3));
    const mat = new THREE.MeshBasicMaterial({ color: '#2a2622', side: THREE.DoubleSide, fog: true });
    const rnd = mulberry32(12);
    for (let i = 0; i < count; i += 1) {
      const b = new THREE.Mesh(geo, mat);
      const cx = rnd() * WORLD.width;
      const cy = -this.ground.averageSurface + 500 + rnd() * 500;
      const z = -500 - rnd() * 1500;
      const r = 300 + rnd() * 500;
      const sp = (0.05 + rnd() * 0.06) * (rnd() < 0.5 ? -1 : 1);
      const ph = rnd() * 10;
      b.scale.setScalar(1.6 + rnd());
      this.group.add(b);
      this.movers.push((t) => {
        const a = t * sp + ph;
        b.position.set(cx + Math.cos(a) * r, cy + Math.sin(a * 2) * 40, z + Math.sin(a) * r * 0.3);
        const flap = Math.sin(t * 9 + ph) * 0.5;
        b.scale.y = (1.6 + flap) * (sp < 0 ? 1 : 1);
        b.rotation.y = sp > 0 ? Math.PI : 0;
      });
    }
  }

  update(dt: number): void {
    this.time += dt;
    for (const m of this.movers) m(this.time, dt);
  }

  dispose(): void {
    for (const t of this.textures) t.dispose();
    this.dot?.dispose();
    this.puff?.dispose();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if ((m as THREE.Mesh).isMesh || (o as THREE.Sprite).isSprite) {
        m.geometry?.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
  }
}

function shadeHex(hex: string, amount: number): THREE.Color {
  const c = new THREE.Color(hex);
  return amount < 0 ? c.multiplyScalar(1 + amount) : c.lerp(new THREE.Color('#ffffff'), amount);
}
