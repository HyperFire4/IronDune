import {
  createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode,
} from 'react';
import type { ClientMessage, RoomSnapshot, ServerMessage } from '@irondune/shared';
import { getServerUrl } from '../network/config';
import { LocalTransport } from '../network/LocalTransport';
import { connectSocket } from '../network/SocketTransport';
import { matchStore } from '../network/matchStore';
import type { Transport } from '../network/Transport';

export interface Notice {
  id: number;
  tone: 'error' | 'info';
  text: string;
}

export interface Busy {
  label: string;
  since: number;
  online: boolean;
}

interface SessionApi {
  room: RoomSnapshot | null;
  playerId: string | null;
  /** 'local' = offline practice room, 'online' = real multiplayer. */
  kind: 'local' | 'online' | null;
  busy: Busy | null;
  notice: Notice | null;
  startSolo: (name: string) => void;
  createRoom: (name: string) => Promise<void>;
  joinRoom: (code: string, name: string) => Promise<void>;
  send: (msg: ClientMessage) => void;
  leaveRoom: () => void;
  cancelConnect: () => void;
  dismissNotice: () => void;
}

const Ctx = createContext<SessionApi | null>(null);

export function useSession(): SessionApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession must be used inside <SessionProvider>');
  return v;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [kind, setKind] = useState<'local' | 'online' | null>(null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const transport = useRef<Transport | null>(null);
  const unsubscribe = useRef<(() => void) | null>(null);
  const joined = useRef(false);
  const noticeId = useRef(0);
  const connectToken = useRef(0);

  const say = useCallback((tone: Notice['tone'], text: string) => {
    noticeId.current += 1;
    setNotice({ id: noticeId.current, tone, text });
  }, []);

  const teardown = useCallback(() => {
    unsubscribe.current?.();
    unsubscribe.current = null;
    transport.current?.close();
    transport.current = null;
    joined.current = false;
    matchStore.setSender(null);
    matchStore.setSelf(null);
    matchStore.reset();
    setRoom(null);
    setPlayerId(null);
    setKind(null);
    setBusy(null);
  }, []);

  const attach = useCallback(
    (t: Transport) => {
      transport.current = t;
      matchStore.setSender((m) => t.send(m));
      setKind(t.kind);
      unsubscribe.current = t.subscribe((msg: ServerMessage) => {
        switch (msg.type) {
          case 'joined':
            joined.current = true;
            matchStore.setSelf(msg.playerId);
            setPlayerId(msg.playerId);
            setRoom(msg.room);
            setBusy(null);
            break;
          case 'room':
            if (msg.room.status === 'lobby') matchStore.reset();
            setRoom(msg.room);
            break;
          case 'matchInit':
            matchStore.setInit(msg.init);
            break;
          case 'match':
            matchStore.setState(msg.state);
            break;
          case 'left':
            teardown();
            if (msg.reason === 'kicked') say('info', 'The host removed you from the room.');
            if (msg.reason === 'connection_lost') say('error', 'Lost connection to the server.');
            break;
          case 'error':
            say('error', msg.message);
            if (!joined.current) teardown();
            break;
        }
      });
    },
    [say, teardown],
  );

  const goOnline = useCallback(
    async (first: ClientMessage) => {
      if (transport.current) return;
      const token = ++connectToken.current;
      setBusy({ label: 'Connecting to the server', since: Date.now(), online: true });
      try {
        const t = await connectSocket(getServerUrl());
        if (token !== connectToken.current) { t.close(); return; } // cancelled while waiting
        attach(t);
        t.send(first);
      } catch (e) {
        if (token !== connectToken.current) return;
        setBusy(null);
        say('error', e instanceof Error ? e.message : 'Connection failed.');
      }
    },
    [attach, say],
  );

  const api = useMemo<SessionApi>(
    () => ({
      room,
      playerId,
      kind,
      busy,
      notice,
      startSolo: (name) => {
        if (transport.current) return;
        const t = new LocalTransport();
        attach(t);
        t.send({ type: 'create', name, withBot: true, settings: { maxPlayers: 2 } });
      },
      createRoom: (name) => goOnline({ type: 'create', name }),
      joinRoom: (code, name) => goOnline({ type: 'join', code, name }),
      send: (msg) => transport.current?.send(msg),
      leaveRoom: () => {
        transport.current?.send({ type: 'leave' });
        // The transport answers with 'left'; tear down right away so the UI never lingers.
        teardown();
      },
      cancelConnect: () => {
        connectToken.current += 1;
        setBusy(null);
      },
      dismissNotice: () => setNotice(null),
    }),
    [room, playerId, kind, busy, notice, attach, goOnline, teardown],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
