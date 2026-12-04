import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useResumeTicket } from '../network/resume';
import { applyUpdate, useUpdateReady } from '../platform/pwa';
import { useServerStatus, type ServerState } from '../network/serverStatus';
import { useSession } from '../state/session';
import { useSettings } from '../state/settings';
import { BattlefieldBackdrop } from './BattlefieldBackdrop';
import { Button } from './Button';
import { Logo } from './Logo';
import type { Panel } from './panels';

const FLAT_KEY = 'irondune.menuFlat';
const flatForThisVisit = () => {
  try { return sessionStorage.getItem(FLAT_KEY) === '1'; } catch { return false; }
};

/** Icons for the menu cards. Simple strokes so they stay crisp at any size. */
const ICONS: Record<string, ReactNode> = {
  bot: <><rect x="5" y="8" width="14" height="10" rx="2" /><path d="M12 4v4M9.5 13h0M14.5 13h0M2 12v3M22 12v3" /></>,
  create: <><path d="M12 7v10M7 12h10" /><rect x="3" y="3" width="18" height="18" rx="2" /></>,
  join: <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5" /></>,
  watch: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z" /><circle cx="12" cy="12" r="3" /></>,
};

function MenuCard({ icon, title, sub, primary, onClick }: { icon: string; title: string; sub: string; primary?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`mcard${primary ? ' mcard--primary' : ''}`} onClick={onClick}>
      <svg className="mcard__icon" viewBox="0 0 24 24" aria-hidden="true">{ICONS[icon]}</svg>
      <span className="mcard__text">
        <span className="mcard__title">{title}</span>
        <span className="mcard__sub">{sub}</span>
      </span>
      <svg className="mcard__go" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
    </button>
  );
}

const SERVER_TEXT: Record<ServerState, string> = {
  checking: 'Checking the server',
  waking: 'Waking the server',
  online: 'Server online',
  offline: 'Server unreachable',
};

/** Offered when a newer version of the game has been downloaded in the background. */
function UpdateStrip() {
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

function ServerPill() {
  const { state, rooms, retry } = useServerStatus();
  return (
    <div className="spill" data-state={state} role="status">
      <i aria-hidden="true" />
      <span>{state === 'offline' && typeof navigator !== 'undefined' && !navigator.onLine ? 'No internet · Play vs bot still works' : SERVER_TEXT[state]}{state === 'online' && rooms ? ` · ${rooms} room${rooms === 1 ? '' : 's'} open` : ''}</span>
      {state === 'offline' && <button type="button" onClick={retry}>Retry</button>}
    </div>
  );
}

/** Mounts the live 3D bot battle; tells the parent when it is on screen, or if it had to give up. */
function LiveBattle({ onReady, onFail, onBattle }: { onReady: () => void; onFail: () => void; onBattle: (s: string) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const cbs = useRef({ onReady, onFail, onBattle });
  cbs.current = { onReady, onFail, onBattle };
  useEffect(() => {
    let cancelled = false;
    let destroy: (() => void) | undefined;
    // Let the menu paint first; the 3D engine is a separate download.
    const start = setTimeout(() => {
      import('../game/showcase')
        .then((m) => m.mountShowcase(host.current!, {
          onBattle: (b) => cbs.current.onBattle(`${b.map} · ${b.names.join(' vs ')}`),
          onTooSlow: () => cbs.current.onFail(),
        }))
        .then((h) => {
          if (cancelled) h.destroy();
          else {
            destroy = h.destroy;
            cbs.current.onReady();
          }
        })
        .catch(() => {
          if (!cancelled) cbs.current.onFail();
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(start);
      destroy?.();
    };
  }, []);
  return <div className="menu__live" ref={host} aria-hidden="true" />;
}

export function MainMenu({ onOpen }: { onOpen: (p: Panel) => void }) {
  const { reduceMotion, liveMenu } = useSettings();
  const { rejoin } = useSession();
  const ticket = useResumeTicket();
  const [flat, setFlat] = useState(flatForThisVisit);
  const [liveReady, setLiveReady] = useState(false);
  const [caption, setCaption] = useState<string | null>(null);
  const live = liveMenu && !reduceMotion && !flat;
  const showingLive = live && liveReady;

  const giveUpLive = () => {
    try { sessionStorage.setItem(FLAT_KEY, '1'); } catch { /* private mode */ }
    setFlat(true);
    setLiveReady(false);
  };

  return (
    <main className="menu" data-live={showingLive}>
      {/* The painted scene shows first, and stays if the live battle is off or too slow. */}
      {!showingLive && <BattlefieldBackdrop animate={!reduceMotion} />}
      {live && <LiveBattle onReady={() => setLiveReady(true)} onFail={giveUpLive} onBattle={setCaption} />}
      <div className="menu__shade" aria-hidden="true" />

      <div className="menu__column">
        <Logo />
        <UpdateStrip />
        {ticket && (
          <div className="rejoin">
            <div>
              <p className="rejoin__title">Room {ticket.code}: your {ticket.inMatch ? 'match' : 'lobby'} is still on</p>
              <p className="rejoin__sub">Your connection dropped. Your seat is held for a short while.</p>
            </div>
            <Button variant="primary" small onClick={() => void rejoin(ticket)}>Rejoin</Button>
          </div>
        )}
        <nav className="menu__cards" aria-label="Main menu">
          <MenuCard primary icon="bot" title="Play vs bot" sub="Offline practice. No server needed." onClick={() => onOpen({ kind: 'bot' })} />
          <MenuCard icon="create" title="Create room" sub="Host a match and pick the rules" onClick={() => onOpen({ kind: 'create' })} />
          <MenuCard icon="join" title="Join room" sub="Got a four letter code?" onClick={() => onOpen({ kind: 'join' })} />
          <MenuCard icon="watch" title="Watch a match" sub="Spectate a room, live" onClick={() => onOpen({ kind: 'watch' })} />
        </nav>
        <div className="menu__minor">
          <Button variant="ghost" onClick={() => onOpen({ kind: 'howto' })}>How to play</Button>
          <Button variant="ghost" onClick={() => onOpen({ kind: 'record' })}>Record</Button>
          <Button variant="ghost" onClick={() => onOpen({ kind: 'settings' })}>Settings</Button>
          <Button variant="ghost" onClick={() => onOpen({ kind: 'credits' })}>Credits</Button>
        </div>
      </div>

      <footer className="menu__foot">
        <ServerPill />
        {showingLive && caption && <p className="menu__caption"><span className="menu__rec" aria-hidden="true" />Live · {caption}</p>}
        <p className="menu__ver">Version 1.1</p>
      </footer>
    </main>
  );
}
