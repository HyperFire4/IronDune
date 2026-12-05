import { TANK, TANK_CLASSES, type TankClassId } from '@irondune/shared';
import { TANK_DESIGNS, type TankDesign } from '../entities/tankDesign';

/** Little marks that say which class it is, drawn on top of the side view. */
function KitMarks({ d }: { d: TankDesign }) {
  const H = d.hull;
  const T = d.turret;
  const tb = H.top - 1;
  const top = tb + T.height;
  switch (d.kit) {
    case 'heavy':
      return <path d={`M${H.length / 2 - 2} ${H.bottom + 2} l-8 ${H.top - H.bottom - 2} h-4 l8 ${-(H.top - H.bottom - 2)}z`} className="tb__dark" />;
    case 'scout':
      return <path d={`M${-H.length / 2 + 2} ${H.top} v8 h12 l2 -2 h-10 v-6z`} className="tb__dark" />;
    case 'artillery':
      return <path d={`M${-H.length / 2} ${H.bottom + 4} l-10 -10 h4 l10 10z`} className="tb__metal" />;
    case 'sniper':
      return <g className="tb__metal"><rect x={T.x - 8} y={top + 3} width={24} height={4} rx={2} /><circle cx={T.x + 17} cy={top + 5} r={2} className="tb__lens" /></g>;
    case 'rocket':
      return <g><rect x={T.x - 12} y={tb + 3} width={20} height={11} className="tb__dark" /><path d={`M${T.x + 8} ${tb + 4} l5 2.5 -5 2.5z M${T.x + 8} ${tb + 9} l5 2.5 -5 2.5z`} className="tb__red" /></g>;
    case 'engineer':
      return <g><path d={`M${H.length / 2 + 2} ${H.bottom - 2} v18 h4 v-18z`} className="tb__hazard" /><path d={`M${-H.length / 2 + 12} ${H.top} l10 22 h3 l-10 -22z`} className="tb__hazard" /></g>;
    case 'flamer':
      // Fuel tanks on the back deck and a flame at the muzzle.
      return <g><rect x={-H.length / 2 + 4} y={H.top} width={20} height={9} rx={4.5} className="tb__red" /><path d={`M${TANK.pivotX + TANK.barrelLength * 0.95} ${-TANK.pivotY + 12} q8 -2 10 4 q-4 -1 -6 3 q-1 -5 -4 -7z`} className="tb__hazard" /></g>;
    case 'driller':
      // A big drill bit on the nose.
      return <path d={`M${H.length / 2 - 2} ${H.bottom + 3} l16 ${(H.top - H.bottom) / 2 - 3} l-16 ${(H.top - H.bottom) / 2 - 3}z`} className="tb__metal" />;
    default:
      return null;
  }
}

/** A flat side view of a class's tank, drawn from the same design data as the 3D model. */
export function TankBadge({ cls, color = '#8a9a4b' }: { cls: TankClassId; color?: string }) {
  const d: TankDesign = (TANK_DESIGNS as Record<string, TankDesign>)[cls] ?? TANK_DESIGNS.standard;
  const size = TANK_CLASSES[cls].size;
  const H = d.hull;
  const T = d.turret;
  const Tr = d.tracks;
  const tb = H.top - 1;
  const px = TANK.pivotX;
  const py = -TANK.pivotY;
  const view = 130 / size; // bigger classes fill more of the badge
  return (
    <svg className="tb" viewBox={`${-view / 2} ${-8} ${view} ${view * 0.55}`} style={{ ['--paint' as string]: color }} aria-hidden="true">
      <g transform={`translate(0 ${view * 0.55 - 12}) scale(1 -1)`}>
        <rect x={-Tr.length / 2} y={0} width={Tr.length} height={Tr.height} rx={Tr.height / 2} className="tb__track" />
        <path d={`M${-H.length / 2 + 4} ${H.bottom} H${H.length / 2 - 8} L${H.length / 2} ${H.bottom + (H.top - H.bottom) * 0.42} L${H.length / 2 - H.nose} ${H.top} H${-H.length / 2 + 2} L${-H.length / 2} ${H.top - 3} V${H.bottom + 4}z`} className="tb__paint" />
        <rect x={px - 2} y={py - d.barrel.radius} width={TANK.barrelLength + 2} height={d.barrel.radius * 2} transform={`rotate(18 ${px} ${py})`} className="tb__metal" />
        <path d={T.shape === 'dome'
          ? `M${T.x - T.length / 2} ${tb} H${T.x + T.length / 2} Q${T.x + T.length / 2 + 2} ${tb + T.height} ${T.x} ${tb + T.height} Q${T.x - T.length / 2} ${tb + T.height} ${T.x - T.length / 2} ${tb}z`
          : T.shape === 'wedge'
            ? `M${T.x - T.length / 2} ${tb} H${T.x + T.length / 2} L${T.x + T.length * 0.15} ${tb + T.height} H${T.x - T.length / 2 + 2}z`
            : `M${T.x - T.length / 2} ${tb} H${T.x + T.length / 2} V${tb + T.height * 0.75} L${T.x + T.length / 2 - 4} ${tb + T.height} H${T.x - T.length / 2}z`} className="tb__paint tb__paint--hi" />
        <KitMarks d={d} />
      </g>
    </svg>
  );
}
