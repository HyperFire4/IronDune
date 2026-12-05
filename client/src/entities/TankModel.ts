import * as THREE from 'three';
import { TANK } from '@irondune/shared';
import { shade } from '../game/colors';
import { merged, part } from '../render/geometry';
import type { TankDesign } from './tankDesign';
import { addKit } from './tankKits';

const RUBBER = '#1d2023';
const STEEL = '#59636a';
const DARK_STEEL = '#2f363b';
const CREAM = '#f1e4c2';

export interface TankParts {
  /** Everything that turns with the tank. */
  body: THREE.Group;
  /** Turret, gun and antenna together, so a fatal hit can throw them off the hull. */
  turret: THREE.Group;
  /** Rotates to elevate the gun; sits exactly at the rules' barrel pivot. */
  gun: THREE.Group;
  /** The barrel itself, slid back on recoil. */
  barrel: THREE.Object3D;
  wheels: THREE.Object3D[];
  wheelRadius: number;
  antenna: THREE.Object3D | null;
  /** Painted and metal materials: flashed when hit, darkened when wrecked. */
  materials: THREE.MeshStandardMaterial[];
  lights: THREE.MeshBasicMaterial | null;
  /** Where exhaust smoke comes out, in body space. */
  exhaust: THREE.Vector3;
  /** Colour of the soft edge glow that lifts the tank off the background (black = none). */
  rim: { value: THREE.Color };
}

/**
 * Adds a soft glow on the edges that face away from the camera (a fresnel rim), so tanks read
 * clearly against busy ground. One line of shader maths, so it is the same cost on Low and High.
 */
function addRim(mat: THREE.MeshStandardMaterial, rim: { value: THREE.Color }): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRim = rim;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRim;')
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n  float rimF = 1.0 - saturate(dot(normal, normalize(vViewPosition)));\n  totalEmissiveRadiance += uRim * rimF * rimF * rimF;',
      );
  };
  mat.customProgramCacheKey = () => 'tank-rim';
}

/** A rounded side profile pushed out into 3D, with bevelled edges that catch the light. */
function extrude(shape: THREE.Shape, depth: number, bevel: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 2,
    curveSegments: 10,
  });
  g.translate(0, 0, -(depth - bevel * 2) / 2);
  return g;
}

function hullShape(d: TankDesign): THREE.Shape {
  const { length: L, bottom: b, top: t, nose } = d.hull;
  const h = t - b;
  const s = new THREE.Shape();
  s.moveTo(-L / 2 + 4, b);
  s.lineTo(L / 2 - 8, b);
  s.lineTo(L / 2, b + h * 0.42);
  s.lineTo(L / 2 - nose, t);
  s.lineTo(-L / 2 + 2, t);
  s.lineTo(-L / 2, t - 3);
  s.lineTo(-L / 2, b + h * 0.35);
  s.closePath();
  return s;
}

function turretShape(d: TankDesign, base: number): THREE.Shape {
  const { length: l, height: h, x, shape } = d.turret;
  const s = new THREE.Shape();
  const x0 = x - l / 2;
  const x1 = x + l / 2;
  s.moveTo(x0 + 2, base);
  s.lineTo(x1 - 2, base);
  if (shape === 'box') {
    s.lineTo(x1, base + h * 0.75);
    s.lineTo(x1 - 4, base + h);
    s.lineTo(x0 + 3, base + h);
    s.lineTo(x0, base + h * 0.6);
  } else if (shape === 'wedge') {
    s.lineTo(x1, base + h * 0.35);
    s.lineTo(x1 - l * 0.35, base + h);
    s.lineTo(x0 + 2, base + h * 0.92);
    s.lineTo(x0, base + h * 0.4);
  } else {
    s.quadraticCurveTo(x1 + 2, base + h * 0.45, x1 - l * 0.22, base + h * 0.92);
    s.quadraticCurveTo(x + 1, base + h * 1.08, x0 + l * 0.18, base + h * 0.95);
    s.quadraticCurveTo(x0 - 1, base + h * 0.75, x0, base + h * 0.3);
  }
  s.closePath();
  return s;
}

/**
 * Side outline of a track run (v1.3): a flat run on the ground, the idler and drive sprocket
 * raised at the ends, and a straight top run. Reads as a real tread instead of a capsule.
 */
function trackShape(L: number, H: number): THREE.Shape {
  const r = H * 0.46; // idler / sprocket radius
  const cy = H - r;
  const foot = H * 0.75; // where the ground run starts curving up
  const s = new THREE.Shape();
  s.moveTo(-L / 2 + foot, 0);
  s.lineTo(L / 2 - foot, 0);
  s.lineTo(L / 2 - r * 0.55, cy - r * 0.83);
  s.absarc(L / 2 - r, cy, r, -0.98, Math.PI / 2, false);
  s.lineTo(-L / 2 + r, H);
  s.absarc(-L / 2 + r, cy, r, Math.PI / 2, Math.PI + 0.98, false);
  s.lineTo(-L / 2 + foot, 0);
  return s;
}

function star(r: number): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i += 1) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.42 : r;
    if (i === 0) s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  s.closePath();
  return s;
}

/**
 * Baked shading (v1.3): darkens vertex colours toward the bottom of the tank, like light blocked
 * by the hull and tracks. Free at run time (it is just the colours), and it makes the flat paint
 * look solid on Low too, where there are no real shadows.
 */
function shadeByHeight(g: THREE.BufferGeometry, y0: number, y1: number, low: number): THREE.BufferGeometry {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = g.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (!col) return g;
  for (let i = 0; i < pos.count; i += 1) {
    const t = Math.min(1, Math.max(0, (pos.getY(i) - y0) / (y1 - y0)));
    const k = low + (1 - low) * t * t * (3 - 2 * t);
    col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
  }
  col.needsUpdate = true;
  return g;
}

/**
 * Builds a stylised tank from a design and a player colour. Static parts are merged into one mesh
 * per material; the gun, wheels and antenna are separate so they can move.
 */
export function buildTank(design: TankDesign, color: string): TankParts {
  const d = design;
  const paint = new THREE.Color(color);
  const paintDark = new THREE.Color(shade(color, -0.32));
  const paintLight = new THREE.Color(shade(color, 0.18));
  const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.18 });
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.7 });
  const rim = { value: new THREE.Color(0, 0, 0) };
  addRim(painted, rim);
  addRim(metal, rim);
  const body = new THREE.Group();

  const T = d.tracks;
  const H = d.hull;
  const turretBase = H.top - 1;
  const paintParts: THREE.BufferGeometry[] = [];
  const metalParts: THREE.BufferGeometry[] = [];
  const turretPaint: THREE.BufferGeometry[] = [];
  const turretMetal: THREE.BufferGeometry[] = [];
  const turret = new THREE.Group();

  // Hull
  paintParts.push(part(extrude(hullShape(d), H.width, 1.6), paint));
  // Lower hull band, darker
  paintParts.push(part(new THREE.BoxGeometry(H.length - 10, 5, H.width - 2), paintDark, { y: H.bottom + 2.5 }));
  // v1.3 detail: a light trim along the top edges, a glacis plate line, tow hooks and spare track links.
  const h = H.top - H.bottom;
  for (const side of [-1, 1]) {
    paintParts.push(part(new THREE.BoxGeometry(H.length - H.nose - 2, 0.9, 1.2), paintLight, { x: -H.nose / 2 - 1, y: H.top - 0.2, z: side * (H.width / 2 + 0.3) }));
    metalParts.push(part(new THREE.BoxGeometry(3, 2.2, 2), DARK_STEEL, { x: H.length / 2 - 4, y: H.bottom + 1, z: side * (H.width / 2 - 5) }));
    metalParts.push(part(new THREE.BoxGeometry(3, 2.2, 2), DARK_STEEL, { x: -H.length / 2 + 1, y: H.bottom + 2, z: side * (H.width / 2 - 5) }));
  }
  const glacis = Math.atan2(h * 0.58, H.nose - 8);
  const gx = H.length / 2 - (H.nose + 8) / 2 + 3.5;
  const gy = H.bottom + h * 0.71;
  paintParts.push(part(new THREE.BoxGeometry(0.8, 0.8, H.width - 4), paintDark, { x: gx, y: gy, rz: glacis }));
  if (d.extras.stowage) {
    for (let k = -1; k <= 1; k += 1) {
      metalParts.push(part(new THREE.BoxGeometry(5, 1.6, 6), '#3a4045', { x: gx - 1.2, y: gy + 1.2, z: k * 7, rz: glacis - Math.PI / 2 + Math.PI / 2 }));
    }
  }
  // Engine deck grille and stowage
  for (let k = 0; k < 4; k += 1) {
    metalParts.push(part(new THREE.BoxGeometry(2, 1.2, H.width * 0.5), DARK_STEEL, { x: -H.length / 2 + 8 + k * 3.4, y: H.top + 0.4 }));
  }
  metalParts.push(part(new THREE.BoxGeometry(15, 0.6, H.width * 0.56), '#20262a', { x: -H.length / 2 + 13, y: H.top + 0.1 }));
  if (d.extras.stowage) {
    paintParts.push(part(new THREE.BoxGeometry(12, 7, H.width * 0.75), paintDark, { x: -H.length / 2 + 4, y: H.top + 3, rz: 0.05 }));
    metalParts.push(part(new THREE.BoxGeometry(12.4, 1, H.width * 0.77), DARK_STEEL, { x: -H.length / 2 + 4, y: H.top + 5 }));
    // A jerrycan and a rolled tarp on the back deck.
    paintParts.push(part(new THREE.BoxGeometry(5, 6, 3.4), '#5d6b3a', { x: -H.length / 2 + 14, y: H.top + 3, z: H.width / 2 - 3 }));
    paintParts.push(part(new THREE.CylinderGeometry(2.4, 2.4, H.width * 0.6, 8), '#7c7457', { x: -H.length / 2 + 13, y: H.top + 2.4, z: -2, rx: Math.PI / 2 }));
  }

  // Tracks: a rubber belt with steel links on the top and ground runs, fenders and side skirts over them
  const trackPaint: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const z = side * T.gap;
    const belt = extrude(trackShape(T.length, T.height), T.width, 1.2);
    belt.translate(0, 0, z);
    trackPaint.push(part(belt, RUBBER));
    // Link plates: across the top run, and as lugs on the outer face along both runs.
    const runTop = T.length - T.height * 1.1;
    const runLow = T.length - T.height * 1.6;
    const links = Math.max(8, Math.floor(T.length / 4.6));
    for (let k = 0; k < links; k += 1) {
      const u = k / (links - 1) - 0.5;
      trackPaint.push(part(new THREE.BoxGeometry(2, 1.1, T.width + 0.6), '#2c3135', { x: u * runTop, y: T.height + 0.25, z }));
      trackPaint.push(part(new THREE.BoxGeometry(1.7, 2.4, 0.7), '#3a4045', { x: u * runTop, y: T.height - 1.3, z: z + side * (T.width / 2 + 0.25) }));
      trackPaint.push(part(new THREE.BoxGeometry(1.7, 2.4, 0.7), '#3a4045', { x: u * runLow, y: 1.3, z: z + side * (T.width / 2 + 0.25) }));
    }
    // Fender: a thin plate over the whole track, with a mudguard bent down at the front.
    const fw = T.width + 2.4;
    paintParts.push(part(new THREE.BoxGeometry(T.length * 0.94, 1.3, fw), paint, { x: -T.length * 0.02, y: T.height + 1.6, z }));
    paintParts.push(part(new THREE.BoxGeometry(6, 1.3, fw), paint, { x: T.length * 0.47, y: T.height - 0.6, z, rz: -0.7 }));
    metalParts.push(part(new THREE.BoxGeometry(T.length * 0.94, 0.5, 0.6), DARK_STEEL, { x: -T.length * 0.02, y: T.height + 2.3, z: z + side * (fw / 2 - 0.2) }));
    if (d.extras.skirts) {
      paintParts.push(part(new THREE.BoxGeometry(T.length * 0.86, 7.5, 1.6), paint, { y: T.height - 1.8, z: z + side * (T.width / 2 + 1.1) }));
      paintParts.push(part(new THREE.BoxGeometry(T.length * 0.86, 1.4, 1.8), paintLight, { y: T.height + 1.6, z: z + side * (T.width / 2 + 1.1) }));
      // Skirt panels are separate plates: dark seams between them.
      for (let k = 1; k < 5; k += 1) {
        paintParts.push(part(new THREE.BoxGeometry(0.6, 7.2, 1.9), paintDark, { x: -T.length * 0.43 + k * T.length * 0.172, y: T.height - 1.8, z: z + side * (T.width / 2 + 1.15) }));
      }
      for (let k = 0; k < 6; k += 1) {
        metalParts.push(part(new THREE.CylinderGeometry(0.7, 0.7, 0.8, 6), STEEL, { x: -T.length * 0.38 + k * T.length * 0.152, y: T.height - 0.6, z: z + side * (T.width / 2 + 2), rx: Math.PI / 2 }));
      }
    }
    // Drive sprocket (with teeth) at the back, idler at the front
    const sr = T.height * 0.4;
    for (const ex of [-1, 1]) {
      const cx = ex * (T.length / 2 - T.height * 0.46);
      metalParts.push(part(new THREE.CylinderGeometry(sr, sr, T.width + 1.4, 12), DARK_STEEL, { x: cx, y: T.height * 0.54, z, rx: Math.PI / 2 }));
      metalParts.push(part(new THREE.CylinderGeometry(sr * 0.45, sr * 0.45, T.width + 2.2, 8), STEEL, { x: cx, y: T.height * 0.54, z, rx: Math.PI / 2 }));
      if (ex < 0) {
        for (let k = 0; k < 6; k += 1) {
          const a = (k / 6) * Math.PI * 2;
          metalParts.push(part(new THREE.BoxGeometry(1.4, 1.4, T.width + 1.8), '#6d777d', { x: cx + Math.cos(a) * sr, y: T.height * 0.54 + Math.sin(a) * sr, z, rz: a }));
        }
      }
    }
  }
  const trackMesh = new THREE.Mesh(shadeByHeight(merged(trackPaint), 0, T.height + 2, 0.6), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.05 }));

  // Road wheels: each its own mesh so they can roll
  const wheelR = T.height * 0.38;
  const wheelGeo = merged([
    part(new THREE.CylinderGeometry(wheelR, wheelR, 2.2, 16), '#23272a', { rx: Math.PI / 2 }),
    part(new THREE.CylinderGeometry(wheelR * 0.8, wheelR * 0.8, 2.6, 16), '#4a5257', { rx: Math.PI / 2 }),
    part(new THREE.CylinderGeometry(wheelR * 0.34, wheelR * 0.34, 3.2, 8), '#9aa3a8', { rx: Math.PI / 2 }),
    part(new THREE.BoxGeometry(wheelR * 1.4, 0.9, 2.9), '#6d777d'),
    part(new THREE.BoxGeometry(0.9, wheelR * 1.4, 2.9), '#6d777d'),
  ]);
  const wheels: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    for (let k = 0; k < T.wheels; k += 1) {
      const w = new THREE.Mesh(wheelGeo, metal);
      const span = T.length - T.height * 2.2;
      w.position.set(-span / 2 + (k * span) / (T.wheels - 1), T.height * 0.4, side * (T.gap + T.width / 2 + 0.2));
      wheels.push(w);
      body.add(w);
    }
  }

  // Turret
  turretPaint.push(part(extrude(turretShape(d, turretBase), d.turret.width, 2.6), paint));
  turretPaint.push(part(new THREE.CylinderGeometry(d.turret.width * 0.48, d.turret.width * 0.52, 3, 16), paintDark, { x: d.turret.x, y: turretBase + 1 }));
  {
    // v1.3 detail: a bustle box on the back, a lighter roof plate, a loader's hatch, vision blocks and grab rails.
    const tl = d.turret.length;
    const tw = d.turret.width;
    const top = turretBase + d.turret.height;
    const back = d.turret.x - tl / 2;
    turretPaint.push(part(new THREE.BoxGeometry(9, d.turret.height * 0.55, tw * 0.82), paintDark, { x: back - 2.5, y: turretBase + d.turret.height * 0.45 }));
    turretMetal.push(part(new THREE.BoxGeometry(9.4, 0.7, tw * 0.84), DARK_STEEL, { x: back - 2.5, y: turretBase + d.turret.height * 0.72 }));
    turretPaint.push(part(new THREE.BoxGeometry(tl * 0.5, 0.8, tw * 0.62), paintLight, { x: d.turret.x - tl * 0.05, y: top - 0.1 }));
    turretMetal.push(part(new THREE.CylinderGeometry(3.6, 3.6, 1.3, 12), '#3d454a', { x: d.turret.x + tl * 0.08, y: top + 0.5, z: -tw * 0.22 }));
    turretMetal.push(part(new THREE.BoxGeometry(2.2, 1.6, 2.6), '#2a3034', { x: d.turret.x + tl * 0.22, y: top + 0.6, z: tw * 0.2 }));
    turretMetal.push(part(new THREE.BoxGeometry(1.2, 1.2, 2.2), '#8fd5ff', { x: d.turret.x + tl * 0.22 + 1.2, y: top + 0.7, z: tw * 0.2 }));
    for (const side of [-1, 1]) {
      turretMetal.push(part(new THREE.BoxGeometry(tl * 0.42, 0.7, 0.7), DARK_STEEL, { x: d.turret.x - tl * 0.08, y: turretBase + d.turret.height * 0.78, z: side * (tw / 2 + 1.3) }));
    }
  }
  if (d.extras.cupola) {
    const cx = d.turret.x - d.turret.length * 0.18;
    const top = turretBase + d.turret.height;
    turretPaint.push(part(new THREE.CylinderGeometry(5.2, 5.8, 4.5, 14), paintDark, { x: cx, y: top + 1, z: 4 }));
    turretMetal.push(part(new THREE.CylinderGeometry(5.6, 5.6, 1.2, 14), STEEL, { x: cx, y: top + 3.6, z: 4 }));
    turretMetal.push(part(new THREE.BoxGeometry(3, 1.4, 1.4), DARK_STEEL, { x: cx + 5, y: top + 3.6, z: 4 }));
    // A roof machine gun on the cupola ring.
    turretMetal.push(part(new THREE.CylinderGeometry(0.6, 0.6, 11, 6), '#1e2326', { x: cx + 6, y: top + 5.6, z: 4, rz: Math.PI / 2 + 0.08 }));
    turretMetal.push(part(new THREE.BoxGeometry(4, 2.4, 1.8), '#2a3034', { x: cx + 1.5, y: top + 5.2, z: 4 }));
  }
  if (d.extras.emblem) {
    for (const side of [-1, 1]) {
      const g = new THREE.ExtrudeGeometry(star(4.6), { depth: 0.5, bevelEnabled: false });
      if (side < 0) g.rotateY(Math.PI);
      turretPaint.push(part(g, CREAM, { x: d.turret.x - 2, y: turretBase + d.turret.height * 0.5, z: side * (d.turret.width / 2 + 0.05) }));
    }
  }

  // Exhaust pipes
  const exhaust = new THREE.Vector3(-H.length / 2 - 2, H.top - 4, 9);
  if (d.extras.exhaust) {
    for (const z of [9, -9]) {
      metalParts.push(part(new THREE.CylinderGeometry(1.8, 1.8, 6, 10), DARK_STEEL, { x: -H.length / 2 - 1.5, y: H.top - 4, z, rz: Math.PI / 2 }));
    }
  }

  // Class add-ons: hull pieces go with the hull, turret pieces turn and fly off with the turret.
  if (d.kit) addKit(d, { paint, paintDark, paintLight, hullPaint: paintParts, hullMetal: metalParts, turretPaint, turretMetal, turretBase });

  const roof = turretBase + d.turret.height;
  const paintMesh = new THREE.Mesh(shadeByHeight(merged(paintParts), H.bottom - 4, roof, 0.55), painted);
  const metalMesh = new THREE.Mesh(shadeByHeight(merged(metalParts), 0, roof, 0.7), metal);
  body.add(paintMesh, metalMesh, trackMesh);
  // The turret group pivots at the turret's middle (so it tumbles nicely); its contents are shifted back.
  turret.position.set(d.turret.x, turretBase + d.turret.height / 2, 0);
  const turretInner = new THREE.Group();
  turretInner.position.copy(turret.position).negate();
  turret.add(turretInner);
  turretInner.add(new THREE.Mesh(shadeByHeight(merged(turretPaint), turretBase - 2, roof + 2, 0.72), painted));
  if (turretMetal.length) turretInner.add(new THREE.Mesh(merged(turretMetal), metal));
  body.add(turret);

  // Headlights glow (and bloom on High)
  let lights: THREE.MeshBasicMaterial | null = null;
  if (d.extras.lights) {
    lights = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff0c0').multiplyScalar(2.2) });
    const lg = merged([-1, 1].map((s) => part(new THREE.CylinderGeometry(1.7, 1.7, 1.2, 10), '#ffffff', { x: H.length / 2 - 3.2, y: H.bottom + (H.top - H.bottom) * 0.5, z: s * (H.width / 2 - 4), rz: Math.PI / 2 - 0.5 })));
    lg.deleteAttribute('color');
    body.add(new THREE.Mesh(lg, lights));
  }

  // Gun: pivot exactly where the rules say, barrel along +x
  const gun = new THREE.Group();
  gun.position.set(TANK.pivotX, -TANK.pivotY, 0);
  const L = TANK.barrelLength;
  const r = d.barrel.radius;
  const barrelParts = [
    // Tapered tube, a bore evacuator bulge partway along, and a thermal sleeve band.
    part(new THREE.CylinderGeometry(r * 0.88, r * 1.12, L, 14), '#4b5459', { x: L / 2, rz: -Math.PI / 2 }),
    part(new THREE.CylinderGeometry(r * 1.38, r * 1.38, 6, 14), '#41494e', { x: L * 0.46, rz: -Math.PI / 2 }),
    part(new THREE.CylinderGeometry(r * 1.18, r * 1.38, 1.6, 14), '#41494e', { x: L * 0.46 + 3.6, rz: -Math.PI / 2 }),
    // Gun mantlet: a rounded shield where the gun leaves the turret, in the tank's colour.
    part(new THREE.CylinderGeometry(6, 6, 12, 14, 1, false, -Math.PI / 2, Math.PI), shade(color, -0.28), { x: 8.5, rx: Math.PI / 2 }),
    part(new THREE.BoxGeometry(7, 11, 12), shade(color, -0.36), { x: 5 }),
    part(new THREE.CylinderGeometry(r * 1.7, r * 1.9, 4, 14), '#3d454a', { x: 15, rz: -Math.PI / 2 }),
  ];
  if (d.barrel.sleeve) barrelParts.push(part(new THREE.CylinderGeometry(r * 1.2, r * 1.2, 9, 14), '#3d454a', { x: L * 0.7, rz: -Math.PI / 2 }));
  if (d.barrel.brake) {
    barrelParts.push(part(new THREE.BoxGeometry(2.4, r * 2.9, r * 3), '#2d3337', { x: L - 4.2 }));
    barrelParts.push(part(new THREE.BoxGeometry(2.4, r * 2.9, r * 3), '#2d3337', { x: L - 0.8 }));
    barrelParts.push(part(new THREE.CylinderGeometry(r * 0.95, r * 0.95, 1.2, 12), '#2d3337', { x: L - 2.5, rz: -Math.PI / 2 }));
  } else {
    barrelParts.push(part(new THREE.CylinderGeometry(r * 1.15, r * 1.0, 2.4, 14), '#353c41', { x: L - 1.2, rz: -Math.PI / 2 }));
  }
  const barrel = new THREE.Mesh(merged(barrelParts), metal);
  gun.add(barrel);
  turretInner.add(gun);

  // Antenna, which sways
  let antenna: THREE.Object3D | null = null;
  if (d.extras.antenna) {
    const ag = merged([
      part(new THREE.CylinderGeometry(0.35, 0.55, 30, 5), '#1b1f22', { y: 15 }),
      part(new THREE.SphereGeometry(1, 6, 4), '#e8792b', { y: 30 }),
    ]);
    antenna = new THREE.Mesh(ag, painted);
    antenna.position.set(d.turret.x - d.turret.length / 2 + 5, turretBase + d.turret.height * 0.8, -8);
    turretInner.add(antenna);
  }

  body.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return { body, turret, gun, barrel, wheels, wheelRadius: wheelR, antenna, materials: [painted, metal, trackMesh.material as THREE.MeshStandardMaterial], lights, exhaust, rim };
}
