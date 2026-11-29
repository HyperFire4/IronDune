import { useSyncExternalStore } from 'react';
import { AIM, clamp, facingForAngle, type ClientMessage, type MatchSnapshot } from '@irondune/shared';

export interface AimDraft {
  angle: number;
  power: number;
}

type Listener = () => void;

const SEND_EVERY_MS = 45;
/** After the player edits locally, ignore the server's echo for this long so the barrel never jumps back. */
const EDIT_GRACE_MS = 450;

/**
 * The aim the local player is dialling in during their turn. It exists so the barrel and HUD react
 * instantly, however slow the connection. Changes are sent to the server a few times a second; the
 * server stays the authority and clamps everything.
 */
class AimControl {
  private draft: AimDraft | null = null;
  private turn = -1;
  private editedAt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private sender: ((msg: ClientMessage) => void) | null = null;
  private readonly listeners = new Set<Listener>();

  getDraft = (): AimDraft | null => this.draft;

  subscribe = (l: Listener): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  setSender(fn: ((msg: ClientMessage) => void) | null): void {
    this.sender = fn;
  }

  /** Called with every server snapshot. */
  onState(state: MatchSnapshot, selfId: string | null): void {
    const me = selfId ? state.tanks.find((t) => t.id === selfId) : undefined;
    const mine = !!me && me.alive && state.currentId === selfId && state.phase === 'aiming';
    if (!mine || !me) {
      if (this.draft) this.set(null);
      return;
    }
    if (state.turn !== this.turn) {
      this.turn = state.turn;
      this.set({ angle: me.aim, power: me.power });
      return;
    }
    // Driving the other way makes the server mirror the barrel; follow it unless we are mid-edit.
    const d = this.draft;
    if (d && Date.now() - this.editedAt > EDIT_GRACE_MS && facingForAngle(d.angle, me.facing) !== me.facing) {
      this.set({ angle: me.aim, power: d.power });
    }
  }

  /** Set absolute values (dial, slider). */
  edit(angle: number, power: number): void {
    if (!this.draft) return;
    const next = {
      angle: Math.round(clamp(angle, AIM.minAngle, AIM.maxAngle) * 10) / 10,
      power: Math.round(clamp(power, AIM.minPower, AIM.maxPower) * 10) / 10,
    };
    if (next.angle === this.draft.angle && next.power === this.draft.power) return;
    this.editedAt = Date.now();
    this.set(next);
    if (!this.timer) this.timer = setTimeout(() => this.flush(), SEND_EVERY_MS);
  }

  nudge(dAngle: number, dPower: number): void {
    if (this.draft) this.edit(this.draft.angle + dAngle, this.draft.power + dPower);
  }

  fire(): void {
    if (!this.draft) return;
    this.flush();
    this.sender?.({ type: 'fire' });
    this.set(null); // one shot per turn
  }

  reset(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.turn = -1;
    this.set(null);
  }

  private flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.draft) this.sender?.({ type: 'aim', angle: this.draft.angle, power: this.draft.power });
  }

  private set(d: AimDraft | null): void {
    this.draft = d;
    this.listeners.forEach((l) => l());
  }
}

export const aimControl = new AimControl();

export const useAimDraft = (): AimDraft | null => useSyncExternalStore(aimControl.subscribe, aimControl.getDraft);
