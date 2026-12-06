import { useId } from 'react';
import { GAME_TAGLINE, GAME_TITLE } from '@irondune/shared';
import { emblemMarkup } from './emblemArt';

/** The Irondune badge. `simple` drops the small details for tiny sizes. */
export function Emblem({ className, simple }: { className?: string; simple?: boolean }) {
  const id = `em${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg
      className={className ? `emblem ${className}` : 'emblem'}
      viewBox="0 0 128 128" role="img" aria-label="Irondune emblem"
      dangerouslySetInnerHTML={{ __html: emblemMarkup(id, simple) }}
    />
  );
}

/** Badge, stencilled steel wordmark and a hazard-tape tagline. `compact` is the small one for headers. */
export function Logo({ compact }: { compact?: boolean }) {
  const word = GAME_TITLE.toUpperCase();
  return (
    <div className={compact ? 'logo logo--compact' : 'logo'}>
      <Emblem simple={compact} />
      <div className="logo__type">
        <h1 className="logo__word" data-text={word}>{word}</h1>
        {!compact && <p className="logo__tag"><span>{GAME_TAGLINE}</span></p>}
      </div>
    </div>
  );
}
