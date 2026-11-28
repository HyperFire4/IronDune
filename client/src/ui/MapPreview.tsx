import { WORLD, terrainProfile, type MapId } from '@irondune/shared';

/** Visual identity per battlefield. Used by lobby previews now and the in-game scenery later. */
export const MAP_THEME: Record<MapId, { sky: string; far: string; ground: string }> = {
  desert: {
    sky: '#e3a45a', far: '#c98547', ground: '#8a5233',
  },
  snowfield: {
    sky: '#9db3c0', far: '#c4d2da', ground: '#e9eff1',
  },
  canyon: {
    sky: '#cc7440', far: '#9a4a2c', ground: '#5e2f24',
  },
};

export function MapPreview({ mapId }: { mapId: MapId }) {
  const th = MAP_THEME[mapId];
  const profile = terrainProfile(mapId);
  const pts: string[] = [];
  for (let i = 0; i <= 40; i += 1) pts.push(`${(i / 40) * 120},${(10 + ((profile((i / 40) * WORLD.width) - 380) / 380) * 44).toFixed(1)}`);
  return (
    <svg viewBox="0 0 120 64" aria-hidden="true" preserveAspectRatio="none">
      <rect width="120" height="64" fill={th.sky} />
      <polygon points={`0,64 ${pts.join(' ')} 120,64`} fill={th.far} transform="translate(0,-6)" />
      <polygon points={`0,64 ${pts.join(' ')} 120,64`} fill={th.ground} />
    </svg>
  );
}
