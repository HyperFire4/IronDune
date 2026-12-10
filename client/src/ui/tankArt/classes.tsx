/**
 * One side-view picture per tank class (v1.7). Each class is the same kit of parts from parts.tsx
 * (tracks, hull, turret, gun) with its own proportions and its own add-ons.
 */
import type { ReactNode } from 'react';
import type { TankClassId } from '@irondune/shared';
import type { Paint } from './palette';
import { Antenna, Crate, Exhaust, GROUND, Gun, Headlight, Hull, Tracks, Turret, type GunSpec, type HullSpec, type TurretShape, type TurretSpec } from './parts';

interface Build {
  /** Track length. */
  L: number;
  /** Track height. */
  th: number;
  wheels: number;
  rollers?: number;
  hullH: number;
  turret: { shape: TurretShape; w: number; h: number; dx: number };
  gun: { len: number; r: number; angle: number; brake?: boolean; extractor?: boolean };
  skirt?: boolean;
  cupola?: boolean;
}

const CX = 108;

const BUILDS: Record<TankClassId, Build> = {
  standard: { L: 128, th: 17, wheels: 5, rollers: 2, hullH: 15, turret: { shape: 'box', w: 64, h: 17, dx: 2 }, gun: { len: 62, r: 2.6, angle: -8, extractor: true } },
  heavy: { L: 156, th: 19, wheels: 7, rollers: 3, hullH: 18, skirt: true, turret: { shape: 'box', w: 78, h: 20, dx: 0 }, gun: { len: 66, r: 3.6, angle: -6, brake: true, extractor: true } },
  gravity: { L: 134, th: 18, wheels: 5, rollers: 2, hullH: 16, turret: { shape: 'round', w: 58, h: 18, dx: 0 }, gun: { len: 50, r: 3.2, angle: -10 }, cupola: false },
  artillery: { L: 138, th: 17, wheels: 6, rollers: 2, hullH: 15, turret: { shape: 'casemate', w: 74, h: 23, dx: -10 }, gun: { len: 84, r: 3, angle: -26, brake: true, extractor: true } },
  sniper: { L: 120, th: 16, wheels: 5, rollers: 2, hullH: 13, turret: { shape: 'wedge', w: 58, h: 15, dx: 0 }, gun: { len: 88, r: 1.8, angle: -5, brake: true }, cupola: false },
  rocket: { L: 128, th: 17, wheels: 5, rollers: 2, hullH: 15, turret: { shape: 'box', w: 56, h: 16, dx: 10 }, gun: { len: 40, r: 2.4, angle: -8 } },
  engineer: { L: 130, th: 17, wheels: 5, rollers: 2, hullH: 16, turret: { shape: 'round', w: 52, h: 16, dx: 6 }, gun: { len: 48, r: 2.4, angle: -8 } },
  flamer: { L: 132, th: 17, wheels: 5, rollers: 2, hullH: 16, turret: { shape: 'round', w: 56, h: 17, dx: 8 }, gun: { len: 36, r: 3.4, angle: -4 } },
  driller: { L: 128, th: 18, wheels: 5, rollers: 2, hullH: 16, turret: { shape: 'box', w: 54, h: 16, dx: -6 }, gun: { len: 52, r: 2.4, angle: -9, extractor: true } },
};

export interface Layout {
  x0: number;
  x1: number;
  hull: HullSpec;
  tur: TurretSpec;
  gun: GunSpec;
  /** Where the muzzle ends. */
  muzzle: [number, number];
}

export function layout(cls: TankClassId): Layout {
  const b = BUILDS[cls] ?? BUILDS.standard;
  const x0 = CX - b.L / 2;
  const x1 = CX + b.L / 2;
  const bottom = GROUND - b.th + 5;
  const hull: HullSpec = { x0: x0 - 4, x1: x1 + 7, bottom, top: bottom - b.hullH, nose: b.hullH * 1.5, tail: 5 };
  const tur: TurretSpec = { x: CX + b.turret.dx, w: b.turret.w, h: b.turret.h, base: hull.top + 1, shape: b.turret.shape };
  const px = tur.x + tur.w / 2 - 1;
  const py = tur.base - tur.h * 0.5;
  const gun: GunSpec = { px, py, ...b.gun };
  const a = (b.gun.angle * Math.PI) / 180;
  const tip = b.gun.len + (b.gun.brake ? 8 : 0);
  return { x0, x1, hull, tur, gun, muzzle: [px + Math.cos(a) * tip, py + Math.sin(a) * tip] };
}

export function buildOf(cls: TankClassId): Build {
  return BUILDS[cls] ?? BUILDS.standard;
}

/** Things drawn behind the hull (rear spade, crane, fuel tanks). */
export function BackKit({ cls, p, paint, l }: { cls: TankClassId; p: string; paint: Paint; l: Layout }): ReactNode {
  const H = l.hull;
  switch (cls) {
    case 'artillery':
      // Recoil spade folded down at the rear.
      return (
        <g>
          <path d={`M${H.x0 + 6} ${H.top + 6} L${H.x0 - 12} ${GROUND - 2} L${H.x0 - 4} ${GROUND - 2} L${H.x0 + 10} ${H.top + 9}Z`} fill={`url(#${p}-side)`} stroke={paint.line} strokeWidth="1" />
          <rect x={H.x0 - 16} y={GROUND - 4} width="16" height="4" rx="1" fill={`url(#${p}-metal)`} stroke="#15191a" strokeWidth="0.7" />
        </g>
      );
    case 'engineer': {
      // Small crane on the back deck.
      const bx = H.x0 + 14;
      return (
        <g>
          <path d={`M${bx} ${H.top} L${bx - 10} ${H.top - 30}`} stroke={`url(#${p}-metal)`} strokeWidth="4" strokeLinecap="round" />
          <path d={`M${bx - 10} ${H.top - 30} V${H.top - 14}`} stroke="#15191a" strokeWidth="0.9" />
          <path d={`M${bx - 13} ${H.top - 14} h6 l-1 3 h-4z`} fill="#3a4245" />
          <rect x={bx - 4} y={H.top - 6} width="8" height="7" rx="1" fill={paint.lo} stroke={paint.line} strokeWidth="0.8" />
        </g>
      );
    }
    default:
      return null;
  }
}

/** Things drawn on top of the hull and turret. */
export function FrontKit({ cls, p, paint, l }: { cls: TankClassId; p: string; paint: Paint; l: Layout }): ReactNode {
  const H = l.hull;
  const T = l.tur;
  const ttop = T.base - T.h;
  const tl = T.x - T.w / 2;
  switch (cls) {
    case 'standard':
      return (
        <g>
          <Crate x={H.x0 + 6} y={H.top - 7} w={16} h={7} paint={paint} />
          <Antenna x={tl + 6} y={ttop + 1} h={26} />
        </g>
      );
    case 'heavy':
      // Reactive armour bricks on the turret cheek and front.
      return (
        <g>
          {[0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => (
            <rect key={`${r}${c}`} x={T.x + 2 + c * 7} y={ttop + 3 + r * 4.6} width="6" height="3.8" rx="0.6" fill={paint.lo} stroke={paint.line} strokeWidth="0.6" />
          )))}
          <Crate x={tl + 2} y={ttop - 0.5} w={12} h={5} paint={paint} />
          <Antenna x={tl + 10} y={ttop} h={30} lean={-10} />
          <Exhaust x={H.x0 + 8} y={H.top} h={8} />
        </g>
      );
    case 'gravity': {
      // v1.8: coils ringing the barrel, and a glowing gravity core in a cage on the back deck.
      const g = l.gun;
      const a = (g.angle * Math.PI) / 180;
      const at = (d: number): [number, number] => [g.px + Math.cos(a) * d, g.py + Math.sin(a) * d];
      const cx = H.x0 + 22;
      const cy = H.top - 10;
      return (
        <g>
          {[14, 24, 34, 44].map((d) => {
            const [x, y] = at(d);
            return (
              <g key={d} transform={`rotate(${g.angle} ${x} ${y})`}>
                <rect x={x - 2.4} y={y - g.r - 3.2} width="4.8" height={g.r * 2 + 6.4} rx="1.6" fill={`url(#${p}-metal)`} stroke="#15191a" strokeWidth="0.6" />
                <rect x={x - 0.7} y={y - g.r - 3.2} width="1.4" height={g.r * 2 + 6.4} fill="#8fb0ff" opacity="0.9" />
              </g>
            );
          })}
          <circle cx={cx} cy={cy} r="17" fill="#7aa2ff" opacity="0.18" />
          <rect x={cx - 12} y={H.top - 2} width="24" height="3" fill="#2a3033" />
          {[-9, 0, 9].map((dx) => <path key={dx} d={`M${cx + dx} ${H.top - 1} V${cy - 9}`} stroke={`url(#${p}-metal)`} strokeWidth="2" />)}
          <path d={`M${cx - 11} ${cy - 10} h22`} stroke="#2a3033" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx={cx} cy={cy} r="7" fill="#7aa2ff" stroke="#1d2a55" strokeWidth="0.9" />
          <circle cx={cx - 2} cy={cy - 2} r="2.6" fill="#e6eeff" />
          <ellipse cx={cx} cy={cy} rx="11" ry="3.6" fill="none" stroke="#b9ccff" strokeWidth="1" opacity="0.9" />
        </g>
      );
    }
    case 'artillery':
      return (
        <g>
          <path d={`M${tl + 8} ${ttop + 5} h${T.w * 0.4}`} stroke={paint.line} strokeWidth="0.9" />
          <rect x={tl + 4} y={ttop - 4} width="10" height="4" rx="1" fill={paint.lo} stroke={paint.line} strokeWidth="0.7" />
          <Antenna x={tl + 4} y={ttop} h={24} lean={-6} />
        </g>
      );
    case 'sniper':
      // Long scope on top of the turret with a blue lens.
      return (
        <g>
          <rect x={T.x - 14} y={ttop - 7} width="30" height="5.5" rx="2.6" fill={`url(#${p}-metal)`} stroke="#15191a" strokeWidth="0.7" />
          <rect x={T.x - 6} y={ttop - 2} width="3" height="3" fill="#2a3033" />
          <rect x={T.x + 6} y={ttop - 2} width="3" height="3" fill="#2a3033" />
          <circle cx={T.x + 16} cy={ttop - 4.25} r="2.4" fill="#5ec8ff" stroke="#15191a" strokeWidth="0.6" />
          <circle cx={T.x + 15.4} cy={ttop - 5} r="0.8" fill="#e6f7ff" />
        </g>
      );
    case 'rocket': {
      // Launcher pod with six tubes on the back of the turret, one missile showing.
      const x = tl - 10;
      const y = ttop - 9;
      return (
        <g>
          <path d={`M${x + 14} ${y + 17} L${x + 20} ${T.base}`} stroke="#2a3033" strokeWidth="3" />
          <g transform={`rotate(-10 ${x + 16} ${y + 9})`}>
            <rect x={x} y={y} width="32" height="18" rx="2" fill={`url(#${p}-tur)`} stroke={paint.line} strokeWidth="1.1" />
            <path d={`M${x + 2} ${y + 1.5} H${x + 30}`} stroke="#fff" strokeOpacity="0.35" strokeWidth="1.1" />
            <path d={`M${x + 4} ${y + 9} H${x + 28}`} stroke={paint.line} strokeOpacity="0.6" strokeWidth="0.8" />
            {[0, 1, 2].map((r) => <circle key={r} cx={x + 32} cy={y + 3.5 + r * 5.5} r="2.3" fill="#15191a" stroke={`url(#${p}-metal)`} strokeWidth="1.2" />)}
            <path d={`M${x + 34} ${y + 1.4} h7 l4 2.1 -4 2.1 h-7z`} fill="#e9ecec" stroke="#15191a" strokeWidth="0.6" />
            <path d={`M${x + 41} ${y + 1.4} l4 2.1 -4 2.1z`} fill="#d23a2a" />
          </g>
        </g>
      );
    }
    case 'engineer': {
      // Dozer blade on the nose with hazard stripes, and an amber beacon.
      const bx = H.x1 + 2;
      return (
        <g>
          <path d={`M${H.x1 - 10} ${H.top + 8} L${bx + 4} ${H.bottom - 1}`} stroke="#2a3033" strokeWidth="3" />
          <path d={`M${bx} ${H.top + 2} Q${bx + 9} ${(H.top + GROUND) / 2} ${bx + 3} ${GROUND - 1} L${bx + 9} ${GROUND - 1} Q${bx + 15} ${(H.top + GROUND) / 2} ${bx + 6} ${H.top + 2}Z`} fill={`url(#${p}-haz)`} stroke="#15191a" strokeWidth="1" />
          <path d={`M${bx + 2} ${H.top + 3} Q${bx + 10} ${(H.top + GROUND) / 2} ${bx + 5} ${GROUND - 2}`} fill="none" stroke="#fff" strokeOpacity="0.3" strokeWidth="1" />
          <rect x={T.x - 3} y={ttop - 3} width="6" height="3" fill="#2a3033" />
          <path d={`M${T.x - 3} ${ttop - 3} v-3 a3 3 0 0 1 6 0 v3z`} fill="#ffb02e" stroke="#7a4b00" strokeWidth="0.6" />
          <circle cx={T.x} cy={ttop - 6} r="7" fill="#ffb02e" opacity="0.18" />
          <Antenna x={tl + 6} y={ttop + 1} h={22} />
        </g>
      );
    }
    case 'flamer': {
      // Two fuel tanks on the back deck, piped to the nozzle, and a flame.
      const fx = H.x0 + 4;
      const [mx, my] = l.muzzle;
      return (
        <g>
          {[0, 1].map((i) => (
            <g key={i}>
              <rect x={fx + i * 4} y={H.top - 10 - i * 6} width="34" height="10" rx="5" fill={`url(#${p}-fuel)`} stroke="#3a0e0a" strokeWidth="0.9" />
              <path d={`M${fx + i * 4 + 5} ${H.top - 8 - i * 6} H${fx + i * 4 + 29}`} stroke="#fff" strokeOpacity="0.35" strokeWidth="1.2" strokeLinecap="round" />
              <rect x={fx + i * 4 + 10} y={H.top - 10.5 - i * 6} width="2" height="11" fill="#2a3033" />
            </g>
          ))}
          <path d={`M${fx + 38} ${H.top - 12} C${tl + 10} ${ttop - 8} ${T.x + 10} ${ttop - 6} ${l.gun.px + 6} ${l.gun.py - 3}`} fill="none" stroke="#2a3033" strokeWidth="1.8" />
          <path d={`M${mx - 1} ${my - 5} C${mx + 12} ${my - 11} ${mx + 22} ${my - 2} ${mx + 30} ${my - 6} C${mx + 24} ${my + 1} ${mx + 16} ${my + 6} ${mx - 1} ${my + 4}Z`} fill={`url(#${p}-flame)`} />
          <path d={`M${mx} ${my - 2.4} C${mx + 8} ${my - 5} ${mx + 13} ${my - 1} ${mx + 17} ${my - 2} C${mx + 12} ${my + 2} ${mx + 7} ${my + 3} ${mx} ${my + 2}Z`} fill="#fffbe6" opacity="0.9" />
        </g>
      );
    }
    case 'driller': {
      // Conical drill bit on the nose with spiral flutes.
      const nx = H.x1 - 2;
      const cy = (H.top + H.bottom) / 2 + 2;
      const r = (H.bottom - H.top) / 2 + 3;
      const len = 30;
      return (
        <g>
          <rect x={nx - 4} y={cy - r - 1} width="8" height={r * 2 + 2} rx="2" fill={`url(#${p}-metal)`} stroke="#15191a" strokeWidth="0.8" />
          <path d={`M${nx + 4} ${cy - r} L${nx + 4 + len} ${cy} L${nx + 4} ${cy + r}Z`} fill={`url(#${p}-steel)`} stroke="#15191a" strokeWidth="1" strokeLinejoin="round" />
          {[0.12, 0.34, 0.56, 0.76].map((f) => {
            const x = nx + 4 + len * f;
            const hh = r * (1 - f);
            return <path key={f} d={`M${x} ${cy - hh} Q${x + 7} ${cy} ${x + 3} ${cy + hh}`} fill="none" stroke="#2a3033" strokeWidth="1.1" />;
          })}
          <Exhaust x={H.x0 + 8} y={H.top} h={9} />
          <Antenna x={tl + 5} y={T.base - T.h + 1} h={22} />
        </g>
      );
    }
    default:
      return null;
  }
}

export { Gun, Headlight, Hull, Tracks, Turret };
