import { useEffect, useState } from 'react';
import { useSession } from '../state/session';
import { Button } from './Button';

export function BusyOverlay() {
  const { busy, cancelConnect } = useSession();
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    if (!busy) return;
    setSecs(0);
    const id = setInterval(() => setSecs(Math.floor((Date.now() - busy.since) / 1000)), 500);
    return () => clearInterval(id);
  }, [busy]);
  if (!busy) return null;
  return (
    <div className="scrim" role="alertdialog" aria-live="polite" aria-label={busy.label}>
      <div className="plate dialog busy">
        <h2 className="plate__title">{busy.label}</h2>
        <div className="busy__bar"><i /></div>
        <p className="hint">{secs}s</p>
        {secs >= 6 && (
          <p className="plate__sub" style={{ margin: '10px auto 0' }}>
            Free hosting sleeps when nobody is playing. Waking it can take up to a minute. Hang tight.
          </p>
        )}
        <div className="dialog__actions" style={{ justifyContent: 'center', marginTop: 14 }}>
          <Button variant="ghost" onClick={cancelConnect}>Cancel</Button>
        </div>
      </div>
    </div>
  );
}

export function Toast() {
  const { notice, dismissNotice } = useSession();
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(dismissNotice, 6500);
    return () => clearTimeout(id);
  }, [notice, dismissNotice]);
  if (!notice) return null;
  return (
    <div className={`toast toast--${notice.tone}`} role="status">
      <span>{notice.text}</span>
      <button type="button" onClick={dismissNotice} aria-label="Dismiss message">×</button>
    </div>
  );
}
