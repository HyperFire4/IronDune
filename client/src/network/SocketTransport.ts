import { io, type Socket } from 'socket.io-client';
import type { ClientMessage, ServerMessage } from '@irondune/shared';
import type { LinkStatus, Transport } from './Transport';

/** Free hosting can take about a minute to wake from sleep, so be patient. */
const CONNECT_TIMEOUT_MS = 75_000;

/**
 * A Socket.IO connection that keeps trying to come back when it drops (phone asleep, Wi-Fi blip,
 * server restart). The session hears 'reconnecting' and then 'online' again, and asks the server
 * for its seat back.
 */
class SocketTransport implements Transport {
  readonly kind = 'online' as const;
  private readonly listeners = new Set<(msg: ServerMessage) => void>();
  private readonly statusListeners = new Set<(s: LinkStatus) => void>();
  private closed = false;

  constructor(private readonly socket: Socket) {
    socket.on('msg', (msg: ServerMessage) => this.listeners.forEach((l) => l(msg)));
    socket.on('disconnect', (reason) => {
      if (this.closed) return;
      this.statusListeners.forEach((l) => l('reconnecting'));
      // The server closed us on purpose (e.g. it restarted): Socket.IO will not retry by itself.
      if (reason === 'io server disconnect') socket.connect();
    });
    socket.on('connect', () => {
      if (!this.closed) this.statusListeners.forEach((l) => l('online'));
    });
    document.addEventListener('visibilitychange', this.onVisible);
    window.addEventListener('online', this.onVisible);
  }

  /** Coming back to the tab (or the network coming back): try at once instead of waiting for the next retry. */
  private readonly onVisible = () => {
    if (!this.closed && document.visibilityState === 'visible' && !this.socket.connected) this.socket.connect();
  };

  send(msg: ClientMessage): void {
    // While disconnected, drop messages instead of queueing them: aim and input go stale fast,
    // and the seat has to be taken back (resume) before anything else counts.
    if (this.socket.connected) this.socket.emit('msg', msg);
  }

  subscribe(listener: (msg: ServerMessage) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onStatus(listener: (status: LinkStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  close(): void {
    this.closed = true;
    this.listeners.clear();
    this.statusListeners.clear();
    document.removeEventListener('visibilitychange', this.onVisible);
    window.removeEventListener('online', this.onVisible);
    this.socket.disconnect();
  }
}

/** Connects, retrying quietly while a sleeping free server wakes up, for up to about a minute. */
export function connectSocket(url: string): Promise<Transport> {
  return new Promise((resolve, reject) => {
    const socket = io(url, {
      reconnection: true,
      reconnectionDelay: 800,
      reconnectionDelayMax: 4000,
      randomizationFactor: 0.3,
      timeout: 20_000,
    });
    const timer = setTimeout(() => fail(), CONNECT_TIMEOUT_MS);
    const fail = () => {
      clearTimeout(timer);
      socket.off('connect', ok);
      socket.disconnect();
      reject(new Error(`Could not reach the game server at ${url}. Check the address in Settings.`));
    };
    const ok = () => {
      clearTimeout(timer);
      socket.off('connect', ok);
      resolve(new SocketTransport(socket));
    };
    socket.on('connect', ok);
  });
}
