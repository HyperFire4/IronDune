import { useSyncExternalStore } from 'react';
import { RECONNECT } from '@irondune/shared';

/**
 * What it takes to get back into an online match after the page was closed, reloaded, or killed
 * by the phone: the server, the room, who we were, and the secret the server gave us.
 * Kept in localStorage, and only trusted while the server would still be holding the seat.
 */
export interface ResumeTicket {
  url: string;
  code: string;
  playerId: string;
  token: string;
  /** Last moment we know we were connected (ms since 1970). */
  at: number;
  inMatch: boolean;
}

const KEY = 'irondune.resume.v1';
const listeners = new Set<() => void>();
let cached: ResumeTicket | null = read();

function read(): ResumeTicket | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as ResumeTicket) : null;
  } catch {
    return null;
  }
}

function write(t: ResumeTicket | null): void {
  cached = t;
  try {
    if (t) localStorage.setItem(KEY, JSON.stringify(t));
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode: rejoining after a reload just isn't offered */
  }
  listeners.forEach((l) => l());
}

export const resumeTicket = {
  save(t: Omit<ResumeTicket, 'at'>): void {
    write({ ...t, at: Date.now() });
  },
  /** Still connected: push the "last seen" time forward. */
  touch(inMatch?: boolean): void {
    if (cached) write({ ...cached, at: Date.now(), inMatch: inMatch ?? cached.inMatch });
  },
  clear(): void {
    if (cached) write(null);
  },
  /** The ticket, if the server could still be holding the seat (a few seconds of margin). */
  fresh(): ResumeTicket | null {
    if (!cached) return null;
    return Date.now() - cached.at < (RECONNECT.graceSeconds - 5) * 1000 ? cached : null;
  },
};

export function useResumeTicket(): ResumeTicket | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      // Re-check now and then, so the offer disappears once it has run out.
      const id = setInterval(cb, 5000);
      return () => {
        listeners.delete(cb);
        clearInterval(id);
      };
    },
    () => resumeTicket.fresh(),
  );
}
