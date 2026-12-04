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

function trackShape(L: number, H: number): THREE.Shape {
  const r = H / 2;
  const s = new THREE.Shape();
  s.moveTo(-L / 2 + r, 0);
  s.lineTo(L / 2 - r, 0);
  s.absarc(L / 2 - r, r, r, -Math.PI / 2, Math.PI / 2, false);
  s.lineTo(-L / 2 + r, H);
  s.absarc(-L / 2 + r, r, r, Math.PI / 2, Math.PI * 1.5, false);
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
  // Engine deck grille and stowage
  for (let k = 0; k < 4; k += 1) {
    metalParts.push(part(new THREE.BoxGeometry(2, 1.2, H.width * 0.5), DARK_STEEL, { x: -H.length / 2 + 8 + k * 3.4, y: H.top + 0.4 }));
  }
  if (d.extras.stowage) {
    paintParts.push(part(new THREE.BoxGeometry(12, 7, H.width * 0.75), paintDark, { x: -H.length / 2 + 4, y: H.top + 3, rz: 0.05 }));
    metalParts.push(part(new THREE.BoxGeometry(12.4, 1, H.width * 0.77), DARK_STEEL, { x: -H.length / 2 + 4, y: H.top + 5 }));
  }

  // Tracks: a rubber belt with cleats on top, side skirts over them
  const trackPaint: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const z = side * T.gap;
    const belt = extrude(trackShape(T.length, T.height), T.width, 1.2);
    belt.translate(0, 0, z);
    trackPaint.push(part(belt, RUBBER));
    const cleats = Math.floor(T.length / 4.2);
    for (let k = 0; k < cleats; k += 1) {
      trackPaint.push(part(new THREE.BoxGeometry(1.8, 1.2, T.width + 0.6), '#2a2e31', { x: -T.length / 2 + T.height / 2 + k * ((T.length - T.height) / (cleats - 1)), y: T.height + 0.3, z }));
    }
    if (d.extras.skirts) {
      paintParts.push(part(new THREE.BoxGeometry(T.length * 0.86, 7.5, 1.6), paint, { y: T.height + 0.5, z: z + side * (T.width / 2 + 0.6) }));
      paintParts.push(part(new THREE.BoxGeometry(T.length * 0.86, 1.4, 1.8), paintLight, { y: T.height + 4.4, z: z + side * (T.width / 2 + 0.6) }));
      for (let k = 0; k < 6; k += 1) {
        metalParts.push(part(new THREE.CylinderGeometry(0.7, 0.7, 0.8, 6), STEEL, { x: -T.length * 0.38 + k * T.length * 0.152, y: T.height + 1.8, z: z + side * (T.width / 2 + 1.5), rx: Math.PI / 2 }));
      }
    }
    // Drive sprocket and idler at the ends
    for (const ex of [-1, 1]) {
      metalParts.push(part(new THREE.CylinderGeometry(T.height * 0.32, T.height * 0.32, T.width + 1.4, 10), DARK_STEEL, { x: ex * (T.length / 2 - T.height / 2), y: T.height / 2, z, rx: Math.PI / 2 }));
    }
  }
  const trackMesh = new THREE.Mesh(merged(trackPaint), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.05 }));

  // Road wheels: each its own mesh so they can roll
  const wheelR = T.height * 0.36;
  const wheelGeo = merged([
    part(new THREE.CylinderGeometry(wheelR, wheelR, 2.4, 16), '#3a4045', { rx: Math.PI / 2 }),
    part(new THREE.CylinderGeometry(wheelR * 0.55, wheelR * 0.55, 2.8, 10), STEEL, { rx: Math.PI / 2 }),
    part(new THREE.BoxGeometry(wheelR * 1.5, 0.8, 3), '#8b959b'),
    part(new THREE.BoxGeometry(0.8, wheelR * 1.5, 3), '#8b959b'),
  ]);
  const wheels: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    for (let k = 0; k < T.wheels; k += 1) {
      const w = new THREE.Mesh(wheelGeo, metal);
      const span = T.length - T.height * 1.9;
      w.position.set(-span / 2 + (k * span) / (T.wheels - 1), T.height * 0.42, side * (T.gap + T.width / 2 + 0.2));
      wheels.push(w);
      body.add(w);
    }
  }

  // Turret
  turretPaint.push(part(extrude(turretShape(d, turretBase), d.turret.width, 2.6), paint));
  turretPaint.push(part(new THREE.CylinderGeometry(d.turret.width * 0.48, d.turret.width * 0.52, 3, 16), paintDark, { x: d.turret.x, y: turretBase + 1 }));
  if (d.extras.cupola) {
    const cx = d.turret.x - d.turret.length * 0.18;
    const top = turretBase + d.turret.height;
    turretPaint.push(part(new THREE.CylinderGeometry(5.2, 5.8, 4.5, 14), paintDark, { x: cx, y: top + 1, z: 4 }));
    turretMetal.push(part(new THREE.CylinderGeometry(5.6, 5.6, 1.2, 14), STEEL, { x: cx, y: top + 3.6, z: 4 }));
    turretMetal.push(part(new THREE.BoxGeometry(3, 1.4, 1.4), DARK_STEEL, { x: cx + 5, y: top + 3.6, z: 4 }));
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

  const paintMesh = new THREE.Mesh(merged(paintParts), painted);
  const metalMesh = new THREE.Mesh(merged(metalParts), metal);
  body.add(paintMesh, metalMesh, trackMesh);
  // The turret group pivots at the turret's middle (so it tumbles nicely); its contents are shifted back.
  turret.position.set(d.turret.x, turretBase + d.turret.height / 2, 0);
  const turretInner = new THREE.Group();
  turretInner.position.copy(turret.position).negate();
  turret.add(turretInner);
  turretInner.add(new THREE.Mesh(merged(turretPaint), painted));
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
    part(new THREE.CylinderGeometry(r * 0.92, r * 1.08, L, 14), '#4b5459', { x: L / 2, rz: -Math.PI / 2 }),
    part(new THREE.BoxGeometry(9, 9, 13), shade(color, -0.4), { x: 12 }),
  ];
  if (d.barrel.sleeve) barrelParts.push(part(new THREE.CylinderGeometry(r * 1.55, r * 1.55, 7, 14), '#3d454a', { x: L * 0.58, rz: -Math.PI / 2 }));
  if (d.barrel.brake) barrelParts.push(part(new THREE.BoxGeometry(5.5, r * 3, r * 3), '#2d3337', { x: L - 2.2 }));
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
