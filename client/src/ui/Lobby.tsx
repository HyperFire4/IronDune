import { enterFullscreenOnTouch } from '../platform/fullscreen';
import { useState } from 'react';
import { TANK_CLASSES, checkStart, combatants, roomCapacity } from '@irondune/shared';
import { updateSettings } from '../state/settings';
import { ClassPicker } from './ClassPicker';
import { useSession } from '../state/session';
import { Button } from './Button';
import { Roster } from './Roster';
import { RulesPanel } from './RulesPanel';
import { Logo } from './Logo';
import { SectionHead } from './SectionHead';

export function Lobby() {
  const { room, playerId, kind, send, leaveRoom } = useSession();
  const [copied, setCopied] = useState<'' | 'room' | 'watch'>('');
  if (!room || !playerId) return null;

  const me = room.players.find((p) => p.id === playerId);
  const isHost = room.hostId === playerId;
  const check = checkStart(room);
  const local = kind === 'local';

  const copyLink = async (what: 'room' | 'watch') => {
    const url = `${location.origin}${location.pathname}?${what}=${room.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(what);
      setTimeout(() => setCopied(''), 1800);
    } catch {
      window.prompt(what === 'room' ? 'Copy this invite link' : 'Copy this watch link', url);
    }
  };
  const seatFree = combatants(room.players).length < roomCapacity(room.settings);

  return (
    <main className="lobby">
      <header className="lobby__bar">
        <Logo compact />
        <div className="lobby__heading">
          <span className="stamp">{local ? 'Practice range' : 'Briefing room'}</span>
          <p className="lobby__mode">{room.settings.mode === 'ffa' ? 'Free-for-all' : 'Team vs team'} · {combatants(room.players).length} of {roomCapacity(room.settings)} tanks</p>
        </div>
        <div className="codeplate">
          {local ? (
            <>
              <p className="codeplate__code codeplate__code--local">Offline</p>
              <p className="hint codeplate__note">Runs in your browser. Nothing is sent anywhere, and nobody else can join.</p>
            </>
          ) : (
            <>
              <div>
                <p className="codeplate__label">Room code</p>
                <p className="codeplate__code" aria-label={`Room code ${room.code.split('').join(' ')}`}>{room.code}</p>
              </div>
              <div className="lobby__role">
                <Button small onClick={() => copyLink('room')}>{copied === 'room' ? 'Link copied' : 'Copy invite link'}</Button>
                <Button small variant="ghost" onClick={() => copyLink('watch')}>{copied === 'watch' ? 'Link copied' : 'Copy watch link'}</Button>
              </div>
            </>
          )}
        </div>
        <Button variant="ghost" className="lobby__leave" onClick={leaveRoom}>Leave room</Button>
      </header>

      {me?.role === 'spectator' && (
        <div className="notice-strip lobby__role">
          <span style={{ flex: 1 }}>You are watching this room. Matches start without you, and you see them live.</span>
          <Button small disabled={!seatFree} onClick={() => send({ type: 'setRole', role: 'player' })}>{seatFree ? 'Take a seat' : 'No free seat'}</Button>
        </div>
      )}

      {me?.role === 'player' && (
        <section className="plate lobby__class" aria-label="Your tank">
          <SectionHead n="01" title="Your tank">
            <p className="hint">
              {room.settings.classes
                ? `${TANK_CLASSES[me.tankClass].name}: ${TANK_CLASSES[me.tankClass].blurb}`
                : 'Tank classes are off for this room: everyone drives the classic tank.'}
            </p>
          </SectionHead>
          {room.settings.classes && (
            <ClassPicker value={me.tankClass} onChange={(tankClass) => { updateSettings({ tankClass }); send({ type: 'setClass', tankClass }); }} />
          )}
        </section>
      )}

      <div className="lobby__body">
        <Roster room={room} meId={playerId} send={send} />
        <RulesPanel settings={room.settings} editable={isHost} send={send} />
      </div>

      <footer className="lobby__foot">
        {isHost ? (
          <>
            <Button variant="primary" className="lobby__start" disabled={!check.ok} onClick={() => { enterFullscreenOnTouch(); send({ type: 'startMatch' }); }}>Start match</Button>
            <p className="lobby__why" role="status">{check.ok ? 'Everyone is ready.' : check.reason}</p>
            {!local && me?.role === 'player' && <Button variant="ghost" onClick={() => send({ type: 'setRole', role: 'spectator' })}>Just watch</Button>}
          </>
        ) : me?.role === 'player' ? (
          <>
            <Button variant={me.ready ? 'steel' : 'primary'} className="lobby__start" onClick={() => send({ type: 'setReady', ready: !me.ready })}>
              {me.ready ? 'Not ready' : "I'm ready"}
            </Button>
            <p className="lobby__why" role="status">Waiting for the host to start.</p>
            {!local && <Button variant="ghost" onClick={() => send({ type: 'setRole', role: 'spectator' })}>Just watch</Button>}
          </>
        ) : (
          <p className="lobby__why" role="status">Watching. The match appears here when the host starts it.</p>
        )}
      </footer>
    </main>
  );
}
