import type { AmmoId } from '@irondune/shared';

/**
 * Small line icons for the ammo picker, drawn on a 24 x 24 grid in the current text colour.
 * Kept in one place so a later art pass can swap them all at once.
 */
const PATHS: Partial<Record<AmmoId, string>> = {
  standard: 'M5 15c0-4 4-8 9-9l4 1-1 4c-1 5-5 9-9 9H5z M8 16l-3 3',
  trident: 'M12 21V9 M12 9l-2-5h4z M6 19l3-9 M18 19l-3-9 M9 10l-2-4 3 1z M15 10l2-4-3 1z',
  cluster: 'M12 3a4 4 0 1 1 0 8a4 4 0 1 1 0-8z M5 16h.01 M9 19h.01 M12 15h.01 M15 19h.01 M19 16h.01',
  bouncer: 'M3 19c2-8 4-8 6 0c1.5-5 3-5 4.5 0c1-3 2-3 3 0 M19 9a2.5 2.5 0 1 1 0.01 0z',
  firestorm: 'M12 21c-4 0-6-3-6-6 0-4 4-6 4-10 2 2 3 4 3 6 1-1 2-2 2-4 2 2 3 5 3 8 0 3-2 6-6 6z',
  airstrike: 'M3 8l9-3 9 3 M12 5v6 M8 13v3 M12 14v4 M16 13v3 M12 22a2 2 0 1 0 0.01 0z',
  barrage: 'M4 20l3-9 M9 20l2-11 M14 20l1-12 M19 20l-1-9 M6 9h.01 M11 7h.01 M15 6h.01 M18 9h.01',
  buster: 'M12 2l3 6v8l-3 3-3-3V8z M9 16l-3 4h12l-3-4 M12 8v6',
  nuke: 'M12 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M12 10L9 4a9 9 0 0 1 6 0z M13.7 13l6 3a9 9 0 0 1-3 5z M10.3 13l-6 3a9 9 0 0 0 3 5z',
};

export function AmmoIcon({ id }: { id: AmmoId }) {
  return (
    <svg viewBox="0 0 24 24" className="ammo-icon" aria-hidden="true">
      <path d={PATHS[id] ?? PATHS.standard!} />
    </svg>
  );
}
