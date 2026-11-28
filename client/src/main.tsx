import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/saira-stencil-one/400.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import './styles/theme.css';
import './styles/menu.css';
import './styles/lobby.css';
import './styles/match.css';
import App from './App';
import { SessionProvider } from './state/session';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SessionProvider>
      <App />
    </SessionProvider>
  </StrictMode>,
);
