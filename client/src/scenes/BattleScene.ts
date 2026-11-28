import Phaser from 'phaser';
import { WORLD, type MatchInit } from '@irondune/shared';
import { TankView } from '../entities/TankView';
import { ensureTankTextures } from '../entities/tankTextures';
import { hexToNumber } from '../game/colors';
import { matchStore, type CameraCommand } from '../network/matchStore';
import { MAP_ART, type MapArt } from '../terrain/mapArt';
import { TERRAIN_CANVAS, renderTerrain } from '../terrain/TerrainRenderer';
import { RIDGE_TEX, makeForegroundTextures, makeRidgeTexture } from '../terrain/scenery';

const WORLD_TOP = -260;
const WORLD_BOTTOM = 970;
const MAX_ZOOM = 2.2;

/**
 * Draws the battlefield and moves the camera. It never decides anything:
 * all positions come from the server's snapshots via matchStore.
 */
export class BattleScene extends Phaser.Scene {
  private match!: MatchInit;
  private art!: MapArt;
  private views = new Map<string, TankView>();
  private following = true;
  private zoomTarget = 1;
  private keys = { left: false, right: false };
  private lastSent: -1 | 0 | 1 = 0;
  private lastTurn = -1;
  private dust!: Phaser.GameObjects.Particles.ParticleEmitter;
  private dustClock = new Map<string, number>();
  private dragged = false;

  constructor() {
    super('battle');
  }

  create(): void {
    this.match = matchStore.getInit()!;
    this.art = MAP_ART[this.match.mapId];
    const state = matchStore.getState();
    for (const t of state?.tanks ?? []) ensureTankTextures(this, t.colorIndex);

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
    renderTerrain(tex.getContext(), this.match, this.art);
    tex.refresh();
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
      this.following = true;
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
      if (code === 'ArrowLeft' || code === 'KeyA') this.keys.left = down;
      else if (code === 'ArrowRight' || code === 'KeyD') this.keys.right = down;
      else return false;
      return true;
    };
    kb.on('keydown', (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (set(e.code, true)) this.pushMove();
      else if (e.code === 'Enter') matchStore.send({ type: 'endTurn' });
    });
    kb.on('keyup', (e: KeyboardEvent) => {
      if (set(e.code, false)) this.pushMove();
    });
    this.game.events.on(Phaser.Core.Events.BLUR, () => {
      this.keys.left = this.keys.right = false;
      this.pushMove();
    });

    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) =>
      this.onCameraCommand({ type: 'zoom', factor: dy > 0 ? 0.9 : 1.1 }),
    );
    this.input.on('pointerdown', () => (this.dragged = false));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!p.isDown) return;
      const cam = this.cameras.main;
      if (!this.dragged && Math.hypot(p.x - p.downX, p.y - p.downY) < 8) return;
      this.dragged = true;
      this.following = false;
      cam.scrollX -= (p.x - p.prevPosition.x) / cam.zoom;
      cam.scrollY -= (p.y - p.prevPosition.y) / cam.zoom;
    });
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
      if (state.turn !== this.lastTurn) {
        this.lastTurn = state.turn;
        this.following = true; // each new turn pulls the camera back to the action
        this.lastSent = 0; // the server clears held movement on a new turn
        this.pushMove(true);
      }
      for (const t of state.tanks) {
        let v = this.views.get(t.id);
        if (!v) {
          ensureTankTextures(this, t.colorIndex);
          v = new TankView(this, t, this.match.terrain);
          this.views.set(t.id, v);
        }
        v.update(t, dt, time, t.id === state.currentId);
        if (t.moving && t.alive) {
          const last = this.dustClock.get(t.id) ?? 0;
          if (time - last > 90) {
            this.dustClock.set(t.id, time);
            const p = v.dustPoint(t.facing);
            this.dust.emitParticleAt(p.x, p.y, 2);
          }
        }
      }
      if (this.following && state.currentId) {
        const v = this.views.get(state.currentId);
        if (v) {
          const k = Math.min(1, dt * 3.2);
          cam.scrollX += (v.x - cam.width / 2 - cam.scrollX) * k;
          cam.scrollY += (v.body.y - cam.height * 0.58 - cam.scrollY) * k;
        }
      }
    }
    cam.setZoom(cam.zoom + (this.zoomTarget - cam.zoom) * Math.min(1, dt * 8));
  }
}
