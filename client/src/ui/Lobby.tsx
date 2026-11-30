import { enterFullscreenOnTouch } from '../platform/fullscreen';
import { useState } from 'react';
import { checkStart } from '@irondune/shared';
import { useSession } from '../state/session';
import { Button } from './Button';
import { Roster } from './Roster';
import { RulesPanel } from './RulesPanel';

export function Lobby() {
  const { room, playerId, kind, send, leaveRoom } = useSession();
  const [copied, setCopied] = useState(false);
  if (!room || !playerId) return null;

  const me = room.players.find((p) => p.id === playerId);
  const isHost = room.hostId === playerId;
  const check = checkStart(room);
  const local = kind === 'local';

  const copyLink = async () => {
    const url = `${location.origin}${location.pathname}?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt('Copy this invite link', url);
    }
  };

  return (
    <main className="lobby">
      <header className="lobby__top">
        <div className="plate codeplate">
          {local ? (
            <>
              <div>
                <p className="codeplate__label">Practice room</p>
                <p className="codeplate__code codeplate__code--local">Offline</p>
              </div>
              <p className="hint" style={{ maxWidth: 280 }}>Runs in your browser. Nothing is sent anywhere, and nobody else can join.</p>
            </>
          ) : (
            <>
              <div>
                <p className="codeplate__label">Room code</p>
                <p className="codeplate__code" aria-label={`Room code ${room.code.split('').join(' ')}`}>{room.code}</p>
              </div>
              <Button small onClick={copyLink}>{copied ? 'Link copied' : 'Copy invite link'}</Button>
            </>
          )}
        </div>
        <div className="lobby__spacer" />
        <Button variant="ghost" onClick={leaveRoom}>Leave room</Button>
      </header>

      {me?.role === 'spectator' && <p className="notice-strip">You are watching this room. You will get a seat if there is space after the match.</p>}

      <div className="lobby__body">
        <Roster room={room} meId={playerId} send={send} />
        <RulesPanel settings={room.settings} editable={isHost} send={send} />
      </div>

      <footer className="lobby__foot">
        {isHost ? (
          <>
            <Button variant="primary" disabled={!check.ok} onClick={() => { enterFullscreenOnTouch(); send({ type: 'startMatch' }); }}>Start match</Button>
            <p className="lobby__why" role="status">{check.ok ? 'Everyone is ready.' : check.reason}</p>
          </>
        ) : me?.role === 'player' ? (
          <>
            <Button variant={me.ready ? 'steel' : 'primary'} onClick={() => send({ type: 'setReady', ready: !me.ready })}>
              {me.ready ? 'Not ready' : "I'm ready"}
            </Button>
            <p className="lobby__why" role="status">Waiting for the host to start.</p>
          </>
        ) : null}
      </footer>
    </main>
  );
}
