import { AMMO, type AmmoSpec } from '@irondune/shared';
import { AmmoIcon } from './ammoIcons';
import { getServerUrl } from '../network/config';
import { updateSettings, useSettings } from '../state/settings';
import { Button } from './Button';
import { Segmented, Toggle } from './controls';
import { Dialog } from './Dialog';
import { coachDone, setCoachDone } from './Coach';
import { useState } from 'react';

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
    <div className="field">
      <span>Sound</span>
      <Toggle label="Mute all sound" checked={s.muted} onChange={(v) => updateSettings({ muted: v })} />
      <Slider label="Master" value={s.volume} disabled={s.muted} onChange={(v) => updateSettings({ volume: v })} />
      <Slider label="Music" value={s.musicVolume} disabled={s.muted} onChange={(v) => updateSettings({ musicVolume: v })} />
      <Slider label="Effects" value={s.sfxVolume} disabled={s.muted} onChange={(v) => updateSettings({ sfxVolume: v })} />
    </div>
  );
}

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  return (
    <Dialog title="Settings" onClose={onClose}>
      <SoundFields />
      <GraphicsField />
      <div className="field">
        <Toggle label="Reduce motion" checked={s.reduceMotion} onChange={(v) => updateSettings({ reduceMotion: v })} />
      </div>
      <div className="field">
        <Toggle label="Live battle on the home screen" checked={s.liveMenu} onChange={(v) => updateSettings({ liveMenu: v })} />
        <span className="hint">Turn off to save battery. It switches itself off if your device struggles.</span>
      </div>
      <label className="field">
        <span>Game server address</span>
        <input value={s.serverUrl} placeholder={getServerUrl()} spellCheck={false} autoCapitalize="off" onChange={(e) => updateSettings({ serverUrl: e.target.value })} />
        <span className="hint">Leave empty to use the default. Only needed if your server moved.</span>
      </label>
      <div className="dialog__actions"><Button variant="primary" onClick={onClose}>Done</Button></div>
    </Dialog>
  );
}

export function CreditsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Credits" onClose={onClose}>
      <p className="plate__sub">Design, code and art are original to this project. Typefaces are Saira Stencil One and Barlow Condensed, both under the SIL Open Font License.</p>
      <div className="dialog__actions"><Button variant="primary" onClick={onClose}>Close</Button></div>
    </Dialog>
  );
}

/** A short field manual: how to aim, move and what each shell does. */
export function HowToDialog({ onClose }: { onClose: () => void }) {
  const shells = (Object.values(AMMO) as AmmoSpec[]).filter((a) => a.selectable);
  return (
    <Dialog title="How to play" onClose={onClose}>
      <div className="howto">
        <section>
          <h3>Your turn</h3>
          <ul>
            <li><b>Aim:</b> drag anywhere on the battlefield. Up and down sets the angle, side to side sets the power.</li>
            <li><b>Drive:</b> the arrow pads, or A and D. Driving uses fuel.</li>
            <li><b>Fire:</b> the Fire button or Space. One shot a turn.</li>
            <li><b>Wind</b> (top right) pushes every shell. Read it before you shoot.</li>
            <li><b>Zoom:</b> the + and − buttons, pinch with two fingers, or the mouse wheel.</li>
          </ul>
        </section>
        <section>
          <h3>Shells</h3>
          <ul className="howto__ammo">
            {shells.map((a) => (
              <li key={a.id}><span className="howto__icon"><AmmoIcon id={a.id} /></span><span><b>{a.name}</b> {a.blurb}</span></li>
            ))}
          </ul>
        </section>
        <section>
          <h3>Practice</h3>
          <ul>
            <li><b>Play vs bot</b> works with no internet at all. Choose the bot's skill (Easy, Normal, Hard) in the room rules.</li>
            <li>Add more bots, or play Team vs team with bots on both sides.</li>
          </ul>
        </section>
        <section>
          <h3>Online</h3>
          <ul>
            <li>Create a room and share the four letter code, or send the invite link.</li>
            <li>Friends can also <b>watch</b> a match live with the room code.</li>
            <li>If your connection drops, the game reconnects by itself and your seat is held for 90 seconds.</li>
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
