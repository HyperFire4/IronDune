# Irondune

A browser artillery game: turn-based tank battles on destructible 2D terrain, Free-for-All or Team vs Team. Original art, rules and code, inspired by the genre.

> Status: **Phase 4 of 8**. You can drive, aim, set power and fire. Shells fly with real physics (gravity and wind), explosions deal damage, tanks get destroyed, and the bot aims and shoots back. A match now ends when one side is left; the proper victory screen and polish are Phase 5.

## Run it
```bash
npm install
npm run dev            # http://localhost:5173
```
Or just open the site and press **Play vs bot**: it runs entirely in the browser, no server needed.

### Controls
**Aiming is drag-based, on mouse and touch alike.** Hold the left or right mouse button (or one finger) anywhere on the battlefield and drag:

| Drag | Effect |
| --- | --- |
| up / down | raise / lower the barrel (angle) |
| forward / back (the way your tank faces) | more / less power |
| hold Shift while dragging | slow, fine adjustment (mouse) |

A power arrow with an `angle · power` readout and a dotted preview arc show the shot while you drag. Fire with the Fire button or Space.
The barrel stays on the side your tank faces; to shoot the other way, drive that way.

| Action | Keyboard | Touch / mouse |
| --- | --- | --- |
| Drive | A / D or left / right arrows | on-screen arrows (touch) |
| Aim | drag, or Q / E angle and W / S power | drag |
| Fire | Space | Fire button |
| End turn without firing | Enter | End turn button |
| Zoom | mouse wheel | + / − buttons, or pinch with two fingers |
| Camera | automatic | automatic |

**The camera is locked.** It stays put during a turn, moves when a tank drives, follows the shell and its impact, then moves to the next tank. You cannot pan it by hand; zoom still works.

**Phones:** play in landscape. Starting a match (Play vs bot, or Start match as host) goes fullscreen and locks landscape where the browser allows it,
and there is a Fullscreen button in the match HUD (guests use it). In portrait a "turn your phone sideways" screen appears.
iPhone Safari cannot do fullscreen from a web page: use Share, then Add to Home Screen, and the game opens fullscreen and landscape (`client/public/manifest.webmanifest`).

| Command | What it does |
| --- | --- |
| `npm run dev` | Server (:3001) and client (:5173) together |
| `npm run typecheck` | TypeScript across all three packages |
| `npm test` | Unit tests for lobby rules, room logic and turn order |
| `npm run build` | Production client build into `client/dist` |

## How it is organised
```
shared/   Pure TypeScript used by BOTH sides: types, constants, protocol, game rules,
          RoomManager, Match (the authoritative battle: terrain, movement, fuel, turns, aiming, shells, damage),
          BotBrain + shot planner, ballistics, TurnQueue. Has the tests.
server/   Thin Node + Socket.IO wrapper around RoomManager. Validates all input.
client/   React UI (menu, lobby, HUD) and the Phaser battlefield (loaded only when a match starts).
  src/scenes/    BattleScene: camera, input, per-frame drawing
  src/terrain/   2.5D terrain painter, parallax scenery, per-map art palettes
  src/entities/  Tank art (generated shaded textures) and TankView
  src/network/   Transport (online/offline) and matchStore, the seam between network, HUD and Phaser
docs/     DEPLOYMENT.md
```

### The decision that makes bot testing painless
The server is authoritative, and all authoritative logic lives in `shared/` with no Node or browser dependencies. The client talks to it through one small interface (`client/src/network/Transport.ts`):

- `SocketTransport` goes to the real server.
- `LocalTransport` runs the **same** `RoomManager` inside the browser.

"Play vs bot" uses `LocalTransport`. From Phase 4 on, the match engine and bot AI will live in `shared/` too, so a bot match uses exactly the rules a multiplayer match does. Anything you test offline is what friends will get online.

## Roadmap
1. Foundation, menu, rooms (done)
2. Lobby polish and ready system (largely done early)
3. Battlefield, tank movement, camera (done, 2.5D look)
4. Turns, aiming, projectiles, standard shell, **bot AI** (done)
5. Results screen, damage feedback polish, victory flow (basic elimination and match-over already work)
6. Special ammo, terrain destruction, effects
7. Spectators in-match, reconnection, edge cases
8. Polish, audio, deploy

See `docs/DEPLOYMENT.md` to put it online for free.

## How the 2.5D look works
Gameplay is a flat 2D side view: physics and the server know nothing about depth. The depth is painted:
the ground is drawn as a lit slab with a visible top surface that tanks stand on and a sliced front face with strata;
tanks are shaded parts with a visible roof face and a ground shadow; three parallax ridge layers sit behind
the action and dark silhouettes pass in front. Art per map lives in `client/src/terrain/mapArt.ts`.

## How combat works (Phase 4)
A turn: drive, aim, set power, fire. One shell per turn. While it flies, controls lock and the turn timer pauses.
When it lands and the dust settles (about 1.3 s) the turn passes on. The match ends when one player, or one team, is left.

- **Physics** (`shared/src/gameRules/ballistics.ts`): fixed 1/120 s steps, gravity, and wind as a sideways acceleration.
  Muzzle speed is proportional to power. The server, the bot's planner and the aiming preview all use the same functions.
- **Hits**: a shell explodes on the ground, or when it enters a tank's hit circle. It cannot hit its own tank for the first 0.15 s.
  Leaving the left or right edge of the map is a miss.
- **Damage**: full 35 within 28 units of a tank's centre, fading to 0 at 76 units. Three direct hits destroy a tank (100 HP).
  Splash hurts everyone, including the shooter. `MATCH.friendlyFire` in `shared/src/constants/match.ts` turns teammate damage off.
- **Tuning**: every number lives in `MATCH`, `AIM` and `SHELL` in `shared/src/constants/match.ts`.
- **Bot**: picks the nearest enemy, sometimes repositions, solves for angle and power with the shared physics, then adds
  deliberate error that shrinks each time it shoots at the same enemy. It swings its barrel visibly before firing.
- **Network**: clients send `aim` (angle, power) and `fire`. The server sends shells and recent blasts inside each snapshot; the
  client flies shells forward between snapshots with the same physics and plays each blast once (deduped by id).
- **2.5D**: the ground is a plane. Shells and tanks collide with the middle of the ground's visible top surface, shells cast a shadow
  that slides along it and shrinks with height, and shockwaves and scorch marks are drawn flattened onto it.
- **Terrain does change now**: see "Craters" below.

## Craters
A shell that hits the ground digs a crater. Its size comes from the ammo, in `AMMO` (`shared/src/constants/ammo.ts`), next to the damage numbers:

| Ammo | Damage (centre) | Blast radius | Crater (radius / depth) |
| --- | --- | --- | --- |
| Standard shell | 35 | 76 | 64 / 32 |
| Nuke (engine only for now) | 100 | 230 | 210 / 105 |

Players can only fire the standard shell until Phase 6 adds the ammo picker. Adding ammo means adding a row to `AMMO`; its crater, damage and blast all follow.

- **Shape**: a smooth bowl, deepest in the middle and level with the old ground at the rim, so there is never a step. On a slope it follows the slope. Walls stay well under `MATCH.maxClimb`, so tanks can always drive out (this is tested for every ammo).
- **Air bursts**: a shell that bursts above the ground (hitting a tank, say) digs a smaller crater, in proportion to how high it burst. Too high up, or off the map, and there is no crater.
- **Tanks** drop into the new ground (a short fall animation on the client). Shells, the bot's planner and the aiming preview all read the live terrain, so craters change what shots are possible.
- **Staying in sync**: the server digs the crater, then every snapshot carries it. Each crater is numbered, and clients apply them once, in order, with the same function (`carveCrater`), so the terrain matches on every screen. Craters are applied the moment a message arrives, not when a frame is drawn, so a backgrounded phone tab cannot miss one. If a client ever does fall behind it says so (`resync`) and the server resends the whole terrain. Joining mid-match also works, because the terrain you are sent already contains every crater.
- **Drawing**: only the strip of ground around a crater is repainted (about a tenth of a second of work at most, far less for a normal shell). The charred look is worked out from how far the ground has dropped below its original shape, so it needs no extra data. The strata keep following the original ground, so a crater cuts across the layers.
