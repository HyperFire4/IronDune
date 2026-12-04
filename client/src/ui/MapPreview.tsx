import { WORLD, isVoid, layoutFor, type MapId } from '@irondune/shared';

/** Visual identity per battlefield, for the small previews in the lobby. */
export const MAP_THEME: Record<MapId, { sky: string; far: string; ground: string; accent?: string }> = {
  desert: { sky: '#e3a45a', far: '#c98547', ground: '#8a5233' },
  snowfield: { sky: '#9db3c0', far: '#c4d2da', ground: '#e9eff1' },
  canyon: { sky: '#cc7440', far: '#9a4a2c', ground: '#5e2f24' },
  islands: { sky: '#8cc4ec', far: '#e8f4fb', ground: '#5d8d39', accent: '#c7a46a' },
  moon: { sky: '#0b0f1c', far: '#3a3f4c', ground: '#a9a8a3', accent: '#4a8fd8' },
  junkyard: { sky: '#c98a6a', far: '#6e5e55', ground: '#5a4d42', accent: '#8a3d27' },
  volcano: { sky: '#5a2622', far: '#2e2422', ground: '#3a302e', accent: '#ff6a1e' },
  cove: { sky: '#7cc6e6', far: '#e9d39a', ground: '#d8b878', accent: '#6b4529' },
  graveyard: { sky: '#1c2236', far: '#3a3f55', ground: '#3d4a35', accent: '#8a8a90' },
  temple: { sky: '#9cc7a0', far: '#2f6b34', ground: '#5a6b3a', accent: '#c7a46a' },
  storm: { sky: '#4a5566', far: '#3a4250', ground: '#5f7a43', accent: '#cfe8ff' },
};

/** A little side view of the map: its ground line, gaps, towers and lava. */
export function MapPreview({ mapId }: { mapId: MapId }) {
  const th = MAP_THEME[mapId];
  const layout = layoutFor(mapId);
  const N = 60;
  const yOf = (v: number) => 10 + ((v - 380) / 380) * 44;
  // Split the ground line into solid runs, so gaps show as sky.
  const runs: string[][] = [];
  let run: string[] | null = null;
  for (let i = 0; i <= N; i += 1) {
    const x = (i / N) * WORLD.width;
    const v = layout.initial(x);
    const standing = (k: string) => k === 'tower' || k === 'tomb' || k === 'crypt' || k === 'shrine';
    const solid = !isVoid(v) && !layout.structures.some((s) => !standing(s.kind) && x >= s.from && x <= s.to);
    if (!solid) {
      run = null;
      continue;
    }
    if (!run) runs.push((run = []));
    const ground = layout.structures.some((s) => standing(s.kind) && x >= s.from && x <= s.to) ? layout.base(x) : v;
    run.push(`${((i / N) * 120).toFixed(1)},${yOf(ground).toFixed(1)}`);
  }
  const bottom = mapId === 'islands' ? 46 : 64;
  return (
    <svg viewBox="0 0 120 64" aria-hidden="true" preserveAspectRatio="none">
      <rect width="120" height="64" fill={th.sky} />
      {mapId === 'moon' && <circle cx="22" cy="12" r="5" fill="#4a8fd8" />}
      {mapId !== 'islands' && runs[0] && <polygon points={`0,64 ${runs.flat().join(' ')} 120,64`} fill={th.far} transform="translate(0,-6)" />}
      {mapId === 'volcano' && <rect x="0" y={yOf(680)} width="120" height="64" fill={th.accent} />}
      {mapId === 'cove' && <rect x="0" y={yOf(700)} width="120" height="64" fill="#2f7f95" />}
      {mapId === 'graveyard' && <circle cx="96" cy="12" r="6" fill="#f4f1e6" />}
      {mapId === 'storm' && <path d="M70 0 l-6 14 h5 l-5 12 12-16 h-5 l5-10z" fill="#e4f2ff" />}
      {runs.map((r, k) => {
        const first = r[0]!.split(',')[0];
        const last = r[r.length - 1]!.split(',')[0];
        return <polygon key={k} points={`${first},${bottom} ${r.join(' ')} ${last},${bottom}`} fill={th.ground} />;
      })}
      {layout.structures.map((s) => {
        const x0 = (s.from / WORLD.width) * 120;
        const x1 = (s.to / WORLD.width) * 120;
        const top = yOf(s.top((s.from + s.to) / 2));
        if (s.kind === 'tower' || s.kind === 'crypt' || s.kind === 'shrine' || s.kind === 'tomb') return <rect key={s.id} x={x0} y={top} width={Math.max(1, x1 - x0)} height={64 - top} fill={s.kind === 'tower' ? th.far : th.accent} stroke="#00000033" strokeWidth="0.4" />;
        if (s.kind === 'ship') return <path key={s.id} d={`M${x0} ${top} H${x1} L${x1 - 3} ${top + 6} H${x0 + 3}z M${(x0 + x1) / 2 - 3} ${top} v-16 h1 v16z`} fill={th.accent} />;
        return <rect key={s.id} x={x0} y={top - 0.5} width={x1 - x0} height="1.5" fill={th.accent} />;
      })}
    </svg>
  );
}
