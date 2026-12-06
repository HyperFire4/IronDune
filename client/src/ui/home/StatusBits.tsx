import { applyUpdate, useUpdateReady } from '../../platform/pwa';
import { useServerStatus, type ServerState } from '../../network/serverStatus';
import { Button } from '../Button';

const SERVER_TEXT: Record<ServerState, string> = {
  checking: 'Checking the server',
  waking: 'Waking the server',
  online: 'Server online',
  offline: 'Server unreachable',
};

/** Offered when a newer version of the game has been downloaded in the background. */
export function UpdateStrip() {
  const ready = useUpdateReady();
  if (!ready) return null;
  return (
    <div className="rejoin" role="status">
      <div>
        <p className="rejoin__title">A new version of Irondune is ready</p>
        <p className="rejoin__sub">Reload to get it. Takes a second.</p>
      </div>
      <Button variant="primary" small onClick={applyUpdate}>Reload</Button>
    </div>
  );
}

/** Radio-style lamp: is the game server up? */
export function ServerPill() {
  const { state, rooms, retry } = useServerStatus();
  return (
    <div className="spill" data-state={state} role="status">
      <i aria-hidden="true" />
      <span>{state === 'offline' && typeof navigator !== 'undefined' && !navigator.onLine ? 'No internet · Play vs bot still works' : SERVER_TEXT[state]}{state === 'online' && rooms ? ` · ${rooms} room${rooms === 1 ? '' : 's'} open` : ''}</span>
      {state === 'offline' && <button type="button" onClick={retry}>Retry</button>}
    </div>
  );
}
