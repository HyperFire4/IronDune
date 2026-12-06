import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/saira-stencil-one/400.css';
import '@fontsource/black-ops-one/400.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import './styles/theme.css';
import './styles/hud-legacy.css';
import './styles/menu.css';
import './styles/lobby.css';
import './styles/match.css';
import './styles/screens.css';
import App from './App';
import { SessionProvider } from './state/session';
import { audio } from './audio/engine';
import { click } from './audio/sfx';
import './audio/music';
import { registerServiceWorker } from './platform/pwa';

// Keep a copy of the game on the device, so it opens and plays against the bot with no internet.
registerServiceWorker();

// Browsers only allow sound after the player touches the page. Every touch is a chance to start it.
for (const ev of ['pointerdown', 'keydown', 'touchend'] as const) {
  window.addEventListener(ev, () => audio.unlock(), { capture: true, passive: true });
}
// A soft click for every button in the game.
window.addEventListener('click', (e) => {
  if ((e.target as Element | null)?.closest?.('button:not(:disabled), [role="radio"], [role="switch"]')) click();
}, { capture: true, passive: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SessionProvider>
      <App />
    </SessionProvider>
  </StrictMode>,
);
