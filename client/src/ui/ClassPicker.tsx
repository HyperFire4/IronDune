import { ABILITIES, AMMO, TANK_CLASSES, TANK_CLASS_IDS, type AbilityId, type AmmoId, type TankClassId } from '@irondune/shared';
import { TankBadge } from './TankBadge';

function Bars({ label, n }: { label: string; n: number }) {
  return (
    <span className="cls__stat">
      <span>{label}</span>
      <span className="cls__pips" aria-label={`${label} ${n} of 5`}>{[1, 2, 3, 4, 5].map((i) => <i key={i} data-on={i <= n} />)}</span>
    </span>
  );
}

/** Armour, speed, range and punch as five-pip bars. */
export function StatBars({ cls }: { cls: TankClassId }) {
  const s = TANK_CLASSES[cls].stats;
  return (
    <span className="cls__stats">
      <Bars label="Armour" n={s.armour} />
      <Bars label="Speed" n={s.speed} />
      <Bars label="Range" n={s.range} />
      <Bars label="Punch" n={s.punch} />
    </span>
  );
}

/** Abilities of a class, as a short line: "Shield ×2". */
export function abilityLine(cls: TankClassId): string {
  return (Object.entries(TANK_CLASSES[cls].abilities) as [AbilityId, number][])
    .map(([a, n]) => `${ABILITIES[a].name} ×${n}`)
    .concat(Object.entries(TANK_CLASSES[cls].stock ?? {}).map(([a, n]) => `${AMMO[a as AmmoId].name} ×${n}`))
    .concat(TANK_CLASSES[cls].hitAndRun ? ['Hit and run'] : [])
    .join(' · ');
}

/** The eight tank classes as cards. Used in the room to pick your tank before the match. */
export function ClassPicker({ value, onChange, disabled }: { value: TankClassId; onChange: (c: TankClassId) => void; disabled?: boolean }) {
  return (
    <div className="cls" role="radiogroup" aria-label="Tank class">
      {TANK_CLASS_IDS.map((id) => {
        const c = TANK_CLASSES[id];
        return (
          <button key={id} type="button" role="radio" aria-checked={value === id} className="cls__card" disabled={disabled} onClick={() => onChange(id)} title={c.blurb}>
            <span className="cls__stage"><TankBadge cls={id} color={value === id ? '#e8a02b' : '#7b8746'} /></span>
            <span className="cls__name">{c.name}<small>{c.role}</small></span>
            <StatBars cls={id} />
            <span className="cls__ability">{abilityLine(id)}</span>
          </button>
        );
      })}
    </div>
  );
}
