import { useSettings } from '../state/settings';
import { BattlefieldBackdrop } from './BattlefieldBackdrop';
import { Button } from './Button';
import { Logo } from './Logo';
import type { Panel } from './panels';

export function MainMenu({ onOpen }: { onOpen: (p: Panel) => void }) {
  const { reduceMotion } = useSettings();
  return (
    <main className="menu">
      <BattlefieldBackdrop animate={!reduceMotion} />
      <div className="menu__column">
        <Logo />
        <nav className="menu__buttons" aria-label="Main menu">
          <Button variant="primary" sub="Offline practice. No server needed." onClick={() => onOpen({ kind: 'bot' })}>
            Play vs bot
          </Button>
          <Button onClick={() => onOpen({ kind: 'create' })}>Create room</Button>
          <Button onClick={() => onOpen({ kind: 'join' })}>Join room</Button>
          <div className="menu__minor">
            <Button variant="ghost" onClick={() => onOpen({ kind: 'settings' })}>Settings</Button>
            <Button variant="ghost" onClick={() => onOpen({ kind: 'credits' })}>Credits</Button>
          </div>
        </nav>
        <p className="menu__foot">Prototype build 0.1. Battles arrive in the next phases.</p>
      </div>
    </main>
  );
}
