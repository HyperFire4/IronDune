import { useEffect, useState } from 'react';
import { PLAYER_COLORS, TEAM_IDS, TEAM_LABEL, type MatchResult, type MatchSnapshot, type PlayerStats, type TankState, type TeamId } from '@irondune/shared';
import { useMatchInit, useMatchState } from '../network/matchStore';
import { recordMatch, useCareer } from '../state/career';
import { useSession } from '../state/session';
import { Button } from './Button';
import { rankFor } from '../state/rank';
import { RankInsignia } from './RankInsignia';

/** Time the victory banner holds the screen before the full results appear. */
const BANNER_MS = 2400;

interface Row {
  tank: TankState;
  stats: PlayerStats;
  winner: boolean;
  mvp: boolean;
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const accuracy = (s: PlayerStats) => (s.shots === 0 ? '–' : `${Math.round((s.hits / s.shots) * 100)}%`);

function headline(state: MatchSnapshot, result: MatchResult, playerId: string | null) {
  const me = state.tanks.find((t) => t.id === playerId);
  const won = !!me && (result.winnerId === me.id || (result.winnerTeam !== null && result.winnerTeam === me.team));
  const draw = result.winnerId === null && result.winnerTeam === null;
  const winnerName = result.winnerId ? state.tanks.find((t) => t.id === result.winnerId)?.name : undefined;
  const title = draw ? 'Draw' : me ? (won ? 'Victory' : 'Defeat') : 'Match over';
  const sub = draw
    ? 'Nobody is left standing'
    : result.winnerTeam
      ? `${TEAM_LABEL[result.winnerTeam]} team wins`
      : `${winnerName ?? 'Someone'} wins`;
  return { title, sub, won, draw };
}

function buildRows(state: MatchSnapshot, result: MatchResult): Row[] {
  const byId = new Map(state.tanks.map((t) => [t.id, t]));
  const rows = result.stats.flatMap((s) => {
    const tank = byId.get(s.id);
    if (!tank) return [];
    const winner = result.winnerId === s.id || (result.winnerTeam !== null && result.winnerTeam === tank.team);
    return [{ tank, stats: s, winner, mvp: false }];
  });
  const best = rows.reduce<Row | null>(
    (b, r) => (!b || r.stats.damage > b.stats.damage || (r.stats.damage === b.stats.damage && r.stats.kills > b.stats.kills) ? r : b),
    null,
  );
  if (best && best.stats.damage > 0) best.mvp = true;
  return rows.sort(
    (a, b) => Number(b.winner) - Number(a.winner) || b.stats.damage - a.stats.damage || b.stats.kills - a.stats.kills,
  );
}

function PlayerRow({ row, you }: { row: Row; you: boolean }) {
  const { tank, stats } = row;
  return (
    <tr className={row.winner ? 'is-winner' : undefined} data-you={you}>
      <th scope="row">
        <span className="swatch" style={{ background: PLAYER_COLORS[tank.colorIndex % PLAYER_COLORS.length] }} aria-hidden="true" />
        <span className="results__name">{tank.name}</span>
        {row.winner && <span className="tag tag--win">Winner</span>}
        {row.mvp && <span className="tag tag--mvp">MVP</span>}
        {you && <span className="tag">You</span>}
      </th>
      <td>{stats.damage}</td>
      <td>{stats.kills}</td>
      <td>{accuracy(stats)}</td>
      <td>{stats.taken}</td>
    </tr>
  );
}

/**
 * The end of a match: first a big banner over the battlefield while the winner celebrates,
 * then the full results. "View battlefield" tucks the results away to look at the scene of the fight.
 */
export function Results() {
  const state = useMatchState();
  const { room, playerId, leaveRoom, send } = useSession();
  const result = state?.result ?? null;
  const [stage, setStage] = useState<'banner' | 'results'>('banner');
  const [hidden, setHidden] = useState(false);
  const init = useMatchInit();
  const career = useCareer();

  // Count the match in this device's service record (once; see state/career.ts).
  useEffect(() => {
    if (!result || !state || !room || !playerId || !init) return;
    const humans = room.players.filter((p) => !p.isBot && p.role === 'player').length;
    recordMatch(`${room.code}:${init.matchId}:${result.turns}:${result.seconds}`, room.settings.mapId, state, result, playerId, humans === 1);
  }, [result, state, room, playerId, init]);

  useEffect(() => {
    setStage('banner');
    setHidden(false);
    if (!result) return;
    const id = setTimeout(() => setStage('results'), BANNER_MS);
    return () => clearTimeout(id);
  }, [result === null]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!state || !result || !room) return null;
  const { title, sub, won, draw } = headline(state, result, playerId);
  const tone = draw ? 'draw' : won ? 'win' : state.tanks.some((t) => t.id === playerId) ? 'loss' : 'draw';

  if (stage === 'banner') {
    return (
      <div className="victory" data-tone={tone} role="status">
        <div className="victory__band" aria-hidden="true" />
        <p className="victory__title"><span>{title}</span></p>
        <p className="victory__sub">{sub}</p>
      </div>
    );
  }
  if (hidden) {
    return (
      <div className="results-reopen">
        <Button small onClick={() => setHidden(false)}>Results</Button>
        {room.hostId === playerId && <Button small variant="primary" onClick={() => send({ type: 'rematch' })}>Rematch</Button>}
      </div>
    );
  }

  const rows = buildRows(state, result);
  const mine = state.tanks.some((t) => t.id === playerId);
  const myStats = result.stats.find((x) => x.id === playerId);
  const rank = rankFor(career);
  const teamMode = rows.some((r) => r.tank.team !== null);
  const isHost = room.hostId === playerId;

  return (
    <div className="scrim" role="dialog" aria-modal="true" aria-label={title}>
      <div className="plate results" data-tone={tone}>
        <div className="results__hazard" aria-hidden="true" />
        <header className="results__head">
          <span className="stamp">After-action report · {result.turns} {result.turns === 1 ? 'turn' : 'turns'} · {clock(result.seconds)}</span>
          <h2 className="results__title"><span>{title}</span></h2>
          <p className="results__sub">{sub}</p>
          {career.matches > 0 && mine && (
            <div className="results__rank">
              <RankInsignia level={rank.level} />
              <p>
                <b>{rank.name}</b>
                {myStats && <> · +{1 + (won ? 3 : 0) + myStats.kills} merit</>}
                {' '}· {career.wins} {career.wins === 1 ? 'win' : 'wins'} in {career.matches} {career.matches === 1 ? 'match' : 'matches'}
                {career.streak > 1 ? ` · ${career.streak} wins in a row` : ''}
              </p>
            </div>
          )}
        </header>

        <div className="results__scroll">
          <table className="results__table">
            <thead>
              <tr>
                <th scope="col">Player</th>
                <th scope="col" title="Damage dealt to enemies">Damage</th>
                <th scope="col">Kills</th>
                <th scope="col" title="Shots that hurt an enemy">Accuracy</th>
                <th scope="col" title="Damage taken">Taken</th>
              </tr>
            </thead>
            {teamMode ? (
              TEAM_IDS.map((team: TeamId) => {
                const teamRows = rows.filter((r) => r.tank.team === team);
                if (teamRows.length === 0) return null;
                const total = teamRows.reduce((n, r) => n + r.stats.damage, 0);
                return (
                  <tbody key={team} data-team={team}>
                    <tr className="results__team">
                      <th scope="colgroup" colSpan={5}>
                        {TEAM_LABEL[team]} team{result.winnerTeam === team ? ' · Winner' : ''}
                        <span>{total} damage</span>
                      </th>
                    </tr>
                    {teamRows.map((r) => <PlayerRow key={r.tank.id} row={r} you={r.tank.id === playerId} />)}
                  </tbody>
                );
              })
            ) : (
              <tbody>{rows.map((r) => <PlayerRow key={r.tank.id} row={r} you={r.tank.id === playerId} />)}</tbody>
            )}
          </table>
        </div>

        <div className="dialog__actions results__actions">
          {isHost ? (
            <Button variant="primary" onClick={() => send({ type: 'rematch' })}>Rematch</Button>
          ) : (
            <p className="results__wait">Waiting for the host to start a rematch</p>
          )}
          {isHost && <Button onClick={() => send({ type: 'returnToLobby' })}>Back to lobby</Button>}
          <Button variant="ghost" onClick={() => setHidden(true)}>View battlefield</Button>
          <Button variant="ghost" onClick={leaveRoom}>Leave</Button>
        </div>
      </div>
    </div>
  );
}
