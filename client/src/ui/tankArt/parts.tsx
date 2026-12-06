/**
 * Building blocks for the side-view tank pictures (v1.7): tracks with road wheels, a shaded hull,
 * turrets, barrels and small fittings. All drawn on a 240 x 120 canvas with the ground at y = GROUND.
 * Gradients come from <ArtDefs> and are looked up by the id prefix `p`.
 */
import type { ReactNode } from 'react';
import type { Paint } from './palette';

export const GROUND = 104;

export function ArtDefs({ p, paint }: { p: string; paint: Paint }) {
  return (
    <defs>
      <linearGradient id={`${p}-hull`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={paint.hi} />
        <stop offset="0.3" stopColor={paint.base} />
        <stop offset="1" stopColor={paint.lo} />
      </linearGradient>
      <linearGradient id={`${p}-side`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={paint.base} />
        <stop offset="1" stopColor={paint.deep} />
      </linearGradient>
      <linearGradient id={`${p}-tur`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={paint.hi} />
        <stop offset="0.45" stopColor={paint.base} />
        <stop offset="1" stopColor={paint.lo} />
      </linearGradient>
      <linearGradient id={`${p}-metal`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#3a4245" />
        <stop offset="0.3" stopColor="#a7b1b5" />
        <stop offset="0.55" stopColor="#5f6a6e" />
        <stop offset="1" stopColor="#22282a" />
      </linearGradient>
      <radialGradient id={`${p}-wheel`} cx="0.4" cy="0.35" r="0.7">
        <stop offset="0" stopColor="#7b878c" />
        <stop offset="0.7" stopColor="#3b4346" />
        <stop offset="1" stopColor="#1e2325" />
      </radialGradient>
      <radialGradient id={`${p}-shadow`} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor="#000" stopOpacity="0.55" />
        <stop offset="1" stopColor="#000" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${p}-flame`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#fff3c4" />
        <stop offset="0.35" stopColor="#ffc24a" />
        <stop offset="1" stopColor="#ff5a1f" stopOpacity="0" />
      </linearGradient>
      <linearGradient id={`${p}-fuel`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ff8a6a" />
        <stop offset="0.4" stopColor="#c8352a" />
        <stop offset="1" stopColor="#6e1a14" />
      </linearGradient>
      <pattern id={`${p}-haz`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="6" height="6" fill="#f0b323" />
        <rect width="3" height="6" fill="#1b1f21" />
      </pattern>
      <linearGradient id={`${p}-steel`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#d9e0e3" />
        <stop offset="0.5" stopColor="#7d898e" />
        <stop offset="1" stopColor="#3a4245" />
      </linearGradient>
    </defs>
  );
}

/** Soft shadow on the ground under the tank. */
export const GroundShadow = ({ p, x0, x1 }: { p: string; x0: number; x1: number }) => (
  <ellipse cx={(x0 + x1) / 2} cy={GROUND + 1} rx={(x1 - x0) / 2 + 8} ry="5" fill={`url(#${p}-shadow)`} />
);

/** Track belt with tread links, road wheels, a toothed drive sprocket at the front and an idler at the back. */
export function Tracks({ p, x0, x1, h, wheels, returnRollers = 0 }: { p: string; x0: number; x1: number; h: number; wheels: number; returnRollers?: number }) {
  const top = GROUND - h;
  const r = h / 2;
  const wr = h * 0.34;
  const cy = top + r + 0.5;
  const span = x1 - x0 - h * 1.7;
  const step = wheels > 1 ? span / (wheels - 1) : 0;
  const wx = (i: number) => x0 + h * 0.85 + i * step;
  return (
    <g>
      <rect x={x0} y={top} width={x1 - x0} height={h} rx={r} fill="#16191b" />
      <rect x={x0} y={top} width={x1 - x0} height={h} rx={r} fill="none" stroke="#3b4346" strokeWidth="2.6" strokeDasharray="2.2 2.4" />
      <rect x={x0 + 2.5} y={top + 2.5} width={x1 - x0 - 5} height={h - 5} rx={r - 2.5} fill="#24292b" />
      {/* idler (back) and sprocket (front) */}
      <circle cx={x0 + r} cy={cy} r={r * 0.62} fill={`url(#${p}-wheel)`} />
      <circle cx={x0 + r} cy={cy} r={r * 0.22} fill="#1a1e20" />
      <circle cx={x1 - r} cy={cy} r={r * 0.6} fill={`url(#${p}-wheel)`} stroke="#4b5559" strokeWidth={r * 0.28} strokeDasharray="1.6 1.6" />
      <circle cx={x1 - r} cy={cy} r={r * 0.2} fill="#9aa5a9" />
      {Array.from({ length: returnRollers }, (_, i) => (
        <circle key={`rr${i}`} cx={x0 + h + ((x1 - x0 - 2 * h) * (i + 0.5)) / returnRollers} cy={top + 3.2} r="2.3" fill="#4b5559" />
      ))}
      {Array.from({ length: wheels }, (_, i) => (
        <g key={i}>
          <circle cx={wx(i)} cy={cy + 1} r={wr} fill={`url(#${p}-wheel)`} />
          <circle cx={wx(i)} cy={cy + 1} r={wr * 0.62} fill="#262c2e" stroke="#59646a" strokeWidth="0.9" />
          <circle cx={wx(i)} cy={cy + 1} r={wr * 0.22} fill="#a2adb1" />
        </g>
      ))}
    </g>
  );
}

export interface HullSpec {
  x0: number;
  x1: number;
  top: number;
  bottom: number;
  /** How far the sloped front plate reaches back along the top. */
  nose: number;
  tail: number;
}

/** Shaded hull: sloped glacis, deck highlight, panel seams and a row of bolts. */
export function Hull({ p, paint, h, skirt, bolts = true }: { p: string; paint: Paint; h: HullSpec; skirt?: boolean; bolts?: boolean }) {
  const mid = h.top + (h.bottom - h.top) * 0.5;
  const d = `M${h.x0 + 2} ${h.bottom} L${h.x0} ${h.top + 5} L${h.x0 + h.tail} ${h.top} L${h.x1 - h.nose} ${h.top} L${h.x1} ${mid} L${h.x1 - 6} ${h.bottom} Z`;
  const len = h.x1 - h.x0;
  return (
    <g>
      <path d={d} fill={`url(#${p}-hull)`} stroke={paint.line} strokeWidth="1.2" strokeLinejoin="round" />
      {/* glacis plate catches the light */}
      <path d={`M${h.x1 - h.nose} ${h.top} L${h.x1} ${mid} L${h.x1 - 3} ${mid + 2} L${h.x1 - h.nose - 2} ${h.top + 2.5}Z`} fill={paint.hi} opacity="0.55" />
      <path d={`M${h.x0 + h.tail} ${h.top + 0.8} H${h.x1 - h.nose}`} stroke="#fff" strokeOpacity="0.35" strokeWidth="1.2" />
      {/* lower hull in shadow */}
      <path d={`M${h.x0 + 1} ${mid + 3} H${h.x1 - 2} L${h.x1 - 6} ${h.bottom} H${h.x0 + 2}Z`} fill={paint.deep} opacity="0.5" />
      {[0.28, 0.56].map((f) => <path key={f} d={`M${h.x0 + len * f} ${h.top + 2} V${mid + 2}`} stroke={paint.line} strokeOpacity="0.45" strokeWidth="0.9" />)}
      {bolts && Array.from({ length: Math.floor(len / 14) }, (_, i) => (
        <circle key={i} cx={h.x0 + 10 + i * 14} cy={h.top + 4.5} r="0.95" fill={paint.deep} />
      ))}
      {skirt && (
        <g>
          <path d={`M${h.x0 + 4} ${h.bottom - 3} H${h.x1 - 12} L${h.x1 - 16} ${h.bottom + 9} H${h.x0 + 8}Z`} fill={`url(#${p}-side)`} stroke={paint.line} strokeWidth="1" />
          {Array.from({ length: 5 }, (_, i) => <path key={i} d={`M${h.x0 + 8 + ((len - 24) * (i + 1)) / 6} ${h.bottom - 3} v12`} stroke={paint.line} strokeOpacity="0.6" strokeWidth="0.9" />)}
          <path d={`M${h.x0 + 4} ${h.bottom - 2.2} H${h.x1 - 12}`} stroke="#fff" strokeOpacity="0.25" strokeWidth="1" />
        </g>
      )}
    </g>
  );
}

export type TurretShape = 'box' | 'round' | 'wedge' | 'casemate';

export interface TurretSpec {
  x: number;
  w: number;
  h: number;
  base: number;
  shape: TurretShape;
}

export function turretPath(t: TurretSpec): string {
  const l = t.x - t.w / 2;
  const r = t.x + t.w / 2;
  const top = t.base - t.h;
  switch (t.shape) {
    case 'round':
      return `M${l} ${t.base} C${l} ${top + 2} ${t.x - t.w * 0.2} ${top} ${t.x} ${top} C${r - 4} ${top} ${r} ${top + t.h * 0.35} ${r} ${t.base} Z`;
    case 'wedge':
      return `M${l} ${t.base} L${l + 3} ${top} L${t.x + t.w * 0.05} ${top} L${r} ${t.base - 2} L${r - 2} ${t.base} Z`;
    case 'casemate':
      return `M${l} ${t.base} L${l} ${top + 3} L${l + 3} ${top} L${r - t.w * 0.3} ${top} L${r} ${top + t.h * 0.45} L${r} ${t.base} Z`;
    default:
      return `M${l} ${t.base} L${l + 2} ${top + 3} L${l + 6} ${top} L${r - 12} ${top} L${r} ${top + t.h * 0.42} L${r - 1} ${t.base} Z`;
  }
}

/** Turret with shading, a top highlight, a cupola and a hatch. */
export function Turret({ p, paint, t, cupola = true, children }: { p: string; paint: Paint; t: TurretSpec; cupola?: boolean; children?: ReactNode }) {
  const top = t.base - t.h;
  const l = t.x - t.w / 2;
  return (
    <g>
      {cupola && (
        <g>
          <rect x={l + t.w * 0.18} y={top - 4.5} width={t.w * 0.2} height="5.5" rx="1.5" fill={`url(#${p}-tur)`} stroke={paint.line} strokeWidth="0.9" />
          <rect x={l + t.w * 0.2} y={top - 6} width={t.w * 0.16} height="2" rx="1" fill={paint.deep} />
          <rect x={l + t.w * 0.22} y={top - 2.6} width="2.4" height="1.6" fill="#9fd6ff" opacity="0.8" />
        </g>
      )}
      <path d={turretPath(t)} fill={`url(#${p}-tur)`} stroke={paint.line} strokeWidth="1.2" strokeLinejoin="round" />
      <path d={`M${l + 6} ${top + 1} H${t.x + t.w * 0.15}`} stroke="#fff" strokeOpacity="0.4" strokeWidth="1.2" strokeLinecap="round" />
      <path d={`M${l + 2} ${t.base - 2} H${t.x + t.w / 2 - 2}`} stroke={paint.deep} strokeOpacity="0.7" strokeWidth="2" />
      {children}
    </g>
  );
}

export interface GunSpec {
  /** Pivot where the barrel leaves the mantlet. */
  px: number;
  py: number;
  len: number;
  r: number;
  angle: number;
  brake?: boolean;
  extractor?: boolean;
}

/** Barrel with a cylinder highlight, a fume extractor and a muzzle brake, plus the mantlet it pivots in. */
export function Gun({ p, paint, g }: { p: string; paint: Paint; g: GunSpec }) {
  return (
    <g>
      <g transform={`rotate(${g.angle} ${g.px} ${g.py})`}>
        <path d={`M${g.px - 2} ${g.py - g.r} H${g.px + g.len} V${g.py + g.r * 0.8} H${g.px - 2}Z`} fill={`url(#${p}-metal)`} stroke="#15191a" strokeWidth="0.8" />
        {g.extractor && <rect x={g.px + g.len * 0.38} y={g.py - g.r - 1.3} width={g.len * 0.16} height={g.r * 1.8 + 2.6} rx="1.6" fill={`url(#${p}-metal)`} stroke="#15191a" strokeWidth="0.8" />}
        {g.brake && (
          <g>
            <rect x={g.px + g.len - 1} y={g.py - g.r - 1.8} width="9" height={g.r * 1.8 + 3.6} rx="1" fill={`url(#${p}-metal)`} stroke="#15191a" strokeWidth="0.8" />
            <path d={`M${g.px + g.len + 3.5} ${g.py - g.r - 1.8} v${g.r * 1.8 + 3.6}`} stroke="#15191a" strokeWidth="1" />
          </g>
        )}
      </g>
      <rect x={g.px - 7} y={g.py - g.r - 3.5} width="9" height={g.r * 2 + 6} rx="2.5" fill={`url(#${p}-tur)`} stroke={paint.line} strokeWidth="1" />
    </g>
  );
}

/** Radio whip antenna with a little tip. */
export const Antenna = ({ x, y, h, lean = -8 }: { x: number; y: number; h: number; lean?: number }) => (
  <g>
    <path d={`M${x} ${y} L${x + lean} ${y - h}`} stroke="#1b1f21" strokeWidth="1.2" strokeLinecap="round" />
    <circle cx={x + lean} cy={y - h} r="1.3" fill="#1b1f21" />
    <rect x={x - 2} y={y - 2} width="4" height="3" fill="#2a3033" />
  </g>
);

/** Storage box or ammo crate on the deck. */
export const Crate = ({ x, y, w, h, paint }: { x: number; y: number; w: number; h: number; paint: Paint }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} rx="1" fill={paint.lo} stroke={paint.line} strokeWidth="0.9" />
    <path d={`M${x + 1} ${y + 1.2} H${x + w - 1}`} stroke="#fff" strokeOpacity="0.25" strokeWidth="1" />
    <path d={`M${x + w * 0.33} ${y} v${h} M${x + w * 0.66} ${y} v${h}`} stroke={paint.line} strokeOpacity="0.5" strokeWidth="0.8" />
  </g>
);

/** Exhaust pipe with a soot tip. */
export const Exhaust = ({ x, y, h = 10 }: { x: number; y: number; h?: number }) => (
  <g>
    <rect x={x} y={y - h} width="4.5" height={h} rx="1" fill="#3a4245" stroke="#15191a" strokeWidth="0.7" />
    <rect x={x - 0.5} y={y - h - 1.5} width="5.5" height="2.5" rx="1" fill="#15191a" />
  </g>
);

/** Small headlight on the front plate. */
export const Headlight = ({ x, y }: { x: number; y: number }) => (
  <g>
    <rect x={x - 2.5} y={y - 2} width="5" height="4" rx="1" fill="#2a3033" />
    <circle cx={x + 1.5} cy={y} r="1.5" fill="#fff3c0" />
  </g>
);
