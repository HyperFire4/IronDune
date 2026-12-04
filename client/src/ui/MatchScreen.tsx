import { useEffect, useRef, useState } from 'react';
import { useMatchInit } from '../network/matchStore';
import { fullscreenSupported } from '../platform/fullscreen';
import { useSettings } from '../state/settings';
import { Hud } from './Hud';

/** Hosts the 3D battlefield and lays the React HUD over it. */
export function MatchScreen() {
  const init = useMatchInit();
  const host = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const ready0 = Boolean(init);
  const matchId = init?.matchId;
  const { graphics } = useSettings();
  const [rebuild, setRebuild] = useState(0);

  useEffect(() => {
    if (!ready0 || !host.current) return;
    setReady(false); // a rematch rebuilds the battlefield from scratch
    let cancelled = false;
    let destroy: (() => void) | undefined;
    import('../game/mountBattle')
      .then((m) => m.mountBattle(host.current!, () => setRebuild((n) => n + 1)))
      .then((h) => {
        if (cancelled) h.destroy();
        else {
          destroy = h.destroy;
          setReady(true);
        }
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not start the battlefield.'));
    // WebGL missing or blocked shows up as an error above; the message says what to try.
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [ready0, matchId, graphics, rebuild]); // changing the graphics setting rebuilds the battlefield

  return (
    <main className="battle" data-map={init?.mapId ?? 'desert'}>
      <div className="battle__sky" aria-hidden="true" />
      <div className="battle__canvas" ref={host} />
      {!ready && !error && <p className="battle__loading">Loading the battlefield</p>}
      {error && <p className="battle__loading">Could not start the battlefield: {error}</p>}
      <div className="battle__vignette" aria-hidden="true" />
      {ready && <Hud />}
      <div className="rotate" role="alert">
        <div>
          <svg viewBox="0 0 64 64" className="rotate__icon" aria-hidden="true"><rect x="20" y="6" width="24" height="44" rx="4" /><path d="M32 44h0" /><path d="M10 40c0 10 8 16 18 16M24 54l4 2-2 4" /></svg>
          <p className="rotate__title">Turn your phone sideways</p>
          <p className="rotate__sub">Irondune is played in landscape.</p>
          {!fullscreenSupported() && <p className="rotate__sub">On iPhone, for a fullscreen game: Share, then Add to Home Screen.</p>}
        </div>
      </div>
    </main>
  );
}
