import { useCallback, useEffect, useState } from 'react';
import { getServerUrl } from './config';

export type ServerState = 'checking' | 'waking' | 'online' | 'offline';

/**
 * Pings the game server's /health once when the home screen opens. On free hosting the server
 * sleeps when idle and takes up to a minute to wake: this starts waking it while the player is
 * still choosing what to do, so "Create room" is quick. It also tells the player if it is down.
 */
export function useServerStatus(): { state: ServerState; rooms: number | null; retry: () => void } {
  const [state, setState] = useState<ServerState>('checking');
  const [rooms, setRooms] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    let alive = true;
    const slow = setTimeout(() => setState((s) => (s === 'checking' ? 'waking' : s)), 2500);
    const giveUp = setTimeout(() => ctrl.abort(), 70_000);
    setState('checking');
    fetch(`${getServerUrl()}/health`, { signal: ctrl.signal, cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body: { rooms?: number }) => {
        if (!alive) return;
        setRooms(typeof body.rooms === 'number' ? body.rooms : null);
        setState('online');
      })
      .catch(() => {
        if (alive) setState('offline');
      })
      .finally(() => {
        clearTimeout(slow);
        clearTimeout(giveUp);
      });
    return () => {
      alive = false;
      clearTimeout(slow);
      clearTimeout(giveUp);
      ctrl.abort();
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, rooms, retry };
}
