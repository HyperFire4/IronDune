import { WORLD, isStanding, isVoid, layoutFor, type MapId } from '@irondune/shared';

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
  arctic: { sky: '#3c5a86', far: '#c9dbe8', ground: '#eef4f8', accent: '#9fd8f2' },
  rooftops: { sky: '#151a36', far: '#2c3150', ground: '#3a3f4f', accent: '#ffcf6a' },
  candy: { sky: '#8fc8ff', far: '#ffc4e0', ground: '#ff9cc6', accent: '#b8743c' },
  colosseum: { sky: '#7fa8cf', far: '#cdb896', ground: '#dcb57c', accent: '#efe7d8' },
  lavalake: { sky: '#3a1012', far: '#2a2220', ground: '#3c3230', accent: '#ff6a1e' },
};

/** The "Random" tile: every map's colours in a strip, and a big question mark. */
export function RandomPreview() {
  const ids = Object.keys(MAP_THEME) as MapId[];
  const w = 120 / ids.length;
  return (
    <svg viewBox="0 0 120 64" aria-hidden="true" preserveAspectRatio="none">
      {ids.map((id, i) => <rect key={id} x={i * w} y="0" width={w + 0.5} height="64" fill={MAP_THEME[id].sky} />)}
      {ids.map((id, i) => <rect key={`g${id}`} x={i * w} y="44" width={w + 0.5} height="20" fill={MAP_THEME[id].ground} />)}
      <rect x="0" y="0" width="120" height="64" fill="#000" opacity="0.35" />
      <text x="60" y="44" textAnchor="middle" fill="#f4e7c4" stroke="#1b1d18" strokeWidth="1.5">?</text>
    </svg>
  );
}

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
    const solid = !isVoid(v) && !layout.structures.some((s) => !isStanding(s.kind) && x >= s.from && x <= s.to);
    if (!solid) {
      run = null;
      continue;
    }
    if (!run) runs.push((run = []));
    const ground = layout.structures.some((s) => isStanding(s.kind) && x >= s.from && x <= s.to) ? layout.base(x) : v;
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
      {mapId === 'arctic' && <path d="M0 14 C30 6 50 20 80 10 S110 16 120 8" stroke="#7dffc8" strokeWidth="3" fill="none" opacity="0.6" />}
      {mapId === 'arctic' && <rect x="0" y={yOf(660)} width="120" height="64" fill="#2a5f86" />}
      {mapId === 'rooftops' && <circle cx="98" cy="10" r="5" fill="#f4f1e6" />}
      {mapId === 'candy' && (
        <g fill="none" strokeWidth="2" opacity="0.7">
          {['#ff4040', '#ffd040', '#50d860', '#40a8ff', '#a050e0'].map((c, i) => <path key={c} d={`M${14 + i * 2} 40 A${46 - i * 2} ${34 - i * 2} 0 0 1 ${106 - i * 2} 40`} stroke={c} />)}
        </g>
      )}
      {mapId === 'colosseum' && (
        <g fill="#c2ad88">
          <path d="M0 30 Q60 14 120 30 V40 H0z" />
          {[8, 20, 32, 44, 56, 68, 80, 92, 104].map((x) => <rect key={x} x={x} y={25 - Math.sin((x / 120) * Math.PI) * 6} width="5" height="6" rx="2.5" fill="#6a5640" />)}
        </g>
      )}
      {mapId === 'lavalake' && <rect x="0" y={yOf(690)} width="120" height="64" fill={th.accent} />}
      {runs.map((r, k) => {
        const first = r[0]!.split(',')[0];
        const last = r[r.length - 1]!.split(',')[0];
        return <polygon key={k} points={`${first},${bottom} ${r.join(' ')} ${last},${bottom}`} fill={th.ground} />;
      })}
      {layout.structures.map((s) => {
        const x0 = (s.from / WORLD.width) * 120;
        const x1 = (s.to / WORLD.width) * 120;
        const top = yOf(s.top((s.from + s.to) / 2));
        if (s.kind === 'building') {
          return (
            <g key={s.id}>
              <rect x={x0} y={top} width={Math.max(1, x1 - x0)} height={64 - top} fill={th.far} stroke="#00000055" strokeWidth="0.4" />
              {[0.3, 0.55, 0.8].map((f) => <rect key={f} x={x0 + 1} y={top + (64 - top) * f - 2} width={Math.max(0.5, x1 - x0 - 2)} height="1.2" fill={th.accent} opacity="0.7" />)}
            </g>
          );
        }
        if (s.kind === 'ice') return <rect key={s.id} x={x0} y={top - 0.5} width={x1 - x0 + 0.3} height="2.5" fill={th.accent} />;
        if (isStanding(s.kind)) return <rect key={s.id} x={x0} y={top} width={Math.max(1, x1 - x0)} height={64 - top} fill={s.kind === 'tower' ? th.far : s.kind === 'hut' ? '#c0392b' : th.accent} stroke="#00000033" strokeWidth="0.4" />;
        if (s.kind === 'ship') return <path key={s.id} d={`M${x0} ${top} H${x1} L${x1 - 3} ${top + 6} H${x0 + 3}z M${(x0 + x1) / 2 - 3} ${top} v-16 h1 v16z`} fill={th.accent} />;
        return <rect key={s.id} x={x0} y={top - 0.5} width={x1 - x0} height="1.5" fill={th.accent} />;
      })}
    </svg>
  );
}
