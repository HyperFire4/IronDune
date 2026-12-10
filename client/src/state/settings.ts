import { useSyncExternalStore } from 'react';
import { DEFAULT_CLASS, DEFAULT_PLAYER_NAME, isTankClass, type TankClassId } from '@irondune/shared';

/** Graphics quality. Auto picks Low on small or slower phones and High everywhere else. */
export type GraphicsQuality = 'auto' | 'high' | 'low';

export interface UserSettings {
  callsign: string;
  graphics: GraphicsQuality;
  /** Master volume, 0..1. */
  volume: number;
  /** Music and sound effects, 0..1, under the master. */
  musicVolume: number;
  sfxVolume: number;
  /** Quick mute from the battle screen; keeps the volumes as they were. */
  muted: boolean;
  reduceMotion: boolean;
  /** The home screen shows a live 3D bot battle (off = a light flat picture). */
  liveMenu: boolean;
  /** Empty string = use the build-time / default server address. */
  serverUrl: string;
  /** The tank class you pick in rooms (Phase 11). Remembered between visits. */
  tankClass: TankClassId;
}

const KEY = 'irondune.settings.v1';

const defaults = (): UserSettings => ({
  callsign: '',
  graphics: 'auto',
  volume: 0.8,
  musicVolume: 0.6,
  sfxVolume: 0.9,
  muted: false,
  reduceMotion:
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  serverUrl: '',
  liveMenu: true,
  tankClass: DEFAULT_CLASS,
});

function load(): UserSettings {
  try {
    const raw = localStorage.getItem(KEY);
    const saved = raw ? { ...defaults(), ...(JSON.parse(raw) as Partial<UserSettings>) } : defaults();
    // v1.8: the Scout was retired, so a saved class that no longer exists goes back to the default.
    if (!isTankClass(saved.tankClass)) saved.tankClass = DEFAULT_CLASS;
    return saved;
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

/** Non-React code (the sound engine) can listen for changes too. */
export function subscribeSettings(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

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
