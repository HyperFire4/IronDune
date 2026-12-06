import { useState } from 'react';
import {
  ABILITIES, AMMO, MAPS, MAP_IDS, TANK_CLASSES, TANK_CLASS_IDS,
  type AbilityId, type AmmoId, type MapId, type TankClassId,
} from '@irondune/shared';
import { Button } from './Button';
import { StatBars } from './ClassPicker';
import { Dialog } from './Dialog';
import { MapPreview } from './MapPreview';
import { NEW_MAPS } from './RulesPanel';
import { TankBadge } from './TankBadge';
import type { ArmoryTab } from './panels';

/** One class in full: big side view, numbers, every ability and what it does. */
function ClassDetail({ id }: { id: TankClassId }) {
  const c = TANK_CLASSES[id];
  const abilities = Object.entries(c.abilities) as [AbilityId, number][];
  const stock = Object.entries(c.stock ?? {}) as [AmmoId, number][];
  return (
    <article className="armory__detail">
      <div className="armory__stage"><TankBadge cls={id} color="#7b8746" /></div>
      <header className="armory__name">
        <h3>{c.name}</h3>
        <span className="chip chip--cls">{c.role}</span>
        <span className="armory__hp"><b>{c.hp}</b> HP</span>
      </header>
      <p className="armory__blurb">{c.blurb}</p>
      <StatBars cls={id} />
      <ul className="armory__kit">
        {abilities.map(([a, n]) => (
          <li key={a}><b>{ABILITIES[a].name} ×{n}</b><span>{ABILITIES[a].blurb}</span></li>
        ))}
        {stock.map(([a, n]) => (
          <li key={a}><b>{AMMO[a].name} ×{n}</b><span>{AMMO[a].blurb}</span></li>
        ))}
        {c.hitAndRun && <li><b>Hit and run</b><span>After your shot lands, a few seconds to drive away with the fuel you have left.</span></li>}
        {c.ignites && <li><b>Fire shells</b><span>Where its shells land, the ground keeps burning for a few turns.</span></li>}
        {c.drills && <li><b>Drill shells</b><span>Its shells burrow under cover and blow up beneath the target.</span></li>}
      </ul>
    </article>
  );
}

function ClassesTab({ initial }: { initial?: string }) {
  const [sel, setSel] = useState<TankClassId>(TANK_CLASS_IDS.includes(initial as TankClassId) ? (initial as TankClassId) : TANK_CLASS_IDS[0]!);
  return (
    <div className="armory__classes">
      <div className="armory__list" role="tablist" aria-label="Tank classes">
        {TANK_CLASS_IDS.map((id) => (
          <button key={id} type="button" role="tab" aria-selected={sel === id} className="armory__pick" onClick={() => setSel(id)}>
            <TankBadge cls={id} color={sel === id ? '#e8a02b' : '#6f7a45'} />
            <span>{TANK_CLASSES[id].name}</span>
          </button>
        ))}
      </div>
      <ClassDetail id={sel} />
    </div>
  );
}

function MapsTab({ initial }: { initial?: string }) {
  const [sel, setSel] = useState<MapId | null>(MAP_IDS.includes(initial as MapId) ? (initial as MapId) : null);
  return (
    <div className="armory__maps">
      {MAP_IDS.map((id) => (
        <button key={id} type="button" className="armory__map" aria-pressed={sel === id} onClick={() => setSel(sel === id ? null : id)}>
          <MapPreview mapId={id} />
          {MAPS[id].fun && <em className="map__badge">Fun</em>}
          {NEW_MAPS.includes(id) && <em className="map__badge map__badge--new">New</em>}
          <span className="armory__mapname">{MAPS[id].name}</span>
          <span className="armory__mapblurb">{MAPS[id].blurb}</span>
          {sel === id && MAPS[id].tip && <span className="armory__maptip">{MAPS[id].tip}</span>}
        </button>
      ))}
    </div>
  );
}

/** The Armory: every tank class and every battlefield, opened from the home screen. */
export function ArmoryDialog({ tab = 'classes', item, onClose }: { tab?: ArmoryTab; item?: string; onClose: () => void }) {
  const [cur, setCur] = useState<ArmoryTab>(tab);
  return (
    <Dialog title="Armory" tag={cur === 'classes' ? `${TANK_CLASS_IDS.length} tank classes` : `${MAP_IDS.length} battlefields`} onClose={onClose} className="dialog--wide armory">
      <div className="tabs" role="tablist" aria-label="Armory">
        <button type="button" role="tab" aria-selected={cur === 'classes'} onClick={() => setCur('classes')}>Tank classes</button>
        <button type="button" role="tab" aria-selected={cur === 'maps'} onClick={() => setCur('maps')}>Battlefields</button>
      </div>
      {cur === 'classes' ? <ClassesTab initial={tab === 'classes' ? item : undefined} /> : <MapsTab initial={tab === 'maps' ? item : undefined} />}
      <p className="hint armory__foot">
        {cur === 'classes' ? 'Pick your class in the room before the match. The host can turn classes off for a classic match.' : 'The host picks the battlefield in the room, or Random for a new one every match.'}
      </p>
      <div className="dialog__actions"><Button variant="primary" onClick={onClose}>Close</Button></div>
    </Dialog>
  );
}
