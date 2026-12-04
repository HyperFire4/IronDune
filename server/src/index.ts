import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { RoomManager, parseClientMessage, type ServerMessage } from '@irondune/shared';

const PORT = Number(process.env.PORT ?? 3001);

/**
 * Which websites may talk to this server (comma separated).
 * Dev default is the Vite dev server. Use "*" to allow anything (LAN testing).
 */
const ORIGINS = (process.env.CLIENT_ORIGIN ?? 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map((s) => s.trim().replace(/\/$/, ''))
  .filter(Boolean);

const http = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
    res.end(JSON.stringify({ ok: true, rooms: manager.roomCount }));
    return;
  }
  res.writeHead(404).end();
});

const io = new Server(http, {
  cors: { origin: ORIGINS.includes('*') ? true : ORIGINS },
  maxHttpBufferSize: 10_000, // our messages are tiny; reject anything large
  // Notice dead connections within about 15 seconds. The player's seat is held for a while
  // afterwards (see RECONNECT in shared), so a slow phone does not lose its match.
  pingInterval: 8_000,
  pingTimeout: 7_000,
});

const manager = new RoomManager((connId: string, msg: ServerMessage) => {
  io.to(connId).emit('msg', msg);
});

// Drives every running match. Uses real elapsed time so a slow tick never slows the game.
let lastTick = Date.now();
setInterval(() => {
  const now = Date.now();
  manager.tick(now - lastTick);
  lastTick = now;
}, 33);

io.on('connection', (socket) => {
  socket.on('msg', (raw: unknown) => {
    const msg = parseClientMessage(raw);
    if (!msg) {
      socket.emit('msg', { type: 'error', code: 'bad_request', message: 'Malformed request.' } satisfies ServerMessage);
      return;
    }
    manager.handle(socket.id, msg);
  });
  socket.on('disconnect', () => manager.disconnect(socket.id));
});

http.listen(PORT, () => {
  console.log(`[irondune] server listening on :${PORT}`);
  console.log(`[irondune] allowed origins: ${ORIGINS.join(', ')}`);
});
