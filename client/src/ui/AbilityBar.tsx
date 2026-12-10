import { ABILITIES, type AbilityId, type TankState } from '@irondune/shared';
import { matchStore } from '../network/matchStore';

/** Simple line icons for each ability. */
function AbilityIcon({ id }: { id: AbilityId }) {
  const paths: Record<AbilityId, string> = {
    shield: 'M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z',
    dash: 'M3 12h9M5 8h7M5 16h7M14 6l7 6-7 6z',
    double: 'M4 15l5-5M10 15l5-5M15 8h4v4M9 8h4v4',
    laser: 'M12 2v4M12 18v4M2 12h4M18 12h4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    missile: 'M4 20l4-4M14 4l6 0 0 6-9 9-6-6zM15 9h0',
    repair: 'M14 6a4 4 0 0 0 5 5l-9 9a2 2 0 0 1-3-3l9-9a4 4 0 0 0-2-2zM8 4l2 2',
    wall: 'M3 20h18M4 20v-5h6v5M10 20v-9h6v9M16 20v-6h4v6',
    mine: 'M4 17h16M6 17a6 4 0 0 1 12 0M12 10V7M9 8l-1-2M15 8l1-2',
    inferno: 'M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 2 3 2 4 1-2 2-5 2-8zM12 21a2.5 2.5 0 0 1-2.5-2.5c0-2 2.5-3 2.5-5 0 2 2.5 3 2.5 5A2.5 2.5 0 0 1 12 21z',
    quake: 'M2 12h4l2-5 3 10 3-12 3 9 2-2h3M4 20h16',
    magnet: 'M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4zM6 8h4M14 8h4',
  };
  return (
    <svg viewBox="0 0 24 24" className="ab__icon" aria-hidden="true"><path d={paths[id]} /></svg>
  );
}

/**
 * Buttons for the local tank's class abilities, with uses left. Armed abilities (double shot,
 * laser, missile) light up until the shot is fired. Keys F and G use the first and second.
 */
export function AbilityBar({ me, enabled }: { me: TankState; enabled: boolean }) {
  const list = Object.entries(me.abilities ?? {}) as [AbilityId, number][];
  if (list.length === 0) return null;
  return (
    <div className="ab" role="group" aria-label="Abilities">
      {list.map(([id, left], i) => {
        const spec = ABILITIES[id];
        const armed = me.armed === id;
        const active = armed || (id === 'shield' && me.shield);
        const blocked = !enabled || left <= 0 || me.bonus || (spec.arms && (!!me.armed || me.retreat)) || (id === 'shield' && me.shield) || (id === 'repair' && me.hp >= me.maxHp);
        return (
          <button
            key={id}
            type="button"
            className="ab__btn"
            data-active={active}
            disabled={blocked && !active}
            aria-pressed={active}
            title={`${spec.name}: ${spec.blurb} (key ${i === 0 ? 'F' : 'G'})`}
            onClick={(e) => {
              e.currentTarget.blur();
              if (!blocked) matchStore.send({ type: 'ability', ability: id });
            }}
          >
            <AbilityIcon id={id} />
            <span className="ab__name">{active ? (armed ? 'Armed' : 'Active') : spec.name}</span>
            <span className="ab__count">{left}</span>
          </button>
        );
      })}
    </div>
  );
}
