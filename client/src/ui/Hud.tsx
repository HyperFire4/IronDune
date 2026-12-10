import { useEffect, useRef, useState } from 'react';
import { AIM, AMMO, MAPS, OVERTIME, PLAYER_COLORS, TANK_CLASSES, TEAM_LABEL, type MatchPhase, type TankState } from '@irondune/shared';
import * as sfx from '../audio/sfx';
import { AbilityBar } from './AbilityBar';
import { aimControl, useAimDraft } from '../network/aimControl';
import { matchStore, useMatchState } from '../network/matchStore';
import { isTouchDevice, useFullscreen } from '../platform/fullscreen';
import { useSession } from '../state/session';
import { AmmoPicker } from './AmmoPicker';
import { Button } from './Button';
import { Coach } from './Coach';
import { Dialog } from './Dialog';
import { GraphicsField, SoundFields } from './InfoDialogs';
import { updateSettings, useSettings } from '../state/settings';
import { KillFeed } from './KillFeed';
import { Results } from './Results';

/** Quick sound on/off in the corner of the battle screen. */
function MuteButton() {
  const { muted } = useSettings();
  return (
    <button
      type="button"
      className="btn btn--ghost btn--small mute"
      aria-label={muted ? 'Sound off. Turn sound on' : 'Sound on. Mute'}
      aria-pressed={muted}
      onClick={(e) => { e.currentTarget.blur(); updateSettings({ muted: !muted }); }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 9h4l5-4v14l-5-4H4z" />
        {muted ? <path d="m16 9 5 6m0-6-5 6" /> : <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" />}
      </svg>
    </button>
  );
}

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

/** Angle and power for the shot being lined up, next to the Fire button where a thumb can see it. */
function AimReadout() {
  const draft = useAimDraft();
  if (!draft) return null;
  const elevation = Math.round(draft.angle <= 90 ? draft.angle : 180 - draft.angle);
  const power = Math.round(draft.power);
  const pct = Math.round(((draft.power - AIM.minPower) / (AIM.maxPower - AIM.minPower)) * 100);
  return (
    <div className="readout" aria-label={`Angle ${elevation} degrees, power ${power}`}>
      <span className="readout__row"><span>Angle</span><b>{elevation}°</b></span>
      <span className="readout__row"><span>Power</span><b>{power}</b></span>
      <span className="readout__bar"><i style={{ width: `${pct}%` }} /></span>
    </div>
  );
}

/** v1.4 match clock, m:ss. Turns amber in the last minute, red and pulsing in the last 30 seconds. */
function MatchClock({ clock, phase }: { clock: number; phase: MatchPhase }) {
  const sec = Math.ceil(clock);
  const up = sec <= 0;
  const tone = up ? 'up' : sec <= 30 ? 'red' : sec <= 60 ? 'amber' : 'calm';
  const text = up ? (phase === 'over' ? 'Time up' : 'Overtime') : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  return (
    <div className="mclock" data-tone={tone} role="timer" aria-label={up ? 'Match time is up' : `${sec} seconds of match time left`}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8" /><path d="M12 13V9M9.5 2.5h5M12 2.5V5" /></svg>
      <span>{text}</span>
    </div>
  );
}

/**
 * Warnings as the match clock runs down: a banner and chime at 1 minute and 30 seconds, a beep and
 * a big number for each of the last 10 seconds, then the time-up alarm. Returns what to show.
 */
function useClockCues(clock: number | null | undefined, phase: MatchPhase | undefined): { warn: string | null; count: number | null } {
  const sec = clock === null || clock === undefined ? null : Math.ceil(clock);
  const prev = useRef<number | null>(null);
  const [warn, setWarn] = useState<string | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = sec;
    if (before === null || sec === null || sec === before || phase === 'over') return;
    let say: string | null = null;
    for (const w of OVERTIME.warnings) {
      if (before > w && sec <= w) say = w >= 60 ? `${w / 60} minute left` : `${w} seconds left`;
    }
    if (say) sfx.clockWarning();
    if (sec > 0 && sec <= OVERTIME.countdown) sfx.clockBeep(sec);
    if (before > 0 && sec === 0) {
      sfx.timeUp();
      say = "Time's up!";
    }
    if (!say) return;
    setWarn(say);
    const id = setTimeout(() => setWarn(null), 2600);
    return () => clearTimeout(id);
  }, [sec, phase]);
  const count = sec !== null && sec > 0 && sec <= OVERTIME.countdown && phase !== 'over' ? sec : null;
  return { warn, count };
}

function HoldButton({ label, move, children }: { label: string; move: -1 | 1; children: React.ReactNode }) {
  const [held, setHeld] = useState(false);
  const stop = () => {
    setHeld(false);
    matchStore.send({ type: 'input', move: 0 });
  };
  return (
    <button
      type="button"
      className="pad__btn"
      data-held={held}
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault(); // no text selection, no focus ring, no double-tap zoom
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* already released */ }
        setHeld(true);
        matchStore.send({ type: 'input', move });
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={() => held && stop()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

export function Hud() {
  const state = useMatchState();
  const { room, playerId, kind, leaveRoom, send } = useSession();
  const [menu, setMenu] = useState(false);
  const [banner, setBanner] = useState<number | null>(null);
  const turn = state?.turn ?? 0;
  const fullscreen = useFullscreen(); // every hook before the early return below
  const cues = useClockCues(state?.clock, state?.phase);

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
  /** Hit and run: the Scout may drive and use abilities, but not shoot. */
  const canShoot = canAct && !mine?.retreat;
  const shown = mine ?? current;
  const color = (t?: TankState) => (t ? PLAYER_COLORS[t.colorIndex % PLAYER_COLORS.length] : undefined);
  const storm = room.settings.mapId === 'storm';
  const hazardWord = storm ? 'Lightning!' : 'Eruption!';
  const overtime = state.phase === 'overtime';
  const turnText = state.phase === 'over' ? 'Match over' : overtime ? "Time's up!" : state.eruption ? hazardWord : !current ? 'No one left to play' : myTurn ? (mine?.bonus ? 'Bonus shot!' : mine?.retreat ? 'Hit and run!' : 'Your turn') : `${current.name}'s turn`;
  const flying = state.shells[0];
  const steering = !!playerId && state.shells.some((s) => s.owner === playerId && s.steer);
  const sub = overtime ? 'Last tank standing wins' : state.eruption
    ? storm ? 'The storm strikes' : 'Lava bombs incoming'
    : current?.bonus && state.phase === 'aiming' ? 'Double shot: fire again'
    : current?.retreat && state.phase === 'aiming' ? (myTurn ? 'Drive to safety, or drop a mine' : 'Running for cover')
    : state.phase === 'flight' ? `${flying ? AMMO[flying.ammo].name : 'Shell'} away` : current?.team ? `${TEAM_LABEL[current.team]} team` : 'Free-for-all';
  const mapInfo = MAPS[room.settings.mapId];
  const isHost = room.hostId === playerId;
  const touch = isTouchDevice();
  const meInRoom = room.players.find((p) => p.id === playerId);
  const spectating = meInRoom?.role === 'spectator';
  const watchers = room.players.filter((p) => p.role === 'spectator').length;
  const away = room.players.filter((p) => !p.connected && p.role === 'player');

  return (
    <div className={touch ? 'hud hud--touch' : 'hud'}>
      <section className="plate hud__turn" style={{ ['--tone' as string]: color(current) }} aria-live="polite">
        <span className="hud__stripe" />
        <div>
          <p className="hud__who">{turnText}</p>
          <p className="hud__sub">{sub}</p>
        </div>
        {state.timeLeft !== null && <p className="hud__timer" aria-label={`${Math.ceil(state.timeLeft)} seconds left`}>{Math.ceil(state.timeLeft)}</p>}
      </section>

      <KillFeed />

      <div className="hud__status" aria-live="polite">
        {spectating && <span className="pill pill--watch"><i aria-hidden="true" />Spectating</span>}
        {watchers > 0 && !spectating && <span className="pill">{watchers} watching</span>}
        {steering && <span className="pill pill--steer">Tap (or click) where the missile should go</span>}
        {away.map((p) => (
          <span key={p.id} className="pill pill--away">
            {p.name} lost connection{state.currentId === p.id ? ', turn skipped soon' : ''}
          </span>
        ))}
      </div>

      <div className="hud__tr">
        {state.clock !== null && state.clock !== undefined && <MatchClock clock={state.clock} phase={state.phase} />}
        <div className="plate hud__wind"><WindGauge wind={state.wind} /></div>
        {touch && fullscreen.supported && (
          <button type="button" className="icon-btn" aria-label={fullscreen.active ? 'Exit fullscreen' : 'Fullscreen'} onClick={(e) => { e.currentTarget.blur(); fullscreen.toggle(); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{fullscreen.active ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}</svg>
          </button>
        )}
        <MuteButton />
        {touch ? (
          <button type="button" className="icon-btn" aria-label="Menu" onClick={() => setMenu(true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </button>
        ) : (
          <Button variant="ghost" small onClick={() => setMenu(true)}>Menu</Button>
        )}
      </div>

      <section className="plate hud__vitals" aria-label={mine ? 'Your tank' : 'Watching'}>
        <p className="hud__sub">{mine ? `Your tank${mine.cls && mine.cls !== 'standard' ? ` · ${TANK_CLASSES[mine.cls].name}` : ''}` : `Watching ${current?.name ?? ''}`}</p>
        {shown && <Meter label="Health" value={shown.hp} max={shown.maxHp} tone="hp" />}
        {shown && <Meter label="Fuel" value={shown.fuel} max={Math.max(state.maxFuel, shown.fuelMax ?? 0)} tone="fuel" />}
        {shown && (shown.perks?.block || shown.perks?.power || shown.perks?.fuel) && (
          <div className="perks" aria-label="Crate bonuses">
            {shown.perks?.block && <span data-k="block" title="Blocks the next hit completely">Shield</span>}
            {shown.perks?.power && <span data-k="power" title="Your next shot hits twice as hard">2× damage</span>}
            {shown.perks?.fuel && <span data-k="fuel" title="Double fuel next turn">Fuel ×2 next turn</span>}
          </div>
        )}
      </section>

      <div className="hud__actions">
        <div className="zoom" role="group" aria-label="Camera">
          <button type="button" aria-label="Zoom out" onClick={() => matchStore.camera({ type: 'zoom', factor: 0.8 })}>−</button>
          <button type="button" aria-label="Zoom in" onClick={() => matchStore.camera({ type: 'zoom', factor: 1.25 })}>+</button>
        </div>
        {mine?.alive && <Button className="endturn" disabled={!canAct} onClick={(e) => { e.currentTarget.blur(); send({ type: 'endTurn' }); }}>{mine.retreat ? 'Done' : 'End turn'}</Button>}
        {canShoot && <AimReadout />}
        {mine?.alive && <AbilityBar me={mine} enabled={canAct} />}
        {mine?.alive && (
          <div className="hud__fireRow">
            <AmmoPicker me={mine} enabled={canShoot} />
            {canShoot && (
              <Button
                variant="primary"
                className="fire"
                onPointerDown={(e) => {
                  // Fire on touch-down, not on release: it feels instant, and a thumb sliding off cannot lose the shot.
                  if (e.pointerType === 'mouse') return;
                  e.preventDefault();
                  aimControl.fire();
                }}
                onClick={(e) => { e.currentTarget.blur(); aimControl.fire(); }}
              >
                {touch && (
                  <svg className="fire__reticle" viewBox="0 0 48 48" aria-hidden="true">
                    <circle cx="24" cy="24" r="21" />
                    <path d="M24 0v6M24 42v6M0 24h6M42 24h6" />
                  </svg>
                )}
                <span className="fire__label">Fire</span>
              </Button>
            )}
          </div>
        )}
      </div>

      {mine?.alive && (
        <div className="pad" data-active={canAct}>
          <HoldButton label="Drive left" move={-1}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4 7 12l8 8" /></svg></HoldButton>
          <HoldButton label="Drive right" move={1}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 4 8 8-8 8" /></svg></HoldButton>
        </div>
      )}
      {kind === 'local' && mine && <Coach state={state} selfId={playerId} active={canAct} />}
      <p className="hud__hint">
        {canAct
          ? 'Drag to aim: up / down = angle, forward / back = power · Shift = fine · 1–9 ammo · F / G abilities · Space fires · A / D drive · Enter ends turn'
          : spectating ? 'Watching live · the camera follows the action · scroll to zoom' : 'The camera follows the action · scroll to zoom'}
      </p>

      {mapInfo.tip && turn <= 2 && state.phase !== 'over' && (
        <p className="map-tip" role="status"><b>{mapInfo.name}</b>{mapInfo.tip}</p>
      )}
      {cues.count !== null && <div className="clock-count" key={cues.count} aria-hidden="true">{cues.count}</div>}
      {cues.warn && (
        <div className="banner banner--clock" key={cues.warn} aria-hidden="true">
          <span>{cues.warn}</span>
          {cues.warn === "Time's up!" && <small>Every tank is losing health. Last one standing wins.</small>}
        </div>
      )}
      {state.eruption && <div className={storm ? 'banner banner--hazard banner--storm' : 'banner banner--hazard'} aria-hidden="true"><span>{hazardWord}</span></div>}
      {banner !== null && current && (
        <div className="banner" key={banner} style={{ ['--tone' as string]: color(current) }} aria-hidden="true">
          <span>{myTurn ? 'Your turn' : `${current.name}'s turn`}</span>
        </div>
      )}

      <Results />

      {menu && (
        <Dialog title="Match menu" onClose={() => setMenu(false)} className="dialog--match">
          {/* v1.3: the way out comes first, so it is always on screen, even on a short phone screen. */}
          <div className="dialog__actions match-menu__actions">
            <Button variant="danger" onClick={leaveRoom}>{spectating ? 'Stop watching' : 'Leave match'}</Button>
            {isHost && <Button onClick={() => send({ type: 'returnToLobby' })}>Back to lobby</Button>}
            <Button variant="ghost" onClick={() => setMenu(false)}>Keep playing</Button>
          </div>
          <p className="plate__sub">{spectating ? 'You are watching this match.' : 'Leaving ends your part in this match.'}</p>
          <SoundFields />
          <GraphicsField />
        </Dialog>
      )}
    </div>
  );
}
