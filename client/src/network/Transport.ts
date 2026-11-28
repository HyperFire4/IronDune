import type { ClientMessage, ServerMessage } from '@irondune/shared';

/**
 * The only thing the UI knows about networking. Two implementations:
 *  - SocketTransport: real multiplayer through the Node server.
 *  - LocalTransport: runs the same authoritative rules inside the browser (offline vs bots).
 */
export interface Transport {
  readonly kind: 'online' | 'local';
  send(msg: ClientMessage): void;
  subscribe(listener: (msg: ServerMessage) => void): () => void;
  close(): void;
}
