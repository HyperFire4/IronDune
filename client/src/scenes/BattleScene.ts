import Phaser from 'phaser';
import {
  AimDragGesture, PLAYER_AMMO, WORLD, applyAimDrag, type MatchInit, type MatchSnapshot, type Span,
} from '@irondune/shared';
import { AimOverlay } from '../entities/AimOverlay';
import { Effects, ensureFxTextures } from '../entities/effects';
import { ShellView } from '../entities/ShellView';
import { TankView } from '../entities/TankView';
import { ensureTankTextures } from '../entities/tankTextures';
import { hexToNumber } from '../game/colors';
import { aimControl } from '../network/aimControl';
import { matchStore, type CameraCommand } from '../network/matchStore';
import { MAP_ART, type MapArt } from '../terrain/mapArt';
import { TERRAIN_CANVAS, TerrainPainter } from '../terrain/TerrainRenderer';
import { RIDGE_TEX, makeForegroundTextures, makeRidgeTexture } from '../terrain/scenery';

const WORLD_TOP = -260;
const WORLD_BOTTOM = 970;
const MAX_ZOOM = 2.2;
const ANGLE_RATE = 45; // keyboard aiming: degrees per second while a key is held
const POWER_RATE = 36;
const FINE = 0.2; // Shift slows adjustments down for precise shots
const FONT = '"Saira Stencil One", "Barlow Condensed", sans-serif';

/**
 * Draws the battlefield and moves the camera. It never decides anything:
 * all positions come from the server's snapshots via matchStore.
 */
export class BattleScene extends Phaser.Scene {
  private match!: MatchInit;
  private art!: MapArt;
  private views = new Map<string, TankView>();
  private zoomTarget = 1;
  private keys = { left: false, right: false };
  private lastSent: -1 | 0 | 1 = 0;
  private lastTurn = -1;
  private dust!: Phaser.GameObjects.Particles.ParticleEmitter;
  private dustClock = new Map<string, number>();
  /** The pointer currently dragging the aim, if any. */
  private dragId: number | null = null;
  /** Filters the current drag (dead zone, touch rails), and the aim it started from. */
  private gesture: AimDragGesture | null = null;
  private dragStart: { angle: number; power: number } | null = null;
  private pinchDist = 0;
  private cursor = 'default';
  private painter!: TerrainPainter;
  private terrainTex!: Phaser.Textures.CanvasTexture;
  private held = { ccw: false, cw: false, up: false, down: false, fine: false };
  private acc = { angle: 0, power: 0 };
  private effects!: Effects;
  private shells = new Map<number, ShellView>();
  private aim!: AimOverlay;
  /** Set once the match has ended and the winner has had their moment. */
  private overHandled = false;
  private winners: string[] = [];
  private readonly calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  private primed = false;
  private lastBlast = 0;
  private focus: { x: number; y: number; until: number } | null = null;

  constructor() {
    super('battle');
  }

  create(): void {
    this.match = matchStore.getInit()!;
    this.art = MAP_ART[this.match.mapId];
    const state = matchStore.getState();
    for (const t of state?.tanks ?? []) ensureTankTextures(this, t.colorIndex);
    ensureFxTextures(this);

    this.buildBackdrop();
    this.buildTerrain();
    this.buildForeground();
    this.dust = this.add
      .particles(0, 0, 'dust', {
        lifespan: 700,
        speed: { min: 8, max: 34 },
        angle: { min: 200, max: 340 },
        scale: { start: 0.35, end: 1.1 },
        alpha: { start: 0.55, end: 0 },
        tint: hexToNumber(this.art.dust),
        emitting: false,
      })
      .setDepth(22);

    this.effects = new Effects(this, this.art, this.match.terrain);
    this.aim = new AimOverlay(this);

    this.setupCamera();
    this.setupInput();
    matchStore.onCamera((cmd) => this.onCameraCommand(cmd));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => matchStore.onCamera(null));
  }

  // ---------------------------------------------------------------- scenery

  private buildBackdrop(): void {
    this.art.ridges.forEach((layer, i) => {
      const key = `ridge-${i}`;
      makeRidgeTexture(this, key, layer, this.art.sky, 101 + i * 37);
      this.add
        .tileSprite(-1800, layer.y - 250, 6400, RIDGE_TEX, key)
        .setOrigin(0, 0)
        .setTileScale(0.5, 0.5) // textures are supersampled 2x
        .setScrollFactor(layer.factor, layer.factor * 0.7)
        .setDepth(i);
    });
  }

  private buildTerrain(): void {
    const { width, height } = TERRAIN_CANVAS;
    const tex = this.textures.createCanvas('terrain', width, height)!;
    this.terrainTex = tex;
    this.painter = new TerrainPainter(this.match, this.art);
    this.painter.paint(tex.getContext());
    tex.refresh();
    matchStore.takeDirty(); // the first paint already has every crater so far
    this.add.image(-TERRAIN_CANVAS.offsetX, 0, 'terrain').setOrigin(0, 0).setDepth(10);
  }

  private buildForeground(): void {
    const keys = makeForegroundTextures(this, this.art, 7);
    let x = -1100;
    let n = 0;
    while (x < WORLD.width + 3400) {
      x += 420 + ((n * 97) % 420);
      const scale = 0.4 + ((n * 53) % 30) / 100;
      this.add
        .image(x, WORLD_BOTTOM + 30, keys[n % keys.length]!)
        .setOrigin(0.5, 1)
        .setScale(scale)
        .setScrollFactor(1.45, 1)
        .setDepth(30)
        .setAlpha(0.96);
      n += 1;
    }
  }

  // ---------------------------------------------------------------- camera

  private minZoom(): number {
    const cam = this.cameras.main;
    return Math.max(cam.width / (WORLD.width + WORLD.margin * 2), cam.height / (WORLD_BOTTOM - WORLD_TOP));
  }

  private defaultZoom(): number {
    const cam = this.cameras.main;
    return Math.min(MAX_ZOOM, Math.max(this.minZoom(), cam.width / 1250, cam.height / 640));
  }

  private setupCamera(): void {
    const cam = this.cameras.main;
    cam.setBounds(-WORLD.margin, WORLD_TOP, WORLD.width + WORLD.margin * 2, WORLD_BOTTOM - WORLD_TOP);
    this.zoomTarget = this.defaultZoom();
    cam.setZoom(this.zoomTarget);
    const cur = matchStore.getState()?.tanks.find((t) => t.id === matchStore.getState()?.currentId);
    cam.scrollX = (cur?.x ?? WORLD.width / 2) - cam.width / 2;
    cam.scrollY = (cur?.y ?? 560) - cam.height * 0.58;
    this.scale.on('resize', () => {
      this.zoomTarget = Math.max(this.minZoom(), this.zoomTarget);
    });
  }

  private onCameraCommand(cmd: CameraCommand): void {
    if (cmd.type === 'follow') {
      this.zoomTarget = this.defaultZoom();
    } else {
      this.zoomTarget = Math.min(MAX_ZOOM, Math.max(this.minZoom(), this.zoomTarget * cmd.factor));
    }
  }

  // ----------------------------------------------------------------- input

  private setupInput(): void {
    const kb = this.input.keyboard!;
    kb.addCapture('LEFT,RIGHT,UP,DOWN,SPACE');
    const set = (code: string, down: boolean) => {
      switch (code) {
        case 'ArrowLeft': case 'KeyA': this.keys.left = down; return 'move';
        case 'ArrowRight': case 'KeyD': this.keys.right = down; return 'move';
        case 'KeyQ': this.held.ccw = down; return 'aim';
        case 'KeyE': this.held.cw = down; return 'aim';
        case 'ArrowUp': case 'KeyW': this.held.up = down; return 'aim';
        case 'ArrowDown': case 'KeyS': this.held.down = down; return 'aim';
        case 'ShiftLeft': case 'ShiftRight': this.held.fine = down; return 'aim';
        default: return null;
      }
    };
    kb.on('keydown', (e: KeyboardEvent) => {
      if (e.repeat) return;
      const kind = set(e.code, true);
      if (kind === 'move') this.pushMove();
      else if (kind) return;
      else if (e.code === 'Space') aimControl.fire();
      else if (/^Digit[1-9]$/.test(e.code)) {
        const id = PLAYER_AMMO[Number(e.code.slice(5)) - 1];
        if (id) aimControl.selectAmmo(id);
      }
      else if (e.code === 'Enter') matchStore.send({ type: 'endTurn' });
    });
    kb.on('keyup', (e: KeyboardEvent) => {
      if (set(e.code, false) === 'move') this.pushMove();
    });
    this.game.events.on(Phaser.Core.Events.BLUR, () => {
      this.keys.left = this.keys.right = false;
      this.held = { ccw: false, cw: false, up: false, down: false, fine: false };
      this.pushMove();
    });

    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) =>
      this.onCameraCommand({ type: 'zoom', factor: dy > 0 ? 0.9 : 1.1 }),
    );

    // Aiming: hold left or right mouse button (or one finger) and drag.
    // Up and down set the angle, forward and back set the power. The camera never pans by hand.
    this.input.mouse?.disableContextMenu();
    this.input.addPointer(1); // a second finger, for pinch zoom
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.dragId !== null || this.pinching() || !aimControl.getDraft()) return;
      if (!p.wasTouch && !p.leftButtonDown() && !p.rightButtonDown()) return;
      this.dragId = p.id;
      this.gesture = new AimDragGesture(p.wasTouch);
      const d = aimControl.getDraft()!;
      this.dragStart = { angle: d.angle, power: d.power };
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.updatePinch()) return;
      if (this.dragId !== p.id || !p.isDown || !this.gesture) return;
      const draft = aimControl.getDraft();
      if (!draft) {
        this.dragId = null;
        return;
      }
      const move = this.gesture.filter(p.x - p.prevPosition.x, p.y - p.prevPosition.y);
      if (move.dx === 0 && move.dy === 0) return;
      const next = applyAimDrag({
        angle: draft.angle,
        power: draft.power,
        facing: this.selfFacing(),
        dx: move.dx,
        dy: move.dy,
        touch: p.wasTouch,
        fine: this.held.fine,
      });
      aimControl.edit(next.angle, next.power);
    });
    const release = (p?: Phaser.Input.Pointer) => {
      if (!p || p.id === this.dragId) {
        this.dragId = null;
        this.gesture = null;
      }
      if (!this.pinching()) this.pinchDist = 0;
    };
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
    this.input.on('gameout', () => release());
  }

  /** Craters are carved into the terrain data as snapshots arrive; here the picture catches up. */
  private repaintGround(): void {
    const span: Span | null = matchStore.takeDirty();
    if (!span) return;
    this.painter.paint(this.terrainTex.getContext(), this.painter.region(span));
    this.terrainTex.refresh();
  }

  private selfFacing(): 1 | -1 {
    const s = matchStore.getState();
    return s?.tanks.find((t) => t.id === matchStore.getSelf())?.facing ?? 1;
  }

  private pinching(): boolean {
    return this.input.pointer1.isDown && this.input.pointer2.isDown;
  }

  /** Two fingers zoom the camera. Returns true while a pinch is in progress. */
  private updatePinch(): boolean {
    if (!this.pinching()) return false;
    const { pointer1: a, pointer2: b } = this.input;
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (this.dragId !== null) {
      // A second finger means "zoom", not "aim": cancel the drag and undo what the first finger did.
      this.dragId = null;
      this.gesture = null;
      if (this.dragStart && aimControl.getDraft()) aimControl.edit(this.dragStart.angle, this.dragStart.power);
    }
    if (this.pinchDist > 0 && d > 0) this.onCameraCommand({ type: 'zoom', factor: d / this.pinchDist });
    this.pinchDist = d;
    return true;
  }

  private pushMove(force = false): void {
    const move = (Number(this.keys.right) - Number(this.keys.left)) as -1 | 0 | 1;
    if (move === this.lastSent && !force) return;
    this.lastSent = move;
    matchStore.send({ type: 'input', move });
  }

  // ---------------------------------------------------------------- update

  update(time: number, delta: number): void {
    const dt = Math.min(delta, 100) / 1000;
    const state = matchStore.getState();
    const cam = this.cameras.main;

    if (state) {
      const selfId = matchStore.getSelf();
      if (!this.primed) this.prime(state);

      if (state.turn !== this.lastTurn) {
        this.lastTurn = state.turn;
        // The camera is locked on whoever's turn it is. A new turn moves it to the new tank.
        this.lastSent = 0; // the server clears held movement on a new turn
        this.focus = null;
        this.pushMove(true);
      }
      this.applyHeldKeys(dt);
      this.repaintGround();
      const draft = aimControl.getDraft();

      for (const t of state.tanks) {
        let v = this.views.get(t.id);
        if (!v) {
          ensureTankTextures(this, t.colorIndex);
          v = new TankView(this, t, this.match.terrain);
          this.views.set(t.id, v);
        }
        v.update(t, dt, time, t.id === state.currentId, t.id === selfId && draft ? draft.angle : undefined, matchStore.getStateAge());
        if (t.moving && t.alive) {
          const last = this.dustClock.get(t.id) ?? 0;
          if (time - last > 90) {
            this.dustClock.set(t.id, time);
            const p = v.dustPoint(t.facing);
            this.dust.emitParticleAt(p.x, p.y, 2);
          }
        }
      }

      this.syncShells(state, dt);
      this.playBlasts(state, time);
      this.aim.update({
        dt,
        time,
        view: selfId ? this.views.get(selfId) : undefined,
        draft,
        dragging: this.dragId !== null,
        wind: state.wind,
        terrain: this.match.terrain,
        camera: cam,
      });
      this.playVictory(state, time);

      const target = this.cameraTarget(state, time);
      if (target) {
        const k = 1 - Math.exp(-dt * target.speed);
        cam.scrollX += (target.x - cam.width / 2 - cam.scrollX) * k;
        cam.scrollY += (target.y - cam.height * 0.58 - cam.scrollY) * k;
      }
      this.setCursor(draft ? 'crosshair' : 'default');
    }
    cam.setZoom(cam.zoom + (this.zoomTarget - cam.zoom) * (1 - Math.exp(-dt * 9)));
  }

  // ---------------------------------------------------------------- combat

  /** The first snapshot we see may already hold old blasts and shells (joining mid-match). Do not replay them. */
  private prime(state: MatchSnapshot): void {
    this.primed = true;
    this.lastBlast = state.blasts.reduce((m, b) => Math.max(m, b.id), 0);
  }

  /** Turns the held keys into aim changes, accumulating so tiny fine-tune steps are never lost. */
  private applyHeldKeys(dt: number): void {
    const h = this.held;
    if (!aimControl.getDraft()) {
      this.acc = { angle: 0, power: 0 };
      return;
    }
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

  private syncShells(state: MatchSnapshot, dt: number): void {
    const age = matchStore.getStateAge();
    const live = new Set<number>();
    for (const s of state.shells) {
      live.add(s.id);
      let v = this.shells.get(s.id);
      if (!v) {
        v = new ShellView(this, s, this.match.terrain);
        this.shells.set(s.id, v);
        const gun = this.views.get(s.owner);
        if (gun) {
          gun.kick();
          const m = gun.muzzle();
          this.effects.muzzleFlash(m.x, m.y);
        }
      }
      v.update(s, age, state.wind, dt);
    }
    for (const [id, v] of this.shells) {
      if (live.has(id)) continue;
      v.destroy();
      this.shells.delete(id);
    }
  }

  private playBlasts(state: MatchSnapshot, time: number): void {
    const cam = this.cameras.main;
    const selfId = matchStore.getSelf();
    for (const b of state.blasts) {
      if (b.id <= this.lastBlast) continue;
      this.lastBlast = Math.max(this.lastBlast, b.id);
      const killed = b.hits.some((h) => h.killed);
      if (b.ammo === 'airstrike') this.effects.flare(b.x, b.y);
      else this.effects.explosion(b.x, b.y, b.radius, killed, b.crater?.radius ?? 0, b.ammo);
      this.effects.shake(Math.hypot(b.x - cam.midPoint.x, b.y - cam.midPoint.y), b.radius);
      this.focus = { x: b.x, y: b.y, until: time + (killed ? 2300 : 1700) };
      for (const h of b.hits) {
        const v = this.views.get(h.id);
        if (!v) continue;
        v.hit(h.damage);
        // Bigger hits get bigger numbers, so you can read how hard something landed at a glance.
        const size = Math.round(Math.min(44, 22 + h.damage * 0.3));
        this.effects.popup(v.x, v.body.y - 96, `-${h.damage}`, h.killed ? '#ff6a4d' : '#ffb06b', size);
        if (h.killed) this.effects.popup(v.x, v.body.y - 132, 'DESTROYED', '#efe3c6', 18);
        // When it is you, you feel it: a red flash and a harder shake.
        if (h.id === selfId && !this.calm) {
          cam.flash(260, 200, 40, 24, true);
          cam.shake(300, 0.006 + Math.min(0.01, h.damage * 0.0001));
        }
      }
    }
  }

  /**
   * The match has ended. Give the winner their moment: the camera goes to them, they get a crown
   * and a burst of confetti. A draw just lingers on the last explosion.
   */
  private playVictory(state: MatchSnapshot, time: number): void {
    if (!state.result || this.overHandled) return;
    this.overHandled = true;
    const winner = state.result.winnerId
      ? [state.result.winnerId]
      : state.tanks.filter((t) => t.team !== null && t.team === state.result!.winnerTeam && t.alive).map((t) => t.id);
    this.winners = winner;
    const views = winner.flatMap((id) => (this.views.get(id) ? [this.views.get(id)!] : []));
    for (const v of views) v.setWinner(true);
    if (views[0]) {
      this.focus = null;
      this.time.delayedCall(1500, () => views.forEach((v) => this.effects.confetti(v.x, v.body.y - 40)));
    } else if (this.focus) {
      this.focus.until = time + 60_000;
    }
  }

  private setCursor(c: string): void {
    if (c === this.cursor) return;
    this.cursor = c;
    this.input.setDefaultCursor(c);
  }

  /** What the camera should look at, and how eagerly. */
  private cameraTarget(state: MatchSnapshot, time: number): { x: number; y: number; speed: number } | null {
    // Several shells in the air (trident, cluster, airstrike): watch the middle of the group.
    const flying = state.shells.flatMap((s) => (this.shells.has(s.id) ? [this.shells.get(s.id)!] : []));
    if (flying.length) {
      const x = flying.reduce((a, v) => a + v.x, 0) / flying.length;
      const y = flying.reduce((a, v) => a + v.y, 0) / flying.length;
      return { x, y, speed: 6 };
    }
    if (this.focus && time < this.focus.until) return { x: this.focus.x, y: this.focus.y, speed: 4 };
    if (state.result) {
      // After the last explosion, settle on the winner.
      const w = this.winners.length ? this.views.get(this.winners[0]!) : undefined;
      if (w) return { x: w.x, y: w.body.y, speed: 2.4 };
    }
    const cur = state.currentId ? this.views.get(state.currentId) : undefined;
    return cur ? { x: cur.x, y: cur.body.y, speed: 3.2 } : null;
  }
}
