import type { ClientMessage, ServerMessage } from '@irondune/shared';

/** 'online' = talking to the server. 'reconnecting' = the connection dropped and is being retried. */
export type LinkStatus = 'online' | 'reconnecting';

/**
 * The only thing the UI knows about networking. Two implementations:
 *  - SocketTransport: real multiplayer through the Node server.
 *  - LocalTransport: runs the same authoritative rules inside the browser (offline vs bots).
 */
export interface Transport {
  readonly kind: 'online' | 'local';
  send(msg: ClientMessage): void;
  subscribe(listener: (msg: ServerMessage) => void): () => void;
  /** Connection drops and comes back. The offline transport never drops, so it never calls this. */
  onStatus(listener: (status: LinkStatus) => void): () => void;
  close(): void;
}
