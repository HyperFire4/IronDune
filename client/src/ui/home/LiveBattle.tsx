import { useEffect, useRef } from 'react';

/** Mounts the live 3D bot battle; tells the parent when it is on screen, or if it had to give up. */
export function LiveBattle({ onReady, onFail, onBattle }: { onReady: () => void; onFail: () => void; onBattle: (s: string) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const cbs = useRef({ onReady, onFail, onBattle });
  cbs.current = { onReady, onFail, onBattle };
  useEffect(() => {
    let cancelled = false;
    let destroy: (() => void) | undefined;
    // Let the menu paint first; the 3D engine is a separate download.
    const start = setTimeout(() => {
      import('../../game/showcase')
        .then((m) => m.mountShowcase(host.current!, {
          onBattle: (b) => cbs.current.onBattle(`${b.map} · ${b.names.join(' vs ')}`),
          onTooSlow: () => cbs.current.onFail(),
        }))
        .then((h) => {
          if (cancelled) h.destroy();
          else {
            destroy = h.destroy;
            cbs.current.onReady();
          }
        })
        .catch(() => {
          if (!cancelled) cbs.current.onFail();
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(start);
      destroy?.();
    };
  }, []);
  return <div className="menu__live" ref={host} aria-hidden="true" />;
}
