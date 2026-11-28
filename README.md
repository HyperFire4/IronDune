# Irondune

A browser artillery game: turn-based tank battles on destructible 2D terrain, Free-for-All or Team vs Team. Original art, rules and code, inspired by the genre.

> Status: **Phase 3 of 8**. Menu, rooms and lobby work, and matches now run on a 2.5D battlefield where you can drive your tank. Aiming and shooting arrive in Phase 4.

## Run it
```bash
npm install
npm run dev            # http://localhost:5173
```
Or just open the site and press **Play vs bot**: it runs entirely in the browser, no server needed.

### Controls (Phase 3)
| Action | Keyboard | Touch |
| --- | --- | --- |
| Drive | A / D or arrow keys | on-screen arrows |
| End turn | Enter | End turn button |
| Look around | drag | drag |
| Zoom | mouse wheel | + / − buttons |
| Re-center camera | Follow button (also automatic each turn) | same |

| Command | What it does |
| --- | --- |
| `npm run dev` | Server (:3001) and client (:5173) together |
| `npm run typecheck` | TypeScript across all three packages |
| `npm test` | Unit tests for lobby rules, room logic and turn order |
| `npm run build` | Production client build into `client/dist` |

## How it is organised
```
shared/   Pure TypeScript used by BOTH sides: types, constants, protocol, game rules,
          RoomManager, Match (the authoritative battle: terrain, movement, fuel, turns),
          BotBrain, TurnQueue. Has the tests.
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
4. Turns, aiming, projectiles, standard shell, **bot AI**
5. Health, damage, elimination, victory
6. Special ammo, terrain destruction, effects
7. Spectators in-match, reconnection, edge cases
8. Polish, audio, deploy

See `docs/DEPLOYMENT.md` to put it online for free.

## How the 2.5D look works
Gameplay is a flat 2D side view: physics and the server know nothing about depth. The depth is painted:
the ground is drawn as a lit slab with a visible top surface that tanks stand on and a sliced front face with strata;
tanks are shaded parts with a visible roof face and a ground shadow; three parallax ridge layers sit behind
the action and dark silhouettes pass in front. Art per map lives in `client/src/terrain/mapArt.ts`.
