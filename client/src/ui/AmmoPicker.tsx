import { useEffect, useState, type CSSProperties } from 'react';
import { AMMO, AMMO_STOCK, PLAYER_AMMO, ammoLockTurns, type AmmoId, type TankState } from '@irondune/shared';
import { aimControl, useSelectedAmmo } from '../network/aimControl';
import { AmmoIcon } from './ammoIcons';

const count = (t: TankState | undefined, id: AmmoId) => (id === 'standard' ? Infinity : t?.stock?.[id] ?? 0);
const label = (n: number) => (n === Infinity ? '∞' : String(n));
/** Everyone's shells always show (greyed out when used up). Class-only shells show only for that class. */
const shown = (t: TankState | undefined, id: AmmoId) => id === 'standard' || id in AMMO_STOCK || t?.stock?.[id] !== undefined;

/**
 * The ammo button next to Fire, and the tray it opens. Desktop players can also press the number keys.
 * Your pick stays selected between turns until it runs out, then it goes back to the standard shell.
 */
export function AmmoPicker({ me, enabled }: { me: TankState | undefined; enabled: boolean }) {
  const selected = useSelectedAmmo();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!enabled) setOpen(false);
  }, [enabled]);
  const spec = AMMO[selected];

  return (
    <div className="ammo">
      {open && (
        <>
          <button type="button" className="ammo__scrim" aria-label="Close ammo" onClick={() => setOpen(false)} />
          <div
            className="ammo__tray plate"
            role="listbox"
            aria-label="Choose ammo"
            style={{ '--cols': PLAYER_AMMO.filter((id) => shown(me, id)).length } as CSSProperties}
          >
            {PLAYER_AMMO.filter((id) => shown(me, id)).map((id) => {
              const i = PLAYER_AMMO.indexOf(id);
              const n = count(me, id);
              // v1.8: the Nuke stays locked for your first two turns.
              const lock = n > 0 ? ammoLockTurns(me, id) : 0;
              const hint = lock === 1 ? 'Ready next turn' : `Ready in ${lock} turns`;
              return (
                <button
                  key={id}
                  type="button"
                  role="option"
                  aria-selected={id === selected}
                  className="ammo__chip"
                  data-locked={lock > 0 || undefined}
                  disabled={n <= 0 || lock > 0}
                  title={`${AMMO[id].name}: ${lock > 0 ? `${hint}. ` : ''}${AMMO[id].blurb} (key ${i + 1})`}
                  onClick={() => {
                    aimControl.selectAmmo(id);
                    setOpen(false);
                  }}
                >
                  <AmmoIcon id={id} />
                  <span className="ammo__name">{AMMO[id].name.replace(' shell', '')}</span>
                  <span className="ammo__count">{label(n)}</span>
                  {lock > 0 && (
                    <span className="ammo__lock" aria-label={hint}>
                      {lock === 1 ? 'next turn' : `in ${lock} turns`}
                    </span>
                  )}
                </button>
              );
            })}
            <p className="ammo__blurb">{spec.blurb}</p>
          </div>
        </>
      )}
      <button
        type="button"
        className="ammo__btn"
        data-special={selected !== 'standard'}
        disabled={!enabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Ammo: ${spec.name}. Change ammo`}
        onClick={(e) => {
          e.currentTarget.blur();
          setOpen((o) => !o);
        }}
      >
        <AmmoIcon id={selected} />
        <span className="ammo__name">{spec.name.replace(' shell', '')}</span>
        <span className="ammo__count">{label(count(me, selected))}</span>
      </button>
    </div>
  );
}
