import { useCallback, useEffect, useState } from 'react';
import { music } from './audio/music';
import { useSession } from './state/session';
import { Lobby } from './ui/Lobby';
import { MainMenu } from './ui/MainMenu';
import { MatchScreen } from './ui/MatchScreen';
import { BusyOverlay, ReconnectBanner, Toast } from './ui/Overlays';
import { CreditsDialog, HowToDialog, SettingsDialog } from './ui/InfoDialogs';
import { PlayDialog } from './ui/PlayDialog';
import { RecordDialog } from './ui/RecordDialog';
import { ArmoryDialog } from './ui/ArmoryDialog';
import type { Panel } from './ui/panels';

export default function App() {
  const { room } = useSession();
  const [panel, setPanel] = useState<Panel>(null);

  // Invite links look like  https://site/?room=ABCD  and watch links  https://site/?watch=ABCD
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const code = q.get('room');
    const watch = q.get('watch');
    if (code) setPanel({ kind: 'join', code: code.toUpperCase().slice(0, 4) });
    else if (watch) setPanel({ kind: 'watch', code: watch.toUpperCase().slice(0, 4) });
    if (code || watch) history.replaceState(null, '', location.pathname);
  }, []);

  useEffect(() => {
    if (room) setPanel(null);
  }, [room]);

  // The menu and lobby have their own theme; each battlefield has its own tune.
  const track = !room || room.status === 'lobby' ? 'menu' : room.settings.mapId;
  useEffect(() => music.play(track), [track]);
  // Render the chosen battlefield's tune while still in the lobby, so it is ready when the match starts.
  const lobbyMap = room?.status === 'lobby' ? room.settings.mapId : null;
  useEffect(() => {
    if (!lobbyMap) return;
    const t = setTimeout(() => music.prepare(lobbyMap), 1500); // not on every click through the maps
    return () => clearTimeout(t);
  }, [lobbyMap]);

  const close = useCallback(() => setPanel(null), []);

  return (
    <>
      {!room ? <MainMenu onOpen={setPanel} /> : room.status === 'lobby' ? <Lobby /> : <MatchScreen />}
      {!room && panel && (panel.kind === 'bot' || panel.kind === 'create' || panel.kind === 'join' || panel.kind === 'watch') && (
        <PlayDialog kind={panel.kind} initialCode={panel.kind === 'join' || panel.kind === 'watch' ? panel.code : undefined} onClose={close} />
      )}
      {!room && panel?.kind === 'howto' && <HowToDialog onClose={close} />}
      {!room && panel?.kind === 'settings' && <SettingsDialog onClose={close} />}
      {!room && panel?.kind === 'credits' && <CreditsDialog onClose={close} />}
      {!room && panel?.kind === 'record' && <RecordDialog onClose={close} />}
      {!room && panel?.kind === 'armory' && <ArmoryDialog tab={panel.tab} item={panel.item} onClose={close} />}
      <BusyOverlay />
      <ReconnectBanner />
      <Toast />
    </>
  );
}
