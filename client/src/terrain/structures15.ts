import * as THREE from 'three';
import type { Structure } from '@irondune/shared';
import { mulberry32 } from '../game/rng';
import { FRONT_Z, PLAY_HALF_DEPTH, WALK_OFFSET } from '../game/space';
import type { Quality } from '../game/quality';
import { boxUV, neonTexture, windowTextures } from '../render/cityTextures';
import { merged, part } from '../render/geometry';
import { canvasTexture } from '../render/textures';
import type { FallingPart } from './structures';

/**
 * v1.5 structures: Arctic Base ice slabs and research huts, City Rooftops buildings and walkways.
 * Each builder adds its meshes to the structure's group and lists what falls when it comes down.
 * For buildings and huts the first two parts must be the body box and the roof pieces, in that
 * order: the collapse animation sinks the body and rides the roof down on top of it.
 */
export interface Kit {
  group: THREE.Group;
  parts: FallingPart[];
  mats: THREE.MeshStandardMaterial[];
  cracks: THREE.MeshBasicMaterial[];
  middle: number;
}

const up = (yDown: number) => -(yDown - WALK_OFFSET);
const flat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true });

// ------------------------------------------------------------------ Arctic ice

let iceTex: THREE.CanvasTexture | null = null;
const crackTex: THREE.CanvasTexture[] = [];

/** Clear blue lake ice with bubbles and frost. Shared by every slab. */
function iceTexture(): THREE.CanvasTexture {
  iceTex ??= canvasTexture(256, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, '#d4eefa');
    g.addColorStop(1, '#a8d6ee');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
    const r = mulberry32(8);
    for (let i = 0; i < 160; i += 1) {
      c.fillStyle = `rgba(255,255,255,${0.15 + r() * 0.4})`;
      c.beginPath();
      c.arc(r() * 256, r() * 256, 1 + r() * 3, 0, Math.PI * 2);
      c.fill();
    }
    for (let i = 0; i < 20; i += 1) {
      c.strokeStyle = `rgba(255,255,255,${0.2 + r() * 0.3})`;
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(r() * 256, r() * 256);
      c.lineTo(r() * 256, r() * 256);
      c.stroke();
    }
  });
  iceTex.wrapS = iceTex.wrapT = THREE.RepeatWrapping;
  return iceTex;
}

/** Jagged cracks spreading from the middle, on a clear background. A few variants. */
function cracksTexture(k: number): THREE.CanvasTexture {
  if (crackTex[k]) return crackTex[k]!;
  const t = canvasTexture(256, 256, (c) => {
    const r = mulberry32(31 + k * 7);
    const branch = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
      c.lineWidth = w;
      c.beginPath();
      c.moveTo(x, y);
      let px = x;
      let py = y;
      for (let i = 0; i < 6; i += 1) {
        a += (r() - 0.5) * 0.9;
        px += Math.cos(a) * len / 6;
        py += Math.sin(a) * len / 6;
        c.lineTo(px, py);
        if (depth > 0 && r() < 0.35) {
          c.stroke();
          branch(px, py, a + (r() < 0.5 ? 1 : -1) * (0.6 + r() * 0.6), len * 0.5, w * 0.6, depth - 1);
          c.lineWidth = w;
          c.beginPath();
          c.moveTo(px, py);
        }
      }
      c.stroke();
    };
    c.strokeStyle = 'rgba(20,60,95,0.95)';
    c.shadowColor = 'rgba(255,255,255,0.9)';
    c.shadowBlur = 3;
    for (let i = 0; i < 7; i += 1) branch(128 + (r() - 0.5) * 40, 128 + (r() - 0.5) * 40, r() * Math.PI * 2, 120 + r() * 80, 3.2, 2);
  });
  crackTex[k] = t;
  return t;
}

/**
 * A slab of lake ice, as three chunks side by side so it breaks apart. Cracks show on the top and
 * the front edge as it takes damage. When it breaks the chunks tip up and slide under the water.
 */
export function buildIce(k: Kit, s: Structure, quality: Quality, rnd: () => number): void {
  const thick = 24;
  const z0 = FRONT_Z - 2;
  const z1 = -PLAY_HALF_DEPTH - 32;
  const depth = z0 - z1;
  const w = s.to - s.from + 1;
  const pieces = 3;
  const map = iceTexture();
  const mat = new THREE.MeshStandardMaterial({ map, color: '#e8f6ff', roughness: 0.4, metalness: 0, emissive: '#3b86b4', emissiveIntensity: 0.22, transparent: true, opacity: 0.96 });
  for (let i = 0; i < pieces; i += 1) {
    const cw = w / pieces;
    const cx = s.from + cw * (i + 0.5) - 0.5;
    const topUp = up(s.top(cx));
    const chunk = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.6, thick, depth), mat);
    body.position.y = -thick / 2;
    body.receiveShadow = true;
    body.castShadow = quality.shadows;
    chunk.add(body);
    // A thin frosty rim of snow along the back.
    const rim = new THREE.Mesh(new THREE.BoxGeometry(cw, 3, 8), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }));
    rim.position.set(0, 0.5, -depth / 2 + 6);
    chunk.add(rim);
    // Cracks on top and on the front face, hidden until it is hurt.
    const ctex = cracksTexture((s.id + i) % 4);
    for (const face of ['top', 'front'] as const) {
      const cm = new THREE.MeshBasicMaterial({ map: ctex, transparent: true, opacity: 0, depthWrite: false });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(face === 'top' ? cw : cw, face === 'top' ? depth : thick), cm);
      if (face === 'top') {
        plane.rotation.x = -Math.PI / 2;
        plane.position.y = 0.6;
      } else {
        plane.position.set(0, -thick / 2, depth / 2 + 0.6);
      }
      chunk.add(plane);
      k.cracks.push(cm);
    }
    chunk.position.set(cx, topUp, (z0 + z1) / 2);
    k.group.add(chunk);
    k.parts.push({ obj: chunk, vx: (i - 1) * 12, vy: 0, spin: (rnd() - 0.5) * 1.6 + (i - 1) * 0.6, delay: rnd() * 0.15 });
  }
}

// ------------------------------------------------------------------ Arctic huts

/** A red research module with a snowy roof, lit windows, a door and an aerial. Sinks when wrecked. */
export function buildHut(k: Kit, s: Structure, base: (x: number) => number, quality: Quality): void {
  const w = s.to - s.from + 2;
  const groundUp = Math.min(up(base(s.from)), up(base(s.to)), up(base(k.middle))) - 16;
  const roofUp = up(s.top(k.middle));
  const h = roofUp - groundUp;
  const depth = 120;
  const z = FRONT_Z - 6 - depth / 2;
  const red = s.id % 2 ? '#c8402c' : '#d9672b';
  const mat = new THREE.MeshStandardMaterial({ color: red, roughness: 0.6, metalness: 0.15 });
  k.mats.push(mat);
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), mat);
  body.position.set(k.middle, groundUp + h / 2, z);
  body.castShadow = quality.shadows;
  body.receiveShadow = true;
  k.group.add(body);
  const bits: THREE.BufferGeometry[] = [
    part(new THREE.BoxGeometry(w + 8, 10, depth + 8), '#f4f8fb', { y: 5 }), // snow on the roof
    part(new THREE.BoxGeometry(w + 2, 4, depth + 2), '#2a2e34', { y: -h * 0.52 }), // a dark band
    part(new THREE.BoxGeometry(18, 32, 2), '#3a3f46', { x: -w * 0.25, y: -h + 16, z: depth / 2 + 1 }),
    part(new THREE.BoxGeometry(14, 10, 1), '#ffd98a', { x: w * 0.18, y: -h * 0.35, z: depth / 2 + 1.5 }),
    part(new THREE.BoxGeometry(14, 10, 1), '#ffd98a', { x: w * 0.38, y: -h * 0.35, z: depth / 2 + 1.5 }),
    part(new THREE.CylinderGeometry(1, 1, 60, 4), '#3a3f46', { x: w * 0.3, y: 36, z: -20 }),
    part(new THREE.SphereGeometry(4, 8, 6), '#ff3b30', { x: w * 0.3, y: 66, z: -20 }),
    part(new THREE.CylinderGeometry(9, 9, 16, 10), '#c9cdd2', { x: -w * 0.2, y: 13, z: -25 }),
  ];
  const roof = new THREE.Mesh(merged(bits, true), flat());
  k.mats.push(roof.material as THREE.MeshStandardMaterial);
  roof.position.set(k.middle, roofUp, z);
  roof.castShadow = quality.shadows;
  k.group.add(roof);
  k.parts.push({ obj: body, vx: 0, vy: 0, spin: 0, delay: 0 }, { obj: roof, vx: 0, vy: 0, spin: 0, delay: 0 });
}

// ------------------------------------------------------------------ City buildings

const WALLS = ['#3c4254', '#4c3e3a', '#384a52', '#4a4250', '#52483c', '#3a3a46'];
const SIGNS: [string, string][] = [['HOTEL', '#ff4fa8'], ['BANK', '#4fe8ff'], ['NEWS', '#ffd24f'], ['GYM', '#4fff9a'], ['RADIO', '#8a7bff'], ['CAFE', '#ff9a3a']];

/**
 * A city building we fight on top of: a night facade full of windows (some lit), ledges every few
 * floors, and a busy roof (parapet, water tower, air-con units, a stair hut, an aerial with a red
 * light, sometimes a neon sign). Sinks into a cloud of dust when it collapses.
 */
export function buildBuilding(k: Kit, s: Structure, base: (x: number) => number, quality: Quality, rnd: () => number): void {
  const w = s.to - s.from + 2;
  const groundUp = Math.min(up(base(s.from)), up(base(s.to)), up(base(k.middle))) - 40;
  const roofUp = up(s.top(k.middle));
  const h = roofUp - groundUp;
  const depth = 160;
  const z = FRONT_Z - 6 - depth / 2;
  const wall = WALLS[s.id % WALLS.length]!;
  const { map, glow } = windowTextures(wall, 0.3 + (s.id % 3) * 0.1, 20 + (s.id % 5));
  const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: glow, emissive: '#ffffff', emissiveIntensity: 0.72, roughness: 0.85, metalness: 0.05 });
  k.mats.push(mat);
  const body = new THREE.Mesh(boxUV(w, h, depth, 22, rnd(), rnd()), mat);
  body.position.set(k.middle, groundUp + h / 2, z);
  body.castShadow = quality.shadows;
  body.receiveShadow = true;
  k.group.add(body);
  const bits: THREE.BufferGeometry[] = [];
  // Parapet round the roof, and the tar roof itself.
  bits.push(part(new THREE.BoxGeometry(w + 6, 10, 6), '#2c2e36', { y: 3, z: depth / 2 }));
  bits.push(part(new THREE.BoxGeometry(w + 6, 14, 6), '#2c2e36', { y: 5, z: -depth / 2 }));
  for (const sx of [-1, 1]) bits.push(part(new THREE.BoxGeometry(6, 14, depth), '#2c2e36', { x: sx * (w / 2 + 1), y: 5 }));
  // Ledges every few floors on the front.
  for (let y = -60; y > -h + 30; y -= 88) bits.push(part(new THREE.BoxGeometry(w + 4, 5, 5), '#22242c', { y, z: depth / 2 + 2.5 }));
  // Water tower on legs, at the back so it never hides a tank.
  const wx = (rnd() - 0.5) * w * 0.5;
  for (const [lx, lz] of [[-12, -12], [12, -12], [-12, 12], [12, 12]] as const) bits.push(part(new THREE.BoxGeometry(2.6, 30, 2.6), '#2a2a2e', { x: wx + lx, y: 15, z: -depth / 2 + 30 + lz }));
  bits.push(part(new THREE.CylinderGeometry(22, 22, 40, 12), '#6a4c36', { x: wx, y: 50, z: -depth / 2 + 30 }));
  bits.push(part(new THREE.ConeGeometry(24, 16, 12), '#4f3828', { x: wx, y: 78, z: -depth / 2 + 30 }));
  for (let i = 0; i < 3; i += 1) bits.push(part(new THREE.CylinderGeometry(22.4, 22.4, 1.6, 12), '#3a2a1e', { x: wx, y: 36 + i * 14, z: -depth / 2 + 30 }));
  // Air-con units and vents, also toward the back.
  for (let i = 0; i < 3; i += 1) {
    const ax = (rnd() - 0.5) * w * 0.8;
    bits.push(part(new THREE.BoxGeometry(26, 14, 20), '#7a7e86', { x: ax, y: 7, z: -depth / 2 + 60 + rnd() * 30 }));
    bits.push(part(new THREE.CylinderGeometry(7, 7, 1.5, 10), '#33363c', { x: ax, y: 14.5, z: -depth / 2 + 70 }));
  }
  // A stair hut with a lit door, and an aerial with a red warning light.
  const hx = -wx * 0.8;
  bits.push(part(new THREE.BoxGeometry(46, 40, 40), '#3a3c44', { x: hx, y: 20, z: -depth / 2 + 26 }));
  bits.push(part(new THREE.BoxGeometry(16, 26, 1), '#ffd98a', { x: hx, y: 15, z: -depth / 2 + 46.6 }));
  bits.push(part(new THREE.CylinderGeometry(1.2, 1.2, 110, 4), '#222226', { x: hx + 14, y: 95, z: -depth / 2 + 20 }));
  bits.push(part(new THREE.SphereGeometry(3.4, 6, 4), '#ff2a2a', { x: hx + 14, y: 151, z: -depth / 2 + 20 }));
  const roof = new THREE.Mesh(merged(bits, true), flat());
  k.mats.push(roof.material as THREE.MeshStandardMaterial);
  roof.position.set(k.middle, roofUp, z);
  roof.castShadow = quality.shadows;
  k.group.add(roof);
  k.parts.push({ obj: body, vx: 0, vy: 0, spin: 0, delay: 0 }, { obj: roof, vx: 0, vy: 0, spin: 0, delay: 0 });
  // Some buildings carry a neon sign on the front, below the roof line.
  if (s.id % 3 === 1) {
    const [text, color] = SIGNS[s.id % SIGNS.length]!;
    const sw = Math.min(w * 0.7, 180);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(sw, sw * 0.3), new THREE.MeshBasicMaterial({ map: neonTexture(text, color), transparent: true }));
    sign.position.set(k.middle, roofUp - 70, FRONT_Z - 6 + 1.2);
    k.group.add(sign);
    k.parts.push({ obj: sign, vx: 0, vy: 0, spin: 0, delay: 0 });
  }
}

/** A steel footbridge between two roofs, with railings and two little lamps. Falls when either building does. */
export function buildWalkway(k: Kit, s: Structure, quality: Quality): void {
  const x0 = s.from - 4;
  const x1 = s.to + 4;
  const ya = up(s.top(s.from));
  const yb = up(s.top(s.to));
  const len = Math.hypot(x1 - x0, yb - ya);
  const z0 = FRONT_Z - 8;
  const z1 = -PLAY_HALF_DEPTH - 30;
  const d = z0 - z1;
  const g: THREE.BufferGeometry[] = [
    part(new THREE.BoxGeometry(len, 7, d), '#565a64', { y: -3.5 }),
    part(new THREE.BoxGeometry(len, 4, 4), '#7a2e24', { y: -9, z: d / 2 - 2 }),
  ];
  for (const zz of [d / 2 - 2, -d / 2 + 2]) {
    g.push(part(new THREE.BoxGeometry(len, 2.4, 2.4), '#9aa0aa', { y: 26, z: zz }));
    for (let i = 0; i <= 4; i += 1) g.push(part(new THREE.BoxGeometry(2, 26, 2), '#9aa0aa', { x: -len / 2 + (i / 4) * len, y: 13, z: zz }));
  }
  g.push(part(new THREE.SphereGeometry(3, 6, 4), '#fff1b8', { x: -len / 2 + 4, y: 30, z: d / 2 - 2 }));
  g.push(part(new THREE.SphereGeometry(3, 6, 4), '#fff1b8', { x: len / 2 - 4, y: 30, z: d / 2 - 2 }));
  const mesh = new THREE.Mesh(merged(g, true), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.5, flatShading: true }));
  k.mats.push(mesh.material as THREE.MeshStandardMaterial);
  mesh.position.set((x0 + x1) / 2, (ya + yb) / 2, (z0 + z1) / 2);
  mesh.rotation.z = Math.atan2(yb - ya, x1 - x0);
  mesh.castShadow = quality.shadows;
  k.group.add(mesh);
  k.parts.push({ obj: mesh, vx: 0, vy: 0, spin: 0.8, delay: 0.12 });
}
