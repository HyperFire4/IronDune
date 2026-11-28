import { useSyncExternalStore } from 'react';
import type { ClientMessage, MatchInit, MatchSnapshot } from '@irondune/shared';

export type CameraCommand = { type: 'zoom'; factor: number } | { type: 'follow' };

type Listener = () => void;

/**
 * Where live match data lands. The network layer writes to it; the Phaser scene reads it every
 * frame, and React reads it for the HUD. Phaser never talks to React directly, and neither knows
 * about sockets. Keeping this seam small is what lets offline and online matches share all rendering.
 */
class MatchStore {
  private initData: MatchInit | null = null;
  private stateData: MatchSnapshot | null = null;
  private readonly listeners = new Set<Listener>();
  private sender: ((msg: ClientMessage) => void) | null = null;
  private cameraHandler: ((cmd: CameraCommand) => void) | null = null;

  getInit = (): MatchInit | null => this.initData;
  getState = (): MatchSnapshot | null => this.stateData;

  setInit(init: MatchInit): void {
    this.initData = init;
    this.stateData = null;
    this.emit();
  }

  setState(state: MatchSnapshot): void {
    // Ignore anything older than what we already show (packets can arrive out of order).
    if (this.stateData && state.seq < this.stateData.seq) return;
    this.stateData = state;
    this.emit();
  }

  reset(): void {
    if (!this.initData && !this.stateData) return;
    this.initData = null;
    this.stateData = null;
    this.emit();
  }

  subscribe = (l: Listener): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  setSender(fn: ((msg: ClientMessage) => void) | null): void {
    this.sender = fn;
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

  private emit(): void {
    this.listeners.forEach((l) => l());
  }
}

export const matchStore = new MatchStore();

export const useMatchState = (): MatchSnapshot | null =>
  useSyncExternalStore(matchStore.subscribe, matchStore.getState);
export const useMatchInit = (): MatchInit | null =>
  useSyncExternalStore(matchStore.subscribe, matchStore.getInit);
