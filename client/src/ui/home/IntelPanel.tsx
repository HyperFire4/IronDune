import { MAPS, MAP_IDS, TANK_CLASSES, TANK_CLASS_IDS } from '@irondune/shared';
import { MapPreview } from '../MapPreview';
import { TankBadge } from '../TankBadge';
import type { Panel } from '../panels';

/**
 * Bottom-right of the home screen: the eight tank classes and every battlefield at a glance.
 * Each one opens the Armory on that item.
 */
export function IntelPanel({ onOpen }: { onOpen: (p: Panel) => void }) {
  return (
    <aside className="intel" aria-label="Armory">
      <div className="intel__row">
        <button type="button" className="intel__head" onClick={() => onOpen({ kind: 'armory', tab: 'classes' })}>
          <b>{TANK_CLASS_IDS.length}</b><span>Tank classes</span>
        </button>
        <ul className="intel__classes">
          {TANK_CLASS_IDS.map((id) => (
            <li key={id}>
              <button type="button" className="intel__cls" onClick={() => onOpen({ kind: 'armory', tab: 'classes', item: id })} title={TANK_CLASSES[id].blurb}>
                <TankBadge cls={id} color="#7b8746" />
                <span>{TANK_CLASSES[id].name}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="intel__row">
        <button type="button" className="intel__head" onClick={() => onOpen({ kind: 'armory', tab: 'maps' })}>
          <b>{MAP_IDS.length}</b><span>Battlefields</span>
        </button>
        <div className="intel__maps">
          <ul className="intel__track">
            {[...MAP_IDS, ...MAP_IDS].map((id, i) => (
              <li key={`${id}${i}`} aria-hidden={i >= MAP_IDS.length || undefined}>
                <button type="button" className="intel__map" tabIndex={i >= MAP_IDS.length ? -1 : undefined} onClick={() => onOpen({ kind: 'armory', tab: 'maps', item: id })}>
                  <MapPreview mapId={id} />
                  <span>{MAPS[id].name}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </aside>
  );
}
