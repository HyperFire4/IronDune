import { useEffect, useState } from 'react';

type FsDocument = Document & { webkitFullscreenElement?: Element | null; webkitFullscreenEnabled?: boolean; webkitExitFullscreen?: () => void };
type FsElement = HTMLElement & { webkitRequestFullscreen?: () => void };
type LockableOrientation = ScreenOrientation & { lock?: (o: string) => Promise<void> };

/** True on phones and tablets: the main pointer is a finger. */
export const isTouchDevice = (): boolean => window.matchMedia?.('(pointer: coarse)').matches ?? false;

/** iPhone Safari has no fullscreen API for web pages. Android browsers and iPad do. */
export const fullscreenSupported = (): boolean => {
  const d = document as FsDocument;
  return Boolean(d.fullscreenEnabled || d.webkitFullscreenEnabled);
};

export const isFullscreen = (): boolean => {
  const d = document as FsDocument;
  return Boolean(d.fullscreenElement || d.webkitFullscreenElement);
};

/** Must be called from a tap or click. Goes fullscreen, then asks for landscape. Failing quietly is fine. */
export async function enterFullscreen(): Promise<void> {
  if (!fullscreenSupported() || isFullscreen()) return;
  const el = document.documentElement as FsElement;
  try {
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    else el.webkitRequestFullscreen?.();
  } catch {
    return;
  }
  try {
    await (screen.orientation as LockableOrientation | undefined)?.lock?.('landscape');
  } catch {
    // Not every browser lets a page lock the orientation. The rotate notice covers that.
  }
}

export async function exitFullscreen(): Promise<void> {
  try {
    (screen.orientation as ScreenOrientation | undefined)?.unlock?.();
  } catch {
    // ignore
  }
  try {
    const d = document as FsDocument;
    if (document.exitFullscreen) await document.exitFullscreen();
    else d.webkitExitFullscreen?.();
  } catch {
    // ignore
  }
}

/** On a touch device, go fullscreen straight from the tap that starts a match. */
export function enterFullscreenOnTouch(): void {
  if (isTouchDevice()) void enterFullscreen();
}

export function useFullscreen(): { supported: boolean; active: boolean; toggle: () => void } {
  const [active, setActive] = useState(isFullscreen);
  useEffect(() => {
    const on = () => setActive(isFullscreen());
    document.addEventListener('fullscreenchange', on);
    document.addEventListener('webkitfullscreenchange', on);
    return () => {
      document.removeEventListener('fullscreenchange', on);
      document.removeEventListener('webkitfullscreenchange', on);
    };
  }, []);
  return {
    supported: fullscreenSupported(),
    active,
    toggle: () => void (isFullscreen() ? exitFullscreen() : enterFullscreen()),
  };
}
