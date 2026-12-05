import { useEffect, useRef, useState } from 'react';
import { HAZARD_OWNER, PLAYER_COLORS } from '@irondune/shared';
import { useMatchState } from '../network/matchStore';

interface Entry {
  key: number;
  text: string;
  color: string;
  kill: boolean;
}

const SHOW_MS = 6500;
const MAX = 4;

/** A short log of the latest hits and kills, top left under the turn plate. */
export function KillFeed() {
  const state = useMatchState();
  const [entries, setEntries] = useState<Entry[]>([]);
  const seen = useRef<number | null>(null);

  useEffect(() => {
    if (!state) return;
    if (seen.current === null) {
      // First snapshot (maybe joining mid-match): do not replay old blasts.
      seen.current = state.blasts.reduce((m, b) => Math.max(m, b.id), 0);
      return;
    }
    const names = new Map(state.tanks.map((t) => [t.id, t]));
    const fresh: Entry[] = [];
    for (const b of state.blasts) {
      if (b.id <= seen.current) continue;
      seen.current = Math.max(seen.current, b.id);
      const shooter = names.get(b.owner);
      const hazard = b.owner === HAZARD_OWNER;
      const color = hazard ? '#ff7a2a' : PLAYER_COLORS[(shooter?.colorIndex ?? 0) % PLAYER_COLORS.length]!;
      for (const h of b.hits) {
        // Overtime drains everyone every second: only the knock-outs are worth a line.
        if (b.ammo === 'overtime') {
          if (h.killed) fresh.push({ key: b.id * 100 + fresh.length, text: `${names.get(h.id)?.name ?? 'Someone'} ran out of time`, color: '#b06bff', kill: true });
          continue;
        }
        const victim = names.get(h.id)?.name ?? 'someone';
        const who = shooter?.name ?? 'Someone';
        const self = h.id === b.owner;
        let text: string;
        if (hazard) {
          const what = b.ammo === 'burn' ? 'The lava' : b.ammo === 'bolt' ? 'Lightning' : 'A lava bomb';
          text = h.killed ? (b.ammo === 'burn' ? `${victim} melted in the lava` : `${what} destroyed ${victim}`) : `${what} hit ${victim} for ${h.damage}`;
        } else if (b.ammo === 'fire' && !h.fell) {
          text = h.killed ? `${victim} burned up in ${who}'s fire` : `${victim} burned in ${who}'s fire for ${h.damage}`;
        } else if (h.fell) {
          text = self ? `${who} fell off the map` : `${who} sent ${victim} over the edge`;
        } else {
          text = h.killed
            ? self ? `${who} destroyed themselves` : `${who} destroyed ${victim}`
            : self ? `${who} hit themselves for ${h.damage}` : `${who} hit ${victim} for ${h.damage}`;
        }
        fresh.push({ key: b.id * 100 + fresh.length, text, color, kill: h.killed });
      }
    }
    if (fresh.length === 0) return;
    setEntries((old) => [...old, ...fresh].slice(-MAX));
    for (const e of fresh) setTimeout(() => setEntries((old) => old.filter((x) => x.key !== e.key)), SHOW_MS);
  }, [state]);

  if (entries.length === 0) return null;
  return (
    <ul className="feed" aria-live="polite" aria-label="Recent hits">
      {entries.map((e) => (
        <li key={e.key} className={e.kill ? 'feed__item feed__item--kill' : 'feed__item'} style={{ ['--tone' as string]: e.color }}>
          {e.text}
        </li>
      ))}
    </ul>
  );
}
