import { useEffect, useRef, useState } from 'react';
import { DROP_INFO, HAZARD_OWNER, PLAYER_COLORS } from '@irondune/shared';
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
  const seenPickup = useRef<number | null>(null);

  useEffect(() => {
    if (!state) return;
    if (seen.current === null) {
      // First snapshot (maybe joining mid-match): do not replay old blasts.
      seen.current = state.blasts.reduce((m, b) => Math.max(m, b.id), 0);
      return;
    }
    const names = new Map(state.tanks.map((t) => [t.id, t]));
    const fresh: Entry[] = [];
    // v1.9: who got what out of a supply crate.
    if (seenPickup.current === null) seenPickup.current = (state.pickups ?? []).reduce((m, p) => Math.max(m, p.id), 0);
    for (const p of state.pickups ?? []) {
      if (p.id <= seenPickup.current) continue;
      seenPickup.current = p.id;
      const who = p.by ? names.get(p.by) : undefined;
      if (!who || p.kind === 'trap') continue; // a trap shows up as its blast
      const what = p.kind === 'shell' ? (p.ammo === 'nuke' ? 'a Nuke' : `${p.count ?? 2} Airstrikes`)
        : p.kind === 'repair' ? `a Repair kit (+${p.heal ?? 0})` : `a ${DROP_INFO[p.kind].name}`;
      fresh.push({ key: 50_000_000 + p.id, text: `${who.name} ${p.shot ? 'shot open' : 'grabbed'} ${what}`, color: DROP_INFO[p.kind].color, kill: false });
    }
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
        if (h.blocked) {
          fresh.push({ key: b.id * 100 + fresh.length, text: `${victim}'s shield blocked the hit`, color: '#8fdcff', kill: false });
          continue;
        }
        if (hazard) {
          const what = b.ammo === 'burn' ? 'The lava' : b.ammo === 'bolt' ? 'Lightning' : b.ammo === 'trap' ? 'A booby-trapped crate' : 'A lava bomb';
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
