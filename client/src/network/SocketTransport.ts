import { io, type Socket } from 'socket.io-client';
import type { ClientMessage, ServerMessage } from '@irondune/shared';
import type { Transport } from './Transport';

/** Free hosting can take about a minute to wake from sleep, so be patient. */
const CONNECT_TIMEOUT_MS = 75_000;

class SocketTransport implements Transport {
  readonly kind = 'online' as const;
  private readonly listeners = new Set<(msg: ServerMessage) => void>();

  constructor(private readonly socket: Socket) {
    socket.on('msg', (msg: ServerMessage) => this.listeners.forEach((l) => l(msg)));
    socket.on('disconnect', () => {
      this.listeners.forEach((l) => l({ type: 'left', reason: 'connection_lost' }));
    });
  }

  send(msg: ClientMessage): void {
    this.socket.emit('msg', msg);
  }

  subscribe(listener: (msg: ServerMessage) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  close(): void {
    this.listeners.clear();
    this.socket.disconnect();
  }
}

export function connectSocket(url: string): Promise<Transport> {
  return new Promise((resolve, reject) => {
    const socket = io(url, { reconnection: false, timeout: CONNECT_TIMEOUT_MS });
    const timer = setTimeout(() => fail(), CONNECT_TIMEOUT_MS);
    const fail = () => {
      clearTimeout(timer);
      socket.disconnect();
      reject(new Error(`Could not reach the game server at ${url}. Check the address in Settings.`));
    };
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(new SocketTransport(socket));
    });
    socket.once('connect_error', fail);
  });
}
