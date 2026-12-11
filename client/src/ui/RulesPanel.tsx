import {
  AMMO_PRESETS, DROP_RATES, DROP_RATE_IDS, LIMITS, MAPS, MAP_IDS, TEAM_IDS, TEAM_LABEL,
  type ClientMessage, type RoomSettings, type SettingsPatch,
} from '@irondune/shared';
import { Segmented, Stepper, Toggle } from './controls';
import { MapPreview, RandomPreview } from './MapPreview';
import { SectionHead } from './SectionHead';

/** Maps added in the latest update get a "New" badge. */
export const NEW_MAPS: readonly string[] = ['candy', 'colosseum', 'lavalake'];

interface Props {
  settings: RoomSettings;
  editable: boolean;
  send: (msg: ClientMessage) => void;
}

export function RulesPanel({ settings: s, editable, send }: Props) {
  const set = (settings: SettingsPatch) => send({ type: 'updateSettings', settings });
  const off = !editable;
  const random = s.randomMap === true;
  return (
    <section className="plate rules" aria-label="Match rules">
      <SectionHead n="03" title="Match rules">{off && <p className="hint">Only the host can change these.</p>}</SectionHead>

      <div className="rule">
        <span className="rule__label">Game mode</span>
        <Segmented label="Game mode" value={s.mode} disabled={off} onChange={(mode) => set({ mode })}
          options={[{ value: 'ffa', label: 'Free-for-all' }, { value: 'team', label: 'Team vs team' }]} />
      </div>

      <div className="rule">
        <span className="rule__label">Battlefield</span>
        <div className="maps" role="radiogroup" aria-label="Battlefield">
          <button type="button" role="radio" className="map map--random" aria-checked={random} disabled={off} onClick={() => set({ randomMap: true })} title="A different battlefield every match">
            <RandomPreview />
            <span>Random</span>
          </button>
          {MAP_IDS.map((id) => (
            <button key={id} type="button" role="radio" className="map" aria-checked={!random && s.mapId === id} disabled={off} onClick={() => set({ mapId: id, randomMap: false })} title={MAPS[id].blurb}>
              <MapPreview mapId={id} />
              {MAPS[id].fun && <em className="map__badge">Fun</em>}
              {NEW_MAPS.includes(id) && <em className="map__badge map__badge--new">New</em>}
              <span>{MAPS[id].name}</span>
            </button>
          ))}
        </div>
        <p className="hint" style={{ marginTop: 6 }}>{random ? 'Random: a different battlefield is picked for every match, and every rematch.' : MAPS[s.mapId].blurb}</p>
      </div>

      {s.mode === 'ffa' ? (
        <div className="rule">
          <span className="rule__label">Players</span>
          <Stepper label="players" value={s.maxPlayers} min={LIMITS.minPlayers} max={LIMITS.maxPlayers} disabled={off} onChange={(maxPlayers) => set({ maxPlayers })} />
        </div>
      ) : (
        <div className="rule">
          <span className="rule__label">Players per team</span>
          <div className="stepper-pair">
            {TEAM_IDS.map((t) => (
              <div key={t} data-team={t}>
                <span>{TEAM_LABEL[t]}</span>
                <Stepper label={`${TEAM_LABEL[t]} players`} value={s.teamSizes[t]} min={LIMITS.minTeamSize} max={LIMITS.maxTeamSize} disabled={off}
                  onChange={(n) => set({ teamSizes: { [t]: n } })} />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rule">
        <span className="rule__label">Starting ammunition</span>
        <Segmented label="Starting ammunition" value={s.ammoPreset} disabled={off} onChange={(ammoPreset) => set({ ammoPreset })}
          options={(Object.keys(AMMO_PRESETS) as (keyof typeof AMMO_PRESETS)[]).map((k) => ({ value: k, label: AMMO_PRESETS[k].name }))} />
        <p className="hint" style={{ marginTop: 6 }}>{AMMO_PRESETS[s.ammoPreset].blurb}</p>
      </div>

      <div className="rule">
        <span className="rule__label">Supply drops</span>
        <Segmented label="Supply drops" value={s.drops ?? 'off'} disabled={off} onChange={(drops) => set({ drops })}
          options={DROP_RATE_IDS.map((id) => ({ value: id, label: DROP_RATES[id].name }))} />
        <p className="hint" style={{ marginTop: 6 }}>
          {(s.drops ?? 'off') === 'off'
            ? 'Off: no crates.'
            : `A crate parachutes in every ${DROP_RATES[s.drops!].rounds === 1 ? 'round' : `${DROP_RATES[s.drops!].rounds} rounds`}. Drive into it or shoot it: repair, shield, fuel, a Nuke or 2 Airstrikes, double damage... or a booby trap.`}
        </p>
      </div>

      <div className="rule">
        <span className="rule__label">Turn timer</span>
        <Segmented label="Turn timer" value={s.turnSeconds} disabled={off} onChange={(turnSeconds) => set({ turnSeconds })}
          options={LIMITS.turnSecondsOptions.map((n) => ({ value: n, label: n === 0 ? 'No limit' : `${n}s` }))} />
      </div>

      <div className="rule">
        <span className="rule__label">Match time limit</span>
        <Segmented label="Match time limit" value={s.timeLimit ?? 0} disabled={off} onChange={(timeLimit) => set({ timeLimit })}
          options={LIMITS.timeLimitOptions.map((n) => ({ value: n, label: n === 0 ? 'Off' : `${n} min` }))} />
        {(s.timeLimit ?? 0) > 0 && (
          <p className="hint" style={{ marginTop: 6 }}>When time runs out, every tank loses health at the same speed. Last one standing wins.</p>
        )}
      </div>

      <div className="rule">
        <span className="rule__label">Bot skill</span>
        <Segmented label="Bot skill" value={s.botSkill ?? 'normal'} disabled={off} onChange={(botSkill) => set({ botSkill })}
          options={[{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }, { value: 'hard', label: 'Hard' }]} />
      </div>

      <Toggle label="Wind" checked={s.wind} disabled={off} onChange={(wind) => set({ wind })} />
      <Toggle label="Tank classes" checked={s.classes !== false} disabled={off} onChange={(classes) => set({ classes })} />
      <p className="hint" style={{ marginTop: -6 }}>
        {s.classes !== false ? 'Each player picks Heavy, Gravity, Artillery, Sniper, Rocket, Engineer, Flamer or Driller above.' : 'Off: a regular match, everyone in the classic tank.'}
      </p>
    </section>
  );
}
