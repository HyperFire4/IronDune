# Irondune

A browser artillery game: turn-based tank battles on destructible 2D terrain, Free-for-All or Team vs Team. Original art, rules and code, inspired by the genre.

> Status: **Phase 4 of 8**. You can drive, aim, set power and fire. Shells fly with real physics (gravity and wind), explosions deal damage, tanks get destroyed, and the bot aims and shoots back. A match now ends when one side is left; the proper victory screen and polish are Phase 5.

## Run it
```bash
npm install
npm run dev            # http://localhost:5173
```
Or just open the site and press **Play vs bot**: it runs entirely in the browser, no server needed.

### Controls (Phase 4)
| Action | Keyboard | Touch / mouse |
| --- | --- | --- |
| Drive | A / D or left / right arrows | on-screen arrows |
| Aim barrel | Q (counter-clockwise) / E (clockwise) | drag the dial, or the ↺ ↻ buttons |
| Power | W / S or up / down arrows | power slider, or − / + |
| Fine adjust | hold Shift while aiming | − / + and ↺ ↻ move by 1 |
| Fire | Space | Fire button |
| End turn without firing | Enter | End turn button |
| Look around | drag | drag |
| Zoom | mouse wheel | + / − buttons |
| Re-center camera | Follow button (also automatic each turn and while a shell flies) | same |

Angle is in degrees: 0 points right, 90 straight up, 180 points left. The tank turns round when the barrel crosses vertical.
A dotted arc previews the first moments of your shot (it does not account for wind past that point or for hitting anything).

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
- Terrain does not change yet: craters arrive in Phase 6.
