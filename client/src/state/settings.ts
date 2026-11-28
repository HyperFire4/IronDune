import { useSyncExternalStore } from 'react';
import { DEFAULT_PLAYER_NAME } from '@irondune/shared';

export interface UserSettings {
  callsign: string;
  volume: number; // 0..1, used from the audio phase onward
  reduceMotion: boolean;
  /** Empty string = use the build-time / default server address. */
  serverUrl: string;
}

const KEY = 'irondune.settings.v1';

const defaults = (): UserSettings => ({
  callsign: '',
  volume: 0.7,
  reduceMotion:
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  serverUrl: '',
});

function load(): UserSettings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...defaults(), ...(JSON.parse(raw) as Partial<UserSettings>) } : defaults();
  } catch {
    return defaults();
  }
}

let current = load();
const listeners = new Set<() => void>();

export function updateSettings(patch: Partial<UserSettings>): void {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* private mode: settings just won't persist */
  }
  listeners.forEach((l) => l());
}

export const getSettings = (): UserSettings => current;

export function useSettings(): UserSettings {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
}

export const callsignOrDefault = (s: UserSettings): string => s.callsign.trim() || DEFAULT_PLAYER_NAME;
