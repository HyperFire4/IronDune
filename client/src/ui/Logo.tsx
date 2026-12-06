import { useId } from 'react';
import { GAME_TAGLINE, GAME_TITLE } from '@irondune/shared';

/**
 * The Irondune logo (v1.7, "Gunsight"): a steel stencil wordmark whose O is a gunsight reticle,
 * with orange range bars and the tagline. LogoMark is the reticle alone, as on the app icon.
 */

const SteelGradient = ({ id }: { id: string }) => (
  <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stopColor="#f6f8f8" />
    <stop offset="0.42" stopColor="#c6cfd3" />
    <stop offset="0.53" stopColor="#7c8990" />
    <stop offset="0.75" stopColor="#b5bfc4" />
    <stop offset="1" stopColor="#eef2f3" />
  </linearGradient>
);

/** Steel ring, dashed orange inner ring, four ticks and a glowing centre dot. */
function Reticle({ cx, cy, r, sw, steel }: { cx: number; cy: number; r: number; sw: number; steel: string }) {
  const t = r * 0.62;
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={`url(#${steel})`} strokeWidth={sw} />
      <circle cx={cx} cy={cy} r={r * 0.55} fill="none" stroke="#e8792b" strokeWidth={sw * 0.35} strokeDasharray={`${r * 0.3} ${r * 0.28}`} />
      <path
        d={`M${cx} ${cy - r - sw} v${t} M${cx} ${cy + r + sw} v${-t} M${cx - r - sw} ${cy} h${t} M${cx + r + sw} ${cy} h${-t}`}
        stroke="#dfe5e8" strokeWidth={sw * 0.5}
      />
      <circle cx={cx} cy={cy} r={r * 0.32} fill="#ff7a2a" opacity="0.18" />
      <circle cx={cx} cy={cy} r={r * 0.13} fill="#ff7a2a" />
    </g>
  );
}

const useSvgId = (prefix: string) => `${prefix}${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

/** The reticle on a dark rounded square: the app icon. */
export function LogoMark({ className }: { className?: string }) {
  const steel = useSvgId('lm');
  return (
    <svg className={className ? `logomark ${className}` : 'logomark'} viewBox="0 0 64 64" role="img" aria-label="Irondune">
      <defs><SteelGradient id={steel} /></defs>
      <rect width="64" height="64" rx="12" fill="#171c1f" />
      <Reticle cx={32} cy={32} r={19} sw={5} steel={steel} />
    </svg>
  );
}

/** Full logo with the tagline; `compact` is the wordmark alone, for headers. */
export function Logo({ compact }: { compact?: boolean }) {
  const steel = useSvgId('lg');
  const word = GAME_TITLE.toUpperCase();
  // The O sits between "IR" and "NDUNE"; the text is split so the reticle lines up in any browser.
  const text = { fontFamily: 'Black Ops One, Saira Stencil One, Impact, sans-serif', fontSize: 128, fill: `url(#${steel})`, stroke: '#0b0e0f', strokeWidth: 2, paintOrder: 'stroke' } as const;
  return (
    <h1 className={compact ? 'logo logo--compact' : 'logo'}>
      <svg className="logo__svg" viewBox={compact ? '60 34 660 118' : '60 34 660 180'} role="img" aria-label={`${GAME_TITLE}, ${GAME_TAGLINE}`}>
        <defs><SteelGradient id={steel} /></defs>
        <text x="184" y="140" textAnchor="end" letterSpacing="2" {...text}>{word.slice(0, 2)}</text>
        <Reticle cx={232} cy={110} r={33.6} sw={9} steel={steel} />
        <text x="281" y="140" textAnchor="start" letterSpacing="2" {...text}>{word.slice(3)}</text>
        {!compact && (
          <g>
            <rect x="120" y="190" width="120" height="4" fill="#e8792b" />
            <rect x="540" y="190" width="120" height="4" fill="#e8792b" />
            <text x="390" y="200" textAnchor="middle" fontFamily="Barlow Condensed, Arial Narrow, sans-serif" fontWeight="700" fontSize="26" letterSpacing="9" fill="#c9b98c">{GAME_TAGLINE.toUpperCase()}</text>
          </g>
        )}
      </svg>
    </h1>
  );
}
