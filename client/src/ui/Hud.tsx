import { useEffect, useRef, useState } from 'react';
import { PLAYER_COLORS, TEAM_LABEL, type TankState } from '@irondune/shared';
import { aimControl, useAimDraft, type AimDraft } from '../network/aimControl';
import { matchStore, useMatchState } from '../network/matchStore';
import { isTouchDevice, useFullscreen } from '../platform/fullscreen';
import { useSession } from '../state/session';
import { Button } from './Button';
import { Dialog } from './Dialog';

function Meter({ label, value, max, tone }: { label: string; value: number; max: number; tone: 'hp' | 'fuel' }) {
  const pct = Math.max(0, Math.min(1, value / max));
  return (
    <div className={`meter meter--${tone}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)}>
      <span className="meter__label">{label}</span>
      <span className="meter__track"><i style={{ width: `${pct * 100}%` }} /></span>
      <span className="meter__value">{Math.round(value)}</span>
    </div>
  );
}

function WindGauge({ wind }: { wind: number }) {
  const dir = wind === 0 ? 'calm' : wind > 0 ? 'right' : 'left';
  return (
    <div className="wind" aria-label={wind === 0 ? 'No wind' : `Wind ${Math.abs(wind)} to the ${dir}`}>
      <span className="wind__label">Wind</span>
      <svg viewBox="0 0 56 20" className="wind__arrow" style={{ transform: wind < 0 ? 'scaleX(-1)' : undefined, opacity: wind === 0 ? 0.35 : 1 }} aria-hidden="true">
        <path d="M2 7h34V2l18 8-18 8v-5H2z" fill="currentColor" />
      </svg>
      <span className="wind__value">{Math.abs(wind)}</span>
    </div>
  );
}

const TIP_KEY = 'irondune.aimTip';
const readFlag = () => { try { return localStorage.getItem(TIP_KEY) === '1'; } catch { return false; } };

/** Shown on touch devices until the player has aimed once. */
function AimTip({ show }: { show: boolean }) {
  const draft = useAimDraft();
  const [done, setDone] = useState(readFlag);
  const first = useRef<AimDraft | null>(null);
  useEffect(() => {
    if (!show || done || !draft) return;
    if (!first.current) { first.current = draft; return; }
    if (draft.angle !== first.current.angle || draft.power !== first.current.power) {
      setDone(true);
      try { localStorage.setItem(TIP_KEY, '1'); } catch { /* private mode */ }
    }
  }, [show, done, draft]);
  if (!show || done || !draft) return null;
  return <p className="aim-tip" role="status">Drag your thumb on the battlefield to aim.<br />Up / down = angle · side to side = power</p>;
}

function ResultPanel() {
  const state = useMatchState();
  const { room, playerId, leaveRoom, send } = useSession();
  if (!state?.result || !room) return null;
  const { winnerId, winnerTeam } = state.result;
  const me = state.tanks.find((t) => t.id === playerId);
  const won = !!me && (winnerId === me.id || (winnerTeam !== null && winnerTeam === me.team));
  const winnerName = winnerId ? state.tanks.find((t) => t.id === winnerId)?.name : undefined;
  const title = winnerId === null && winnerTeam === null ? 'Draw' : me ? (won ? 'Victory' : 'Defeat') : 'Match over';
  const sub = winnerTeam
    ? `${TEAM_LABEL[winnerTeam]} team wins`
    : winnerName
      ? `${winnerName} wins`
      : 'Nobody is left standing';
  return (
    <div className="scrim" role="dialog" aria-modal="true" aria-label={title}>
      <div className="plate dialog result" data-won={won}>
        <h2 className="plate__title">{title}</h2>
        <p className="plate__sub">{sub}. The full results screen arrives in Phase 5.</p>
        <div className="dialog__actions">
          {room.hostId === playerId && <Button variant="primary" onClick={() => send({ type: 'returnToLobby' })}>Back to lobby</Button>}
          <Button variant="ghost" onClick={leaveRoom}>Leave match</Button>
        </div>
      </div>
    </div>
  );
}

function HoldButton({ label, move, children }: { label: string; move: -1 | 1; children: React.ReactNode }) {
  const stop = () => matchStore.send({ type: 'input', move: 0 });
  return (
    <button
      type="button"
      className="pad__btn"
      aria-label={label}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); matchStore.send({ type: 'input', move }); }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

export function Hud() {
  const state = useMatchState();
  const { room, playerId, leaveRoom, send } = useSession();
  const [menu, setMenu] = useState(false);
  const [banner, setBanner] = useState<number | null>(null);
  const turn = state?.turn ?? 0;

  useEffect(() => {
    if (!turn) return;
    setBanner(turn);
    const id = setTimeout(() => setBanner(null), 1700);
    return () => clearTimeout(id);
  }, [turn]);

  if (!state || !room || !playerId) return null;
  const byId = new Map<string, TankState>(state.tanks.map((t) => [t.id, t]));
  const current = state.currentId ? byId.get(state.currentId) : undefined;
  const mine = byId.get(playerId);
  const myTurn = current?.id === playerId;
  const canAct = myTurn && mine?.alive === true && state.phase === 'aiming';
  const shown = mine ?? current;
  const color = (t?: TankState) => (t ? PLAYER_COLORS[t.colorIndex % PLAYER_COLORS.length] : undefined);
  const turnText = state.phase === 'over' ? 'Match over' : !current ? 'No one left to play' : myTurn ? 'Your turn' : `${current.name}'s turn`;
  const sub = state.phase === 'flight' ? 'Shell away' : current?.team ? `${TEAM_LABEL[current.team]} team` : 'Free-for-all';
  const isHost = room.hostId === playerId;
  const fullscreen = useFullscreen();
  const touch = isTouchDevice();

  return (
    <div className="hud">
      <section className="plate hud__turn" style={{ ['--tone' as string]: color(current) }} aria-live="polite">
        <span className="hud__stripe" />
        <div>
          <p className="hud__who">{turnText}</p>
          <p className="hud__sub">{sub}</p>
        </div>
        {state.timeLeft !== null && <p className="hud__timer" aria-label={`${Math.ceil(state.timeLeft)} seconds left`}>{Math.ceil(state.timeLeft)}</p>}
      </section>

      <div className="hud__tr">
        <div className="plate hud__wind"><WindGauge wind={state.wind} /></div>
        {touch && fullscreen.supported && (
          <Button variant="ghost" small onClick={(e) => { e.currentTarget.blur(); fullscreen.toggle(); }}>
            {fullscreen.active ? 'Exit full' : 'Fullscreen'}
          </Button>
        )}
        <Button variant="ghost" small onClick={() => setMenu(true)}>Menu</Button>
      </div>

      <section className="plate hud__vitals" aria-label={mine ? 'Your tank' : 'Watching'}>
        <p className="hud__sub">{mine ? 'Your tank' : `Watching ${current?.name ?? ''}`}</p>
        {shown && <Meter label="Health" value={shown.hp} max={shown.maxHp} tone="hp" />}
        {shown && <Meter label="Fuel" value={shown.fuel} max={state.maxFuel} tone="fuel" />}
      </section>

      <div className="hud__actions">
        <div className="zoom" role="group" aria-label="Camera">
          <button type="button" aria-label="Zoom out" onClick={() => matchStore.camera({ type: 'zoom', factor: 0.8 })}>−</button>
          <button type="button" aria-label="Zoom in" onClick={() => matchStore.camera({ type: 'zoom', factor: 1.25 })}>+</button>
        </div>
        {mine?.alive && <Button disabled={!canAct} onClick={(e) => { e.currentTarget.blur(); send({ type: 'endTurn' }); }}>End turn</Button>}
        {canAct && <Button variant="primary" className="fire" onClick={(e) => { e.currentTarget.blur(); aimControl.fire(); }}>Fire</Button>}
      </div>

      {mine?.alive && (
        <div className="pad" data-active={canAct}>
          <HoldButton label="Drive left" move={-1}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4 7 12l8 8" /></svg></HoldButton>
          <HoldButton label="Drive right" move={1}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 4 8 8-8 8" /></svg></HoldButton>
        </div>
      )}
      <AimTip show={canAct && touch} />
      <p className="hud__hint">
        {canAct
          ? 'Hold click and drag to aim: up / down = angle, forward / back = power · Shift = fine · Space fires · A / D drive · Enter ends turn'
          : 'The camera follows the action · scroll to zoom'}
      </p>

      {banner !== null && current && (
        <div className="banner" key={banner} style={{ ['--tone' as string]: color(current) }} aria-hidden="true">
          <span>{myTurn ? 'Your turn' : `${current.name}'s turn`}</span>
        </div>
      )}

      <ResultPanel />

      {menu && (
        <Dialog title="Match menu" onClose={() => setMenu(false)}>
          <p className="plate__sub">Leaving ends your part in this match.</p>
          <div className="dialog__actions" style={{ justifyContent: 'flex-start' }}>
            <Button variant="ghost" onClick={() => setMenu(false)}>Keep playing</Button>
            {isHost && <Button onClick={() => send({ type: 'returnToLobby' })}>Back to lobby</Button>}
            <Button variant="danger" onClick={leaveRoom}>Leave match</Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
