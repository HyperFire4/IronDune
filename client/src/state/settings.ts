import { useSyncExternalStore } from 'react';
import { DEFAULT_PLAYER_NAME } from '@irondune/shared';

/** Graphics quality. Auto picks Low on small or slower phones and High everywhere else. */
export type GraphicsQuality = 'auto' | 'high' | 'low';

export interface UserSettings {
  callsign: string;
  graphics: GraphicsQuality;
  volume: number; // 0..1, used from the audio phase onward
  reduceMotion: boolean;
  /** The home screen shows a live 3D bot battle (off = a light flat picture). */
  liveMenu: boolean;
  /** Empty string = use the build-time / default server address. */
  serverUrl: string;
}

const KEY = 'irondune.settings.v1';

const defaults = (): UserSettings => ({
  callsign: '',
  graphics: 'auto',
  volume: 0.7,
  reduceMotion:
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  serverUrl: '',
  liveMenu: true,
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
