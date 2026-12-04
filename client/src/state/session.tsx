import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import { RECONNECT, type ClientMessage, type RoomSnapshot, type ServerMessage } from '@irondune/shared';
import { getServerUrl } from '../network/config';
import { LocalTransport } from '../network/LocalTransport';
import { connectSocket } from '../network/SocketTransport';
import { matchStore } from '../network/matchStore';
import { getSettings } from './settings';
import { resumeTicket, type ResumeTicket } from '../network/resume';
import type { LinkStatus, Transport } from '../network/Transport';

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

/** Set while an online connection has dropped and is being retried. */
export interface Reconnecting {
  since: number;
  /** When the server stops holding our seat (ms since 1970). */
  giveUpAt: number;
}

interface SessionApi {
  room: RoomSnapshot | null;
  playerId: string | null;
  /** 'local' = offline practice room, 'online' = real multiplayer. */
  kind: 'local' | 'online' | null;
  busy: Busy | null;
  notice: Notice | null;
  reconnecting: Reconnecting | null;
  startSolo: (name: string) => void;
  createRoom: (name: string) => Promise<void>;
  joinRoom: (code: string, name: string, spectate?: boolean) => Promise<void>;
  /** Take back a seat in an online match after the page was closed or reloaded. */
  rejoin: (ticket: ResumeTicket) => Promise<void>;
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
  const [reconnecting, setReconnecting] = useState<Reconnecting | null>(null);
  const transport = useRef<Transport | null>(null);
  const unsubscribe = useRef<(() => void)[]>([]);
  const joined = useRef(false);
  const noticeId = useRef(0);
  const connectToken = useRef(0);
  /** Who we are on the server, for taking the seat back after a drop. */
  const seat = useRef<{ url: string; code: string; playerId: string; token: string } | null>(null);
  const giveUp = useRef<ReturnType<typeof setTimeout> | null>(null);
  const linkDown = useRef(false);

  const say = useCallback((tone: Notice['tone'], text: string) => {
    noticeId.current += 1;
    setNotice({ id: noticeId.current, tone, text });
  }, []);

  const clearGiveUp = () => {
    if (giveUp.current) clearTimeout(giveUp.current);
    giveUp.current = null;
  };

  const teardown = useCallback(() => {
    unsubscribe.current.forEach((u) => u());
    unsubscribe.current = [];
    transport.current?.close();
    transport.current = null;
    joined.current = false;
    seat.current = null;
    linkDown.current = false;
    clearGiveUp();
    matchStore.setSender(null);
    matchStore.setSelf(null);
    matchStore.reset();
    setRoom(null);
    setPlayerId(null);
    setKind(null);
    setBusy(null);
    setReconnecting(null);
  }, []);

  const attach = useCallback(
    (t: Transport, url?: string) => {
      transport.current = t;
      matchStore.setSender((m) => t.send(m));
      setKind(t.kind);
      const offMsg = t.subscribe((msg: ServerMessage) => {
        switch (msg.type) {
          case 'joined':
            joined.current = true;
            linkDown.current = false;
            clearGiveUp();
            setReconnecting(null);
            matchStore.setSelf(msg.playerId);
            setPlayerId(msg.playerId);
            setRoom(msg.room);
            setBusy(null);
            if (t.kind === 'online' && url) {
              seat.current = { url, code: msg.room.code, playerId: msg.playerId, token: msg.token };
              resumeTicket.save({ ...seat.current, inMatch: msg.room.status === 'in-match' });
            }
            break;
          case 'room':
            if (msg.room.status === 'lobby') matchStore.reset();
            setRoom(msg.room);
            if (seat.current) resumeTicket.touch(msg.room.status === 'in-match');
            break;
          case 'matchInit':
            matchStore.setInit(msg.init);
            break;
          case 'match':
            matchStore.setState(msg.state);
            break;
          case 'left':
            resumeTicket.clear();
            teardown();
            if (msg.reason === 'kicked') say('info', 'The host removed you from the room.');
            if (msg.reason === 'connection_lost') say('error', 'Lost connection to the server.');
            break;
          case 'error':
            if (msg.code === 'resume_failed') {
              resumeTicket.clear();
              teardown();
              say('error', msg.message);
              break;
            }
            if (linkDown.current) break; // stale complaints from before the seat was taken back
            say('error', msg.message);
            if (!joined.current) teardown();
            break;
        }
      });
      const offStatus = t.onStatus((status: LinkStatus) => {
        if (status === 'reconnecting') {
          if (!joined.current || linkDown.current) return;
          linkDown.current = true;
          matchStore.send({ type: 'input', move: 0 });
          const giveUpAt = Date.now() + RECONNECT.graceSeconds * 1000;
          setReconnecting({ since: Date.now(), giveUpAt });
          clearGiveUp();
          giveUp.current = setTimeout(() => {
            resumeTicket.clear();
            teardown();
            say('error', 'Could not get back to the server in time. The match went on without you.');
          }, RECONNECT.graceSeconds * 1000);
        } else if (seat.current && linkDown.current) {
          const { code, playerId: id, token } = seat.current;
          t.send({ type: 'resume', code, playerId: id, token });
        }
      });
      unsubscribe.current = [offMsg, offStatus];
    },
    [say, teardown],
  );

  // Keep the "last connected" time fresh, so a reload soon after a drop can still offer to rejoin.
  useEffect(() => {
    if (kind !== 'online') return;
    const id = setInterval(() => {
      if (!linkDown.current) resumeTicket.touch();
    }, 5000);
    const onHide = () => {
      if (!linkDown.current) resumeTicket.touch();
    };
    window.addEventListener('pagehide', onHide);
    return () => {
      clearInterval(id);
      window.removeEventListener('pagehide', onHide);
    };
  }, [kind]);

  const goOnline = useCallback(
    async (first: ClientMessage, url = getServerUrl(), label = 'Connecting to the server') => {
      if (transport.current) return;
      const token = ++connectToken.current;
      setBusy({ label, since: Date.now(), online: true });
      try {
        const t = await connectSocket(url);
        if (token !== connectToken.current) { t.close(); return; } // cancelled while waiting
        attach(t, url);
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
      reconnecting,
      startSolo: (name) => {
        if (transport.current) return;
        const t = new LocalTransport();
        attach(t);
        t.send({ type: 'create', name, withBot: true, settings: { maxPlayers: 2 }, tankClass: getSettings().tankClass });
      },
      createRoom: (name) => goOnline({ type: 'create', name, tankClass: getSettings().tankClass }),
      joinRoom: (code, name, spectate) => goOnline(spectate ? { type: 'join', code, name, spectate: true } : { type: 'join', code, name, tankClass: getSettings().tankClass }),
      rejoin: (t) => goOnline({ type: 'resume', code: t.code, playerId: t.playerId, token: t.token }, t.url, 'Rejoining your match'),
      send: (msg) => transport.current?.send(msg),
      leaveRoom: () => {
        transport.current?.send({ type: 'leave' });
        resumeTicket.clear();
        // The transport answers with 'left'; tear down right away so the UI never lingers.
        teardown();
      },
      cancelConnect: () => {
        connectToken.current += 1;
        setBusy(null);
      },
      dismissNotice: () => setNotice(null),
    }),
    [room, playerId, kind, busy, notice, reconnecting, attach, goOnline, teardown],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
