import { useCallback, useEffect, useState } from 'react';
import { useSession } from './state/session';
import { Lobby } from './ui/Lobby';
import { MainMenu } from './ui/MainMenu';
import { MatchScreen } from './ui/MatchScreen';
import { BusyOverlay, Toast } from './ui/Overlays';
import { CreditsDialog, SettingsDialog } from './ui/InfoDialogs';
import { PlayDialog } from './ui/PlayDialog';
import type { Panel } from './ui/panels';

export default function App() {
  const { room } = useSession();
  const [panel, setPanel] = useState<Panel>(null);

  // Invite links look like  https://site/?room=ABCD
  useEffect(() => {
    const code = new URLSearchParams(location.search).get('room');
    if (code) {
      setPanel({ kind: 'join', code: code.toUpperCase().slice(0, 4) });
      history.replaceState(null, '', location.pathname);
    }
  }, []);

  useEffect(() => {
    if (room) setPanel(null);
  }, [room]);

  const close = useCallback(() => setPanel(null), []);

  return (
    <>
      {!room ? <MainMenu onOpen={setPanel} /> : room.status === 'lobby' ? <Lobby /> : <MatchScreen />}
      {!room && panel && (panel.kind === 'bot' || panel.kind === 'create' || panel.kind === 'join') && (
        <PlayDialog kind={panel.kind} initialCode={panel.kind === 'join' ? panel.code : undefined} onClose={close} />
      )}
      {!room && panel?.kind === 'settings' && <SettingsDialog onClose={close} />}
      {!room && panel?.kind === 'credits' && <CreditsDialog onClose={close} />}
      <BusyOverlay />
      <Toast />
    </>
  );
}
