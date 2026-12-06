import { useState } from 'react';
import { useResumeTicket } from '../network/resume';
import { useSession } from '../state/session';
import { useSettings } from '../state/settings';
import { BattlefieldBackdrop } from './BattlefieldBackdrop';
import { Button } from './Button';
import { DogTag } from './home/DogTag';
import { HomeIcon } from './home/icons';
import { IntelPanel } from './home/IntelPanel';
import { LiveBattle } from './home/LiveBattle';
import { ServerPill, UpdateStrip } from './home/StatusBits';
import { Logo } from './Logo';
import type { Panel } from './panels';

import { VERSION_LABEL } from './version';

const FLAT_KEY = 'irondune.menuFlat';
const flatForThisVisit = () => {
  try { return sessionStorage.getItem(FLAT_KEY) === '1'; } catch { return false; }
};

/** The big "deploy" button: Play vs bot. */
function DeployCard({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="deploy" onClick={onClick}>
      <span className="deploy__stripe" aria-hidden="true" />
      <HomeIcon name="bot" className="deploy__icon" />
      <span className="deploy__text">
        <span className="deploy__kicker">Deploy now</span>
        <span className="deploy__title">Play vs bot</span>
        <span className="deploy__sub">Offline practice. No server needed.</span>
      </span>
      <HomeIcon name="go" className="deploy__go" />
    </button>
  );
}

/** The online options: smaller steel tiles under the deploy button. */
function OpsTile({ icon, title, sub, onClick }: { icon: string; title: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" className="ops" onClick={onClick}>
      <HomeIcon name={icon} className="ops__icon" />
      <span className="ops__title">{title}</span>
      <span className="ops__sub">{sub}</span>
    </button>
  );
}

function MinorLink({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) {
  return (
    <button type="button" className="minor" onClick={onClick}>
      <HomeIcon name={icon} className="minor__icon" />
      <span>{label}</span>
    </button>
  );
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
      <div className="menu__frame" aria-hidden="true" />

      <header className="menu__top">
        {showingLive && caption && <p className="menu__caption"><span className="menu__rec" aria-hidden="true" />Live feed · {caption}</p>}
        <DogTag onOpen={() => onOpen({ kind: 'record' })} />
      </header>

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
          <DeployCard onClick={() => onOpen({ kind: 'bot' })} />
          <div className="menu__ops">
            <OpsTile icon="create" title="Create room" sub="Host and set the rules" onClick={() => onOpen({ kind: 'create' })} />
            <OpsTile icon="join" title="Join room" sub="Got a 4 letter code?" onClick={() => onOpen({ kind: 'join' })} />
            <OpsTile icon="watch" title="Watch" sub="Spectate a room live" onClick={() => onOpen({ kind: 'watch' })} />
          </div>
        </nav>
        <div className="menu__minor">
          <MinorLink icon="manual" label="How to play" onClick={() => onOpen({ kind: 'howto' })} />
          <MinorLink icon="armory" label="Armory" onClick={() => onOpen({ kind: 'armory' })} />
          <MinorLink icon="record" label="Record" onClick={() => onOpen({ kind: 'record' })} />
          <MinorLink icon="settings" label="Settings" onClick={() => onOpen({ kind: 'settings' })} />
        </div>
      </div>

      <IntelPanel onOpen={onOpen} />

      <footer className="menu__foot">
        <ServerPill />
        <button type="button" className="menu__credits" onClick={() => onOpen({ kind: 'credits' })}>Credits</button>
        <p className="menu__ver">{VERSION_LABEL}</p>
      </footer>
    </main>
  );
}
