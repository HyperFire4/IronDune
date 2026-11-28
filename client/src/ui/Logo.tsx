import { GAME_TAGLINE, GAME_TITLE } from '@irondune/shared';

/** Hand-built emblem: a broken targeting ring around a tank firing uphill. */
export function Emblem({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" role="img" aria-label="Irondune emblem">
      <circle cx="32" cy="32" r="28" fill="#171c1f" />
      <circle cx="32" cy="32" r="26" fill="none" stroke="#e8792b" strokeWidth="4" strokeDasharray="30 8" strokeLinecap="butt" />
      <rect x="14" y="40" width="36" height="8" rx="4" fill="#efe3c6" />
      <path d="M17 40l4-9h22l4 9z" fill="#efe3c6" />
      <path d="M26 31q6-10 12 0z" fill="#efe3c6" />
      <rect x="36" y="22" width="19" height="3.6" fill="#efe3c6" transform="rotate(-20 36 24)" />
      <circle cx="19" cy="44" r="1.6" fill="#171c1f" />
      <circle cx="27" cy="44" r="1.6" fill="#171c1f" />
      <circle cx="35" cy="44" r="1.6" fill="#171c1f" />
      <circle cx="43" cy="44" r="1.6" fill="#171c1f" />
    </svg>
  );
}

export function Logo() {
  return (
    <div className="logo">
      <Emblem />
      <div>
        <h1 className="logo__word">{GAME_TITLE.toUpperCase()}</h1>
        <p className="logo__tag">{GAME_TAGLINE}</p>
      </div>
    </div>
  );
}
