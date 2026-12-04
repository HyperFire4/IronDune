import { useSyncExternalStore } from 'react';

/**
 * Installs the service worker (built from client/pwa/), which keeps the whole game on the device:
 * after one visit the site opens with no internet and "Play vs bot" works offline. When a new
 * version has been downloaded, `useUpdateReady()` turns true and the menu offers a reload.
 * Only in the production build; `npm run dev` never registers it.
 */

let waiting: ServiceWorker | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        const track = (sw: ServiceWorker | null) => {
          if (!sw) return;
          const check = () => {
            // "installed" with a controller already in charge = an update, not the first install.
            if (sw.state === 'installed' && navigator.serviceWorker.controller) {
              waiting = sw;
              emit();
            }
          };
          sw.addEventListener('statechange', check);
          check();
        };
        track(reg.waiting);
        reg.addEventListener('updatefound', () => track(reg.installing));
        // Look for a new version now and then while the game stays open.
        setInterval(() => void reg.update().catch(() => undefined), 30 * 60 * 1000);
      })
      .catch(() => undefined);
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading || !waiting) return;
      reloading = true;
      location.reload();
    });
  });
}

/** Switch to the downloaded version (reloads the page). */
export function applyUpdate(): void {
  waiting?.postMessage('skipWaiting');
}

export function useUpdateReady(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => waiting !== null,
  );
}
