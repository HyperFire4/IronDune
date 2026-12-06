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
        <header className="dialog__head"><h2 className="plate__title">{busy.label}</h2><span className="dialog__tag">Radio link</span></header>
        <div className="dialog__body">
        <div className="busy__radar" aria-hidden="true" />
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

/**
 * The connection dropped. The game keeps trying in the background and takes the seat back
 * by itself; this strip only says so. It does not block the screen, so the battlefield stays visible.
 */
export function ReconnectBanner() {
  const { reconnecting, leaveRoom } = useSession();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!reconnecting) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [reconnecting]);
  if (!reconnecting) return null;
  const left = Math.max(0, Math.ceil((reconnecting.giveUpAt - now) / 1000));
  const waited = (now - reconnecting.since) / 1000;
  return (
    <div className="reconnect" role="alert">
      <span className="reconnect__spin" aria-hidden="true" />
      <div>
        <p className="reconnect__title">Connection lost. Reconnecting</p>
        <p className="reconnect__sub">
          {waited > 8 ? `The server is holding your seat for ${left}s more.` : 'Your seat is being held.'}
        </p>
      </div>
      <Button small variant="ghost" onClick={leaveRoom}>Leave</Button>
    </div>
  );
}
