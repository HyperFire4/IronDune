import { useSyncExternalStore } from 'react';
import { syncCraters, type ClientMessage, type MatchInit, type MatchSnapshot, type Span } from '@irondune/shared';
import { aimControl } from './aimControl';

export type CameraCommand = { type: 'zoom'; factor: number } | { type: 'follow' };

type Listener = () => void;

/**
 * Where live match data lands. The network layer writes to it; the 3D battle view reads it every
 * frame, and React reads it for the HUD. The battle view never talks to React directly, and neither knows
 * about sockets. Keeping this seam small is what lets offline and online matches share all rendering.
 */
export class MatchStore {
  private initData: MatchInit | null = null;
  private stateData: MatchSnapshot | null = null;
  private receivedAt = 0;
  private selfId: string | null = null;
  /** Ground columns that changed since the renderer last looked. */
  private dirty: Span | null = null;
  private resyncPending = false;
  private readonly listeners = new Set<Listener>();
  private sender: ((msg: ClientMessage) => void) | null = null;
  private cameraHandler: ((cmd: CameraCommand) => void) | null = null;

  /** `driveAim` = this store feeds the player's own aiming (false for the home screen's bot battle). */
  constructor(private readonly driveAim = true) {}

  getInit = (): MatchInit | null => this.initData;
  getState = (): MatchSnapshot | null => this.stateData;
  /** performance.now() when the latest snapshot arrived. Shells are extrapolated from it. */
  getStateAge = (): number => performance.now() - this.receivedAt;
  getSelf = (): string | null => this.selfId;

  setSelf(id: string | null): void {
    this.selfId = id;
  }

  /** The columns of ground that changed since the last call, for the renderer to repaint. */
  takeDirty(): Span | null {
    const d = this.dirty;
    this.dirty = null;
    return d;
  }

  setInit(init: MatchInit): void {
    const cur = this.initData;
    if (cur && cur.matchId === init.matchId && cur.terrain.length === init.terrain.length) {
      // Same match, fresh data (a resync): update in place, so the scene and tanks keep their reference.
      // A different match id means a rematch: that replaces everything and the battlefield is rebuilt.
      for (let i = 0; i < init.terrain.length; i += 1) cur.terrain[i] = init.terrain[i]!;
      cur.terrainVersion = init.terrainVersion;
      cur.wrecked = [...(init.wrecked ?? [])];
      this.addDirty({ from: 0, to: cur.terrain.length - 1 });
    } else {
      this.initData = init;
      this.dirty = null;
    }
    this.resyncPending = false;
    this.stateData = null;
    if (this.driveAim) aimControl.reset();
    this.emit();
  }

  setState(state: MatchSnapshot): void {
    // Ignore anything older than what we already show (packets can arrive out of order).
    if (this.stateData && state.seq < this.stateData.seq) return;
    // Craters go into the terrain the moment the message arrives, not when the next frame draws,
    // so a tab that was in the background cannot miss one.
    if (this.initData) {
      const { dirty, gap } = syncCraters(this.initData, state.blasts, state.terrainVersion);
      if (dirty) this.addDirty(dirty);
      if (gap) this.requestResync();
    }
    this.stateData = state;
    this.receivedAt = performance.now();
    if (this.driveAim) aimControl.onState(state, this.selfId);
    this.emit();
  }

  reset(): void {
    if (!this.initData && !this.stateData) return;
    this.initData = null;
    this.stateData = null;
    this.dirty = null;
    if (this.driveAim) aimControl.reset();
    this.emit();
  }

  subscribe = (l: Listener): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  setSender(fn: ((msg: ClientMessage) => void) | null): void {
    this.sender = fn;
    if (this.driveAim) aimControl.setSender(fn);
  }
  send(msg: ClientMessage): void {
    this.sender?.(msg);
  }

  /** The HUD asks, the scene obeys. */
  onCamera(handler: ((cmd: CameraCommand) => void) | null): void {
    this.cameraHandler = handler;
  }
  camera(cmd: CameraCommand): void {
    this.cameraHandler?.(cmd);
  }

  private addDirty(span: Span): void {
    this.dirty = this.dirty
      ? { from: Math.min(this.dirty.from, span.from), to: Math.max(this.dirty.to, span.to) }
      : span;
  }

  /** Our terrain is behind the server's. Ask for all of it again, once, until it arrives. */
  private requestResync(): void {
    if (this.resyncPending) return;
    this.resyncPending = true;
    this.sender?.({ type: 'resync' });
    setTimeout(() => (this.resyncPending = false), 3000); // if the answer never comes, allow another ask
  }

  private emit(): void {
    this.listeners.forEach((l) => l());
  }
}

export const matchStore = new MatchStore();

export const useMatchState = (): MatchSnapshot | null =>
  useSyncExternalStore(matchStore.subscribe, matchStore.getState);
export const useMatchInit = (): MatchInit | null =>
  useSyncExternalStore(matchStore.subscribe, matchStore.getInit);
