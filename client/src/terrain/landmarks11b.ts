import * as THREE from 'three';
import { BAY, RAVINES, WORLD } from '@irondune/shared';
import { mulberry32 } from '../game/rng';
import { WALK_OFFSET } from '../game/space';
import { jitter, merged, part } from '../render/geometry';
import type { SceneryApi } from './landmarks11';
import type { Landmark, MapArt } from './mapArt';

/**
 * Phase 11b: the extra background pieces that fill out the four Phase 11 maps.
 * Pirate Cove: sea stacks, a harbour, sailing boats, seagulls.
 * Haunted Graveyard: a haunted manor, a dead forest, rows of graves, jack-o'-lanterns, fog, bats.
 * Jungle Temple: a dense wall of jungle, karst mist, a waterfall, overgrown ruins, parrots.
 * Thunderstorm Plains: a tornado, a farmstead, rows of poplars, power pylons.
 */
const PHASE11B = new Set<Landmark>([
  'seaStacks', 'harbor', 'gulls', 'sailboats',
  'deadForest', 'graveRows', 'manor', 'graveFog', 'bats', 'lanterns',
  'jungleWall', 'karstMist', 'waterfall', 'jungleRuins', 'parrots',
  'pylons', 'tornado', 'treeLine', 'farmstead',
]);
export const isLandmark11b = (k: Landmark): boolean => PHASE11B.has(k);

const CX = WORLD.width / 2;
const up = (yDown: number) => -(yDown - WALK_OFFSET);
const SEA_Y = 700;
const flat = (fog = true) => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0, fog });
const smooth = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });

/** Somewhere in front of a ravine or the bay: keep big things out of the gaps. */
const inGap = (x: number, pad: number) =>
  RAVINES.some(([a, b]) => x > a - pad && x < b + pad);

export function buildLandmark11b(kind: Landmark, s: SceneryApi, art: MapArt, hi: boolean): void {
  const rnd = mulberry32(kind.length * 977 + 3);
  switch (kind) {
    // ------------------------------------------------------------ Pirate Cove
    case 'seaStacks': {
      // Tall rock pillars standing in the sea, with white surf around their feet.
      const g: THREE.BufferGeometry[] = [];
      const foam: THREE.Mesh[] = [];
      const foamMat = new THREE.MeshBasicMaterial({ color: '#f2fbf8', transparent: true, opacity: 0.55, depthWrite: false });
      const spots = [[-1400, -4200], [-300, -5600], [900, -3600], [4200, -4300], [5200, -6200], [2900, -9800], [-2600, -8200], [600, -12000]] as const;
      for (const [i, [x, z]] of spots.entries()) {
        const h = 380 + rnd() * 520;
        const r = 90 + rnd() * 90;
        g.push(jitter(part(new THREE.CylinderGeometry(r * 0.55, r, h, 7, 3), i % 2 ? art.rock : '#9a8a70', { x, y: up(SEA_Y) + h / 2 - 30, z }), r * 0.18, i));
        g.push(jitter(part(new THREE.ConeGeometry(r * 0.6, 120, 7), '#6f8f4f', { x, y: up(SEA_Y) + h + 20, z, sy: 0.5 }), 10, i + 40));
        if (rnd() < 0.6) g.push(jitter(part(new THREE.DodecahedronGeometry(r * 0.5, 0), art.rock, { x: x + r * 1.4, y: up(SEA_Y) + 10, z: z + 60 }), 12, i + 80));
        const ring = new THREE.Mesh(new THREE.RingGeometry(r * 1.05, r * 1.6, 20), foamMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(x, up(SEA_Y) + 2, z);
        s.group.add(ring);
        foam.push(ring);
      }
      s.group.add(new THREE.Mesh(merged(g, true), flat()));
      s.movers.push((t) => {
        for (const [i, f] of foam.entries()) f.scale.setScalar(1 + Math.sin(t * 1.3 + i) * 0.08);
        foamMat.opacity = 0.42 + Math.sin(t * 1.7) * 0.12;
      });
      break;
    }
    case 'harbor': {
      // A wooden jetty out into the bay, fishing huts on stilts and a moored sloop.
      const wood = '#7a5a3a';
      const dark = '#5a3f26';
      const deckY = up(SEA_Y) + 70;
      const g: THREE.BufferGeometry[] = [];
      const x0 = BAY[0] - 220;
      const z = -760;
      g.push(part(new THREE.BoxGeometry(560, 10, 70), wood, { x: x0 + 280, y: deckY, z }));
      for (let k = 0; k <= 7; k += 1) {
        for (const dz of [-30, 30]) g.push(part(new THREE.CylinderGeometry(5, 6, 160, 6), dark, { x: x0 + k * 80, y: deckY - 75, z: z + dz }));
      }
      // Huts on stilts at the end of the jetty.
      for (const [i, hx] of [x0 + 380, x0 + 520].entries()) {
        const hz = z - 120 - i * 70;
        for (const [dx, dz] of [[-50, -40], [50, -40], [-50, 40], [50, 40]] as const) g.push(part(new THREE.CylinderGeometry(5, 6, 170, 6), dark, { x: hx + dx, y: deckY - 70, z: hz + dz }));
        g.push(part(new THREE.BoxGeometry(130, 10, 110), wood, { x: hx, y: deckY, z: hz }));
        g.push(part(new THREE.BoxGeometry(110, 80, 90), i ? '#b98d5a' : '#a77a4a', { x: hx, y: deckY + 45, z: hz }));
        const roof = new THREE.CylinderGeometry(78, 78, 120, 3, 1);
        roof.rotateZ(Math.PI / 2);
        g.push(part(roof, '#c9b27a', { x: hx, y: deckY + 104, z: hz, sy: 0.55 }));
        g.push(part(new THREE.BoxGeometry(26, 40, 2), '#3a2a1a', { x: hx, y: deckY + 30, z: hz + 46 }));
      }
      // Crates and barrels on the jetty.
      for (let k = 0; k < 5; k += 1) g.push(part(new THREE.BoxGeometry(24, 24, 24), k % 2 ? '#9a7a50' : '#8a6a44', { x: x0 + 40 + k * 46, y: deckY + 17, z: z + (k % 2) * 16 - 8, ry: k }));
      g.push(part(new THREE.CylinderGeometry(12, 12, 30, 10), '#6a4a2a', { x: x0 + 300, y: deckY + 20, z: z + 18 }));
      // A small sloop tied up alongside.
      const sx = x0 + 330;
      const sz = z + 120;
      g.push(part(new THREE.BoxGeometry(260, 50, 80), '#5a3a22', { x: sx, y: up(SEA_Y) + 20, z: sz }));
      g.push(part(new THREE.ConeGeometry(40, 80, 4), '#5a3a22', { x: sx + 150, y: up(SEA_Y) + 20, z: sz, rz: -Math.PI / 2, ry: Math.PI / 4 }));
      g.push(part(new THREE.CylinderGeometry(5, 6, 340, 6), dark, { x: sx, y: up(SEA_Y) + 210, z: sz }));
      s.group.add(new THREE.Mesh(merged(g, true), flat()));
      const sail = new THREE.BufferGeometry();
      sail.setAttribute('position', new THREE.Float32BufferAttribute([sx + 4, up(SEA_Y) + 370, sz, sx + 4, up(SEA_Y) + 70, sz, sx + 150, up(SEA_Y) + 80, sz], 3));
      sail.computeVertexNormals();
      s.group.add(new THREE.Mesh(sail, new THREE.MeshStandardMaterial({ color: '#efe6d0', side: THREE.DoubleSide, roughness: 0.9 })));
      // A lantern on the far hut.
      const lamp = s.glowSprite(x0 + 520, deckY + 70, z - 140 + 60, 120, '#ffcf7a', 0.6);
      s.movers.push((t) => {
        lamp.material.opacity = 0.45 + Math.sin(t * 3) * 0.1;
      });
      break;
    }
    case 'sailboats': {
      // Little sailing boats crossing the bay far out, slowly.
      const boats: { m: THREE.Group; speed: number; x0: number }[] = [];
      const sailMat = new THREE.MeshStandardMaterial({ color: '#f4efe2', side: THREE.DoubleSide, roughness: 0.9 });
      const hullGeo = merged([part(new THREE.BoxGeometry(160, 34, 50), '#3c2a1a'), part(new THREE.BoxGeometry(150, 6, 46), '#a5303a', { y: 14 })], true);
      const hullMat = flat();
      for (let i = 0; i < (hi ? 6 : 4); i += 1) {
        const m = new THREE.Group();
        m.add(new THREE.Mesh(hullGeo, hullMat));
        const sail = new THREE.BufferGeometry();
        sail.setAttribute('position', new THREE.Float32BufferAttribute([0, 260, 0, 0, 20, 0, 110, 30, 0, 0, 240, 0, -80, 30, 0, 0, 20, 0], 3));
        sail.computeVertexNormals();
        m.add(new THREE.Mesh(sail, sailMat));
        const z = -6000 - rnd() * 9000;
        const x0 = -4000 + rnd() * 12000;
        m.position.set(x0, up(SEA_Y) + 6, z);
        m.scale.setScalar(1 + -z / 9000);
        s.group.add(m);
        boats.push({ m, speed: (rnd() < 0.5 ? -1 : 1) * (12 + rnd() * 18), x0 });
      }
      s.movers.push((t) => {
        for (const [i, b] of boats.entries()) {
          b.m.position.x = b.x0 + ((t * b.speed + 8000) % 16000) - 8000;
          b.m.rotation.z = Math.sin(t * 0.9 + i) * 0.04;
          b.m.position.y = up(SEA_Y) + 6 + Math.sin(t * 1.1 + i) * 4;
        }
      });
      break;
    }
    case 'gulls': {
      // Seagulls wheeling over the beach.
      const geo = merged([
        part(new THREE.BoxGeometry(22, 2, 6), '#ffffff', { x: -10, rz: 0.35 }),
        part(new THREE.BoxGeometry(22, 2, 6), '#ffffff', { x: 10, rz: -0.35 }),
        part(new THREE.BoxGeometry(8, 4, 5), '#d8d8d8'),
      ]);
      const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
      const birds: { m: THREE.Mesh; cx: number; cy: number; cz: number; r: number; w: number; p: number }[] = [];
      for (let i = 0; i < (hi ? 14 : 8); i += 1) {
        const m = new THREE.Mesh(geo, mat);
        const cz = -500 - rnd() * 2600;
        birds.push({ m, cx: -400 + rnd() * (WORLD.width + 800), cy: up(300) + rnd() * 600, cz, r: 120 + rnd() * 260, w: (rnd() < 0.5 ? -1 : 1) * (0.25 + rnd() * 0.25), p: rnd() * 6 });
        s.group.add(m);
      }
      s.movers.push((t) => {
        for (const b of birds) {
          const a = t * b.w + b.p;
          b.m.position.set(b.cx + Math.cos(a) * b.r, b.cy + Math.sin(a * 2) * 30, b.cz + Math.sin(a) * b.r * 0.4);
          b.m.rotation.y = -a;
          b.m.scale.y = 0.6 + Math.abs(Math.sin(t * 6 + b.p)) * 0.8;
        }
      });
      break;
    }

    // ------------------------------------------------------------ Haunted Graveyard
    case 'manor': {
      // A crooked haunted house on the hill, windows flickering.
      const x = -350;
      const z = -3800;
      const wall = '#3a3844';
      const roof = '#1e1c26';
      const g: THREE.BufferGeometry[] = [
        part(new THREE.BoxGeometry(620, 360, 300), wall, { y: 180, rz: 0.015 }),
        part(new THREE.BoxGeometry(240, 520, 240), '#34323e', { x: 300, y: 260 }),
        part(new THREE.ConeGeometry(190, 360, 4), roof, { x: 300, y: 700, ry: Math.PI / 4 }),
        part(new THREE.BoxGeometry(180, 300, 180), '#34323e', { x: -320, y: 150, rz: -0.03 }),
        part(new THREE.ConeGeometry(140, 260, 4), roof, { x: -320, y: 430, ry: Math.PI / 4, rz: -0.05 }),
        part(new THREE.BoxGeometry(40, 120, 40), '#2a2830', { x: -80, y: 480 }),
      ];
      const r = new THREE.CylinderGeometry(220, 220, 620, 3, 1);
      r.rotateZ(Math.PI / 2);
      g.push(part(r, roof, { y: 420, sy: 0.75 }));
      s.add(merged(g, true), x, z, { dy: -10 });
      s.chimneySmoke(x - 80, s.landY(x, z) + 560, z, '#2a2a34', 260);
      const gy = s.landY(x, z);
      const lights: [number, number][] = [[-180, 120], [-40, 120], [100, 120], [-180, 260], [100, 260], [300, 380], [300, 220], [-320, 200]];
      for (const [i, [dx, dy]] of lights.entries()) {
        if (rnd() < 0.25) continue;
        const w = s.glowSprite(x + dx, gy + dy, z + 160, 90, i % 3 ? '#ffd27a' : '#9dff8a', 0.6);
        s.movers.push((t) => {
          w.material.opacity = 0.25 + 0.45 * Math.max(0, Math.sin(t * (0.7 + i * 0.23) + i * 2));
        });
      }
      break;
    }
    case 'deadForest': {
      // Bare, twisted trees all over the hills: dark silhouettes against the moonlit sky.
      const g: THREE.BufferGeometry[] = [];
      const bark = ['#22212a', '#2a2830', '#1c1b22'];
      const count = hi ? 110 : 60;
      for (let i = 0; i < count; i += 1) {
        const x = -2400 + rnd() * (WORLD.width + 4800);
        const z = -1100 - rnd() * 5200;
        const y = s.landY(x, z);
        const h = 200 + rnd() * 260;
        const c = bark[i % 3]!;
        const lean = (rnd() - 0.5) * 0.25;
        g.push(part(new THREE.CylinderGeometry(6, 16, h, 5), c, { x, y: y + h / 2, z, rz: lean }));
        for (let k = 0; k < 4; k += 1) {
          const by = y + h * (0.45 + k * 0.15);
          const side = k % 2 ? 1 : -1;
          const len = 70 + rnd() * 90;
          const a = side * (0.7 + rnd() * 0.5);
          g.push(part(new THREE.CylinderGeometry(2, 6, len, 4), c, { x: x + Math.sin(-a) * -len * 0.4 + lean * (by - y), y: by + Math.cos(a) * len * 0.4, z, rz: a }));
          g.push(part(new THREE.CylinderGeometry(1, 3, len * 0.5, 4), c, { x: x + side * len * 0.75 + lean * (by - y), y: by + len * 0.55, z, rz: -a * 0.4 }));
        }
      }
      s.group.add(new THREE.Mesh(merged(g, true), flat()));
      break;
    }
    case 'graveRows': {
      // Crooked rows of headstones and crosses climbing the hill behind the battlefield.
      const g: THREE.BufferGeometry[] = [];
      const stone = ['#7a7a84', '#6a6a74', '#8a8a92'];
      for (let row = 0; row < 7; row += 1) {
        const z = -700 - row * 260;
        for (let x = -600 + (row % 2) * 60; x < WORLD.width + 600; x += 120 + rnd() * 80) {
          if (rnd() < 0.3) continue;
          const y = s.landY(x, z);
          const c = stone[(row + Math.round(x)) % 3]!;
          const tilt = (rnd() - 0.5) * 0.3;
          if (rnd() < 0.35) {
            g.push(part(new THREE.BoxGeometry(8, 60, 8), c, { x, y: y + 28, z, rz: tilt }));
            g.push(part(new THREE.BoxGeometry(34, 8, 8), c, { x, y: y + 40, z, rz: tilt }));
          } else {
            g.push(part(new THREE.BoxGeometry(34, 44, 9), c, { x, y: y + 20, z, rz: tilt }));
            g.push(part(new THREE.CylinderGeometry(17, 17, 9, 10, 1, false, 0, Math.PI), c, { x, y: y + 42, z, rx: Math.PI / 2, rz: tilt }));
          }
        }
      }
      // An iron fence along the front of the cemetery, with a gate.
      const iron = '#1a1a20';
      const fz = -560;
      for (let x = -800; x < WORLD.width + 800; x += 26) {
        const y = s.landY(x, fz);
        g.push(part(new THREE.BoxGeometry(3, 60, 3), iron, { x, y: y + 30, z: fz }));
        g.push(part(new THREE.ConeGeometry(4, 10, 4), iron, { x, y: y + 64, z: fz }));
      }
      for (let x = -800; x < WORLD.width + 800; x += 300) {
        const y = s.landY(x, fz);
        g.push(part(new THREE.BoxGeometry(310, 4, 3), iron, { x: x + 150, y: y + 48, z: fz }));
        g.push(part(new THREE.BoxGeometry(310, 4, 3), iron, { x: x + 150, y: y + 14, z: fz }));
      }
      s.group.add(new THREE.Mesh(merged(g, true), flat()));
      break;
    }
    case 'lanterns': {
      // Jack-o'-lanterns grinning along the cemetery fence, candles flickering.
      const g: THREE.BufferGeometry[] = [];
      const glows: THREE.Sprite[] = [];
      for (let i = 0; i < (hi ? 16 : 10); i += 1) {
        const x = 60 + rnd() * (WORLD.width - 120);
        const z = -420 - rnd() * 120;
        const y = s.landY(x, z);
        for (let k = 0; k < 5; k += 1) g.push(part(new THREE.SphereGeometry(13, 8, 6), k % 2 ? '#e8762a' : '#d4621e', { x: x + Math.cos(k * 1.26) * 7, y: y + 12, z: z + Math.sin(k * 1.26) * 7, sy: 0.8 }));
        g.push(part(new THREE.BoxGeometry(5, 4, 2), '#ffe27a', { x: x - 6, y: y + 16, z: z + 19 }));
        g.push(part(new THREE.BoxGeometry(5, 4, 2), '#ffe27a', { x: x + 6, y: y + 16, z: z + 19 }));
        g.push(part(new THREE.BoxGeometry(14, 3, 2), '#ffe27a', { x, y: y + 7, z: z + 19 }));
        glows.push(s.glowSprite(x, y + 14, z + 22, 110, '#ff9a2a', 0.55));
      }
      s.group.add(new THREE.Mesh(merged(g, true), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8, emissive: '#3a1404' })));
      s.movers.push((t) => {
        for (const [i, gl] of glows.entries()) gl.material.opacity = 0.4 + Math.sin(t * 9 + i * 3) * 0.08 + Math.sin(t * 13 + i) * 0.06;
      });
      break;
    }
    case 'graveFog': {
      // Low, pale fog drifting between the graves.
      const tex = softTexture();
      const puffs: THREE.Sprite[] = [];
      for (let i = 0; i < (hi ? 26 : 14); i += 1) {
        const mat = new THREE.SpriteMaterial({ map: tex, color: '#a8b4d8', transparent: true, opacity: 0.16 + rnd() * 0.1, depthWrite: false });
        const sp = new THREE.Sprite(mat);
        const z = -300 - rnd() * 3200;
        const x = -1000 + rnd() * (WORLD.width + 2000);
        const size = 700 + rnd() * 900;
        sp.scale.set(size, size * 0.22, 1);
        sp.position.set(x, s.landY(x, z) + 40, z);
        s.group.add(sp);
        puffs.push(sp);
      }
      s.movers.push((_t, dt) => {
        for (const [i, p] of puffs.entries()) {
          p.position.x += (8 + (i % 4) * 4) * dt;
          if (p.position.x > WORLD.width + 1200) p.position.x = -1200;
        }
      });
      break;
    }
    case 'bats': {
      // Bats flitting around the church spire and the manor.
      const geo = merged([
        part(new THREE.BoxGeometry(18, 1.5, 8), '#0c0c10', { x: -9, rz: 0.3 }),
        part(new THREE.BoxGeometry(18, 1.5, 8), '#0c0c10', { x: 9, rz: -0.3 }),
        part(new THREE.SphereGeometry(4, 6, 4), '#0c0c10'),
      ]);
      const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
      const bats: { m: THREE.Mesh; cx: number; cy: number; cz: number; r: number; w: number; p: number }[] = [];
      const homes = [[2650, -4200, 900], [-350, -3800, 700], [CX, -1600, 500]] as const;
      for (let i = 0; i < (hi ? 22 : 12); i += 1) {
        const [hx, hz, hy] = homes[i % 3]!;
        const m = new THREE.Mesh(geo, mat);
        bats.push({ m, cx: hx + (rnd() - 0.5) * 400, cy: s.landY(hx, hz) + hy + rnd() * 200, cz: hz + 200, r: 80 + rnd() * 200, w: (rnd() < 0.5 ? -1 : 1) * (0.8 + rnd()), p: rnd() * 6 });
        s.group.add(m);
      }
      s.movers.push((t) => {
        for (const b of bats) {
          const a = t * b.w + b.p;
          b.m.position.set(b.cx + Math.cos(a) * b.r, b.cy + Math.sin(a * 3) * 40, b.cz + Math.sin(a) * b.r * 0.3);
          b.m.scale.y = 0.4 + Math.abs(Math.sin(t * 16 + b.p)) * 1.2;
        }
      });
      break;
    }

    // ------------------------------------------------------------ Jungle Temple
    case 'jungleWall': {
      // The jungle itself: layers of trees from just behind the battle line to the far hills,
      // tall emergent giants poking out of the canopy, palms, and hanging vines.
      const leaves = ['#2a6a2e', '#357a34', '#215a28', '#40883a', '#2d7040', '#4a9440'];
      const trunks = ['#5a4330', '#4a3a2a', '#6a5440'];
      const g: THREE.BufferGeometry[] = [];
      const tree = (x: number, z: number, h: number, w: number, i: number) => {
        const y = s.landY(x, z);
        g.push(part(new THREE.CylinderGeometry(w * 0.09, w * 0.16, h, 6), trunks[i % 3]!, { x, y: y + h / 2, z }));
        // Buttress roots.
        for (let k = 0; k < 3; k += 1) g.push(part(new THREE.ConeGeometry(w * 0.12, h * 0.25, 3), trunks[(i + 1) % 3]!, { x: x + Math.cos(k * 2.1) * w * 0.12, y: y + h * 0.1, z: z + Math.sin(k * 2.1) * w * 0.12, ry: k }));
        const blobs = 3 + (i % 3);
        for (let k = 0; k < blobs; k += 1) {
          const r = w * (0.42 + rnd() * 0.3);
          g.push(jitter(part(new THREE.IcosahedronGeometry(r, hi ? 1 : 0), leaves[(i + k) % leaves.length]!, {
            x: x + (rnd() - 0.5) * w * 1.1, y: y + h + (rnd() - 0.2) * w * 0.45, z: z + (rnd() - 0.5) * w * 0.7, sy: 0.7,
          }), r * 0.14, i * 7 + k));
        }
        // Lianas hanging down from the crown.
        if (i % 3 === 0) {
          for (let k = 0; k < 2; k += 1) {
            const len = h * (0.35 + rnd() * 0.35);
            g.push(part(new THREE.CylinderGeometry(1.6, 1.6, len, 3), '#2f5a22', { x: x + (k ? 1 : -1) * w * 0.45, y: y + h - len / 2 + w * 0.1, z: z + w * 0.3 }));
          }
        }
      };
      // Mid jungle: a thick wall of trees behind the battle line (kept clear of the waterfall).
      const mid = hi ? 190 : 110;
      for (let i = 0; i < mid; i += 1) {
        const x = -2200 + rnd() * (WORLD.width + 4400);
        const z = -650 - rnd() * 2200;
        if (x > 250 && x < 1050 && z < -1500 && z > -2700) continue;
        if (z > -1200 && inGap(x, 60)) continue;
        tree(x, z, 220 + rnd() * 260, 120 + rnd() * 90, i);
      }
      // Far canopy: just crowns, rolling over the hills like a green sea.
      const far = hi ? 220 : 120;
      for (let i = 0; i < far; i += 1) {
        const x = -4000 + rnd() * (WORLD.width + 8000);
        const z = -2900 - rnd() * 5000;
        const y = s.landY(x, z);
        const r = 160 + rnd() * 160;
        g.push(jitter(part(new THREE.IcosahedronGeometry(r, 0), leaves[i % leaves.length]!, { x, y: y + r * 0.3, z, sy: 0.6 }), r * 0.15, i + 900));
      }
      // Emergent giants with flat umbrella crowns.
      for (let i = 0; i < (hi ? 18 : 10); i += 1) {
        const x = -1500 + rnd() * (WORLD.width + 3000);
        const z = -1900 - rnd() * 3000;
        const y = s.landY(x, z);
        const h = 620 + rnd() * 300;
        g.push(part(new THREE.CylinderGeometry(12, 26, h, 6), '#6a5a48', { x, y: y + h / 2, z }));
        g.push(jitter(part(new THREE.IcosahedronGeometry(220, 1), leaves[i % 4]!, { x, y: y + h, z, sy: 0.28 }), 22, i + 500));
        g.push(jitter(part(new THREE.IcosahedronGeometry(140, 1), leaves[(i + 2) % 4]!, { x: x + 90, y: y + h + 40, z: z - 30, sy: 0.3 }), 16, i + 520));
      }
      // Palms near the front.
      for (let i = 0; i < (hi ? 26 : 16); i += 1) {
        const x = rnd() * WORLD.width;
        const z = -420 - rnd() * 500;
        if (inGap(x, 80)) continue;
        const y = s.landY(x, z);
        const h = 260 + rnd() * 140;
        const bend = (rnd() - 0.5) * 0.4;
        for (let k = 0; k < 6; k += 1) g.push(part(new THREE.CylinderGeometry(7 - k * 0.5, 8 - k * 0.5, h / 6 + 2, 6), k % 2 ? '#8a6a48' : '#76583b', { x: x + bend * k * k * 6, y: y + (k + 0.5) * (h / 6), z, rz: -bend * k * 0.2 }));
        const tx = x + bend * 150;
        for (let k = 0; k < 8; k += 1) {
          const a = (k / 8) * Math.PI * 2;
          g.push(part(new THREE.BoxGeometry(110, 3, 22), k % 2 ? '#3f8a34' : '#2f7a2c', { x: tx + Math.cos(a) * 46, y: y + h - 14, z: z + Math.sin(a) * 46, ry: -a, rz: -0.5 }));
        }
      }
      const mesh = new THREE.Mesh(merged(g, true), smooth());
      s.group.add(mesh);
      break;
    }
    case 'karstMist': {
      // Humid haze lying in layers between the rows of trees and around the far hills.
      const tex = softTexture();
      for (let i = 0; i < (hi ? 24 : 14); i += 1) {
        const z = -1400 - rnd() * 7000;
        const x = -3000 + rnd() * (WORLD.width + 6000);
        const mat = new THREE.SpriteMaterial({ map: tex, color: '#e4f2e0', transparent: true, opacity: 0.22 + rnd() * 0.15, depthWrite: false });
        const sp = new THREE.Sprite(mat);
        const size = 1600 + rnd() * 2600;
        sp.scale.set(size, size * 0.18, 1);
        sp.position.set(x, s.landY(x, z) + 120 + rnd() * 300, z);
        s.group.add(sp);
      }
      break;
    }
    case 'waterfall': {
      // A waterfall pouring off a mossy cliff into a pool, with spray.
      const x = 650;
      const z = -2100;
      const base = s.landY(x, z);
      const top = base + 620;
      const g: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 5; k += 1) {
        const side = k - 2;
        g.push(jitter(part(new THREE.BoxGeometry(260, 640 - Math.abs(side) * 90, 220), k % 2 ? '#6a6a58' : '#5a5c4a', { x: x + side * 170, y: base + (640 - Math.abs(side) * 90) / 2 - 20, z: z - 80 - Math.abs(side) * 30 }), 26, k));
        g.push(jitter(part(new THREE.IcosahedronGeometry(120, 1), k % 2 ? '#357a34' : '#2a6a2e', { x: x + side * 170, y: base + 640 - Math.abs(side) * 90, z: z - 60, sy: 0.45 }), 16, k + 30));
      }
      g.push(part(new THREE.CylinderGeometry(220, 240, 16, 18), '#3a5a4a', { x, y: base, z: z + 110 }));
      s.group.add(new THREE.Mesh(merged(g, true), flat()));
      const tex = waterTexture();
      const fall = new THREE.Mesh(new THREE.PlaneGeometry(130, 640), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.88, color: '#dff4f6' }));
      fall.position.set(x, top - 320, z + 32);
      s.group.add(fall);
      const pool = new THREE.Mesh(new THREE.CircleGeometry(210, 24), new THREE.MeshStandardMaterial({ color: '#3f8a8a', roughness: 0.15, metalness: 0.3, emissive: '#0f3a3a' }));
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(x, base + 9, z + 110);
      s.group.add(pool);
      const spray = s.glowSprite(x, base + 40, z + 120, 380, '#ffffff', 0.35);
      s.movers.push((t) => {
        tex.offset.y = (t * 1.4) % 1;
        spray.material.opacity = 0.28 + Math.sin(t * 5) * 0.06;
      });
      break;
    }
    case 'jungleRuins': {
      // Broken columns, a fallen stone head and an arch, all being swallowed by moss and roots.
      const stone = '#8a8468';
      const moss = '#3f7a34';
      const g: THREE.BufferGeometry[] = [];
      const spots = [[220, -760], [1300, -900], [2250, -720], [3250, -880], [1800, -1500], [3500, -1500]] as const;
      for (const [i, [x, z]] of spots.entries()) {
        if (inGap(x, 100)) continue;
        const y = s.landY(x, z);
        switch (i % 3) {
          case 0: {
            // Two columns, one broken, with a lintel lying in front.
            g.push(part(new THREE.CylinderGeometry(22, 26, 220, 8), stone, { x: x - 60, y: y + 110, z }));
            g.push(part(new THREE.CylinderGeometry(22, 26, 120, 8), stone, { x: x + 60, y: y + 60, z, rz: 0.08 }));
            g.push(part(new THREE.BoxGeometry(200, 34, 50), shade(stone, -0.12), { x: x + 20, y: y + 12, z: z + 70, ry: 0.3, rz: 0.1 }));
            g.push(jitter(part(new THREE.IcosahedronGeometry(40, 0), moss, { x: x - 60, y: y + 222, z, sy: 0.5 }), 6, i));
            break;
          }
          case 1: {
            // A huge carved stone head half sunk in the earth.
            g.push(part(new THREE.BoxGeometry(150, 170, 130), stone, { x, y: y + 60, z, rz: 0.12 }));
            g.push(part(new THREE.BoxGeometry(40, 14, 10), '#3a3a30', { x: x - 30, y: y + 100, z: z + 66, rz: 0.12 }));
            g.push(part(new THREE.BoxGeometry(40, 14, 10), '#3a3a30', { x: x + 34, y: y + 108, z: z + 66, rz: 0.12 }));
            g.push(part(new THREE.BoxGeometry(24, 50, 24), shade(stone, -0.1), { x: x + 2, y: y + 70, z: z + 70, rz: 0.12 }));
            g.push(part(new THREE.BoxGeometry(70, 12, 10), '#3a3a30', { x: x + 6, y: y + 30, z: z + 66, rz: 0.12 }));
            g.push(jitter(part(new THREE.IcosahedronGeometry(80, 1), moss, { x: x - 10, y: y + 150, z, sy: 0.4 }), 10, i));
            break;
          }
          default: {
            // A stepped arch.
            g.push(part(new THREE.BoxGeometry(50, 240, 60), stone, { x: x - 90, y: y + 120, z }));
            g.push(part(new THREE.BoxGeometry(50, 240, 60), stone, { x: x + 90, y: y + 120, z }));
            g.push(part(new THREE.BoxGeometry(250, 40, 70), shade(stone, -0.08), { x, y: y + 260, z }));
            g.push(part(new THREE.BoxGeometry(170, 34, 64), shade(stone, -0.15), { x, y: y + 296, z }));
            for (let k = 0; k < 3; k += 1) g.push(part(new THREE.CylinderGeometry(2, 2, 90 + k * 30, 3), '#2f5a22', { x: x - 60 + k * 50, y: y + 240 - (45 + k * 15), z: z + 36 }));
            g.push(jitter(part(new THREE.IcosahedronGeometry(70, 1), moss, { x: x - 40, y: y + 310, z, sy: 0.45 }), 8, i));
          }
        }
      }
      s.group.add(new THREE.Mesh(merged(g, true), flat()));
      break;
    }
    case 'parrots': {
      // Bright parrots flying in pairs over the canopy.
      const cols = ['#e83a2a', '#2a7ae8', '#f4c02a', '#2ac86a'];
      const birds: { m: THREE.Mesh; x0: number; y: number; z: number; v: number; p: number }[] = [];
      for (let i = 0; i < (hi ? 10 : 6); i += 1) {
        const c = cols[i % 4]!;
        const geo = merged([
          part(new THREE.BoxGeometry(18, 2, 8), c, { x: -9, rz: 0.3 }),
          part(new THREE.BoxGeometry(18, 2, 8), c, { x: 9, rz: -0.3 }),
          part(new THREE.BoxGeometry(6, 6, 16), c),
          part(new THREE.BoxGeometry(3, 2, 14), '#f4c02a', { z: -14 }),
        ]);
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true }));
        const z = -700 - rnd() * 1800;
        birds.push({ m, x0: rnd() * WORLD.width, y: s.landY(CX, z) + 380 + rnd() * 260, z, v: (rnd() < 0.5 ? -1 : 1) * (90 + rnd() * 60), p: rnd() * 6 });
        s.group.add(m);
      }
      s.movers.push((t) => {
        for (const b of birds) {
          const span = WORLD.width + 3000;
          b.m.position.set(-1500 + ((((b.x0 + t * b.v) % span) + span) % span), b.y + Math.sin(t * 1.5 + b.p) * 40, b.z);
          b.m.rotation.y = b.v > 0 ? Math.PI / 2 : -Math.PI / 2;
          b.m.scale.x = 0.4 + Math.abs(Math.sin(t * 10 + b.p)) * 0.9;
        }
      });
      break;
    }

    // ------------------------------------------------------------ Thunderstorm Plains
    case 'tornado': {
      // A twister snaking across the far plains.
      const pts: THREE.Vector2[] = [];
      for (let k = 0; k <= 12; k += 1) {
        const t = k / 12;
        pts.push(new THREE.Vector2(30 + Math.pow(t, 2.2) * 900, t * 2600));
      }
      const mat = new THREE.MeshStandardMaterial({ color: '#5a6070', transparent: true, opacity: 0.72, side: THREE.DoubleSide, roughness: 1, depthWrite: false });
      const funnel = new THREE.Mesh(new THREE.LatheGeometry(pts, 18), mat);
      const inner = new THREE.Mesh(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p.x * 0.7, p.y)), 14), new THREE.MeshStandardMaterial({ color: '#40464f', transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
      const tw = new THREE.Group();
      tw.add(funnel, inner);
      const z = -11000;
      const x0 = 4800;
      tw.position.set(x0, s.landY(x0, z) - 40, z);
      s.group.add(tw);
      const dust = s.glowSprite(x0, s.landY(x0, z) + 120, z + 200, 1400, '#6a6458', 0.55);
      s.movers.push((t) => {
        funnel.rotation.y = t * 2.4;
        inner.rotation.y = -t * 3.1;
        const x = x0 + Math.sin(t * 0.05) * 3800;
        tw.position.x = x;
        tw.rotation.z = Math.sin(t * 0.4) * 0.06;
        dust.position.x = x;
        dust.material.opacity = 0.45 + Math.sin(t * 2) * 0.1;
      });
      break;
    }
    case 'farmstead': {
      // A farmhouse and silos, a second windmill and hay bales out in the fields.
      const g: THREE.BufferGeometry[] = [];
      const fx = 1700;
      const fz = -3400;
      const fy = s.landY(fx, fz);
      g.push(part(new THREE.BoxGeometry(360, 200, 240), '#d8ccb4', { x: fx, y: fy + 100, z: fz }));
      const roof = new THREE.CylinderGeometry(210, 210, 380, 3, 1);
      roof.rotateZ(Math.PI / 2);
      g.push(part(roof, '#4a3a34', { x: fx, y: fy + 250, z: fz, sy: 0.55 }));
      g.push(part(new THREE.BoxGeometry(40, 120, 40), '#7a5a4a', { x: fx + 110, y: fy + 300, z: fz }));
      for (const [i, wx] of [-110, 0, 110].entries()) g.push(part(new THREE.BoxGeometry(46, 54, 4), i === 1 ? '#5a3a2a' : '#3a4a5a', { x: fx + wx, y: fy + (i === 1 ? 40 : 110), z: fz + 122 }));
      for (const [i, sx] of [fx + 380, fx + 500].entries()) {
        const sz = fz - 80;
        const sy = s.landY(sx, sz);
        const h = 420 - i * 60;
        g.push(part(new THREE.CylinderGeometry(70, 70, h, 14), i ? '#a9b2b8' : '#9aa3a8', { x: sx, y: sy + h / 2, z: sz }));
        g.push(part(new THREE.SphereGeometry(70, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#b8c0c4', { x: sx, y: sy + h, z: sz }));
      }
      for (let i = 0; i < (hi ? 40 : 24); i += 1) {
        const x = -1500 + rnd() * (WORLD.width + 3000);
        const z = -1000 - rnd() * 2600;
        const y = s.landY(x, z);
        g.push(part(new THREE.CylinderGeometry(34, 34, 50, 12), i % 2 ? '#a88c48' : '#9a8040', { x, y: y + 26, z, rx: Math.PI / 2 }));
      }
      // Fence lines dividing the fields.
      for (let row = 0; row < 3; row += 1) {
        const z = -900 - row * 900;
        for (let x = -1500; x < WORLD.width + 1500; x += 90) {
          if (rnd() < 0.15) continue;
          const y = s.landY(x, z);
          g.push(part(new THREE.BoxGeometry(6, 44, 6), '#6d5a48', { x, y: y + 22, z }));
          g.push(part(new THREE.BoxGeometry(92, 5, 3), '#6d5a48', { x: x + 45, y: y + 32, z }));
        }
      }
      s.group.add(new THREE.Mesh(merged(g, true), flat()));
      s.chimneySmoke(fx + 110, fy + 370, fz, '#7a7f88', 180);
      // A second windmill, further away.
      const wx = -900;
      const wz = -5200;
      s.add(merged([
        part(new THREE.CylinderGeometry(70, 120, 520, 8), '#cfc6b4', { y: 260 }),
        part(new THREE.ConeGeometry(110, 140, 8), '#5a3a2a', { y: 590 }),
      ], true), wx, wz);
      const blades = new THREE.Mesh(merged([
        part(new THREE.BoxGeometry(46, 440, 6), '#e6ddca'),
        part(new THREE.BoxGeometry(440, 46, 6), '#e6ddca'),
      ], true), flat());
      blades.position.set(wx, s.landY(wx, wz) + 540, wz + 130);
      s.group.add(blades);
      s.movers.push((_t, dt) => {
        blades.rotation.z -= dt * 1.6;
      });
      break;
    }
    case 'treeLine': {
      // Rows of poplars along the field edges, bending in the gale.
      const g: THREE.BufferGeometry[] = [];
      for (let row = 0; row < 2; row += 1) {
        const z = -1500 - row * 1500;
        for (let x = -2000; x < WORLD.width + 2000; x += 110 + rnd() * 120) {
          if (rnd() < 0.2) continue;
          const y = s.landY(x, z);
          const h = 200 + rnd() * 120;
          g.push(part(new THREE.CylinderGeometry(4, 7, h * 0.4, 5), '#4a3a2a', { x, y: y + h * 0.2, z }));
          g.push(jitter(part(new THREE.ConeGeometry(34, h, 7), row ? '#3e5a34' : '#4a6a3a', { x, y: y + h * 0.75, z }), 5, Math.round(x)));
        }
      }
      const mesh = new THREE.Mesh(merged(g, true), flat());
      s.group.add(mesh);
      // The whole row sways a little, as if bent by gusts.
      s.movers.push((t) => {
        mesh.rotation.z = Math.sin(t * 1.3) * 0.004;
        mesh.position.x = Math.sin(t * 1.3) * 6;
      });
      break;
    }
    case 'pylons': {
      // Steel power pylons marching across the plains, wires sagging between them.
      const g: THREE.BufferGeometry[] = [];
      const steel = '#6a7078';
      const z = -2300;
      const tops: THREE.Vector3[] = [];
      for (let x = -1800; x < WORLD.width + 1800; x += 900) {
        const y = s.landY(x, z);
        const h = 520;
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) g.push(part(new THREE.CylinderGeometry(3, 4, h + 10, 4), steel, { x: x + sx * 30, y: y + h / 2, z: z + sz * 30, rz: -sx * 0.06, rx: sz * 0.06 }));
        }
        for (let k = 1; k < 6; k += 1) g.push(part(new THREE.BoxGeometry(110 - k * 14, 4, 4), steel, { x, y: y + k * 90, z: z + 30 }));
        g.push(part(new THREE.BoxGeometry(220, 8, 8), steel, { x, y: y + h - 40, z }));
        g.push(part(new THREE.BoxGeometry(150, 8, 8), steel, { x, y: y + h + 20, z }));
        tops.push(new THREE.Vector3(x, y + h - 44, z));
      }
      s.group.add(new THREE.Mesh(merged(g, true), flat()));
      const wire = new THREE.LineBasicMaterial({ color: '#2a2e34' });
      for (const off of [-100, 100]) {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i < tops.length - 1; i += 1) {
          const a = tops[i]!;
          const b = tops[i + 1]!;
          for (let k = 0; k <= 12; k += 1) {
            const t = k / 12;
            pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t + off, a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * 60, a.z));
          }
        }
        s.group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wire));
      }
      break;
    }
    default:
      break;
  }
}

function shade(hex: string, amount: number): THREE.Color {
  const c = new THREE.Color(hex);
  return amount < 0 ? c.multiplyScalar(1 + amount) : c.lerp(new THREE.Color('#ffffff'), amount);
}

/** A soft round puff, for fog and mist. */
function softTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 64;
  const c = cv.getContext('2d')!;
  const rnd = mulberry32(5);
  for (let i = 0; i < 14; i += 1) {
    const x = 20 + rnd() * 88;
    const y = 22 + rnd() * 20;
    const r = 14 + rnd() * 16;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.7)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return new THREE.CanvasTexture(cv);
}

/** Streaks of falling water that scroll down the waterfall. */
function waterTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 128;
  const c = cv.getContext('2d')!;
  c.fillStyle = 'rgba(190,230,240,0.75)';
  c.fillRect(0, 0, 64, 128);
  const rnd = mulberry32(17);
  for (let i = 0; i < 40; i += 1) {
    c.fillStyle = `rgba(255,255,255,${0.3 + rnd() * 0.6})`;
    c.fillRect(rnd() * 64, rnd() * 128, 2 + rnd() * 3, 20 + rnd() * 40);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 3);
  return t;
}
