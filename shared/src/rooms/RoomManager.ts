import {
  BOT_NAMES, DEFAULT_CLASS, DEFAULT_SETTINGS, TANK_CLASS_IDS, type TankClassId, LIMITS, RECONNECT, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, randomMapId,
} from '../constants';
import {
  applySettingsPatch, checkStart, combatants, pickTeam, reconcileTeams, roomCapacity,
  sanitizeName, teamCounts,
} from '../gameRules/lobby';
import type { ClientMessage, ErrorCode, ServerMessage } from '../protocol/messages';
import { BotBrain } from '../match/bot';
import { Match } from '../match/Match';
import type { PlayerInfo, PlayerRole, RoomSettings, RoomSnapshot, RoomStatus, TeamId } from '../types';

export type SendFn = (connId: string, msg: ServerMessage) => void;

interface Room {
  code: string;
  hostId: string;
  status: RoomStatus;
  settings: RoomSettings;
  players: PlayerInfo[];
  /** playerId -> connection id. Bots, and players whose connection dropped, have none. */
  conns: Map<string, string>;
  /** playerId -> secret that lets that player take their seat back after a dropped connection. */
  tokens: Map<string, string>;
  /** playerId -> seconds left before a dropped player is removed for good. */
  away: Map<string, number>;
  /** Seconds the current player has been away during their turn. */
  awayTurn: number;
  /** Spectators who chose to watch (they are not given a seat when the match ends). */
  watchers: Set<string>;
  match: Match | null;
  brains: Map<string, BotBrain>;
  sendAcc: number;
  pending: boolean;
}

interface Session {
  roomCode: string;
  playerId: string;
}

type Msg<T extends ClientMessage['type']> = Extract<ClientMessage, { type: T }>;
/** While something moves, send snapshots at most this often (seconds). About 20 a second keeps motion smooth. */
const SEND_EVERY = 0.05;

/**
 * Authoritative room state. It knows nothing about sockets: it receives messages
 * and calls `send`. The Node server plugs Socket.IO into it; the browser's offline
 * "vs bot" mode plugs a direct function call into it. Same rules either way.
 */
export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly sessions = new Map<string, Session>();
  private idCounter = 0;

  constructor(
    private readonly send: SendFn,
    private readonly random: () => number = Math.random,
  ) {}

  get roomCount(): number {
    return this.rooms.size;
  }

  handle(connId: string, msg: ClientMessage): void {
    switch (msg.type) {
      case 'create': return this.onCreate(connId, msg);
      case 'join': return this.onJoin(connId, msg);
      case 'resume': return this.onResume(connId, msg);
      case 'setRole': return this.onSetRole(connId, msg);
      case 'leave': return this.onLeave(connId);
      case 'setReady': return this.onSetReady(connId, msg);
      case 'setTeam': return this.onSetTeam(connId, msg);
      case 'shuffleTeams': return this.onShuffleTeams(connId);
      case 'updateSettings': return this.onUpdateSettings(connId, msg);
      case 'addBot': return this.onAddBot(connId, msg);
      case 'removeBot': return this.onRemoveBot(connId, msg);
      case 'kick': return this.onKick(connId, msg);
      case 'startMatch': return this.onStartMatch(connId);
      case 'returnToLobby': return this.onReturnToLobby(connId);
      case 'rematch': return this.onRematch(connId);
      case 'input': return this.onInput(connId, msg);
      case 'aim': return this.onAim(connId, msg);
      case 'fire': return this.onFire(connId, msg);
      case 'resync': return this.onResync(connId);
      case 'endTurn': return this.onEndTurn(connId);
      case 'setClass': return this.onSetClass(connId, msg);
      case 'ability': return this.onAbility(connId, msg);
      case 'steer': return this.onSteer(connId, msg);
    }
  }

  /**
   * Call when a connection drops. The player keeps their seat for RECONNECT.graceSeconds,
   * so a phone that went to sleep or a flaky network can come back with 'resume'.
   */
  disconnect(connId: string): void {
    const session = this.sessions.get(connId);
    if (!session) return;
    this.sessions.delete(connId);
    const room = this.rooms.get(session.roomCode);
    const me = room?.players.find((p) => p.id === session.playerId);
    if (!room || !me) return;
    if (room.conns.get(me.id) !== connId) return; // an old connection this player already replaced
    room.conns.delete(me.id);
    me.connected = false;
    me.ready = false;
    room.away.set(me.id, RECONNECT.graceSeconds);
    room.match?.setMove(me.id, 0);
    this.broadcast(room);
  }

  // ---------------------------------------------------------------- handlers

  private onCreate(connId: string, msg: Msg<'create'>): void {
    if (this.sessions.has(connId)) {
      return this.err(connId, 'already_in_room', 'Leave your current room first.');
    }
    const room: Room = {
      code: this.newCode(),
      hostId: '',
      status: 'lobby',
      settings: applySettingsPatch(DEFAULT_SETTINGS, msg.settings ?? {}),
      players: [],
      conns: new Map(),
      match: null,
      brains: new Map(),
      sendAcc: 0,
      pending: false,
      tokens: new Map(),
      away: new Map(),
      awayTurn: 0,
      watchers: new Set(),
    };
    const host = this.addHuman(room, connId, msg.name, 'player', msg.tankClass);
    room.hostId = host.id;
    this.rooms.set(room.code, room);
    if (msg.withBot) this.addBot(room);
    this.sendJoined(room, connId, host.id);
  }

  private onJoin(connId: string, msg: Msg<'join'>): void {
    if (this.sessions.has(connId)) {
      return this.err(connId, 'already_in_room', 'Leave your current room first.');
    }
    const room = this.rooms.get(msg.code.trim().toUpperCase());
    if (!room) return this.err(connId, 'not_found', 'No room with that code. Check it and try again.');

    let role: PlayerRole;
    if (msg.spectate) {
      if (room.players.filter((p) => p.role === 'spectator').length >= LIMITS.maxSpectators) {
        return this.err(connId, 'room_full', 'That room has no spectator seats left.');
      }
      role = 'spectator';
    } else if (room.status === 'lobby') {
      if (combatants(room.players).length >= roomCapacity(room.settings)) {
        return this.err(connId, 'room_full', 'That room is full.');
      }
      role = 'player';
    } else {
      // Matches in progress never gain combatants: late joiners watch.
      const spectators = room.players.filter((p) => p.role === 'spectator').length;
      if (spectators >= LIMITS.maxSpectators) {
        return this.err(connId, 'room_full', 'That match has no spectator seats left.');
      }
      role = 'spectator';
    }
    const player = this.addHuman(room, connId, msg.name, role, msg.tankClass);
    if (msg.spectate) room.watchers.add(player.id);
    this.sendMatch(room, connId);
    this.sendJoined(room, connId, player.id);
    this.broadcast(room, connId);
  }

  /** A player whose connection dropped comes back and takes their seat again. */
  private onResume(connId: string, msg: Msg<'resume'>): void {
    if (this.sessions.has(connId)) {
      return this.err(connId, 'already_in_room', 'Leave your current room first.');
    }
    const room = this.rooms.get(msg.code.trim().toUpperCase());
    const me = room?.players.find((p) => p.id === msg.playerId && !p.isBot);
    if (!room || !me || room.tokens.get(me.id) !== msg.token) {
      return this.err(connId, 'resume_failed', 'That match has ended or the server restarted, so your seat is gone.');
    }
    // The old connection may not have noticed it is dead yet. It no longer speaks for this player.
    const old = room.conns.get(me.id);
    if (old) this.sessions.delete(old);
    room.conns.set(me.id, connId);
    room.away.delete(me.id);
    me.connected = true;
    this.sessions.set(connId, { roomCode: room.code, playerId: me.id });
    this.sendMatch(room, connId);
    this.sendJoined(room, connId, me.id);
    this.broadcast(room, connId);
  }

  /** Lobby only: a player stands up to watch, or a watcher takes a free seat. */
  private onSetRole(connId: string, msg: Msg<'setRole'>): void {
    const ctx = this.ctx(connId);
    if (!ctx) return;
    const { room, me } = ctx;
    if (room.status !== 'lobby') return this.err(connId, 'bad_state', 'You can only switch between playing and watching in the lobby.');
    if (me.role === msg.role) return;
    if (msg.role === 'spectator') {
      if (room.players.filter((p) => p.role === 'spectator').length >= LIMITS.maxSpectators) {
        return this.err(connId, 'room_full', 'No spectator seats left.');
      }
      me.role = 'spectator';
      me.team = null;
      me.ready = false;
      room.watchers.add(me.id);
    } else {
      if (combatants(room.players).length >= roomCapacity(room.settings)) {
        return this.err(connId, 'room_full', 'There is no free seat. The host can make the room bigger.');
      }
      me.role = 'player';
      me.team = pickTeam(room.players, room.settings);
      me.ready = false;
      room.watchers.delete(me.id);
    }
    this.broadcast(room);
  }

  private onLeave(connId: string): void {
    const s = this.sessions.get(connId);
    if (!s) return;
    this.sessions.delete(connId);
    const room = this.rooms.get(s.roomCode);
    if (room) this.removePlayer(room, s.playerId);
    this.send(connId, { type: 'left', reason: 'left' });
  }

  private onSetReady(connId: string, msg: Msg<'setReady'>): void {
    const ctx = this.ctx(connId);
    if (!ctx) return;
    const { room, me } = ctx;
    if (room.status !== 'lobby' || me.role !== 'player') {
      return this.err(connId, 'bad_state', 'You can only get ready in the lobby.');
    }
    me.ready = msg.ready;
    this.broadcast(room);
  }

  private onSetTeam(connId: string, msg: Msg<'setTeam'>): void {
    const ctx = this.ctx(connId);
    if (!ctx) return;
    const { room, me } = ctx;
    if (room.status !== 'lobby' || room.settings.mode !== 'team') {
      return this.err(connId, 'bad_state', 'Teams can only be changed in the lobby of a team game.');
    }
    // v1.8: the host can move anyone. Everyone else moves only themselves.
    const movingOther = msg.playerId !== undefined && msg.playerId !== me.id;
    if ((movingOther || msg.swapWith !== undefined) && me.id !== room.hostId) {
      return this.err(connId, 'not_host', 'Only the host can rearrange teams.');
    }
    const who = movingOther ? room.players.find((p) => p.id === msg.playerId) : me;
    if (!who || who.role !== 'player') return this.err(connId, 'bad_state', 'Only players can be on a team.');
    if (who.team === msg.team) return;
    const unready = (p: PlayerInfo) => {
      if (p.id !== room.hostId && !p.isBot) p.ready = false;
    };
    if (msg.swapWith !== undefined) {
      const other = room.players.find((p) => p.id === msg.swapWith);
      if (!other || other.role !== 'player' || other.team !== msg.team) {
        return this.err(connId, 'bad_state', 'That player is not on that team.');
      }
      other.team = who.team;
      who.team = msg.team;
      unready(who);
      unready(other);
      this.broadcast(room);
      return;
    }
    if (teamCounts(room.players)[msg.team] >= room.settings.teamSizes[msg.team]) {
      return this.err(connId, 'team_full', 'That team is full.');
    }
    who.team = msg.team;
    unready(who);
    this.broadcast(room);
  }

  /** v1.8: the host deals everyone out into random teams, as even as the team sizes allow. */
  private onShuffleTeams(connId: string): void {
    const ctx = this.hostCtx(connId);
    if (!ctx) return;
    const { room } = ctx;
    if (room.status !== 'lobby' || room.settings.mode !== 'team') {
      return this.err(connId, 'bad_state', 'Teams can only be shuffled in the lobby of a team game.');
    }
    const seated = combatants(room.players);
    for (let i = seated.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.random() * (i + 1));
      [seated[i], seated[j]] = [seated[j]!, seated[i]!];
    }
    const left = { ...room.settings.teamSizes };
    seated.forEach((p, i) => {
      // Alternate blue, red, blue... skipping a team once it is full.
      let t: TeamId = i % 2 === 0 ? 'blue' : 'red';
      if (left[t] <= 0) t = t === 'blue' ? 'red' : 'blue';
      left[t] -= 1;
      if (p.team !== t) {
        p.team = t;
        if (p.id !== room.hostId && !p.isBot) p.ready = false;
      }
    });
    this.broadcast(room);
  }

  private onUpdateSettings(connId: string, msg: Msg<'updateSettings'>): void {
    const ctx = this.hostCtx(connId);
    if (!ctx) return;
    const { room } = ctx;
    if (room.status !== 'lobby') {
      return this.err(connId, 'bad_state', 'Settings are locked while a match is running.');
    }
    const next = applySettingsPatch(room.settings, msg.settings);
    if (JSON.stringify(next) === JSON.stringify(room.settings)) return;
    if (combatants(room.players).length > roomCapacity(next)) {
      return this.err(connId, 'too_many_players', 'Too many players for that size. Remove someone first.');
    }
    const trial = room.players.map((p) => ({ ...p }));
    if (!reconcileTeams(trial, next)) {
      return this.err(connId, 'too_many_players', 'The players cannot fit into those teams.');
    }
    room.players = trial;
    room.settings = next;
    // Everyone re-confirms after the rules change.
    for (const p of room.players) if (!p.isBot && p.id !== room.hostId) p.ready = false;
    this.broadcast(room);
  }

  private onAddBot(connId: string, msg: Msg<'addBot'>): void {
    const ctx = this.hostCtx(connId);
    if (!ctx) return;
    const { room } = ctx;
    if (room.status !== 'lobby') return this.err(connId, 'bad_state', 'Bots can only be added in the lobby.');
    if (!this.addBot(room, msg.team)) return this.err(connId, 'room_full', 'No free slots for another bot.');
    this.broadcast(room);
  }

  private onRemoveBot(connId: string, msg: Msg<'removeBot'>): void {
    const ctx = this.hostCtx(connId);
    if (!ctx) return;
    const { room } = ctx;
    if (room.status !== 'lobby') return this.err(connId, 'bad_state', 'Bots can only be removed in the lobby.');
    const bot = room.players.find((p) => p.id === msg.botId && p.isBot);
    if (!bot) return this.err(connId, 'not_found', 'That bot is not in this room.');
    room.players = room.players.filter((p) => p !== bot);
    this.broadcast(room);
  }

  private onKick(connId: string, msg: Msg<'kick'>): void {
    const ctx = this.hostCtx(connId);
    if (!ctx) return;
    const { room, me } = ctx;
    const target = room.players.find((p) => p.id === msg.playerId);
    if (!target || target.isBot || target.id === me.id) {
      return this.err(connId, 'bad_request', 'You cannot remove that player.');
    }
    const targetConn = room.conns.get(target.id);
    if (targetConn) this.sessions.delete(targetConn);
    this.removePlayer(room, target.id);
    if (targetConn) this.send(targetConn, { type: 'left', reason: 'kicked' });
  }

  private onStartMatch(connId: string): void {
    const ctx = this.hostCtx(connId);
    if (!ctx) return;
    const { room } = ctx;
    if (room.status !== 'lobby') return this.err(connId, 'bad_state', 'A match is already running.');
    const check = checkStart(this.snapshot(room));
    if (!check.ok) return this.err(connId, 'cannot_start', check.reason);
    this.beginMatch(room);
  }

  /** Host, match over: play again with whoever is still here. Nobody has to ready up again. */
  private onRematch(connId: string): void {
    const ctx = this.hostCtx(connId);
    if (!ctx) return;
    const { room } = ctx;
    if (room.status !== 'in-match' || room.match?.phase !== 'over') {
      return this.err(connId, 'bad_state', 'The match is not over yet.');
    }
    const check = checkStart({ ...this.snapshot(room), players: this.snapshot(room).players.map((p) => ({ ...p, ready: true })) });
    if (!check.ok) return this.err(connId, 'cannot_start', check.reason);
    this.beginMatch(room);
  }

  private beginMatch(room: Room): void {
    room.status = 'in-match';
    // v1.5 Random map: pick one now (a new one for every rematch) and show everyone which it is.
    if (room.settings.randomMap) room.settings = { ...room.settings, mapId: randomMapId(this.random) };
    room.match = new Match(
      combatants(room.players).map((p) => ({ id: p.id, name: p.name, team: p.team, isBot: p.isBot, tankClass: p.tankClass })),
      room.settings,
      this.random,
    );
    room.brains.clear();
    room.sendAcc = 0;
    room.pending = false;
    room.awayTurn = 0;
    for (const c of room.conns.values()) {
      this.send(c, { type: 'matchInit', init: room.match.init });
      this.send(c, { type: 'match', state: room.match.snapshot() });
    }
    this.broadcast(room);
  }

  private onReturnToLobby(connId: string): void {
    const ctx = this.hostCtx(connId);
    if (!ctx) return;
    const { room } = ctx;
    if (room.status !== 'in-match') return;
    room.status = 'lobby';
    room.match = null;
    room.brains.clear();
    for (const p of room.players) if (!p.isBot) p.ready = false;
    // Late joiners who had to watch get a seat if there is space, in the order they arrived.
    for (const p of room.players) {
      if (p.role !== 'spectator' || room.watchers.has(p.id)) continue;
      if (combatants(room.players).length >= roomCapacity(room.settings)) break;
      p.role = 'player';
      p.team = pickTeam(room.players, room.settings);
    }
    this.broadcast(room);
  }

  private onInput(connId: string, msg: Msg<'input'>): void {
    const ctx = this.ctx(connId);
    if (!ctx) return;
    const { room, me } = ctx;
    if (!room.match || me.role !== 'player') return; // silently ignore: held keys can race a turn change
    room.match.setMove(me.id, msg.move);
  }

  private onAim(connId: string, msg: Msg<'aim'>): void {
    const ctx = this.ctx(connId);
    if (!ctx) return;
    const { room, me } = ctx;
    if (!room.match || me.role !== 'player') return;
    if (room.match.setAim(me.id, msg.angle, msg.power)) room.pending = true;
  }

  private onResync(connId: string): void {
    const ctx = this.ctx(connId);
    if (!ctx?.room.match) return;
    this.send(connId, { type: 'matchInit', init: ctx.room.match.init });
    this.send(connId, { type: 'match', state: ctx.room.match.snapshot() });
  }

  private onFire(connId: string, msg: Msg<'fire'>): void {
    const ctx = this.ctx(connId);
    if (!ctx) return;
    const { room, me } = ctx;
    if (!room.match || me.role !== 'player') return;
    if (room.match.fire(me.id, msg.ammo ?? 'standard')) room.pending = true;
  }

  /** Lobby: a player picks their class; the host may also pick for a bot. */
  private onSetClass(connId: string, msg: Msg<'setClass'>): void {
    const ctx = this.ctx(connId);
    if (!ctx) return;
    const { room, me } = ctx;
    if (room.status !== 'lobby') return this.err(connId, 'bad_state', 'Pick your tank before the match starts.');
    let who = me;
    if (msg.botId) {
      if (me.id !== room.hostId) return this.err(connId, 'not_host', 'Only the host can change a bot.');
      const bot = room.players.find((p) => p.id === msg.botId && p.isBot);
      if (!bot) return this.err(connId, 'not_found', 'That bot is not in this room.');
      who = bot;
    }
    if (who.tankClass === msg.tankClass) return;
    who.tankClass = msg.tankClass;
    this.broadcast(room);
  }

  private onAbility(connId: string, msg: Msg<'ability'>): void {
    const ctx = this.ctx(connId);
    if (!ctx) return;
    const { room, me } = ctx;
    if (!room.match || me.role !== 'player') return;
    if (room.match.useAbility(me.id, msg.ability)) room.pending = true;
  }

  private onSteer(connId: string, msg: Msg<'steer'>): void {
    const ctx = this.ctx(connId);
    if (!ctx) return;
    const { room, me } = ctx;
    if (!room.match || me.role !== 'player') return;
    if (room.match.steer(me.id, msg.x, msg.y)) room.pending = true;
  }

  private onEndTurn(connId: string): void {
    const ctx = this.ctx(connId);
    if (!ctx) return;
    const { room, me } = ctx;
    if (!room.match || me.role !== 'player') return;
    if (room.match.endTurn(me.id)) room.pending = true;
  }

  /**
   * Advance every running match. The host calls this about 30 times a second
   * with the real time elapsed since the previous call.
   */
  tick(dtMs: number): void {
    const real = Math.max(dtMs, 0) / 1000;
    const dt = Math.min(real, 0.1);
    for (const room of [...this.rooms.values()]) {
      // Seats held for dropped players run out in real time, whatever the match is doing.
      for (const [id, left] of [...room.away]) {
        if (left - real > 0) room.away.set(id, left - real);
        else this.removePlayer(room, id);
      }
      const match = room.match;
      if (!match || !this.rooms.has(room.code)) continue;
      // No player connected (everyone's phone is asleep): hold the match still until someone is back,
      // so the bots do not shoot sleeping players. Spectators alone do not keep it running.
      if (!room.players.some((p) => !p.isBot && p.role === 'player' && p.connected)) continue;
      const cur = match.current;
      if (cur && room.away.has(cur) && match.phase === 'aiming') {
        room.awayTurn += dt;
        if (room.awayTurn >= RECONNECT.awayTurnSeconds) {
          room.awayTurn = 0;
          if (match.endTurn(cur)) room.pending = true;
        }
      } else {
        room.awayTurn = 0;
      }
      for (const p of room.players) {
        if (!p.isBot || p.role !== 'player') continue;
        let brain = room.brains.get(p.id);
        if (!brain) {
          brain = new BotBrain(this.random);
          room.brains.set(p.id, brain);
        }
        brain.skill = room.settings.botSkill ?? 'normal';
        brain.update(match, p.id, dt);
      }
      if (match.tick(dt)) room.pending = true;
      room.sendAcc += dt;
      // Send quickly while things move, and at least once a second as a heartbeat.
      if ((room.pending && room.sendAcc >= SEND_EVERY) || room.sendAcc >= 1) {
        room.sendAcc = 0;
        room.pending = false;
        const state = match.snapshot();
        for (const c of room.conns.values()) this.send(c, { type: 'match', state });
      }
    }
  }

  // ----------------------------------------------------------------- helpers

  private addHuman(room: Room, connId: string, rawName: string, role: PlayerRole, tankClass: TankClassId = DEFAULT_CLASS): PlayerInfo {
    const player: PlayerInfo = {
      tankClass,
      id: this.newId('p'),
      name: this.uniqueName(room, sanitizeName(rawName)),
      isBot: false,
      role,
      team: role === 'player' ? pickTeam(room.players, room.settings) : null,
      ready: false,
      connected: true,
    };
    room.players.push(player);
    room.conns.set(player.id, connId);
    room.tokens.set(player.id, this.newToken());
    this.sessions.set(connId, { roomCode: room.code, playerId: player.id });
    return player;
  }

  private addBot(room: Room, preferredTeam?: 'blue' | 'red'): PlayerInfo | null {
    if (combatants(room.players).length >= roomCapacity(room.settings)) return null;
    const used = new Set(room.players.map((p) => p.name));
    const name = BOT_NAMES.find((n) => !used.has(n)) ?? `Bot ${room.players.length + 1}`;
    const bot: PlayerInfo = {
      // Bots pick a class at random, so every match meets a mix. The host can change it in the lobby.
      tankClass: TANK_CLASS_IDS[Math.floor(this.random() * TANK_CLASS_IDS.length)]!,
      id: this.newId('bot'),
      name,
      isBot: true,
      role: 'player',
      team: pickTeam(room.players, room.settings, preferredTeam),
      ready: true,
      connected: true,
    };
    room.players.push(bot);
    return bot;
  }

  /** A player leaves the room for good (left, kicked, or their held seat ran out). */
  private removePlayer(room: Room, playerId: string): void {
    room.conns.delete(playerId);
    room.tokens.delete(playerId);
    room.away.delete(playerId);
    room.watchers.delete(playerId);
    room.match?.removePlayer(playerId);
    room.players = room.players.filter((p) => p.id !== playerId);

    const humans = room.players.filter((p) => !p.isBot);
    if (humans.length === 0) {
      this.rooms.delete(room.code); // only bots left: nobody to play with
      return;
    }
    if (room.hostId === playerId) {
      // Prefer someone who is connected and playing.
      const pick = humans.find((p) => p.connected && p.role === 'player') ?? humans.find((p) => p.connected) ?? humans[0]!;
      room.hostId = pick.id;
    }
    this.broadcast(room);
  }

  private sendJoined(room: Room, connId: string, playerId: string): void {
    this.send(connId, { type: 'joined', playerId, room: this.snapshot(room), token: room.tokens.get(playerId) ?? '' });
  }

  /** Someone arriving mid-match (late joiner or a player coming back) gets the battlefield first. */
  private sendMatch(room: Room, connId: string): void {
    if (!room.match) return;
    this.send(connId, { type: 'matchInit', init: room.match.init });
    this.send(connId, { type: 'match', state: room.match.snapshot() });
  }

  private newToken(): string {
    const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
    if (c?.randomUUID) return c.randomUUID();
    let t = '';
    for (let i = 0; i < 4; i += 1) t += Math.floor(Math.random() * 0x100000000).toString(36);
    return t;
  }

  private uniqueName(room: Room, name: string): string {
    const taken = new Set(room.players.map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let n = 2; ; n += 1) {
      const candidate = `${name.slice(0, 13)} ${n}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }

  private ctx(connId: string): { room: Room; me: PlayerInfo } | null {
    const s = this.sessions.get(connId);
    const room = s && this.rooms.get(s.roomCode);
    const me = room?.players.find((p) => p.id === s!.playerId);
    if (!room || !me) {
      this.err(connId, 'bad_state', 'You are not in a room.');
      return null;
    }
    return { room, me };
  }

  private hostCtx(connId: string): { room: Room; me: PlayerInfo } | null {
    const c = this.ctx(connId);
    if (!c) return null;
    if (c.room.hostId !== c.me.id) {
      this.err(connId, 'not_host', 'Only the host can do that.');
      return null;
    }
    return c;
  }

  private snapshot(room: Room): RoomSnapshot {
    return {
      code: room.code,
      hostId: room.hostId,
      status: room.status,
      settings: { ...room.settings, teamSizes: { ...room.settings.teamSizes } },
      players: room.players.map((p) => ({ ...p })),
    };
  }

  private broadcast(room: Room, exceptConn?: string): void {
    for (const connId of room.conns.values()) {
      if (connId === exceptConn) continue;
      this.send(connId, { type: 'room', room: this.snapshot(room) });
    }
  }

  private err(connId: string, code: ErrorCode, message: string): void {
    this.send(connId, { type: 'error', code, message });
  }

  private newId(prefix: string): string {
    this.idCounter += 1;
    return `${prefix}${this.idCounter.toString(36)}${Math.floor(this.random() * 1e6).toString(36)}`;
  }

  private newCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
        code += ROOM_CODE_ALPHABET[Math.floor(this.random() * ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
  }
}
