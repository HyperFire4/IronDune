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

/** Ability chips for the showcase: "Shield ×1", "Hit and run". */
function AbilityChips({ cls }: { cls: TankClassId }) {
  const line = abilityLine(cls);
  if (!line) return null;
  return <span className="hangar__chips">{line.split(' · ').map((a) => <i key={a}>{a}</i>)}</span>;
}

/**
 * Pick your tank in the room (v1.7): a hangar showcase of the selected class with its stats,
 * above a strip of the eight classes to choose from.
 */
export function ClassPicker({ value, onChange, disabled }: { value: TankClassId; onChange: (c: TankClassId) => void; disabled?: boolean }) {
  const c = TANK_CLASSES[value];
  return (
    <div className="hangar">
      <div className="hangar__show">
        <div className="hangar__bay" aria-hidden="true">
          <TankBadge key={value} cls={value} color="#7f8c4c" />
        </div>
        <div className="hangar__info">
          <p className="hangar__role">{c.role}</p>
          <h3 className="hangar__name">{c.name}</h3>
          <p className="hangar__hp"><b>{c.hp}</b> health</p>
          <StatBars cls={value} />
          <AbilityChips cls={value} />
        </div>
      </div>
      <div className="cls" role="radiogroup" aria-label="Tank class">
        {TANK_CLASS_IDS.map((id) => (
          <button key={id} type="button" role="radio" aria-checked={value === id} className="cls__card" disabled={disabled} onClick={() => onChange(id)} title={TANK_CLASSES[id].blurb}>
            <span className="cls__stage"><TankBadge cls={id} color={value === id ? '#e8a02b' : '#66704a'} /></span>
            <span className="cls__name">{TANK_CLASSES[id].name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
