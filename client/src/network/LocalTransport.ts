import { RoomManager, type ClientMessage, type ServerMessage } from '@irondune/shared';
import type { LinkStatus, Transport } from './Transport';

const LOCAL_CONN = 'local-player';

/**
 * Offline mode. Runs the exact same RoomManager (and, in later phases, the same match engine
 * and bot AI) that the Node server runs, inside the browser. Messages are delivered
 * asynchronously so the UI behaves as it would over a real connection.
 */
export class LocalTransport implements Transport {
  readonly kind = 'local' as const;
  private readonly listeners = new Set<(msg: ServerMessage) => void>();
  private readonly manager = new RoomManager((_connId, msg) => {
    // Over a real connection the terrain is copied by the wire. Do the same here, so the client's terrain is its own.
    const out = msg.type === 'matchInit' ? { ...msg, init: structuredClone(msg.init) } : msg;
    queueMicrotask(() => this.listeners.forEach((l) => l(out)));
  });

  private lastTick = performance.now();
  private readonly timer = setInterval(() => {
    const now = performance.now();
    this.manager.tick(now - this.lastTick);
    this.lastTick = now;
  }, 33);

  send(msg: ClientMessage): void {
    queueMicrotask(() => this.manager.handle(LOCAL_CONN, msg));
  }

  subscribe(listener: (msg: ServerMessage) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Offline never drops. */
  onStatus(_listener: (status: LinkStatus) => void): () => void {
    return () => undefined;
  }

  close(): void {
    clearInterval(this.timer);
    this.manager.disconnect(LOCAL_CONN);
    this.listeners.clear();
  }
}
