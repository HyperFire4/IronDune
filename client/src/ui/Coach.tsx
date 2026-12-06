import { useEffect, useRef, useState } from 'react';
import type { MatchSnapshot } from '@irondune/shared';
import { useAimDraft, type AimDraft } from '../network/aimControl';
import { isTouchDevice } from '../platform/fullscreen';
import { Button } from './Button';

/**
 * First-match coach: three short tips that walk a new player through aim, fire and "what next".
 * It shows on the first match against the bot (and again after "Replay the tutorial" in How to play),
 * moves on as the player does each thing, and can be skipped at any time.
 */

const KEY = 'irondune.coach.v1';

export const coachDone = (): boolean => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return true;
  }
};

export function setCoachDone(done: boolean): void {
  try {
    if (done) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
}

type Step = 'aim' | 'fire' | 'next' | 'done';

export function Coach({ state, selfId, active }: { state: MatchSnapshot; selfId: string; active: boolean }) {
  const [step, setStep] = useState<Step>(() => (coachDone() ? 'done' : 'aim'));
  const draft = useAimDraft();
  const first = useRef<AimDraft | null>(null);
  const firedTurn = useRef<number | null>(null);
  const touch = isTouchDevice();

  const finish = () => {
    setCoachDone(true);
    setStep('done');
  };

  // Step 1 ends when the aim moves.
  useEffect(() => {
    if (step !== 'aim' || !active || !draft) return;
    if (!first.current) {
      first.current = draft;
      return;
    }
    if (Math.abs(draft.angle - first.current.angle) > 2 || Math.abs(draft.power - first.current.power) > 2) setStep('fire');
  }, [step, active, draft]);

  // Step 2 ends when the player's shell is in the air; step 3 shows on their next turn.
  useEffect(() => {
    if (step === 'fire' && state.phase === 'flight' && state.currentId === selfId) {
      firedTurn.current = state.turn;
      setStep('next');
    }
  }, [step, state.phase, state.currentId, state.turn, selfId]);

  if (step === 'done' || state.phase === 'over') return null;
  const myNextTurn = step === 'next' && active && firedTurn.current !== null && state.turn > firedTurn.current;
  if ((step === 'aim' || step === 'fire') && !active) return null;
  if (step === 'next' && !myNextTurn) return null;

  const n = step === 'aim' ? 1 : step === 'fire' ? 2 : 3;
  return (
    <aside className="coach" role="status" aria-live="polite">
      <p className="coach__step"><span>Tutorial</span><span className="coach__pips" aria-hidden="true">{[1, 2, 3].map((i) => <i key={i} data-on={i <= n} />)}</span><span>{n} / 3</span></p>
      {step === 'aim' && (
        <p>
          <b>Aim:</b> {touch ? 'drag your thumb' : 'drag with the mouse'} anywhere on the battlefield.
          Up and down tilts the barrel. Toward the enemy adds power, back takes it away.
        </p>
      )}
      {step === 'fire' && (
        <p>
          <b>Fire!</b> Press the Fire button{touch ? '' : ' or Space'}. Check the <b>wind</b> (top right) first: it pushes
          every shell.
        </p>
      )}
      {step === 'next' && (
        <p>
          Missed? Nudge the aim and try again. Try a special shell from the <b>Ammo</b> button, or drive with the arrows
          {touch ? '' : ' (A / D)'} to find a better spot. Driving uses fuel.
        </p>
      )}
      <div className="coach__actions">
        {step === 'next' ? (
          <Button small variant="primary" onClick={finish}>Got it</Button>
        ) : (
          <Button small variant="ghost" onClick={finish}>Skip tutorial</Button>
        )}
      </div>
    </aside>
  );
}
