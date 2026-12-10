import { useState } from 'react';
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

/** v1.8: the host rearranging teams. `swapping` is the player waiting for someone to swap with. */
interface TeamEdit {
  swapping: string | null;
  setSwapping: (id: string | null) => void;
}

/** v1.8: the host's team buttons on a row: move to the other team, or swap when it is full. */
function TeamMove({ p, room, send, edit }: { p: PlayerInfo; room: RoomSnapshot; send: Props['send']; edit: TeamEdit }) {
  if (room.settings.mode !== 'team' || !p.team) return null;
  const other: TeamId = p.team === 'blue' ? 'red' : 'blue';
  const picking = edit.swapping ? room.players.find((q) => q.id === edit.swapping) : undefined;
  if (picking) {
    if (picking.id === p.id) {
      return <Button small variant="ghost" className="row__move" onClick={() => edit.setSwapping(null)}>Cancel</Button>;
    }
    if (picking.team === p.team) return null;
    return (
      <Button small className="row__move row__move--swap" onClick={() => {
        send({ type: 'setTeam', team: p.team!, playerId: picking.id, swapWith: p.id });
        edit.setSwapping(null);
      }} aria-label={`Swap ${picking.name} with ${p.name}`}>Swap</Button>
    );
  }
  const full = teamCounts(room.players)[other] >= room.settings.teamSizes[other];
  return (
    <Button
      small variant="ghost" className="row__move" data-team={other}
      aria-label={full ? `Swap ${p.name} with someone on ${TEAM_LABEL[other]}` : `Move ${p.name} to ${TEAM_LABEL[other]}`}
      onClick={() => (full ? edit.setSwapping(p.id) : send({ type: 'setTeam', team: other, playerId: p.id }))}
    >
      {full ? 'Swap…' : `To ${TEAM_LABEL[other]}`}
    </Button>
  );
}

function Row({ p, room, meId, send, edit }: { p: PlayerInfo; room: RoomSnapshot; meId: string; send: Props['send']; edit: TeamEdit }) {
  const isHost = room.hostId === p.id;
  const iAmHost = room.hostId === meId;
  const target = edit.swapping !== null && edit.swapping !== p.id && room.players.find((q) => q.id === edit.swapping)?.team !== p.team;
  return (
    <li className="row" data-team={p.team ?? undefined} data-swap={target || undefined} style={p.team ? { ['--team' as string]: `var(--${p.team})` } : undefined}>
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
      {iAmHost && <TeamMove p={p} room={room} send={send} edit={edit} />}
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
  const [swapping, setSwapping] = useState<string | null>(null);
  const edit: TeamEdit = { swapping: room.players.some((p) => p.id === swapping) ? swapping : null, setSwapping };
  const iAmHost = room.hostId === meId;
  const rowProps = { room, meId, send };

  return (
    <section className="plate roster" aria-label="Players">
      {room.settings.mode !== 'ffa' && (
        <SectionHead n="02" title="Teams">
          {iAmHost && players.length > 1 && (
            <Button small variant="ghost" onClick={() => { setSwapping(null); send({ type: 'shuffleTeams' }); }}>Shuffle teams</Button>
          )}
        </SectionHead>
      )}
      {edit.swapping && <p className="roster__hint">Pick who to swap with on the other team.</p>}
      {room.settings.mode === 'ffa' ? (
        <>
          <SectionHead n="02" title="Combatants"><span className="shead__count">{players.length} / {cap}</span></SectionHead>
          <ul className="roster__list" style={{ padding: 0, margin: 0, listStyle: 'none' }}>
            {players.map((p) => <Row key={p.id} p={p} edit={edit} {...rowProps} />)}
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
                  {members.map((p) => <Row key={p.id} p={p} edit={edit} {...rowProps} />)}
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
