import { AMMO, DROP_INFO, TANK_CLASSES, TANK_CLASS_IDS, type AmmoSpec, type DropKind } from '@irondune/shared';
import { AmmoIcon } from './ammoIcons';
import { getServerUrl } from '../network/config';
import { updateSettings, useSettings } from '../state/settings';
import { Button } from './Button';
import { Segmented, Toggle } from './controls';
import { Dialog } from './Dialog';
import { coachDone, setCoachDone } from './Coach';
import { useState, type ReactNode } from 'react';
import { abilityLine } from './ClassPicker';
import { LogoMark } from './Logo';
import { VERSION_LABEL } from './version';
import { TankBadge } from './TankBadge';

/** Low / High graphics. Used in the main Settings and in the match menu. */
export function GraphicsField() {
  const s = useSettings();
  return (
    <div className="field">
      <span>Graphics</span>
      <Segmented
        label="Graphics quality"
        value={s.graphics}
        options={[
          { value: 'auto', label: 'Auto' },
          { value: 'high', label: 'High' },
          { value: 'low', label: 'Low' },
        ]}
        onChange={(v) => updateSettings({ graphics: v })}
      />
      <span className="hint">High has real shadows, glow and more detail. Low runs smoother on older phones. Auto picks for you.</span>
    </div>
  );
}

function Slider({ label, value, onChange, disabled }: { label: string; value: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <label className="slider">
      <span>{label}</span>
      <input type="range" min={0} max={1} step={0.05} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} />
      <b>{Math.round(value * 100)}</b>
    </label>
  );
}

/** Master, music and effects volume, and mute. Used in the main Settings and in the match menu. */
export function SoundFields() {
  const s = useSettings();
  return (
    <div className="field field--sound">
      <span>Sound</span>
      <Toggle label="Mute all sound" checked={s.muted} onChange={(v) => updateSettings({ muted: v })} />
      <Slider label="Master" value={s.volume} disabled={s.muted} onChange={(v) => updateSettings({ volume: v })} />
      <Slider label="Music" value={s.musicVolume} disabled={s.muted} onChange={(v) => updateSettings({ musicVolume: v })} />
      <Slider label="Effects" value={s.sfxVolume} disabled={s.muted} onChange={(v) => updateSettings({ sfxVolume: v })} />
    </div>
  );
}

/** A titled group of settings, like a panel on a radio set. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="sgroup">
      <legend className="stamp">{title}</legend>
      {children}
    </fieldset>
  );
}

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  return (
    <Dialog title="Settings" tag="Field kit" onClose={onClose} className="dialog--settings">
      <div className="settings">
        <Group title="Sound"><SoundFields /></Group>
        <Group title="Display">
          <GraphicsField />
          <div className="field">
            <Toggle label="Reduce motion" checked={s.reduceMotion} onChange={(v) => updateSettings({ reduceMotion: v })} />
          </div>
          <div className="field">
            <Toggle label="Live battle on the home screen" checked={s.liveMenu} onChange={(v) => updateSettings({ liveMenu: v })} />
            <span className="hint">Turn off to save battery. It switches itself off if your device struggles.</span>
          </div>
        </Group>
        <Group title="Network">
          <label className="field">
            <span>Game server address</span>
            <input value={s.serverUrl} placeholder={getServerUrl()} spellCheck={false} autoCapitalize="off" onChange={(e) => updateSettings({ serverUrl: e.target.value })} />
            <span className="hint">Leave empty to use the default. Only needed if your server moved.</span>
          </label>
        </Group>
      </div>
      <div className="dialog__actions"><Button variant="primary" onClick={onClose}>Done</Button></div>
    </Dialog>
  );
}

export function CreditsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Credits" tag={VERSION_LABEL} onClose={onClose}>
      <div className="credits">
        <LogoMark className="credits__emblem" />
        <div>
          <p className="credits__line"><b>Irondune</b>, a turn-based tank artillery game.</p>
          <p className="plate__sub">Design, code, art, sound and music are original to this project. Typefaces are Black Ops One, Saira Stencil One and Barlow Condensed, all under the SIL Open Font License.</p>
        </div>
      </div>
      <div className="dialog__actions"><Button variant="primary" onClick={onClose}>Close</Button></div>
    </Dialog>
  );
}

const Key = ({ k }: { k: string }) => <kbd className="kbd">{k}</kbd>;

/** The field manual: how to aim, move and what each shell does. */
export function HowToDialog({ onClose }: { onClose: () => void }) {
  const shells = (Object.values(AMMO) as AmmoSpec[]).filter((a) => a.selectable);
  return (
    <Dialog title="How to play" tag="Field manual" onClose={onClose} className="dialog--wide">
      <div className="howto">
        <section className="howto__ch">
          <h3><span>01</span>Your turn</h3>
          <ul className="howto__steps">
            <li><b>Aim</b> Drag anywhere on the battlefield. Up and down sets the angle, side to side sets the power.</li>
            <li><b>Drive</b> The arrow pads, or <Key k="A" /> and <Key k="D" />. Driving uses fuel.</li>
            <li><b>Fire</b> The Fire button or <Key k="Space" />. One shot a turn.</li>
            <li><b>Wind</b> Top right. It pushes every shell, so read it before you shoot.</li>
            <li><b>Zoom</b> The + and − buttons, pinch with two fingers, or the mouse wheel.</li>
          </ul>
        </section>
        <section className="howto__ch">
          <h3><span>02</span>Shells</h3>
          <ul className="howto__ammo">
            {shells.map((a) => (
              <li key={a.id}><span className="howto__icon"><AmmoIcon id={a.id} /></span><span><b>{a.name}</b> {a.blurb}</span></li>
            ))}
          </ul>
        </section>
        <section className="howto__ch">
          <h3><span>03</span>Tank classes</h3>
          <ul className="howto__classes">
            {TANK_CLASS_IDS.map((id) => (
              <li key={id}><TankBadge cls={id} color="#7b8746" /><span><b>{TANK_CLASSES[id].name}</b> {abilityLine(id)}</span></li>
            ))}
          </ul>
          <p className="hint">See every class in full in the Armory on the home screen. The host can turn classes off.</p>
        </section>
        <section className="howto__ch">
          <h3><span>04</span>Supply drops</h3>
          <p className="hint">Every few rounds a crate parachutes in. Drive into it, or hit it with a shell from anywhere, to open it. What is inside is a surprise:</p>
          <ul className="howto__steps">
            {(Object.keys(DROP_INFO) as DropKind[]).map((k) => (
              <li key={k}><b style={{ color: DROP_INFO[k].color }}>{DROP_INFO[k].name}</b> {DROP_INFO[k].blurb}</li>
            ))}
          </ul>
          <p className="hint">The host sets how often crates come (Off, Rare, Normal, Often) in the room rules.</p>
        </section>
        <section className="howto__ch">
          <h3><span>05</span>Practice and online</h3>
          <ul className="howto__steps">
            <li><b>Bot</b> Play vs bot works with no internet at all. Set the bot's skill (Easy, Normal, Hard) in the room rules, add more bots, or play Team vs team.</li>
            <li><b>Rooms</b> Create a room and share the four letter code, or send the invite link. Friends can also watch live.</li>
            <li><b>Clock</b> The host can set a match time limit. When it runs out, every tank loses health together until one is left.</li>
            <li><b>Reconnect</b> If your connection drops, the game reconnects by itself and holds your seat for 90 seconds.</li>
          </ul>
        </section>
      </div>
      <div className="dialog__actions">
        <ReplayTutorial />
        <Button variant="primary" onClick={onClose}>Got it</Button>
      </div>
    </Dialog>
  );
}

/** Brings the first-match tips back for the next match against the bot. */
function ReplayTutorial() {
  const [armed, setArmed] = useState(() => !coachDone());
  return (
    <Button variant="ghost" disabled={armed} onClick={() => { setCoachDone(false); setArmed(true); }}>
      {armed ? 'Tutorial on for your next bot match' : 'Replay the tutorial'}
    </Button>
  );
}
