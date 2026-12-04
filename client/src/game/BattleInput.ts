import { AimDragGesture, PLAYER_AMMO, applyAimDrag, type AbilityId } from '@irondune/shared';
import { aimControl } from '../network/aimControl';
import { matchStore } from '../network/matchStore';

const ANGLE_RATE = 45; // keyboard aiming: degrees per second while a key is held
const POWER_RATE = 36;
const FINE = 0.2; // Shift slows adjustments down for precise shots

/**
 * Keyboard, mouse and touch on the battlefield.
 * Aiming: hold left or right mouse button (or one finger) and drag. Up and down set the angle,
 * forward and back set the power. Two fingers pinch-zoom. The camera never pans by hand.
 */
export class BattleInput {
  private keys = { left: false, right: false };
  private held = { ccw: false, cw: false, up: false, down: false, fine: false };
  private acc = { angle: 0, power: 0 };
  private lastSent: -1 | 0 | 1 = 0;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private dragId: number | null = null;
  private gesture: AimDragGesture | null = null;
  private dragStart: { angle: number; power: number } | null = null;
  private pinchDist = 0;
  private cursor = '';
  private readonly off: (() => void)[] = [];

  constructor(
    private readonly el: HTMLElement,
    private readonly zoom: (factor: number) => void,
    private readonly facing: () => 1 | -1,
    /** A tap or click when not aiming (steering a guided missile). Returns true if it was used. */
    private readonly tap: (clientX: number, clientY: number) => boolean = () => false,
  ) {
    const on = <K extends keyof WindowEventMap>(t: Window | HTMLElement, type: K, fn: (e: WindowEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      t.addEventListener(type, fn as EventListener, opts);
      this.off.push(() => t.removeEventListener(type, fn as EventListener, opts));
    };
    on(window, 'keydown', (e) => this.onKey(e, true));
    on(window, 'keyup', (e) => this.onKey(e, false));
    on(window, 'blur', () => this.releaseAll());
    on(el, 'wheel', (e) => {
      e.preventDefault();
      this.zoom(e.deltaY > 0 ? 0.9 : 1.1);
    }, { passive: false });
    on(el, 'contextmenu', (e) => e.preventDefault());
    on(el, 'pointerdown', (e) => this.onDown(e));
    on(el, 'pointermove', (e) => this.onMove(e));
    on(el, 'pointerup', (e) => this.onUp(e));
    on(el, 'pointercancel', (e) => this.onUp(e));
    on(el, 'lostpointercapture', (e) => this.onUp(e));
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    let kind: 'move' | 'aim' | null = null;
    switch (e.code) {
      case 'ArrowLeft': case 'KeyA': this.keys.left = down; kind = 'move'; break;
      case 'ArrowRight': case 'KeyD': this.keys.right = down; kind = 'move'; break;
      case 'KeyQ': this.held.ccw = down; kind = 'aim'; break;
      case 'KeyE': this.held.cw = down; kind = 'aim'; break;
      case 'ArrowUp': case 'KeyW': this.held.up = down; kind = 'aim'; break;
      case 'ArrowDown': case 'KeyS': this.held.down = down; kind = 'aim'; break;
      case 'ShiftLeft': case 'ShiftRight': this.held.fine = down; kind = 'aim'; break;
    }
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    if (kind === 'move') {
      this.pushMove();
      return;
    }
    if (kind || !down || e.repeat) return;
    if (e.code === 'Space') aimControl.fire();
    else if (/^Digit[1-9]$/.test(e.code)) {
      const id = PLAYER_AMMO[Number(e.code.slice(5)) - 1];
      if (id) aimControl.selectAmmo(id);
    } else if (e.code === 'Enter') matchStore.send({ type: 'endTurn' });
    else if (e.code === 'KeyF' || e.code === 'KeyG') {
      // Class abilities: F the first, G the second.
      const s = matchStore.getState();
      const me = s?.tanks.find((t) => t.id === matchStore.getSelf());
      const id = Object.keys(me?.abilities ?? {})[e.code === 'KeyF' ? 0 : 1] as AbilityId | undefined;
      if (id) matchStore.send({ type: 'ability', ability: id });
    }
  }

  private releaseAll(): void {
    this.keys.left = this.keys.right = false;
    this.held = { ccw: false, cw: false, up: false, down: false, fine: false };
    this.pushMove();
  }

  /** A new turn: the server cleared held movement, so send ours again. */
  newTurn(): void {
    this.lastSent = 0;
    this.pushMove(true);
  }

  private pushMove(force = false): void {
    const move = (Number(this.keys.right) - Number(this.keys.left)) as -1 | 0 | 1;
    if (move === this.lastSent && !force) return;
    this.lastSent = move;
    matchStore.send({ type: 'input', move });
  }

  private onDown(e: PointerEvent): void {
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { this.el.setPointerCapture(e.pointerId); } catch { /* fine */ }
    if (this.pointers.size >= 2) {
      this.startPinch();
      return;
    }
    if (this.dragId !== null) return;
    if (!aimControl.getDraft()) {
      this.tap(e.clientX, e.clientY);
      return;
    }
    const touch = e.pointerType !== 'mouse';
    if (!touch && e.button !== 0 && e.button !== 2) return;
    this.dragId = e.pointerId;
    this.gesture = new AimDragGesture(touch);
    const d = aimControl.getDraft()!;
    this.dragStart = { angle: d.angle, power: d.power };
  }

  private startPinch(): void {
    if (this.dragId !== null) {
      // A second finger means "zoom", not "aim": cancel the drag and undo what the first finger did.
      this.dragId = null;
      this.gesture = null;
      if (this.dragStart && aimControl.getDraft()) aimControl.edit(this.dragStart.angle, this.dragStart.power);
    }
    this.pinchDist = this.currentPinch();
  }

  private currentPinch(): number {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  private onMove(e: PointerEvent): void {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;
    if (this.pointers.size >= 2) {
      const d = this.currentPinch();
      if (this.pinchDist > 0 && d > 0) this.zoom(d / this.pinchDist);
      this.pinchDist = d;
      return;
    }
    if (this.dragId !== e.pointerId || !this.gesture) return;
    const draft = aimControl.getDraft();
    if (!draft) {
      this.dragId = null;
      return;
    }
    const move = this.gesture.filter(dx, dy);
    if (move.dx === 0 && move.dy === 0) return;
    const next = applyAimDrag({
      angle: draft.angle,
      power: draft.power,
      facing: this.facing(),
      dx: move.dx,
      dy: move.dy,
      touch: e.pointerType !== 'mouse',
      fine: this.held.fine,
    });
    aimControl.edit(next.angle, next.power);
  }

  private onUp(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    if (e.pointerId === this.dragId) {
      this.dragId = null;
      this.gesture = null;
    }
    if (this.pointers.size < 2) this.pinchDist = 0;
  }

  get dragging(): boolean {
    return this.dragId !== null;
  }

  /** Turns held keys into aim changes, accumulating so tiny fine-tune steps are never lost. */
  update(dt: number): void {
    const h = this.held;
    if (!aimControl.getDraft()) {
      this.acc = { angle: 0, power: 0 };
    } else {
      const k = h.fine ? FINE : 1;
      this.acc.angle += (Number(h.ccw) - Number(h.cw)) * ANGLE_RATE * k * dt;
      this.acc.power += (Number(h.up) - Number(h.down)) * POWER_RATE * k * dt;
      const da = Math.abs(this.acc.angle) >= 0.1 ? this.acc.angle : 0;
      const dp = Math.abs(this.acc.power) >= 0.1 ? this.acc.power : 0;
      if (da || dp) {
        aimControl.nudge(da, dp);
        if (da) this.acc.angle = 0;
        if (dp) this.acc.power = 0;
      }
    }
    const c = aimControl.getDraft() ? 'crosshair' : 'default';
    if (c !== this.cursor) {
      this.cursor = c;
      this.el.style.cursor = c;
    }
  }

  dispose(): void {
    this.off.forEach((f) => f());
  }
}
