import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { jitter, merged as mergeParts, part } from '../render/geometry';
import { WORLD } from '@irondune/shared';
import { mulberry32 } from '../game/rng';
import { FRONT_Z, PLAY_HALF_DEPTH } from '../game/space';
import type { Quality } from '../game/quality';
import { GROUND_X0, GROUND_X1, type Ground } from './Ground';
import type { MapArt, PropKind } from './mapArt';

type Part = THREE.BufferGeometry;

function merged(parts: Part[]): THREE.BufferGeometry {
  const g = mergeParts(parts);
  g.computeVertexNormals();
  return g;
}

function build(kind: PropKind, art: MapArt): THREE.BufferGeometry {
  const rock = art.rock;
  switch (kind) {
    case 'cactus': {
      const green = '#5f8f47';
      const dark = '#4b7639';
      return merged([
        part(new THREE.CylinderGeometry(7, 8.5, 100, 9), green, { y: 50 }),
        part(new THREE.SphereGeometry(7, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2), green, { y: 100 }),
        part(new THREE.CylinderGeometry(4.6, 4.6, 18, 7), dark, { x: -12, y: 44, rz: Math.PI / 2 }),
        part(new THREE.CylinderGeometry(4.6, 4.6, 30, 7), dark, { x: -21, y: 58 }),
        part(new THREE.SphereGeometry(4.6, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), dark, { x: -21, y: 73 }),
        part(new THREE.CylinderGeometry(4.2, 4.2, 16, 7), dark, { x: 11, y: 62, rz: Math.PI / 2 }),
        part(new THREE.CylinderGeometry(4.2, 4.2, 22, 7), dark, { x: 19, y: 72 }),
        part(new THREE.SphereGeometry(4.2, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), dark, { x: 19, y: 83 }),
      ]);
    }
    case 'shrub':
      return merged([
        jitter(part(new THREE.IcosahedronGeometry(11, 0), '#8f8a4c', { y: 6, sy: 0.65 }), 1.5, 1),
        jitter(part(new THREE.IcosahedronGeometry(8, 0), '#6f6b38', { x: 9, y: 5, z: 3, sy: 0.7 }), 1.2, 2),
        jitter(part(new THREE.IcosahedronGeometry(7, 0), '#a39a58', { x: -8, y: 4, z: -2, sy: 0.7 }), 1.2, 3),
      ]);
    case 'rock':
      return merged([jitter(part(new THREE.DodecahedronGeometry(14, 0), rock, { y: 5, sx: 1.4, sy: 0.75 }), 2.5, 4)]);
    case 'boulder':
      return merged([
        jitter(part(new THREE.DodecahedronGeometry(24, 1), rock, { y: 12, sx: 1.25, sy: 0.85 }), 3.5, 5),
        jitter(part(new THREE.DodecahedronGeometry(11, 0), rock, { x: 26, y: 3, z: 8, sy: 0.7 }), 2, 6),
      ]);
    case 'snowrock':
      return merged([
        jitter(part(new THREE.DodecahedronGeometry(16, 0), '#7c8a96', { y: 6, sx: 1.35, sy: 0.8 }), 2.5, 7),
        jitter(part(new THREE.DodecahedronGeometry(14, 0), '#f4f8fb', { y: 13, sx: 1.25, sy: 0.32 }), 1.5, 8),
      ]);
    case 'pine': {
      const needles = '#2f5d48';
      const snow = '#f2f7fa';
      const tiers = [
        { r: 34, h: 46, y: 42 },
        { r: 28, h: 40, y: 68 },
        { r: 21, h: 34, y: 92 },
        { r: 13, h: 28, y: 114 },
      ];
      return merged([
        part(new THREE.CylinderGeometry(3, 4.5, 34, 6), '#5a4030', { y: 17 }),
        ...tiers.flatMap((t) => [
          part(new THREE.ConeGeometry(t.r, t.h, 8), needles, { y: t.y }),
          part(new THREE.ConeGeometry(t.r * 0.72, t.h * 0.42, 8), snow, { y: t.y + t.h * 0.33 }),
        ]),
      ]);
    }
    case 'hoodoo': {
      const band = '#d58e5c';
      return merged([
        jitter(part(new THREE.CylinderGeometry(11, 17, 50, 7), rock, { y: 25 }), 1.5, 9),
        jitter(part(new THREE.CylinderGeometry(8, 11, 36, 7), band, { y: 68 }), 1.2, 10),
        jitter(part(new THREE.CylinderGeometry(7, 8, 22, 7), rock, { y: 95 }), 1, 11),
        jitter(part(new THREE.DodecahedronGeometry(17, 0), '#7d3f27', { y: 112, sy: 0.45 }), 2, 12),
      ]);
    }
    case 'bush':
      return merged([
        jitter(part(new THREE.IcosahedronGeometry(13, 0), '#4f8f3a', { y: 9, sy: 0.75 }), 1.6, 21),
        jitter(part(new THREE.IcosahedronGeometry(9, 0), '#64a845', { x: 10, y: 7, z: 4, sy: 0.8 }), 1.2, 22),
        jitter(part(new THREE.IcosahedronGeometry(8, 0), '#3f7a30', { x: -9, y: 6, z: -3, sy: 0.8 }), 1.2, 23),
      ]);
    case 'flowers': {
      const bits: Part[] = [part(new THREE.IcosahedronGeometry(7, 0), '#5d9a3e', { y: 3, sx: 1.8, sy: 0.5 })];
      const cols = ['#f2e15a', '#ffffff', '#ef7aa8', '#9fd0ff'];
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        bits.push(part(new THREE.CylinderGeometry(0.5, 0.5, 9, 3), '#4c7a32', { x: Math.cos(a) * 7, y: 6, z: Math.sin(a) * 4 }));
        bits.push(part(new THREE.IcosahedronGeometry(2.2, 0), cols[i % cols.length]!, { x: Math.cos(a) * 7, y: 11, z: Math.sin(a) * 4 }));
      }
      return merged(bits);
    }
    case 'roundtree':
      return merged([
        part(new THREE.CylinderGeometry(3.5, 5.5, 46, 6), '#6b4a32', { y: 23 }),
        jitter(part(new THREE.IcosahedronGeometry(30, 1), '#4f8f3a', { y: 64 }), 3, 31),
        jitter(part(new THREE.IcosahedronGeometry(20, 0), '#67ab48', { x: 16, y: 76, z: 8 }), 2, 32),
        jitter(part(new THREE.IcosahedronGeometry(18, 0), '#3f7a30', { x: -16, y: 56, z: -6 }), 2, 33),
      ]);
    case 'moonrock':
      return merged([
        jitter(part(new THREE.DodecahedronGeometry(15, 0), '#9a9994', { y: 4, sx: 1.4, sy: 0.6 }), 3, 41),
        jitter(part(new THREE.DodecahedronGeometry(7, 0), '#7f7e7a', { x: 18, y: 2, z: 6, sy: 0.6 }), 1.5, 42),
      ]);
    case 'dish':
      return merged([
        part(new THREE.CylinderGeometry(2.5, 4, 40, 6), '#c9ccd2', { y: 20 }),
        part(new THREE.SphereGeometry(26, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2.6), '#e8eaee', { y: 46, rx: Math.PI + 0.7, sy: 0.5 }),
        part(new THREE.CylinderGeometry(1, 1, 24, 4), '#8a8f96', { y: 52, z: 8, rx: -0.7 }),
        part(new THREE.BoxGeometry(18, 8, 18), '#7d8188', { y: 4 }),
      ]);
    case 'tire':
      return merged([part(new THREE.TorusGeometry(11, 5, 6, 12), '#232323', { y: 5, rx: Math.PI / 2 + 0.15 }), part(new THREE.TorusGeometry(11, 5, 6, 12), '#2a2a2a', { x: 4, y: 14, rx: Math.PI / 2 - 0.2 })]);
    case 'barrel':
      return merged([
        part(new THREE.CylinderGeometry(9, 9, 26, 10), '#2f5f8a', { y: 13 }),
        part(new THREE.CylinderGeometry(9.4, 9.4, 2, 10), '#244a6a', { y: 8 }),
        part(new THREE.CylinderGeometry(9.4, 9.4, 2, 10), '#244a6a', { y: 19 }),
        part(new THREE.CylinderGeometry(9, 9, 26, 10), '#9a4a24', { x: 20, y: 9, rz: Math.PI / 2, ry: 0.4 }),
      ]);
    case 'scrapcar': {
      const body = '#7a3a2c';
      return merged([
        jitter(part(new THREE.BoxGeometry(70, 18, 34), body, { y: 15 }), 1.5, 51),
        jitter(part(new THREE.BoxGeometry(38, 16, 30), shadeColor(body, 0.8), { x: -4, y: 31 }), 1.5, 52),
        part(new THREE.CylinderGeometry(8, 8, 6, 8), '#1f1f1f', { x: -22, y: 7, z: 16, rx: Math.PI / 2 }),
        part(new THREE.CylinderGeometry(8, 8, 6, 8), '#1f1f1f', { x: 24, y: 5, z: 16, rx: Math.PI / 2, rz: 0.3 }),
        part(new THREE.BoxGeometry(30, 2, 28), '#2a2f36', { x: -4, y: 40 }),
      ]);
    }
    case 'basalt': {
      const bits: Part[] = [];
      for (let i = 0; i < 5; i += 1) {
        const h = 20 + i * 9 + (i % 2) * 14;
        bits.push(part(new THREE.CylinderGeometry(7, 7.5, h, 6), i % 2 ? '#3a3230' : '#2c2624', { x: -16 + i * 8, y: h / 2, z: (i % 2) * 6 }));
      }
      return merged(bits);
    }
    case 'charred': {
      const wood = '#1f1a18';
      return merged([
        part(new THREE.CylinderGeometry(2, 4.4, 60, 6), wood, { y: 30, rz: -0.12 }),
        part(new THREE.CylinderGeometry(1, 2, 26, 5), wood, { x: -8, y: 46, rz: 0.9 }),
        part(new THREE.CylinderGeometry(0.8, 1.6, 20, 5), wood, { x: 7, y: 54, rz: -0.8 }),
        part(new THREE.SphereGeometry(4, 6, 4), '#ff6a20', { x: 0, y: 2 }),
      ]);
    }
    case 'palm': {
      const trunk = '#8a6a48';
      const leaf = '#4f8f3a';
      const bits: Part[] = [];
      for (let k = 0; k < 7; k += 1) bits.push(part(new THREE.CylinderGeometry(4.2 - k * 0.3, 4.8 - k * 0.3, 16, 7), k % 2 ? trunk : '#76583b', { x: k * k * 0.5, y: 8 + k * 15, rz: -0.05 * k }));
      const top = { x: 24, y: 112 };
      for (let k = 0; k < 7; k += 1) {
        const a = (k / 7) * Math.PI * 2;
        bits.push(part(new THREE.BoxGeometry(46, 1.6, 10), k % 2 ? leaf : '#3f7a30', { x: top.x + Math.cos(a) * 20, y: top.y - 6, z: Math.sin(a) * 20, ry: -a, rz: -0.45 }));
      }
      bits.push(part(new THREE.SphereGeometry(4, 6, 4), '#5a3e22', { x: top.x + 3, y: top.y - 6, z: 3 }));
      bits.push(part(new THREE.SphereGeometry(4, 6, 4), '#5a3e22', { x: top.x - 3, y: top.y - 7, z: -2 }));
      return merged(bits);
    }
    case 'tombstone': {
      const stone = '#8d8d94';
      return merged([
        part(new THREE.BoxGeometry(20, 26, 6), stone, { y: 13, rz: 0.06 }),
        part(new THREE.CylinderGeometry(10, 10, 6, 10, 1, false, 0, Math.PI), stone, { y: 26, rx: Math.PI / 2, rz: 0.06 }),
        part(new THREE.BoxGeometry(26, 3, 12), '#4f6040', { y: 1.5 }),
      ]);
    }
    case 'fern': {
      const bits: Part[] = [];
      for (let k = 0; k < 6; k += 1) {
        const a = (k / 6) * Math.PI * 2;
        bits.push(part(new THREE.BoxGeometry(26, 1.2, 7), k % 2 ? '#3f8a3a' : '#2f6e30', { x: Math.cos(a) * 11, y: 7, z: Math.sin(a) * 11, ry: -a, rz: 0.5 }));
      }
      return merged(bits);
    }
    case 'jungletree': {
      const bits: Part[] = [
        part(new THREE.CylinderGeometry(5, 9, 120, 7), '#5a4330', { y: 60 }),
        part(new THREE.CylinderGeometry(1, 1.4, 90, 4), '#3f6a2c', { x: 9, y: 70, rz: 0.08 }),
      ];
      for (let k = 0; k < 4; k += 1) bits.push(jitter(part(new THREE.IcosahedronGeometry(26 + k * 4, 0), k % 2 ? '#2f6b34' : '#3c7d3a', { x: (k - 1.5) * 16, y: 124 + (k % 2) * 14, z: (k % 2) * 10 - 5 }), 4, k));
      return merged(bits);
    }
    case 'grass': {
      const bits: Part[] = [];
      for (let k = 0; k < 7; k += 1) bits.push(part(new THREE.ConeGeometry(2, 18 + (k % 3) * 6, 3), k % 2 ? '#7a9a48' : '#5f8a3a', { x: (k - 3) * 3, y: 9, z: (k % 2) * 4 - 2, rz: (k - 3) * 0.09 }));
      return merged(bits);
    }
    case 'fence': {
      const wood = '#6d5a48';
      return merged([
        part(new THREE.BoxGeometry(4, 34, 4), wood, { x: -20, y: 17, rz: 0.08 }),
        part(new THREE.BoxGeometry(4, 30, 4), wood, { x: 20, y: 15, rz: -0.12 }),
        part(new THREE.BoxGeometry(46, 4, 2), wood, { y: 24, rz: 0.06 }),
        part(new THREE.BoxGeometry(40, 4, 2), wood, { y: 12, x: -4, rz: -0.2 }),
      ]);
    }
    case 'crate': {
      const wood = '#8a6a44';
      return merged([
        part(new THREE.BoxGeometry(22, 22, 22), wood, { y: 11, ry: 0.3 }),
        part(new THREE.BoxGeometry(23, 3, 23), '#6a4f30', { y: 6, ry: 0.3 }),
        part(new THREE.BoxGeometry(23, 3, 23), '#6a4f30', { y: 17, ry: 0.3 }),
        part(new THREE.BoxGeometry(16, 16, 16), '#9a7a50', { x: 16, y: 8, ry: -0.2 }),
      ]);
    }
    case 'cross': {
      const stone = '#7d7d86';
      return merged([
        part(new THREE.BoxGeometry(5, 40, 5), stone, { y: 20, rz: 0.1 }),
        part(new THREE.BoxGeometry(22, 5, 5), stone, { x: 2.5, y: 28, rz: 0.1 }),
        part(new THREE.BoxGeometry(16, 3, 10), '#3f5038', { y: 1.5 }),
      ]);
    }
    case 'pumpkin': {
      const bits: Part[] = [];
      for (let k = 0; k < 5; k += 1) bits.push(part(new THREE.SphereGeometry(7, 8, 6), k % 2 ? '#e8762a' : '#d4621e', { x: Math.cos(k * 1.26) * 4, y: 7, z: Math.sin(k * 1.26) * 4, sy: 0.8 }));
      bits.push(part(new THREE.CylinderGeometry(1.2, 1.6, 5, 5), '#4a5a2a', { y: 15 }));
      return merged(bits);
    }
    case 'bigleaf': {
      // Elephant-ear plants: big drooping leaves on long stalks.
      const bits: Part[] = [];
      for (let k = 0; k < 7; k += 1) {
        const a = (k / 7) * Math.PI * 2 + k * 0.3;
        const h = 26 + (k % 3) * 12;
        bits.push(part(new THREE.CylinderGeometry(0.8, 1.2, h, 4), '#4f7a2c', { x: Math.cos(a) * 6, y: h / 2, z: Math.sin(a) * 6, rz: Math.cos(a) * 0.35, rx: -Math.sin(a) * 0.35 }));
        bits.push(part(new THREE.SphereGeometry(16, 6, 4), k % 2 ? '#2f7a34' : '#3d8f3a', { x: Math.cos(a) * 18, y: h + 2, z: Math.sin(a) * 18, sy: 0.12, sz: 0.6, ry: -a, rz: -0.4 }));
      }
      return merged(bits);
    }
    case 'haybale': {
      const bale = new THREE.CylinderGeometry(14, 14, 20, 12);
      return merged([
        part(bale, '#b0924a', { y: 12, rx: Math.PI / 2 }),
        part(new THREE.CylinderGeometry(14.4, 14.4, 2, 12), '#b8923e', { y: 14, z: 4, rx: Math.PI / 2 }),
        part(new THREE.CylinderGeometry(14.4, 14.4, 2, 12), '#b8923e', { y: 14, z: -4, rx: Math.PI / 2 }),
      ]);
    }
    // ---------------------------------------------------------------- v1.5
    case 'iceblock':
      // Broken slabs of lake ice pushed up on the shore, pale blue and see-through looking.
      return merged([
        jitter(part(new THREE.BoxGeometry(34, 14, 26), '#bfe6f7', { y: 6, rz: 0.35, ry: 0.4 }), 2.5, 11),
        jitter(part(new THREE.BoxGeometry(24, 10, 20), '#a6d8ef', { x: 18, y: 4, z: 6, rz: -0.5, ry: 1.1 }), 2, 12),
        jitter(part(new THREE.BoxGeometry(18, 22, 4), '#d6f1fb', { x: -14, y: 10, z: -4, rz: 0.25 }), 1.5, 13),
      ]);
    case 'snowpole':
      // A red and white marker pole with a little flag, the kind that marks a safe route on the ice.
      return merged([
        ...[0, 1, 2, 3, 4, 5].map((k) => part(new THREE.CylinderGeometry(1.6, 1.6, 10, 6), k % 2 ? '#f4f6f8' : '#d0342c', { y: 5 + k * 10 })),
        part(new THREE.BoxGeometry(14, 8, 0.8), '#ff8a2a', { x: 7, y: 54 }),
        part(new THREE.CylinderGeometry(6, 8, 4, 8), '#f4f8fb', { y: 1 }),
      ]);
    case 'hydrant':
      return merged([
        part(new THREE.CylinderGeometry(4.5, 5.5, 18, 10), '#d33a2c', { y: 9 }),
        part(new THREE.SphereGeometry(4.6, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#d33a2c', { y: 18 }),
        part(new THREE.CylinderGeometry(2, 2, 14, 8), '#b52e22', { y: 11, rz: Math.PI / 2 }),
        part(new THREE.CylinderGeometry(6.5, 6.5, 2, 10), '#8a2018', { y: 1 }),
      ]);
    case 'streetlamp':
      return merged([
        part(new THREE.CylinderGeometry(1.8, 2.6, 90, 8), '#2c2f36', { y: 45 }),
        part(new THREE.BoxGeometry(22, 2.4, 3), '#2c2f36', { x: 10, y: 89 }),
        part(new THREE.BoxGeometry(10, 4, 8), '#2c2f36', { x: 20, y: 87 }),
        part(new THREE.BoxGeometry(8, 1.2, 6), '#fff1b8', { x: 20, y: 84.5 }),
        part(new THREE.CylinderGeometry(4, 5, 4, 8), '#2c2f36', { y: 2 }),
      ]);
    // ---------------------------------------------------------------- v2.0 Candy Land
    case 'lollipop': {
      // A swirl lollipop: rings of two colours on a white stick, wrapped in a bow.
      const cols = [['#ff4f9a', '#fff1f7'], ['#4fc8ff', '#fffbe0'], ['#ffcf3a', '#ff5f5f'], ['#9a6bff', '#d6fff0']][Math.floor(Math.abs(Math.sin(rock.length)) * 4) % 4]!;
      const bits: Part[] = [part(new THREE.CylinderGeometry(1.6, 1.6, 60, 6), '#fbf6f0', { y: 30 })];
      for (let k = 0; k < 5; k += 1) {
        bits.push(part(new THREE.CylinderGeometry(22 - k * 4.4, 22 - k * 4.4, 5 + k * 0.4, 20), k % 2 ? cols[1]! : cols[0]!, { y: 80, rx: Math.PI / 2 }));
      }
      bits.push(part(new THREE.ConeGeometry(5, 8, 4), '#ff6fae', { x: -4, y: 58, rz: 1.2 }));
      bits.push(part(new THREE.ConeGeometry(5, 8, 4), '#ff6fae', { x: 4, y: 58, rz: -1.2 }));
      return merged(bits);
    }
    case 'candycane': {
      // Red and white stripes, and the hook at the top.
      const bits: Part[] = [];
      for (let k = 0; k < 8; k += 1) bits.push(part(new THREE.CylinderGeometry(3.4, 3.4, 9, 8), k % 2 ? '#fdf8f4' : '#e8283c', { y: 4.5 + k * 9 }));
      for (let k = 0; k < 7; k += 1) {
        const a = (k / 6) * Math.PI;
        bits.push(part(new THREE.SphereGeometry(3.6, 8, 6), k % 2 ? '#fdf8f4' : '#e8283c', { x: 9 - Math.cos(a) * 9, y: 72 + Math.sin(a) * 9 }));
      }
      return merged(bits);
    }
    case 'gumdrop': {
      // Sugar-coated gumdrops in a little heap.
      const g = (r: number, c: string, x: number, z: number) => part(new THREE.SphereGeometry(r, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), c, { x, z, sy: 1.15 });
      return merged([
        g(10, '#ff5f7e', 0, 0), g(8, '#6fe07a', 13, 5), g(7, '#ffd23f', -11, 4), g(6, '#8a6bff', 4, -11), g(5.5, '#ff9a3a', -6, -9),
      ]);
    }
    case 'cupcake': {
      // A fluted cake case, a swirl of frosting, sprinkles and a cherry.
      const bits: Part[] = [
        part(new THREE.CylinderGeometry(13, 10, 16, 14), '#c98a4a', { y: 8 }),
        part(new THREE.CylinderGeometry(14, 14, 7, 16), '#ffb3d6', { y: 19 }),
        part(new THREE.CylinderGeometry(10, 13, 7, 16), '#ffc6e0', { y: 25 }),
        part(new THREE.CylinderGeometry(5, 9.5, 8, 16), '#ffd8ea', { y: 31 }),
        part(new THREE.SphereGeometry(4.5, 10, 8), '#d4102c', { y: 38 }),
        part(new THREE.CylinderGeometry(0.5, 0.5, 7, 4), '#3a6a2a', { x: 1.5, y: 43, rz: -0.4 }),
      ];
      const sprinkle = ['#ffe44f', '#4fd2ff', '#7aff7a', '#ffffff'];
      for (let k = 0; k < 10; k += 1) {
        const a = k * 2.4;
        bits.push(part(new THREE.BoxGeometry(3, 1, 1), sprinkle[k % 4]!, { x: Math.cos(a) * 10, y: 23 + (k % 3) * 3, z: Math.sin(a) * 10, ry: a }));
      }
      return merged(bits);
    }
    case 'cottontree': {
      // A candy-floss tree: a striped trunk and fluffy pink and blue puffs.
      const bits: Part[] = [];
      for (let k = 0; k < 6; k += 1) bits.push(part(new THREE.CylinderGeometry(3, 3.6, 11, 8), k % 2 ? '#fff4e8' : '#ff7fb6', { y: 5.5 + k * 11 }));
      const puff = (r: number, c: string, x: number, y: number, z: number, seed: number) => jitter(part(new THREE.IcosahedronGeometry(r, 1), c, { x, y, z }), r * 0.08, seed);
      bits.push(puff(26, '#ffb8da', 0, 86, 0, 21), puff(18, '#b8e4ff', 18, 76, 6, 22), puff(17, '#ffd0e8', -19, 78, -4, 23), puff(15, '#d8c4ff', 4, 104, -6, 24));
      return merged(bits);
    }
    // ---------------------------------------------------------------- v2.0 Colosseum
    case 'brokencolumn': {
      // A toppled marble column in pieces, and a stump with its base.
      const marble = '#e6dccb';
      return merged([
        part(new THREE.BoxGeometry(34, 8, 34), '#d4c8b2', { y: 4 }),
        part(new THREE.CylinderGeometry(12, 13, 36, 12), marble, { y: 26 }),
        part(new THREE.CylinderGeometry(12, 12, 30, 12), marble, { x: 32, y: 12, z: 10, rz: Math.PI / 2, ry: 0.4 }),
        part(new THREE.CylinderGeometry(12, 12, 24, 12), '#ddd2be', { x: 64, y: 12, z: 18, rz: Math.PI / 2, ry: 0.7 }),
        part(new THREE.BoxGeometry(30, 10, 30), '#d8cdb8', { x: 86, y: 5, z: -6, ry: 0.5, rz: 0.15 }),
      ]);
    }
    case 'amphora': {
      // Clay amphorae, one fallen over.
      const pot = (c: string, at: { x?: number; y?: number; z?: number; rz?: number }) => {
        const pts = [[0, 0], [5, 2], [11, 10], [12, 20], [9, 30], [4, 34], [3.5, 40], [6, 42], [0, 42]].map(([r, y]) => new THREE.Vector2(r!, y!));
        return part(new THREE.LatheGeometry(pts, 12), c, at);
      };
      return merged([
        pot('#b8643a', { y: 0 }),
        pot('#a8552e', { x: 22, y: 0, z: 6 }),
        pot('#c27448', { x: -10, y: 10, z: 18, rz: Math.PI / 2 - 0.1 }),
        part(new THREE.BoxGeometry(6, 2, 9), '#8a4226', { x: 0, y: 25, z: 11 }),
      ]);
    }
    case 'brazier': {
      // A bronze fire bowl on three legs, heaped with glowing coals.
      const bits: Part[] = [];
      for (let k = 0; k < 3; k += 1) {
        const a = (k / 3) * Math.PI * 2;
        bits.push(part(new THREE.CylinderGeometry(1.4, 1.8, 40, 5), '#6b4a26', { x: Math.cos(a) * 8, y: 20, z: Math.sin(a) * 8, rx: Math.sin(a) * 0.2, rz: -Math.cos(a) * 0.2 }));
      }
      bits.push(part(new THREE.CylinderGeometry(16, 7, 12, 14), '#8a6230', { y: 44 }));
      bits.push(part(new THREE.CylinderGeometry(14, 14, 3, 14), '#ff7a1e', { y: 50 }));
      bits.push(part(new THREE.ConeGeometry(9, 22, 7), '#ffb02e', { y: 61 }));
      bits.push(part(new THREE.ConeGeometry(5, 18, 6), '#fff0a0', { y: 59, x: 3 }));
      return merged(bits);
    }
    case 'weaponrack': {
      // A wooden rack of spears and round shields.
      const bits: Part[] = [
        part(new THREE.BoxGeometry(46, 3, 3), '#6a4a2a', { y: 30 }),
        part(new THREE.BoxGeometry(3, 34, 3), '#6a4a2a', { x: -21, y: 17 }),
        part(new THREE.BoxGeometry(3, 34, 3), '#6a4a2a', { x: 21, y: 17 }),
      ];
      for (let k = 0; k < 4; k += 1) {
        bits.push(part(new THREE.CylinderGeometry(0.8, 0.8, 70, 4), '#8a6a42', { x: -15 + k * 10, y: 35, rz: 0.12 }));
        bits.push(part(new THREE.ConeGeometry(2, 8, 4), '#c8ccd2', { x: -15 + k * 10 - 4.2, y: 70 }));
      }
      bits.push(part(new THREE.CylinderGeometry(11, 11, 2.5, 16), '#b8302a', { x: -10, y: 16, z: 5, rx: Math.PI / 2 }));
      bits.push(part(new THREE.CylinderGeometry(3, 3, 3.5, 8), '#e0b040', { x: -10, y: 16, z: 6, rx: Math.PI / 2 }));
      bits.push(part(new THREE.CylinderGeometry(10, 10, 2.5, 16), '#2a4a8a', { x: 12, y: 15, z: 5, rx: Math.PI / 2 }));
      bits.push(part(new THREE.CylinderGeometry(3, 3, 3.5, 8), '#e0b040', { x: 12, y: 15, z: 6, rx: Math.PI / 2 }));
      return merged(bits);
    }
    case 'cypress': {
      // A tall, narrow Italian cypress.
      return merged([
        part(new THREE.CylinderGeometry(2.2, 3, 16, 6), '#5a4430', { y: 8 }),
        jitter(part(new THREE.SphereGeometry(15, 10, 10), '#2f4a2a', { y: 70, sy: 4.2 }), 1.4, 31),
        jitter(part(new THREE.SphereGeometry(11, 8, 8), '#3a5a32', { y: 92, x: 3, z: 4, sy: 3.4 }), 1.2, 32),
      ]);
    }
    // ---------------------------------------------------------------- v2.0 Lava Lake
    case 'obsidian':
      // Black volcanic glass: sharp shards pointing every way.
      return merged([
        jitter(part(new THREE.ConeGeometry(9, 46, 5), '#141216', { y: 20, rz: 0.2 }), 1.5, 41),
        jitter(part(new THREE.ConeGeometry(7, 30, 5), '#1e1a22', { x: 11, y: 12, z: 4, rz: -0.55 }), 1.2, 42),
        jitter(part(new THREE.ConeGeometry(6, 26, 4), '#2a2430', { x: -10, y: 10, z: -3, rz: 0.6 }), 1.2, 43),
        jitter(part(new THREE.DodecahedronGeometry(9, 0), '#18141a', { y: 3, sy: 0.5 }), 1.5, 44),
      ]);
    case 'emberrock':
      // A dark boulder split by cracks that still glow with heat.
      return merged([
        jitter(part(new THREE.DodecahedronGeometry(17, 1), '#2c2422', { y: 9, sx: 1.25, sy: 0.8 }), 2.6, 45),
        part(new THREE.BoxGeometry(30, 1.6, 2), '#ff6a1a', { y: 11, z: 14, rz: 0.2 }),
        part(new THREE.BoxGeometry(2, 14, 2), '#ffa23a', { x: -6, y: 9, z: 14.5, rz: 0.35 }),
        part(new THREE.BoxGeometry(18, 1.4, 2), '#ff5a14', { x: 6, y: 5, z: 15, rz: -0.25 }),
        jitter(part(new THREE.DodecahedronGeometry(7, 0), '#3a2e2a', { x: 22, y: 3, z: 6, sy: 0.7 }), 1.2, 46),
      ]);
    case 'deadtree': {
      const wood = '#7d6b5b';
      return merged([
        part(new THREE.CylinderGeometry(2.4, 4.6, 64, 6), wood, { y: 32, rz: 0.08 }),
        part(new THREE.CylinderGeometry(1.2, 2.2, 30, 5), wood, { x: 9, y: 52, rz: -0.9 }),
        part(new THREE.CylinderGeometry(1, 2, 24, 5), wood, { x: -8, y: 44, rz: 0.95, ry: 0.6 }),
        part(new THREE.CylinderGeometry(0.8, 1.6, 18, 5), wood, { x: 2, y: 70, z: 5, rx: 0.7 }),
      ]);
    }
  }
}

/** Small things that may sit just behind the battle line; tall ones stay further back so they never hide a tank. */
const SMALL: Record<PropKind, boolean> = {
  cactus: false, shrub: true, rock: true, pine: false, snowrock: true, hoodoo: false, boulder: false, deadtree: false,
  bush: true, flowers: true, roundtree: false, moonrock: true, dish: false, tire: true, barrel: true, scrapcar: false,
  basalt: true, charred: false,
  palm: false, tombstone: true, fern: true, jungletree: false, grass: true, fence: true,
  crate: true, cross: true, pumpkin: true, bigleaf: true, haybale: true,
  iceblock: true, snowpole: true, hydrant: true, streetlamp: false,
  lollipop: false, candycane: false, gumdrop: true, cupcake: true, cottontree: false,
  brokencolumn: true, amphora: true, brazier: false, weaponrack: true, cypress: false,
  obsidian: true, emberrock: true,
};

function shadeColor(hex: string, k: number): THREE.Color {
  return new THREE.Color(hex).multiplyScalar(k);
}

/** Scatters the map's props around the battlefield. One instanced mesh (one draw call) per kind. */
export function makeProps(ground: Ground, art: MapArt, quality: Quality): THREE.Group {
  const group = new THREE.Group();
  const rnd = mulberry32(4242);
  const total = Math.round(300 * quality.propDensity);
  const weightSum = art.props.reduce((a, p) => a + p.weight, 0);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0 });
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const tint = new THREE.Color();
  for (const p of art.props) {
    const count = Math.round((total * p.weight) / weightSum);
    if (count < 1) continue;
    const mesh = new THREE.InstancedMesh(build(p.kind, art), mat, count);
    let placed = 0;
    for (let i = 0; i < count; i += 1) {
      const small = SMALL[p.kind];
      const near = small ? 1 - rnd() ** 0.7 : rnd() ** 1.4;
      // Floating islands are shallow: everything has to fit on them.
      let z = ground.islands
        ? -PLAY_HALF_DEPTH - (small ? 16 : 60) - rnd() * (small ? 200 : 170)
        : small ? -PLAY_HALF_DEPTH - 22 - near * 420 : -260 - near * 1100;
      let x = GROUND_X0 + 150 + rnd() * (GROUND_X1 - GROUND_X0 - 300);
      if (!ground.hasGround(x, z) || ground.heightAt(x, z) < -2000) {
        // Try again somewhere else, a few times, then give up on this one.
        let ok = false;
        for (let k = 0; k < 6 && !ok; k += 1) {
          x = -300 + rnd() * (WORLD.width + 600);
          z = -PLAY_HALF_DEPTH - 16 - rnd() * 200;
          ok = ground.hasGround(x, z) && ground.heightAt(x, z) > -2000;
        }
        if (!ok) continue;
      }
      const s = (small ? 0.55 + rnd() * 0.7 : 0.5 + rnd() * 0.45) * (1 + Math.max(0, -z - 500) / 1100);
      e.set((rnd() - 0.5) * 0.12, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.12);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(x, ground.heightAt(x, z) - 2 * s, z), q, new THREE.Vector3(s, s * (0.85 + rnd() * 0.3), s));
      mesh.setMatrixAt(placed, m);
      mesh.setColorAt(placed, tint.setScalar(0.85 + rnd() * 0.25));
      placed += 1;
    }
    mesh.count = placed;
    mesh.castShadow = quality.shadows;
    mesh.receiveShadow = quality.shadows;
    group.add(mesh);
  }
  // Sky Islands has no border flags (v1.3): the island ends are the edge, and past them you fall.
  if (!ground.islands) group.add(makeBoundary(ground));
  return group;
}

/** Striped posts with pennants at both edges of the playable area. */
function makeBoundary(ground: Ground): THREE.Group {
  const g = new THREE.Group();
  const stripes: Part[] = [];
  for (let k = 0; k < 6; k += 1) {
    stripes.push(part(new THREE.CylinderGeometry(2.6, 2.6, 11, 8), k % 2 ? '#1c1f22' : '#e8792b', { y: 5.5 + k * 11 }));
  }
  stripes.push(part(new THREE.SphereGeometry(3.6, 8, 6), '#f5c542', { y: 68 }));
  const post = mergeGeometries(stripes)!;
  const flag = new THREE.BufferGeometry();
  flag.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 64, 0, 0, 46, 0, 26, 55, 0]), 3));
  flag.computeVertexNormals();
  const postMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const flagMat = new THREE.MeshStandardMaterial({ color: '#e8792b', side: THREE.DoubleSide, roughness: 0.8, emissive: '#5a2408' });
  for (const x of [0, WORLD.width]) {
    for (const z of [-PLAY_HALF_DEPTH - 10, FRONT_Z - 6]) {
      const p = new THREE.Mesh(post, postMat);
      p.position.set(x, ground.heightAt(x, z) - 1, z);
      p.castShadow = true;
      const f = new THREE.Mesh(flag, flagMat);
      f.scale.x = x === 0 ? -1 : 1;
      p.add(f);
      g.add(p);
    }
  }
  return g;
}
