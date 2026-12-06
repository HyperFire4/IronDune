import {
  TANK_CLASSES, TANK_CLASS_IDS, TEAM_IDS, TEAM_LABEL, type TankClassId, combatants, roomCapacity, teamCounts,
  type ClientMessage, type PlayerInfo, type RoomSnapshot, type TeamId,
} from '@irondune/shared';
import { Button } from './Button';
import { SectionHead } from './SectionHead';
import { TankBadge } from './TankBadge';

interface Props {
  room: RoomSnapshot;
  meId: string;
  send: (msg: ClientMessage) => void;
}

function Row({ p, room, meId, send }: { p: PlayerInfo; room: RoomSnapshot; meId: string; send: Props['send'] }) {
  const isHost = room.hostId === p.id;
  const iAmHost = room.hostId === meId;
  return (
    <li className="row" data-team={p.team ?? undefined} style={p.team ? { ['--team' as string]: `var(--${p.team})` } : undefined}>
      <span className="row__tank" aria-hidden="true"><TankBadge cls={room.settings.classes !== false ? p.tankClass : 'standard'} color={p.team === 'red' ? '#c8553f' : p.team === 'blue' ? '#4c8fc8' : '#7b8746'} /></span>
      <span className="row__name">{p.name}</span>
      {p.id === meId && <span className="chip">You</span>}
      {isHost && <span className="chip chip--host">Host</span>}
      {p.isBot && <span className="chip chip--bot">Bot</span>}
      {room.settings.classes && (iAmHost && p.isBot ? (
        <select
          className="row__cls" aria-label={`${p.name}'s tank class`} value={p.tankClass}
          onChange={(e) => send({ type: 'setClass', tankClass: e.target.value as TankClassId, botId: p.id })}
        >
          {TANK_CLASS_IDS.map((c) => <option key={c} value={c}>{TANK_CLASSES[c].name}</option>)}
        </select>
      ) : (
        <span className="chip chip--cls">{TANK_CLASSES[p.tankClass]?.name ?? 'Tank'}</span>
      ))}
      {!p.connected ? (
        <span className="lamp lamp--away"><i aria-hidden="true" />Reconnecting</span>
      ) : !isHost && (
        <span className="lamp" data-on={p.ready}><i aria-hidden="true" />{p.ready ? 'Ready' : 'Not ready'}</span>
      )}
      {iAmHost && p.isBot && <Button small variant="ghost" onClick={() => send({ type: 'removeBot', botId: p.id })} aria-label={`Remove ${p.name}`}>Remove</Button>}
      {iAmHost && !p.isBot && p.id !== meId && <Button small variant="ghost" onClick={() => send({ type: 'kick', playerId: p.id })} aria-label={`Kick ${p.name}`}>Kick</Button>}
    </li>
  );
}

function OpenSlot({ team, room, meId, send }: { team?: TeamId; room: RoomSnapshot; meId: string; send: Props['send'] }) {
  const me = room.players.find((p) => p.id === meId);
  const iAmHost = room.hostId === meId;
  const canMove = Boolean(team && me?.role === 'player' && me.team !== team);
  return (
    <li className="row row--open">
      <span>Open slot · awaiting crew</span>
      {canMove && <Button small variant="ghost" onClick={() => send({ type: 'setTeam', team: team! })}>Move here</Button>}
      {iAmHost && <Button small variant="ghost" onClick={() => send({ type: 'addBot', team })}>Add bot</Button>}
    </li>
  );
}

export function Roster({ room, meId, send }: Props) {
  const players = combatants(room.players);
  const watchers = room.players.filter((p) => p.role === 'spectator');
  const cap = roomCapacity(room.settings);
  const rowProps = { room, meId, send };

  return (
    <section className="plate roster" aria-label="Players">
      {room.settings.mode !== 'ffa' && <SectionHead n="02" title="Teams" />}
      {room.settings.mode === 'ffa' ? (
        <>
          <SectionHead n="02" title="Combatants"><span className="shead__count">{players.length} / {cap}</span></SectionHead>
          <ul className="roster__list" style={{ padding: 0, margin: 0, listStyle: 'none' }}>
            {players.map((p) => <Row key={p.id} p={p} {...rowProps} />)}
            {Array.from({ length: Math.max(0, cap - players.length) }, (_, i) => <OpenSlot key={`o${i}`} {...rowProps} />)}
          </ul>
        </>
      ) : (
        <div className="roster__cols">
          {TEAM_IDS.map((t) => {
            const members = players.filter((p) => p.team === t);
            const size = room.settings.teamSizes[t];
            return (
              <div key={t} className="team" data-team={t}>
                <div className="team__head"><h3>{TEAM_LABEL[t]}</h3><span className="hint">{teamCounts(room.players)[t]} of {size}</span></div>
                <ul className="roster__list" style={{ padding: 0, margin: 0, listStyle: 'none' }}>
                  {members.map((p) => <Row key={p.id} p={p} {...rowProps} />)}
                  {Array.from({ length: Math.max(0, size - members.length) }, (_, i) => <OpenSlot key={`o${i}`} team={t} {...rowProps} />)}
                </ul>
              </div>
            );
          })}
        </div>
      )}
      {watchers.length > 0 && (
        <div className="watchers">
          <h3>Watching <span className="hint">{watchers.length}</span></h3>
          <ul className="watchers__list">
            {watchers.map((p) => (
              <li key={p.id}>
                <span className="watchers__eye" aria-hidden="true" />
                {p.name}
                {p.id === meId && <span className="chip">You</span>}
                {p.id === room.hostId && <span className="chip chip--host">Host</span>}
                {!p.connected && <span className="hint">(reconnecting)</span>}
                {room.hostId === meId && p.id !== meId && (
                  <Button small variant="ghost" onClick={() => send({ type: 'kick', playerId: p.id })} aria-label={`Remove ${p.name}`}>Remove</Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
