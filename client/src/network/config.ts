import { getSettings } from '../state/settings';

/**
 * Where the multiplayer server lives, in priority order:
 *  1. Settings screen override (lets you point a deployed site at a new server without rebuilding)
 *  2. VITE_SERVER_URL, baked in at build time (set by the GitHub Actions workflow)
 *  3. Same host as the page on port 3001 (local development, also works from a phone on your LAN)
 */
export function getServerUrl(): string {
  const override = getSettings().serverUrl.trim();
  if (override) return override.replace(/\/$/, '');
  const built = import.meta.env.VITE_SERVER_URL;
  if (built) return built.replace(/\/$/, '');
  return `${location.protocol}//${location.hostname}:3001`;
}
