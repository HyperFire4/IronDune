import * as THREE from 'three';
import { TANK } from '@irondune/shared';
import { part } from '../render/geometry';
import type { TankDesign } from './tankDesign';

const STEEL = '#59636a';
const DARK = '#2f363b';
const HAZARD = '#e8b52b';
const GLASS = '#7fd7ff';
const GRAV = '#7aa2ff';

/** Where kit pieces go: lists that TankModel merges into its meshes, plus the paint colours. */
export interface KitTarget {
  paint: THREE.Color;
  paintDark: THREE.Color;
  paintLight: THREE.Color;
  hullPaint: THREE.BufferGeometry[];
  hullMetal: THREE.BufferGeometry[];
  turretPaint: THREE.BufferGeometry[];
  turretMetal: THREE.BufferGeometry[];
  turretBase: number;
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0: number, r1: number, h: number, seg = 10) => new THREE.CylinderGeometry(r0, r1, h, seg);

/**
 * The bits that make each class look like itself. Kept low-poly (a few dozen boxes and cylinders,
 * all merged into the tank's existing meshes), so phones on Low draw them at no extra cost.
 */
export function addKit(d: TankDesign, k: KitTarget): void {
  const H = d.hull;
  const T = d.turret;
  const top = k.turretBase + T.height;
  const px = TANK.pivotX;
  const py = -TANK.pivotY;
  switch (d.kit) {
    case 'heavy': {
      // Thick front glacis slab, reactive-armour bricks on the turret and nose, smoke launchers.
      k.hullPaint.push(part(box(6, 16, H.width + 2), k.paintDark, { x: H.length / 2 - 6, y: H.bottom + 11, rz: -0.6 }));
      for (let i = 0; i < 4; i += 1) {
        k.hullPaint.push(part(box(3, 6, H.width / 4 - 1), k.paintLight, { x: H.length / 2 - 3.5, y: H.bottom + 14, z: -H.width * 0.375 + i * (H.width / 4), rz: -0.6 }));
      }
      for (const side of [-1, 1]) {
        k.turretPaint.push(part(box(T.length * 0.8, T.height * 0.8, 1.6), k.paintDark, { x: T.x - 2, y: k.turretBase + T.height * 0.5, z: side * (T.width / 2 + 1.4) }));
        for (let r = 0; r < 2; r += 1) {
          for (let c = 0; c < 4; c += 1) {
            k.turretPaint.push(part(box(T.length * 0.18, T.height * 0.34, 2), k.paintLight, {
              x: T.x - 2 - T.length * 0.3 + c * T.length * 0.2, y: k.turretBase + T.height * (0.3 + r * 0.4), z: side * (T.width / 2 + 2.6),
            }));
          }
        }
        for (let i = 0; i < 3; i += 1) {
          k.turretMetal.push(part(cyl(1.3, 1.3, 5, 8), DARK, { x: T.x + T.length / 2 - 8 - i * 3, y: top - 2, z: side * (T.width / 2 - 1), rz: 0.9, rx: side * 0.4 }));
        }
      }
      // Bolts along the hull
      for (let i = 0; i < 7; i += 1) k.hullMetal.push(part(cyl(0.9, 0.9, H.width + 0.6, 6), STEEL, { x: -H.length / 2 + 8 + i * 9, y: H.top - 2.5, rx: Math.PI / 2 }));
      break;
    }
    case 'gravity': {
      // v1.8: field coils round the gun's root (on the turret, so they turn with it), and a glowing
      // gravity core in a cage on the back deck.
      for (let i = 0; i < 2; i += 1) {
        k.turretMetal.push(part(new THREE.TorusGeometry(6.4, 1.5, 6, 14), DARK, { x: px + 1 + i * 4.5, y: py, ry: Math.PI / 2 }));
        k.turretMetal.push(part(new THREE.TorusGeometry(6.5, 0.6, 4, 14), GRAV, { x: px + 1 + i * 4.5, y: py, ry: Math.PI / 2 }));
      }
      const cx = -H.length / 2 + 14;
      const cy = H.top + 9;
      k.hullMetal.push(part(new THREE.SphereGeometry(6, 14, 10), GRAV, { x: cx, y: cy }));
      k.hullMetal.push(part(new THREE.TorusGeometry(9, 0.8, 6, 18), '#b9ccff', { x: cx, y: cy, rx: Math.PI / 2 }));
      for (const [dx, dz] of [[-7, -7], [7, -7], [-7, 7], [7, 7]] as const) {
        k.hullMetal.push(part(box(1.6, 18, 1.6), STEEL, { x: cx + dx, y: H.top + 9, z: dz }));
      }
      k.hullMetal.push(part(box(18, 1.6, 18), DARK, { x: cx, y: H.top + 18 }));
      k.hullMetal.push(part(box(18, 2, 18), DARK, { x: cx, y: H.top + 1 }));
      break;
    }
    case 'artillery': {
      // Recoil cylinders under the gun, a shell rack and two stabiliser spades folded at the back.
      for (const z of [-4.5, 4.5]) k.turretMetal.push(part(cyl(1.6, 1.6, 22, 8), STEEL, { x: px + 10, y: py - 5, z, rz: Math.PI / 2 }));
      for (let i = 0; i < 5; i += 1) {
        k.turretMetal.push(part(cyl(1.5, 1.5, 9, 8), '#c9a24a', { x: T.x - T.length / 2 + 4 + i * 3.4, y: k.turretBase + 5, z: -(T.width / 2 + 2), rx: 0 }));
      }
      for (const side of [-1, 1]) {
        k.hullMetal.push(part(box(3, 18, 8), DARK, { x: -H.length / 2 - 3, y: H.bottom + 6, z: side * 10, rz: -0.5 }));
        k.hullMetal.push(part(box(8, 2, 10), STEEL, { x: -H.length / 2 - 8, y: H.bottom - 1, z: side * 10, rz: -0.5 }));
      }
      k.turretPaint.push(part(box(8, 4, T.width + 2), k.paintDark, { x: T.x - T.length / 2 + 2, y: top + 1 }));
      break;
    }
    case 'sniper': {
      // A long scope on the turret with a glowing lens, and a camouflage net draped over the hull.
      k.turretMetal.push(part(cyl(2.2, 2.2, 24, 10), DARK, { x: T.x + 4, y: top + 4.5, z: 6, rz: Math.PI / 2 }));
      k.turretMetal.push(part(cyl(2.9, 2.9, 3, 10), DARK, { x: T.x + 16, y: top + 4.5, z: 6, rz: Math.PI / 2 }));
      k.turretMetal.push(part(cyl(2.1, 2.1, 0.6, 10), GLASS, { x: T.x + 17.8, y: top + 4.5, z: 6, rz: Math.PI / 2 }));
      k.turretMetal.push(part(box(3, 4, 2), DARK, { x: T.x + 4, y: top + 1.5, z: 6 }));
      for (let i = 0; i < 9; i += 1) {
        const x = -H.length / 2 + 6 + i * 6.6;
        k.hullPaint.push(part(new THREE.IcosahedronGeometry(3.2 + (i % 3), 0), i % 2 ? '#4f5a33' : '#6b6a3a', { x, y: H.top + 1.5, z: ((i * 7) % 11) - 5, sy: 0.5 }));
      }
      break;
    }
    case 'rocket': {
      // A four-tube missile pod on the turret side and launch rails on the back deck.
      const podX = T.x - 2;
      const podY = k.turretBase + T.height * 0.55;
      // A four-tube pod on each side of the turret, so it shows whichever way the tank faces.
      for (const podZ of [-(T.width / 2 + 6), T.width / 2 + 6]) {
        k.turretPaint.push(part(box(20, 12, 10), k.paintDark, { x: podX, y: podY, z: podZ }));
        k.turretPaint.push(part(box(20.4, 1.4, 10.4), '#e8b52b', { x: podX, y: podY + 3, z: podZ }));
        k.turretMetal.push(part(box(6, 3, 3), DARK, { x: podX - 4, y: podY - 5, z: podZ - Math.sign(podZ) * 4 }));
        for (const [dy, dz] of [[-2.8, -2.4], [2.8, -2.4], [-2.8, 2.4], [2.8, 2.4]] as const) {
          k.turretMetal.push(part(cyl(2, 2, 2, 8), DARK, { x: podX + 10.5, y: podY + dy, z: podZ + dz, rz: Math.PI / 2 }));
          k.turretMetal.push(part(new THREE.ConeGeometry(1.7, 3.5, 8), '#e2483a', { x: podX + 12.5, y: podY + dy, z: podZ + dz, rz: -Math.PI / 2 }));
        }
      }
      for (const z of [-7, 7]) {
        k.hullMetal.push(part(box(26, 1.6, 1.6), STEEL, { x: -H.length / 2 + 16, y: H.top + 3, z, rz: 0.22 }));
        k.hullMetal.push(part(cyl(1.6, 1.6, 20, 8), '#d9d2bd', { x: -H.length / 2 + 16, y: H.top + 5.2, z, rz: Math.PI / 2 + 0.22 }));
        k.hullMetal.push(part(new THREE.ConeGeometry(1.6, 4, 8), '#e2483a', { x: -H.length / 2 + 27.8, y: H.top + 7.8, z, rz: -Math.PI / 2 + 0.22 }));
      }
      break;
    }
    case 'engineer': {
      // A dozer blade on the front, a small crane on the back deck, a toolbox and an amber beacon.
      k.hullMetal.push(part(box(4, 18, H.width + 10), HAZARD, { x: H.length / 2 + 6, y: H.bottom + 7, rz: 0.12 }));
      for (let i = 0; i < 4; i += 1) k.hullMetal.push(part(box(4.2, 2.2, 4), '#1d2023', { x: H.length / 2 + 6.2, y: H.bottom + 2 + i * 4.6, z: -H.width / 2 - 1 + i * 9, rz: 0.12 }));
      for (const z of [-H.width / 2 + 3, H.width / 2 - 3]) k.hullMetal.push(part(box(16, 2, 2), DARK, { x: H.length / 2 - 2, y: H.bottom + 7, z, rz: -0.2 }));
      k.hullMetal.push(part(cyl(2.5, 3, 4, 10), DARK, { x: -H.length / 2 + 10, y: H.top + 2, z: 7 }));
      k.hullMetal.push(part(box(3, 26, 3), HAZARD, { x: -H.length / 2 + 14, y: H.top + 14, z: 7, rz: -0.55 }));
      k.hullMetal.push(part(box(2, 7, 1), DARK, { x: -H.length / 2 + 21, y: H.top + 21, z: 7 }));
      k.hullPaint.push(part(box(12, 6, 8), '#a0392e', { x: -H.length / 2 + 8, y: H.top + 3, z: -8 }));
      k.turretMetal.push(part(cyl(2, 2.2, 3.2, 10), '#ffb02b', { x: T.x - 6, y: top + 2, z: -6 }));
      break;
    }
    case 'flamer': {
      // Two big fuel tanks on the back deck with hoses to the turret, a pilot-light nozzle and heat shields.
      for (const z of [-7.5, 7.5]) {
        k.hullMetal.push(part(cyl(5.2, 5.2, 24, 12), '#b8322a', { x: -H.length / 2 + 16, y: H.top + 5.5, z, rz: Math.PI / 2 }));
        k.hullMetal.push(part(cyl(5.4, 5.4, 2.4, 12), DARK, { x: -H.length / 2 + 9, y: H.top + 5.5, z, rz: Math.PI / 2 }));
        k.hullMetal.push(part(cyl(5.4, 5.4, 2.4, 12), DARK, { x: -H.length / 2 + 23, y: H.top + 5.5, z, rz: Math.PI / 2 }));
        k.hullMetal.push(part(new THREE.SphereGeometry(5.2, 10, 6), '#b8322a', { x: -H.length / 2 + 4, y: H.top + 5.5, z }));
        k.hullMetal.push(part(new THREE.TorusGeometry(6, 0.9, 6, 10, Math.PI), DARK, { x: -H.length / 2 + 26, y: H.top + 6, z, ry: Math.PI / 2 }));
      }
      k.hullMetal.push(part(box(3, 3, 3), HAZARD, { x: -H.length / 2 + 16, y: H.top + 11.5, z: 0 }));
      // Pilot light under the barrel, and a hazard band on the turret.
      k.turretMetal.push(part(cyl(1.2, 1.2, 14, 8), STEEL, { x: px + 18, y: py - 4.5, z: 0, rz: Math.PI / 2 }));
      k.turretMetal.push(part(new THREE.SphereGeometry(1.6, 8, 6), '#ffb02b', { x: px + 25.5, y: py - 4.5, z: 0 }));
      k.turretPaint.push(part(box(T.length * 0.9, 2.2, T.width + 1), HAZARD, { x: T.x, y: k.turretBase + T.height * 0.45 }));
      for (const side of [-1, 1]) k.hullPaint.push(part(box(H.length * 0.5, 7, 1.4), k.paintDark, { x: 6, y: H.top - 5, z: side * (H.width / 2 + 0.9) }));
      break;
    }
    case 'driller': {
      // A huge drill bit on the nose (a cone ringed with cutting spirals), a hydraulic arm and an ore hopper.
      const nx = H.length / 2 + 4;
      const ny = H.bottom + (H.top - H.bottom) * 0.45;
      k.hullMetal.push(part(cyl(9, 9, 6, 12), DARK, { x: nx, y: ny, rz: Math.PI / 2 }));
      k.hullMetal.push(part(new THREE.ConeGeometry(8.5, 26, 12), '#b7bec4', { x: nx + 16, y: ny, rz: -Math.PI / 2 }));
      for (let i = 0; i < 4; i += 1) {
        k.hullMetal.push(part(new THREE.TorusGeometry(7.6 - i * 1.8, 0.9, 5, 12), HAZARD, { x: nx + 6 + i * 5, y: ny, ry: Math.PI / 2 }));
      }
      for (const z of [-H.width / 2 + 4, H.width / 2 - 4]) k.hullMetal.push(part(box(18, 3, 3), STEEL, { x: H.length / 2 - 6, y: ny + 7, z, rz: -0.25 }));
      // Ore hopper on the back deck, full of rocks.
      k.hullPaint.push(part(box(18, 8, H.width - 6), k.paintDark, { x: -H.length / 2 + 12, y: H.top + 4 }));
      for (let i = 0; i < 5; i += 1) {
        k.hullMetal.push(part(new THREE.IcosahedronGeometry(2.6 + (i % 2), 0), '#7a6a5a', { x: -H.length / 2 + 6 + i * 3, y: H.top + 9, z: ((i * 5) % 9) - 4 }));
      }
      k.turretMetal.push(part(cyl(2, 2.2, 3.2, 10), '#ffb02b', { x: T.x - 8, y: top + 2, z: 6 }));
      break;
    }
  }
}
