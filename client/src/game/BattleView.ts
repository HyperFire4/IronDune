import * as THREE from 'three';
import { ABILITY_EVENTS, AMMO, DROP_INFO, HAZARD_OWNER, MAPS, WORLD, classOf, isStanding, mapGravity, playSpan, surfaceY, type MatchInit, type MatchSnapshot } from '@irondune/shared';
import * as sfx from '../audio/sfx';
import { music } from '../audio/music';
import { AimOverlay } from '../entities/AimOverlay';
import { Effects } from '../entities/effects';
import { Labels } from '../entities/Labels';
import { ShellView } from '../entities/ShellView';
import { TankView } from '../entities/TankView';
import { aimControl } from '../network/aimControl';
import { matchStore, type CameraCommand, type MatchStore } from '../network/matchStore';
import { Clouds } from '../render/sky';
import { FOV, Stage } from '../render/Stage';
import { getSettings } from '../state/settings';
import { makeBackdrop } from '../terrain/Backdrop';
import { Ground } from '../terrain/Ground';
import { Lava } from '../terrain/lava';
import { Scenery } from '../terrain/scenery';
import { Structures } from '../terrain/structures';
import { Mines } from '../entities/MineView';
import { FireView } from '../entities/FireView';
import { Crates } from '../entities/CrateView';
import { MAP_ART, type MapArt } from '../terrain/mapArt';
import { makeProps } from '../terrain/props';
import { Weather } from '../terrain/weather';
import { BattleInput } from './BattleInput';
import { CameraRig } from './CameraRig';
import { FlightFrame } from './flightFrame';
import type { Quality } from './quality';

const TAN = Math.tan(((FOV / 2) * Math.PI) / 180);

export interface BattleOptions {
  /** Where match data comes from. The real match uses the shared matchStore. */
  store?: MatchStore;
  /**
   * The home screen's bot battle: nobody plays, so there is no input, no aim line and no camera
   * buttons. `shift` moves the action sideways on screen (fraction of half the view) to clear the menu.
   */
  showcase?: { shift: number };
}

/**
 * The battlefield in 3D. It draws what the server's snapshots say (via matchStore) and moves the
 * camera; it never decides anything about the game.
 */
export class BattleView {
  private readonly stage: Stage;
  private readonly art: MapArt;
  private readonly match: MatchInit;
  private readonly ground: Ground;
  private readonly effects: Effects;
  private readonly clouds: Clouds;
  private readonly weather: Weather;
  private readonly scenery: Scenery;
  private readonly structures: Structures | null;
  private readonly lava: Lava | null;
  private readonly gravity: number;
  private erupting = false;
  /** v2.0: the lava line in the last snapshot, to notice it rising. */
  private lastLava: number | null = null;
  /** The home screen's bot battle is silent; only a real match makes sound. */
  private readonly sound: boolean;
  private readonly shellVy = new Map<number, number>();
  private lastTick = -1;
  private readonly aim: AimOverlay | null;
  private readonly labels: Labels;
  private readonly rig: CameraRig;
  private readonly input: BattleInput | null;
  private readonly store: MatchStore;
  private readonly showcase: boolean;
  private readonly views = new Map<string, TankView>();
  private readonly shells = new Map<number, ShellView>();
  private readonly mines: Mines;
  /** v1.5: burning ground left by Flamer shells. */
  private readonly fires: FireView;
  private primedFires = false;
  /** v1.9: supply crates, and the last crate opening already shown. */
  private readonly crates: Crates;
  private primedCrates = false;
  private lastPickup = 0;
  /** The camera watches a crate float down for a moment. */
  private watchCrate: { id: number; until: number } | null = null;
  /** v1.5: Driller shells already heard tunnelling. */
  private readonly drilling = new Set<number>();
  private primedMines = false;
  private readonly observer: ResizeObserver;
  private readonly calm: boolean;
  private readonly tmp = new THREE.Vector3();
  private readonly buf = new THREE.Vector2();
  private readonly projV = new THREE.Vector3();
  private raf = 0;
  private lastTime = 0;
  private clock = 0;
  private readonly flight = new FlightFrame();
  /** Set by the resize observer; the resize itself happens once, at the next frame. */
  private resizePending = false;
  private lastTurn = -1;
  private primed = false;
  private lastBlast = 0;
  private focus: { x: number; y: number; until: number } | null = null;
  private overHandled = false;
  private winners: string[] = [];
  private timers: { at: number; fn: () => void }[] = [];
  private readonly emitClock = new Map<string, number>();
  private readonly wreckedAt = new Map<string, number>();
  private width = 1;
  private height = 1;
  /** A white sheet over the screen for the nuke's flash. */
  private readonly flashEl: HTMLDivElement;

  /** Frame-rate watch for Auto graphics: [frames, seconds] since the battlefield settled. */
  private perf = { frames: 0, time: 0, done: false };

  constructor(
    private readonly host: HTMLElement,
    private readonly quality: Quality,
    private readonly onSlow?: () => void,
    opts: BattleOptions = {},
  ) {
    this.store = opts.store ?? matchStore;
    this.showcase = Boolean(opts.showcase);
    this.sound = !this.showcase;
    this.match = this.store.getInit()!;
    this.art = MAP_ART[this.match.mapId];
    this.calm = getSettings().reduceMotion || (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
    this.stage = new Stage(host, quality, this.art);
    const scene = this.stage.scene;

    this.ground = new Ground(this.match, this.art, quality);
    this.store.takeDirty(); // the first build already has every crater so far
    scene.add(this.ground.group);
    if (this.art.backdrop.style !== 'islands') scene.add(makeBackdrop(this.ground, this.art, quality));
    scene.add(makeProps(this.ground, this.art, quality));
    this.gravity = mapGravity(this.match.mapId);
    this.scenery = new Scenery(this.art, this.ground, quality, this.match.mapId);
    scene.add(this.scenery.group);
    const st = new Structures(this.match.mapId, quality, this.match.wrecked ?? [], this.match.terrain);
    this.structures = st.count > 0 ? st : null;
    if (this.structures) scene.add(this.structures.group);
    const lava = MAPS[this.match.mapId].rules.lava;
    this.lava = lava ? new Lava(this.store.getState()?.lava ?? lava.startY, lava.mode === 'rise', this.art.haze) : null;
    if (this.lava) scene.add(this.lava.group);
    this.clouds = new Clouds(this.art, quality.clouds, 1800);
    scene.add(this.clouds.group);
    this.weather = new Weather(this.art, quality.weather);
    scene.add(this.weather.points);
    this.effects = new Effects(this.ground, this.match.terrain, this.art, quality);
    scene.add(this.effects.group);
    this.mines = new Mines(this.match.terrain);
    scene.add(this.mines.group);
    this.fires = new FireView(this.match.terrain, this.effects, quality);
    scene.add(this.fires.group);
    this.crates = new Crates(host, this.match.terrain, quality.shadows);
    scene.add(this.crates.group);

    this.flashEl = document.createElement('div');
    this.flashEl.className = 'screen-flash';
    host.appendChild(this.flashEl);
    this.aim = this.showcase ? null : new AimOverlay(host);
    this.labels = new Labels(host);
    this.rig = new CameraRig(this.stage.camera, 1, 1);
    this.rig.shift = opts.showcase?.shift ?? 0;
    const [spanLo, spanHi] = playSpan(this.match.mapId);
    this.rig.setSpan(spanLo, spanHi);
    this.input = this.showcase ? null : new BattleInput(this.stage.canvas, (f) => this.rig.zoomBy(f), () => this.selfFacing(), (x, y) => this.onTap(x, y));

    this.observer = new ResizeObserver(() => (this.resizePending = true));
    this.observer.observe(host);
    this.resize();
    this.rig.zoom = this.rig.zoomTarget = this.rig.defaultZoom() * (this.showcase ? 0.85 : 1);
    const state = this.store.getState();
    const cur = state?.tanks.find((t) => t.id === state.currentId);
    this.rig.snap(cur?.x ?? WORLD.width / 2, cur?.y ?? 560);
    if (!this.showcase) matchStore.onCamera((cmd) => this.onCamera(cmd));
  }

  /** Compile shaders and draw once before the loading text goes away. */
  async warmUp(): Promise<void> {
    this.frame(performance.now());
    // Explosion pieces are hidden until used, and hidden things are not compiled. Show them for the
    // compile, so the first shot does not stall while the phone builds their shaders.
    this.effects.prepare(true);
    // Same for a shell in flight: build one out of sight, compile it, then throw it away.
    const probe = new ShellView({ id: -1, owner: '', x: 1800, y: 300, vx: 0, vy: 0, ammo: 'standard' }, this.match.terrain, this.effects, this.quality.shadows, this.gravity);
    this.stage.scene.add(probe.group);
    try {
      await this.stage.renderer.compileAsync(this.stage.scene, this.stage.camera);
      this.stage.render(); // and upload them to the GPU once, off screen behind the loading text
    } catch {
      /* older browsers: compiled on first draw instead */
    }
    this.effects.prepare(false);
    probe.dispose();
  }

  start(): void {
    const loop = (t: number) => {
      this.raf = requestAnimationFrame(loop);
      this.frame(t);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private resize(): void {
    this.resizePending = false;
    const w = this.host.clientWidth || 800;
    const h = this.host.clientHeight || 600;
    // Phones fire many resizes while the address bar slides or the phone turns: only real changes count.
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.stage.resize(w, h);
    this.aim?.resize(w, h);
    this.rig.resize(w, h);
  }

  private onCamera(cmd: CameraCommand): void {
    if (cmd.type === 'follow') this.rig.zoomTarget = this.rig.defaultZoom();
    else this.rig.zoomBy(cmd.factor);
  }

  /** A tap on the battlefield while your guided missile flies: steer it toward that spot. */
  private onTap(clientX: number, clientY: number): boolean {
    const state = this.store.getState();
    const self = this.store.getSelf();
    if (!state || !self || !state.shells.some((s) => s.owner === self && s.steer)) return false;
    const r = this.stage.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.stage.camera);
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit)) return false;
    matchStore.send({ type: 'steer', x: hit.x, y: -hit.y });
    this.labels.popup(hit.x, hit.y + 30, 'TARGET', '#ff6a7a', 20);
    if (this.sound) sfx.select();
    return true;
  }

  private selfFacing(): 1 | -1 {
    const s = this.store.getState();
    return s?.tanks.find((t) => t.id === this.store.getSelf())?.facing ?? 1;
  }

  /** Screen pixels of a 3D point, or null if it is behind the camera. */
  private project = (x: number, y: number, z: number): { x: number; y: number } | null => {
    const v = this.projV.set(x, y, z).project(this.stage.camera);
    if (v.z > 1) return null;
    return { x: (v.x + 1) * 0.5 * this.width, y: (1 - v.y) * 0.5 * this.height };
  };

  /** Where a sound comes from, seen from the camera: left/right and how close to the action. */
  private at(x: number, yDown: number): sfx.Place {
    const hw = Math.max(200, this.rig.halfWidth);
    const dx = x - this.rig.x;
    const d = Math.hypot(dx, yDown - this.rig.y) / hw;
    return { pan: Math.max(-1, Math.min(1, dx / hw)), near: Math.max(0, Math.min(1, 1.5 - d * 0.75)) };
  }

  private later(ms: number, fn: () => void): void {
    this.timers.push({ at: this.clock + ms / 1000, fn });
  }

  // ------------------------------------------------------------------ frame

  private frame(now: number): void {
    const dt = this.lastTime ? Math.min(0.1, (now - this.lastTime) / 1000) : 1 / 60;
    this.lastTime = now;
    this.clock += dt;
    this.watchSpeed(now);
    if (this.resizePending) this.resize();
    const time = now;
    const state = this.store.getState();

    if (this.timers.length) {
      const due = this.timers.filter((t) => t.at <= this.clock);
      this.timers = this.timers.filter((t) => t.at > this.clock);
      due.forEach((t) => t.fn());
    }

    if (state) {
      if (!this.primed) this.prime(state);
      if (state.turn !== this.lastTurn) {
        this.lastTurn = state.turn;
        this.focus = null;
        this.input?.newTurn();
        if (this.sound && state.currentId && !state.result && state.phase === 'aiming') {
          if (state.currentId === this.store.getSelf()) sfx.yourTurn();
          else sfx.otherTurn();
        }
        if (this.sound) music.setHeat(Math.min(1, state.turn / 14));
      }
      if (this.sound) this.playTimer(state);
      this.input?.update(dt);
      const dirty = this.store.takeDirty();
      if (dirty) this.ground.update(dirty);
      this.updateTanks(state, dt, time);
      this.syncShells(state, dt, time);
      this.syncMines(state);
      this.syncFires(state);
      this.syncCrates(state);
      this.playBlasts(state);
      this.playPickups(state);
      this.playMap(state, dt);
      this.playVictory(state);
      const target = this.cameraTarget(state, dt);
      if (target) this.rig.follow(target.x, target.y, target.speed, dt);
    }

    this.rig.update(dt);
    const c = this.rig.center;
    this.stage.focus(c.x, c.y, this.rig.halfWidth, this.rig.distance);
    const scale = (this.stage.renderer.getDrawingBufferSize(this.buf).y || this.height) / (2 * TAN);
    this.effects.setScale(scale);
    this.weather.setScale(scale);
    this.effects.update(dt);
    this.mines.update(dt);
    this.fires.update(dt);
    this.clouds.update(dt, state?.wind ?? 0);
    this.scenery.update(dt);
    this.weather.update(dt, state?.wind ?? 0, c.x, c.y, this.rig.halfWidth);
    this.stage.render();

    if (state) {
      const selfId = this.store.getSelf();
      const me = selfId ? state.tanks.find((t) => t.id === selfId) : undefined;
      // No aiming line while a Scout runs after its shot: it cannot fire.
      const draft = this.showcase || me?.retreat ? null : aimControl.getDraft();
      this.aim?.update({
        range: classOf(me).range,
        laser: me?.armed === 'laser',
        dt,
        time,
        view: selfId ? this.views.get(selfId) : undefined,
        draft,
        dragging: this.input?.dragging ?? false,
        wind: state.wind,
        gravity: this.gravity,
        terrain: this.match.terrain,
        project: (x, y) => this.project(x, -y, 0) ?? { x: -9999, y: -9999 },
        width: this.width,
        height: this.height,
      });
      this.labels.update(state.tanks, this.views, state.currentId, this.project, dt);
    }
    for (const x of this.crates.update(dt, this.project)) {
      // Touch down: a puff of dust either side and a wooden thud.
      const y = surfaceY(this.match.terrain, x);
      this.effects.dust(this.tmp.set(x - 14, -y + 4, 6), -1);
      this.effects.dust(this.tmp.set(x + 14, -y + 4, 6), 1);
      if (this.sound) sfx.crateLand(this.at(x, y));
    }
  }

  /**
   * On Auto + High, if the game runs under about 30 frames a second for a while, ask to be
   * rebuilt on Low. Measured after a few seconds, so loading hiccups do not count.
   */
  private watchSpeed(now: number): void {
    if (this.perf.done || !this.onSlow) return;
    // The real battle only steps down from High chosen by Auto. The home screen always watches itself.
    if (!this.showcase && (!this.quality.auto || this.quality.level !== 'high')) return;
    if (this.clock < 2) return;
    if (document.hidden) return;
    this.perf.frames += 1;
    if (this.perf.time === 0) this.perf.time = now;
    const span = (now - this.perf.time) / 1000;
    if (span < 4) return;
    this.perf.done = true;
    if (this.perf.frames / span < (this.showcase ? 26 : 30)) this.onSlow();
  }

  /** The first snapshot we see may already hold old blasts and shells (joining mid-match). Do not replay them. */
  private prime(state: MatchSnapshot): void {
    this.primed = true;
    this.lastBlast = state.blasts.reduce((m, b) => Math.max(m, b.id), 0);
    this.lastPickup = (state.pickups ?? []).reduce((m, p) => Math.max(m, p.id), 0);
  }

  /** Ticks for the last five seconds of your own turn. */
  private playTimer(state: MatchSnapshot): void {
    const left = state.timeLeft;
    if (left === null || state.currentId !== this.store.getSelf() || state.phase !== 'aiming') {
      this.lastTick = -1;
      return;
    }
    const sec = Math.ceil(left);
    if (sec !== this.lastTick && sec <= 5 && sec > 0) sfx.tick(sec <= 3);
    this.lastTick = sec;
  }

  private updateTanks(state: MatchSnapshot, dt: number, time: number): void {
    const selfId = this.store.getSelf();
    if (this.sound) {
      const driving = state.tanks.find((t) => t.moving && t.alive);
      const v = driving && this.views.get(driving.id);
      if (v) sfx.setEngine(1, this.at(v.x, v.y));
      else sfx.setEngine(0);
    }
    const draft = this.showcase ? null : aimControl.getDraft();
    for (const t of state.tanks) {
      let v = this.views.get(t.id);
      if (!v) {
        v = new TankView(t, this.match.terrain, this.quality.shadows, this.art.haze);
        this.views.set(t.id, v);
        this.stage.scene.add(v.root);
      }
      v.update(t, dt, time, t.id === selfId && draft ? draft.angle : undefined, this.store.getStateAge());
      const last = this.emitClock.get(t.id) ?? 0;
      if (t.alive && !t.moving && t.id === state.currentId && state.phase === 'aiming' && time - last > 420) {
        // Idling engine: a lazy puff now and then, so the tank whose turn it is looks alive.
        this.emitClock.set(t.id, time);
        this.effects.exhaust(v.exhaustPoint(this.tmp), -t.facing);
      } else if (t.moving && t.alive && time - last > 70) {
        this.emitClock.set(t.id, time);
        this.effects.dust(v.dustPoint(this.tmp, 1), -t.facing);
        this.effects.dust(v.dustPoint(this.tmp, -1), -t.facing);
        this.effects.exhaust(v.exhaustPoint(this.tmp), -t.facing);
      }
      if (t.alive && t.hp < t.maxHp * 0.5) {
        const badly = t.hp < t.maxHp * 0.25;
        const smokeKey = `${t.id}:dmg`;
        if (time - (this.emitClock.get(smokeKey) ?? 0) > (badly ? 150 : 260)) {
          this.emitClock.set(smokeKey, time);
          this.effects.damageSmoke(v.smokePoint(this.tmp), badly);
        }
      }
      if (!t.alive) {
        if (!this.wreckedAt.has(t.id)) this.wreckedAt.set(t.id, this.clock);
        const age = this.clock - this.wreckedAt.get(t.id)!;
        if (time - last > (age < 6 ? 90 : 240)) {
          this.emitClock.set(t.id, time);
          this.effects.wreck(v.smokePoint(this.tmp), age < 6);
        }
      }
    }
  }

  private syncShells(state: MatchSnapshot, dt: number, time: number): void {
    const age = this.store.getStateAge();
    const live = new Set<number>();
    for (const s of state.shells) {
      live.add(s.id);
      let v = this.shells.get(s.id);
      if (!v) {
        v = new ShellView(s, this.match.terrain, this.effects, this.quality.shadows, this.gravity);
        this.shells.set(s.id, v);
        this.stage.scene.add(v.group);
        const gun = this.views.get(s.owner);
        if (gun) {
          gun.kick();
          const m = gun.muzzle();
          this.effects.muzzleFlash(m.x, m.y, gun.aimDeg);
          if (s.owner === this.store.getSelf() && !this.calm) this.rig.shake(0.18);
          if (this.sound && (AMMO[s.ammo]?.selectable !== false || s.ammo === 'missile')) sfx.cannon(this.at(m.x, m.y), s.ammo === 'nuke');
          if (s.owner === this.store.getSelf() && s.steer) this.labels.popup(m.x, -m.y + 40, 'TAP TO STEER', '#ff8a9a', 20);
          else if (this.sound && s.ammo === 'prong') sfx.cannon(this.at(m.x, m.y));
        }
        if (this.sound && s.ammo === 'bomblet') sfx.split(this.at(s.x, s.y));
        if (this.sound && (s.ammo === 'airbomb' || s.ammo === 'lavabomb')) sfx.whistle(this.at(s.x, s.y));
        if (s.ammo === 'bolt') {
          // The bolt lands almost at once: draw the strike to where it will hit.
          this.effects.lightning(s.x, surfaceY(this.match.terrain, s.x) - 15);
          if (this.sound) sfx.explosion(1.6, this.at(s.x, s.y));
          if (!this.calm) this.flashEl.animate([{ opacity: 0.45 }, { opacity: 0 }], { duration: 380, easing: 'ease-out' });
        }
      }
      if (s.drilling && !this.drilling.has(s.id)) {
        this.drilling.add(s.id);
        if (this.sound) sfx.drill(this.at(s.x, s.y));
        this.labels.popup(s.x, -s.y + 40, 'DRILLING!', '#e8c78a', 18);
      }
      if (this.sound && s.ammo === 'bouncer') {
        // y grows downward: falling (vy > 0) then suddenly rising means it skipped off the ground.
        const prev = this.shellVy.get(s.id);
        if (prev !== undefined && prev > 40 && s.vy < -20) sfx.bounce(this.at(s.x, s.y));
        this.shellVy.set(s.id, s.vy);
      }
      v.update(s, age, state.wind, dt, time);
    }
    for (const [id, v] of this.shells) {
      if (live.has(id)) continue;
      v.dispose();
      this.shells.delete(id);
      this.shellVy.delete(id);
    }
  }

  /** Mines appear when a Scout drops one, and vanish when they go off. */
  private syncMines(state: MatchSnapshot): void {
    const selfId = this.store.getSelf();
    const me = selfId ? state.tanks.find((t) => t.id === selfId) : undefined;
    const friendly = (owner: string) => {
      if (!me || owner === me.id) return true;
      const o = state.tanks.find((t) => t.id === owner);
      return me.team !== null && o?.team === me.team;
    };
    const fresh = this.mines.sync(state.mines ?? [], friendly);
    if (!this.primedMines) {
      this.primedMines = true;
      return;
    }
    for (const m of fresh) {
      const y = surfaceY(this.match.terrain, m.x);
      if (friendly(m.owner)) this.labels.popup(m.x, -y + 50, 'MINE SET', '#ff8a7a', 18);
      if (this.sound) sfx.select();
    }
  }

  /** v1.5: Flamer fires appear (with a whoosh) and burn out. */
  private syncFires(state: MatchSnapshot): void {
    const fresh = this.fires.sync(state.fires ?? []);
    if (!this.primedFires) {
      this.primedFires = true;
      return;
    }
    for (const f of fresh) {
      const y = surfaceY(this.match.terrain, f.x) - 15;
      this.effects.ignite(f.x, y, f.radius * 0.8);
      if (this.sound) sfx.ignite(this.at(f.x, y));
      this.labels.popup(f.x, -y + 60, f.big ? 'INFERNO!' : 'FIRE!', '#ffa04a', f.big ? 26 : 20);
    }
  }

  /** v1.9: a crate appears high above the battlefield: call it out and glance at it. */
  private syncCrates(state: MatchSnapshot): void {
    const { fresh } = this.crates.sync(state.crates ?? []);
    if (!this.primedCrates) {
      this.primedCrates = true;
      return;
    }
    for (const c of fresh) {
      const y = surfaceY(this.match.terrain, c.x);
      this.labels.popup(c.x, -y + 60, 'SUPPLY DROP!', '#ffd36a', 26, 2.4);
      if (this.sound) sfx.supplyDrop(this.at(c.x, y - 300));
      if (!state.shells.length) this.watchCrate = { id: c.id, until: this.clock + 2.2 };
    }
  }

  /** v1.9: a crate opened. Say what was in it, over whoever got it. */
  private playPickups(state: MatchSnapshot): void {
    for (const p of state.pickups ?? []) {
      if (p.id <= this.lastPickup) continue;
      this.lastPickup = p.id;
      const info = DROP_INFO[p.kind];
      if (p.kind === 'trap') {
        this.labels.popup(p.x, -p.y + 90, info.popup, info.color, 24, 2.2);
        continue; // the blast itself plays as an explosion
      }
      const v = p.by ? this.views.get(p.by) : undefined;
      if (!v) {
        this.effects.sparkle(p.x, p.y, '#d9c79a', 30);
        this.labels.popup(p.x, -p.y + 50, 'CRATE SMASHED', '#d9c79a', 18);
        continue;
      }
      const top = -v.y + 80 * v.size;
      const text = p.kind === 'repair' ? `+${p.heal ?? 0} REPAIR`
        : p.kind === 'shell' ? `+${p.count ?? 1} ${p.ammo === 'nuke' ? 'NUKE' : 'AIRSTRIKE'}${(p.count ?? 1) > 1 ? 'S' : ''}`
        : info.popup;
      this.effects.sparkle(v.x, v.y, info.color, 70);
      if (p.shot) this.effects.sparkle(p.x, p.y, info.color, 30);
      this.labels.popup(v.x, top + 30, text, info.color, p.kind === 'shell' && p.ammo === 'nuke' ? 30 : 24, 2.4);
      if (this.sound) sfx.pickup(this.at(v.x, v.y));
      if (!state.shells.length) this.focus = { x: v.x, y: v.y, until: this.clock + 1.1 };
    }
  }

  /** A class ability was used: a small effect and a word over the tank. */
  private playAbility(b: MatchSnapshot['blasts'][number]): void {
    const v = this.views.get(b.owner);
    const x = v?.x ?? b.x;
    const top = -(v?.y ?? b.y) + 70 * (v?.size ?? 1);
    if (b.ammo === 'wall') {
      this.effects.wallRise(b.x, b.y, 46, 80);
      if (this.sound) sfx.collapse(this.at(b.x, b.y), false);
      this.labels.popup(x, top + 20, 'DIRT WALL', '#e8c78a', 20);
    } else if (b.ammo === 'repair') {
      this.effects.sparkle(x, v?.y ?? b.y, '#7dff9a');
      if (this.sound) sfx.select();
      this.labels.popup(x, top + 20, `+${b.heal ?? 0}`, '#7dff9a', 30);
    } else if (b.ammo === 'shield') {
      this.effects.sparkle(x, v?.y ?? b.y, '#6fd3ff', 80);
      if (this.sound) sfx.select();
      this.labels.popup(x, top + 20, 'SHIELD UP', '#8fdcff', 20);
    } else {
      this.effects.sparkle(b.x, b.y, '#ffe07a', 30);
      if (this.sound) sfx.cannon(this.at(b.x, b.y));
      this.labels.popup(x, top + 20, 'DASH!', '#ffe07a', 22);
    }
    this.focus = { x, y: v?.y ?? b.y, until: this.clock + 0.9 };
  }

  private playBlasts(state: MatchSnapshot): void {
    const selfId = this.store.getSelf();
    for (const b of state.blasts) {
      if (b.id <= this.lastBlast) continue;
      this.lastBlast = Math.max(this.lastBlast, b.id);
      const killed = b.hits.some((h) => h.killed);
      if (ABILITY_EVENTS.includes(b.ammo)) {
        this.playAbility(b);
        continue;
      }
      if (b.ammo === 'overtime') {
        // v1.4: time is up and every tank loses health together.
        // v1.5: health drains smoothly (the bars slide down), so no numbers popping every second.
        if (this.sound) sfx.drain();
        for (const h of b.hits) {
          const v = this.views.get(h.id);
          if (!v) continue;
          if (h.killed) {
            this.effects.explosion(v.x, v.y - 14, 60, true, 0, 'standard');
            v.blowTurret();
            this.effects.cookOff(v.x, v.y - 24);
            this.labels.popup(v.x, -v.y + 118, 'OUT OF TIME', '#efe3c6', 18);
            if (this.sound) sfx.tankDestroyed(this.at(v.x, v.y));
            this.focus = { x: v.x, y: v.y, until: this.clock + 1.8 };
            if (!this.calm) this.rig.shake(0.4);
          }
          if (h.id === selfId && !this.calm) this.labels.hurt();
        }
        continue;
      }
      if (b.ammo === 'fire') {
        // v1.5 Flamer fire: a tank starting its turn in the flames, or ice melting under them.
        if (b.hits.length) {
          this.effects.burn(b.x, b.y);
          if (this.sound) sfx.sizzle(this.at(b.x, b.y));
        }
        for (const h of b.hits) {
          const v = this.views.get(h.id);
          if (!v) continue;
          if (h.blocked) {
            this.playBlocked(v);
            continue;
          }
          v.hit(h.damage);
          if (h.fell) {
            this.labels.popup(v.x, -v.y + 100, 'THROUGH THE ICE!', '#bfe6ff', 20);
            if (this.sound) sfx.fall(this.at(v.x, v.y));
            continue;
          }
          this.labels.popup(v.x, -v.y + 90, `-${h.damage}`, '#ff8a3a', 26);
          this.labels.popup(v.x, -v.y + 118, h.killed ? 'BURNED UP' : 'ON FIRE!', '#ffcf7a', 18);
          if (h.killed) v.blowTurret();
          if (h.id === selfId && !this.calm) this.labels.hurt();
        }
        if (b.hits.length) this.focus = { x: b.x, y: b.y, until: this.clock + 1.4 };
        continue;
      }
      if (b.ammo === 'burn') {
        this.effects.burn(b.x, b.y);
        if (this.sound) sfx.sizzle(this.at(b.x, b.y));
        for (const h of b.hits) {
          const v = this.views.get(h.id);
          if (!v) continue;
          if (h.blocked) {
            this.playBlocked(v);
            continue;
          }
          v.hit(h.damage);
          this.labels.popup(v.x, -v.y + 90, `-${h.damage}`, '#ff8a3a', 26);
          this.labels.popup(v.x, -v.y + 118, h.killed ? 'BURNED UP' : 'LAVA!', '#ffcf7a', 18);
          if (h.killed) v.blowTurret();
        }
        this.focus = { x: b.x, y: b.y, until: this.clock + 1.4 };
        continue;
      }
      if (b.ammo === 'airstrike') {
        this.effects.flare(b.x);
        if (this.sound) sfx.airstrike(this.at(b.x, b.y));
        this.labels.popup(b.x, -b.y + 50, 'INCOMING', '#ff8a73', 20);
      } else {
        this.effects.explosion(b.x, b.y, b.radius, killed, b.crater?.radius ?? 0, b.ammo);
        if (b.force) this.effects.gravityWave(b.x, b.y, b.radius, b.force === 'pull');
        if (this.sound) sfx.explosion(b.radius / 76, this.at(b.x, b.y), b.ammo === 'nuke');
        if (b.ammo === 'nuke' && !this.calm) {
          this.flashEl.animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: 900, easing: 'ease-out' });
        }
        if (!this.calm) {
          const near = Math.max(0, 1 - Math.hypot(b.x - this.rig.x, b.y - this.rig.y) / (b.radius * 6));
          if (near > 0.05) this.rig.shake(0.2 + 0.55 * near * Math.min(2, b.radius / 76));
        }
      }
      this.focus = { x: b.x, y: b.y, until: this.clock + (killed ? 2.3 : 1.7) };
      if (b.boost) this.labels.popup(b.x, -b.y + 70, 'DOUBLE DAMAGE!', '#ff9a5a', 22);
      for (const h of b.hits) {
        const v = this.views.get(h.id);
        if (!v) continue;
        if (h.blocked) {
          this.playBlocked(v);
          continue;
        }
        v.hit(h.damage);
        if (this.sound) {
          const p = this.at(v.x, v.y);
          if (h.fell) sfx.fall(p);
          else if (h.killed) sfx.tankDestroyed(p);
          else if (h.damage >= 8) sfx.armorHit(p, h.damage >= 30);
        }
        // Bigger hits get bigger numbers, so you can read how hard something landed at a glance.
        const size = Math.round(Math.min(44, 22 + h.damage * 0.3));
        this.labels.popup(v.x, -v.y + 90, `-${h.damage}`, h.killed ? '#ff6a4d' : '#ffb06b', size);
        if (h.fell) {
          this.labels.popup(v.x, -v.y + 118, b.owner === h.id || b.owner === HAZARD_OWNER ? 'FELL!' : 'KNOCKED OFF!', '#efe3c6', 18);
        } else if (h.killed) {
          this.labels.popup(v.x, -v.y + 118, 'DESTROYED', '#efe3c6', 18);
          v.blowTurret();
          this.effects.cookOff(v.x, v.y - 24);
        }
        if (h.id === selfId && !this.calm) {
          this.labels.hurt();
          this.rig.shake(0.45 + Math.min(0.4, h.damage / 100));
        }
      }
    }
  }

  /** v1.9: a crate shield soaked up a whole hit. */
  private playBlocked(v: TankView): void {
    this.effects.sparkle(v.x, v.y, '#8fdcff', 90);
    this.labels.popup(v.x, -v.y + 96, 'BLOCKED!', '#8fdcff', 28);
    if (this.sound) sfx.blocked(this.at(v.x, v.y));
  }

  /** Map hazards: buildings and bridges, the lava line, eruptions. */
  private playMap(state: MatchSnapshot, dt: number): void {
    if (this.structures) {
      const fell = this.structures.sync(state.structures ?? [], this.match.wrecked ?? [], dt, {
        smoke: (x, y, heavy) => this.effects.damageSmoke(this.tmp.set(x, y, -20), heavy),
        crack: (x, y) => { if (this.sound) sfx.iceCrack(this.at(x, y)); },
        // v2.0: a toppling pillar hits the ground.
        impact: (from, to, y) => {
          this.effects.collapse(from, to, y, 30);
          if (this.sound) sfx.collapse(this.at((from + to) / 2, y), true);
          if (!this.calm) this.rig.shake(0.45);
        },
      });
      // A walkway that falls with its building does not need its own headline.
      const buildingFell = fell.some((st) => st.kind === 'building');
      for (const st of fell) {
        const mid = (st.from + st.to) / 2;
        const solid = isStanding(st.kind);
        const ground = solid ? surfaceY(this.match.terrain, mid) : st.top(mid);
        const height = solid ? Math.max(40, ground - st.top(mid)) : 40;
        if (st.kind === 'ice') {
          // v1.5 Arctic Base: the slab breaks and sinks in a burst of spray.
          this.effects.splash(st.from, st.to, st.top(mid) + 10);
          this.labels.popup(mid, -st.top(mid) + 60, 'ICE BROKE!', '#bfe6ff', 22);
          if (this.sound) sfx.splash(this.at(mid, st.top(mid)));
          if (!this.calm) this.rig.shake(0.3);
          this.focus = { x: mid, y: st.top(mid), until: this.clock + 1.4 };
          continue;
        }
        this.effects.collapse(st.from, st.to, ground - (solid ? 0 : 10), height);
        if (st.kind === 'walkway' && buildingFell) continue;
        const word = st.kind === 'ship' ? 'SHIP SUNK!' : st.kind === 'tomb' ? 'SMASHED!' : st.kind === 'building' ? 'BUILDING DOWN!'
          : st.kind === 'pillar' ? 'TIMBER!' : st.kind === 'gingerbread' ? 'HOUSE CRUMBLED!'
          : st.kind === 'walkway' ? 'WALKWAY DOWN!' : solid ? 'COLLAPSE!' : 'BRIDGE DOWN!';
        this.labels.popup(mid, -st.top(mid) + 60, word, '#ffcf7a', 22);
        if (this.sound) sfx.collapse(this.at(mid, ground), solid);
        if (!this.calm) this.rig.shake(0.5);
        this.focus = { x: mid, y: st.top(mid), until: this.clock + 1.6 };
      }
    }
    if (this.lava && state.lava !== null) {
      // v2.0 Lava Lake: the lava has risen a step at the end of the round.
      if (this.lastLava !== null && state.lava < this.lastLava - 0.5 && MAPS[this.match.mapId].rules.lava?.mode === 'rise') {
        const x = this.rig.x;
        const top = MAPS[this.match.mapId].rules.lava!.topY;
        this.labels.popup(x, -state.lava + 150, state.lava <= top ? 'LAVA AT ITS HIGHEST!' : 'THE LAVA RISES!', '#ff8a3a', 30);
        if (this.sound) sfx.eruption(this.at(x, state.lava));
        if (!this.calm) this.rig.shake(0.35);
      }
      this.lastLava = state.lava;
      this.lava.update(dt, state.lava, this.rig.x);
    }
    if (state.eruption && !this.erupting) {
      const x = WORLD.width / 2;
      const y = surfaceY(this.match.terrain, x) - 30;
      this.effects.eruption(x, y);
      this.labels.popup(x, -y + 160, 'ERUPTION!', '#ff8a3a', 34);
      if (this.sound) sfx.eruption(this.at(x, y));
      if (!this.calm) this.rig.shake(0.8);
      this.focus = { x, y: y + 120, until: this.clock + 1.2 };
    }
    this.erupting = state.eruption;
  }

  /**
   * The match has ended. Give the winner their moment: the camera goes to them, they get a crown
   * and a burst of confetti. A draw just lingers on the last explosion.
   */
  private playVictory(state: MatchSnapshot): void {
    if (!state.result || this.overHandled) return;
    this.overHandled = true;
    const winner = state.result.winnerId
      ? [state.result.winnerId]
      : state.tanks.filter((t) => t.team !== null && t.team === state.result!.winnerTeam && t.alive).map((t) => t.id);
    this.winners = winner;
    if (this.sound) {
      const self = this.store.getSelf();
      const me = state.tanks.find((t) => t.id === self);
      music.setQuiet(true);
      sfx.stopEngine();
      // Players hear whether they won; watchers just hear the fanfare.
      this.later(900, () => (!me || winner.includes(me.id) || (me.team !== null && me.team === state.result!.winnerTeam) ? sfx.victory() : sfx.defeat()));
    }
    const views = winner.flatMap((id) => (this.views.get(id) ? [this.views.get(id)!] : []));
    for (const v of views) v.winner = true;
    if (views[0]) {
      this.focus = null;
      this.later(1500, () => views.forEach((v) => this.effects.confetti(v.x, v.y - 30)));
    } else if (this.focus) {
      this.focus.until = this.clock + 60;
    }
  }

  /** What the camera should look at, and how eagerly. */
  private cameraTarget(state: MatchSnapshot, dt: number): { x: number; y: number; speed: number } | null {
    // Several shells in the air (trident, cluster, airstrike): watch the middle of the group.
    const flying = state.shells.flatMap((s) => (this.shells.has(s.id) ? [this.shells.get(s.id)!] : []));
    const flight = this.flight.update(this.rig, this.match.terrain, flying, this.clock, dt);
    if (flight) return { ...flight, speed: 5 };
    if (this.watchCrate && this.clock < this.watchCrate.until) {
      // Follow the crate down, a little ahead of it so its landing spot is in view.
      const at = this.crates.heightOf(this.watchCrate.id);
      if (at) return { x: at.x, y: at.y + 90, speed: 4 };
    }
    if (this.focus && this.clock < this.focus.until) return { x: this.focus.x, y: this.focus.y, speed: 4 };
    if (state.result) {
      const w = this.winners.length ? this.views.get(this.winners[0]!) : undefined;
      if (w) return { x: w.x, y: w.y, speed: 2.4 };
    }
    if (state.phase === 'overtime') {
      // Time is up: watch your own tank while it lasts, otherwise whoever is closest to going out.
      const self = state.tanks.find((t) => t.id === this.store.getSelf() && t.alive);
      const pick = self ?? state.tanks.filter((t) => t.alive).sort((a, b) => a.hp - b.hp)[0];
      const v = pick ? this.views.get(pick.id) : undefined;
      if (v) return { x: v.x, y: v.y, speed: 2.4 };
    }
    const cur = state.currentId ? this.views.get(state.currentId) : undefined;
    return cur ? { x: cur.x, y: cur.y, speed: 3.2 } : null;
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    if (this.sound) {
      sfx.stopEngine();
      music.setQuiet(false);
      music.setHeat(0);
    }
    if (!this.showcase) matchStore.onCamera(null);
    this.observer.disconnect();
    this.input?.dispose();
    for (const v of this.views.values()) v.dispose();
    for (const s of this.shells.values()) s.dispose();
    this.mines.dispose();
    this.fires.dispose();
    this.crates.dispose();
    this.effects.dispose();
    this.clouds.dispose();
    this.weather.dispose();
    this.scenery.dispose();
    this.structures?.dispose();
    this.lava?.dispose();
    this.ground.dispose();
    this.aim?.dispose();
    this.labels.dispose();
    this.flashEl.remove();
    this.stage.dispose();
  }
}
