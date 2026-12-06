/**
 * Rank insignia drawn as simple shapes: chevrons for the enlisted ranks, bars and leaves for officers,
 * stars for a general. Level comes from state/rank.ts.
 */
export function RankInsignia({ level, className }: { level: number; className?: string }) {
  const cls = className ? `insignia ${className}` : 'insignia';
  const chevron = (y: number, k: number) => <path key={k} d={`M8 ${y + 10} L24 ${y} L40 ${y + 10} V${y + 16} L24 ${y + 6} L8 ${y + 16}z`} />;
  let art;
  if (level === 0) art = <rect x="10" y="20" width="28" height="8" rx="1.5" />;
  else if (level <= 4) {
    const n = Math.min(level, 3);
    art = <>{Array.from({ length: n }, (_, i) => chevron(10 + i * 10 - (n - 1) * 4, i))}{level === 4 && <path d="M10 38 Q24 46 38 38 V42 Q24 50 10 42z" />}</>;
  } else if (level <= 6) {
    const n = level === 5 ? 1 : 2;
    art = <>{Array.from({ length: n }, (_, i) => <rect key={i} x={n === 1 ? 19 : 12 + i * 16} y="8" width="9" height="32" rx="1.5" />)}</>;
  } else if (level <= 8) {
    art = <path d="M24 6 C30 14 36 16 36 26 C36 34 30 38 25 40 V44 H23 V40 C18 38 12 34 12 26 C12 16 18 14 24 6z" />;
  } else {
    const star = (cx: number, cy: number, r: number, k: number) => {
      const pts = Array.from({ length: 10 }, (_, i) => {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 ? r * 0.45 : r;
        return `${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`;
      });
      return <polygon key={k} points={pts.join(' ')} />;
    };
    art = <>{star(12, 26, 9, 0)}{star(24, 20, 10, 1)}{star(36, 26, 9, 2)}</>;
  }
  return (
    <svg className={cls} viewBox="0 0 48 48" aria-hidden="true" data-officer={level >= 5}>
      {art}
    </svg>
  );
}
