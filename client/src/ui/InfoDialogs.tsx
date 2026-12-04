import { getServerUrl } from '../network/config';
import { updateSettings, useSettings } from '../state/settings';
import { Button } from './Button';
import { Segmented, Toggle } from './controls';
import { Dialog } from './Dialog';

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

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  return (
    <Dialog title="Settings" onClose={onClose}>
      <label className="field">
        <span>Master volume (sound arrives in a later phase)</span>
        <input type="range" min={0} max={1} step={0.05} value={s.volume} onChange={(e) => updateSettings({ volume: Number(e.target.value) })} />
      </label>
      <GraphicsField />
      <div className="field">
        <Toggle label="Reduce motion" checked={s.reduceMotion} onChange={(v) => updateSettings({ reduceMotion: v })} />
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
