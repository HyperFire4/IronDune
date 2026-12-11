# Irondune

A browser artillery game: turn-based tank battles on destructible 2D terrain, Free-for-All or Team vs Team. Original art, rules and code, inspired by the genre.

> **Version 2.0**. Three new battlefields: **Candy Land** (soft sugar ground where every blast digs a huge crater, with a gingerbread house for cover), **Ancient Colosseum** (marble pillars that block shots and topple over onto tanks when broken, in front of a cheering crowd) and **Lava Lake** (the lava rises a step at the end of every round and swallows the lowest ground). Version 1.9: supply drops: every few rounds a crate parachutes in; drive into it or shoot it open for a repair kit, a shield, a fuel can, a Nuke or 2 Airstrikes, double damage... or a booby trap. The host sets how often (Off, Rare, Normal, Often). Version 1.8: balance changes and a new class: Heavy has 135 health, the Nuke unlocks on your third turn, Driller shells that go off underground hit 25% softer, and the Scout is replaced by **Gravity**, whose blasts shove tanks hard and whose Magnet shots pull them in. Hosts can now rearrange teams (move, swap or shuffle players and bots). Version 1.7: new Gunsight logo and app icons, a cleaner steel look with no camo, a hangar-style lobby that shows your tank big, and detailed new pictures of every tank class. Version 1.6: a complete redesign of every screen outside the battle: a gritty military look (gunmetal steel and stencil type), a new home screen with a dog tag, ranks and an Armory of all classes and battlefields, a briefing-room lobby, a field manual, a personnel-file service record and a stamped victory screen. The in-match HUD is unchanged. Version 1.5: Flamer and Driller classes, Arctic Base and City Rooftops, a Random map. Version 1.4: optional match time limit with an overtime health drain. Version 1.3: maps 50% wider (new ground behind each spawn), Sky Islands with no border, sharper tank models, a polished phone HUD and a match menu that scrolls on phones. Built on version 1.2: six rebalanced tank classes with their own 3D models and abilities, eleven battlefields in 3D (four fun maps with full backgrounds), seven shells plus two Artillery-only shells, a tidier see-through phone HUD, online rooms with spectators and reconnect, a bot with three skill levels that plays every class, a first-match tutorial, your own service record, procedural music and sound, and an installable app that plays against the bot with no internet.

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
| Fire | Space | Fire button (fires the moment you touch it) |
| Pick ammo | 1 to 9 | Ammo button next to Fire |
| Class abilities | F (first) and G (second) | round blue buttons next to Ammo |
| Steer a guided missile (Rocket) | click where it should go | tap where it should go |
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
client/   React UI (menu, lobby, HUD) and the 3D battlefield (Three.js, loaded only when a match starts).
  src/game/      BattleView (the per-frame loop), CameraRig, BattleInput, Low/High quality presets
  src/render/    Stage (renderer, lights, shadows, glow), sky and clouds, shared geometry helpers
  src/terrain/   3D ground with craters and cut face, far backdrop, props, weather, per-map art (mapArt.ts)
  src/entities/  Tanks (tankDesign.ts = tank looks as data, TankModel builds them), shells, explosions,
                 particles, debris, aim overlay, name/health labels
  src/network/   Transport (online/offline) and matchStore, the seam between network, HUD and battlefield
docs/     DEPLOYMENT.md
```

### The decision that makes bot testing painless
The server is authoritative, and all authoritative logic lives in `shared/` with no Node or browser dependencies. The client talks to it through one small interface (`client/src/network/Transport.ts`):

- `SocketTransport` goes to the real server.
- `LocalTransport` runs the **same** `RoomManager` inside the browser.

"Play vs bot" uses `LocalTransport`. From Phase 4 on, the match engine and bot AI will live in `shared/` too, so a bot match uses exactly the rules a multiplayer match does. Anything you test offline is what friends will get online.

## Roadmap
1. Foundation, menu, rooms (done)
2. Lobby polish and ready system (done)
3. Battlefield, tank movement, camera (done)
4. Turns, aiming, projectiles, standard shell, **bot AI** (done)
5. Results screen, damage feedback polish, victory flow, rematch (done)
6. Special ammo, bigger maps, smoother controls, fairer bot (done)
7. Full 3D graphics remake, bigger maps, Low/High graphics setting (done)
8. Spectators, reconnection, new home screen, better explosions, graphics polish (done)
9. Fun maps, audio, finished backgrounds (done)
10. Release: mobile camera and sound fixes, bot skill, tutorial, service record, offline app (done, version 1.0)

Not built, on purpose: tank classes (the tank's look is already data in `client/src/entities/tankDesign.ts`, ready for it).

See `docs/DEPLOYMENT.md` to put it online for free.

## How the 3D battlefield works
Gameplay is still a flat 2D side view: physics and the server know nothing about depth. The client draws it in 3D
with Three.js (`client/src/game`, `render`, `terrain`, `entities`): a ground slab with a cut face, tanks, props,
far scenery and weather, seen by a fixed side-on camera that follows the action. Art per map lives in
`client/src/terrain/mapArt.ts`.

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
| Standard shell | 35 | 76 | 92 / 52 |
| Nuke (engine only for now) | 100 | 230 | 290 / 150 |

Players can only fire the standard shell until Phase 6 adds the ammo picker. Adding ammo means adding a row to `AMMO`; its crater, damage and blast all follow.

- **Shape**: a smooth bowl, deepest in the middle and level with the old ground at the rim, so there is never a step. On a slope it follows the slope. Walls stay well under `MATCH.maxClimb`, so tanks can always drive out (this is tested for every ammo).
- **Air bursts**: a shell that bursts above the ground (hitting a tank, say) digs a smaller crater, in proportion to how high it burst. Too high up, or off the map, and there is no crater.
- **Tanks** drop into the new ground (a short fall animation on the client). Shells, the bot's planner and the aiming preview all read the live terrain, so craters change what shots are possible.
- **Staying in sync**: the server digs the crater, then every snapshot carries it. Each crater is numbered, and clients apply them once, in order, with the same function (`carveCrater`), so the terrain matches on every screen. Craters are applied the moment a message arrives, not when a frame is drawn, so a backgrounded phone tab cannot miss one. If a client ever does fall behind it says so (`resync`) and the server resends the whole terrain. Joining mid-match also works, because the terrain you are sent already contains every crater.
- **Drawing**: only the strip of ground around a crater is repainted (about a tenth of a second of work at most, far less for a normal shell). The charred look is worked out from how far the ground has dropped below its original shape, so it needs no extra data. The strata keep following the original ground, so a crater cuts across the layers.

## Phase 5: results, feedback and polish
- **Stats** (server-side, in `Match`): per player, shots, hits (shots that hurt an enemy), damage dealt to enemies, damage taken, kills and self damage. Damage is the hit points actually taken off, so nobody "takes" more than 100. They come back in `result.stats`, with turns played and match length.
- **Results screen** (`client/src/ui/Results.tsx`): after the final blast the camera settles on the winner, who gets a crown and confetti, a big VICTORY / DEFEAT / DRAW banner holds the screen for about two seconds, then the results appear: a sorted table (winner first, then damage), team groupings in team games, an MVP tag for the most damage, and your own row marked.
  "View battlefield" tucks the results away so you can look at the scene of the fight, with a small Results button to bring them back.
- **Rematch**: the host's Rematch button starts a new match straight away with the same players and settings, nobody has to ready up again (`rematch` message). Guests see "Waiting for the host". "Back to lobby" is still there.
- **Hit feedback**: a tank flashes white when hit, its health bar drains smoothly with a pale "ghost" of what was just lost, damage numbers grow with the size of the hit, a destroyed tank leaves a dark burning wreck that smokes, and when it is YOU who is hit the screen flashes red and shakes. A kill feed (top left) logs recent hits and kills. Screen flashes and shakes are skipped for people who prefer reduced motion.
- **Aiming polish**: the barrel and aim readout glide to your drag instead of stepping with each pixel; the reticle (angle arc, segmented power arrow that warms from yellow to red, drifting preview arc, readout pill) fades in and out, is sized in screen pixels at any zoom, and has a dark under-stroke so it reads on sky and ground. A compact angle / power readout sits beside the Fire button, which fills and gently pulses on your turn. All buttons have press feedback.

## Phase 6: special ammo, bigger maps, smoother controls
**Ammo** lives in `shared/src/constants/ammo.ts`. Each row has damage, blast, crater, a look (size and colour in flight) and an optional behaviour.
Stock per tank is `AMMO_STOCK` (the room's "Abundant" ammo setting doubles it). Standard is unlimited.

| Ammo | Stock | What it does |
| --- | --- | --- |
| Standard | ∞ | 35 damage, normal crater |
| Trident | 3 | Three shells in a fan (3.5° apart), 20 damage each |
| Cluster | 3 | Opens at the top of its arc into five bomblets, 16 each |
| Bouncer | 3 | Skips off the ground twice, then blows (40) |
| Firestorm | 2 | Small blast, then six burning embers splash around (9 each, no craters) |
| Airstrike | 2 | Lands a red smoke marker; five bombs fall on it, left to right (22 each) |
| Nuke | 1 | 100 damage, huge blast and crater. Stand well back |

All of it runs in the shared `Match`, so offline and online behave the same. One shot that becomes many blasts counts as one shot and at most one hit in the stats.
The bot uses specials about half the time, saves the nuke until it has the range, and swaps to a standard shell if a special would hurt itself or a teammate.

**Bigger maps**: the world is 2400 wide (was 1600), and full power now reaches across it (`SHELL.maxSpeed` 1100, was 880), so the same power throws further than before.
The three maps keep their character, with extra features on the new ground. The camera is still locked.

**Controls**: drag aiming ignores the first few pixels (`AIM_DRAG.deadZone`), and on touch a mostly vertical drag no longer wobbles the power (and the other way round, `AIM_DRAG.rails`).
Putting a second finger down to pinch zoom undoes what the first finger did to the aim. Fire and the drive arrows react on touch-down, buttons have no tap delay or double-tap zoom,
driving tanks glide between network updates, and snapshots go out 20 times a second while things move.

**Bot difficulty** is `BOT` in `shared/src/constants/match.ts`: aiming error, how fast it zeroes in, the error it never drops below, a fumble chance and how much it misreads the wind.
Bigger numbers make it easier.

## Phase 8: spectators, reconnect, home screen, explosions

**Reconnect.** When a connection drops (phone asleep, Wi-Fi blip, server hiccup) the server holds the
player's seat for 90 seconds (`RECONNECT` in `shared/src/constants/index.ts`). The client retries on its
own and takes the seat back with a private token it got when it joined. If it is that player's turn, the
turn is skipped after 12 seconds. If no player is connected at all, the match pauses. After a reload or a
closed tab, the home screen offers **Rejoin** while the seat is still held. Code: `shared/src/rooms/RoomManager.ts`
(`disconnect`, `onResume`, `tick`), `client/src/network/SocketTransport.ts`, `client/src/network/resume.ts`,
`client/src/state/session.tsx`.

**Spectators.** "Watch a match" on the home screen (or a link like `?watch=ABCD`) joins as a watcher, in the
lobby or mid-match. In the lobby anyone can switch between playing and watching. Watchers who chose to watch
are not pulled into the next match; late joiners still get a seat when there is room.

**Home screen.** A real bot battle runs behind the menu, using the same rules engine and 3D battlefield as a
match (`client/src/game/showcase.ts`). It loads after the menu paints, and falls back to the painted 2D scene
if the device is too slow, if Reduce motion is on, or if "Live battle on the home screen" is switched off in
Settings. The home screen also pings the server's `/health`, which wakes a sleeping free server early.

**Explosions.** `client/src/entities/effects.ts`: white-hot glare, air shock ring, ground ring, glowing spark
streaks (`streaks.ts`), fire-lit smoke and a lingering plume, a dirt geyser, smoking debris, ground fires after
firestorm, nuke and kills, a mushroom cloud for the nuke, ammunition cook-off and a turret blown off on a kill.
Low graphics uses about half the particles with the same shapes.

## Phase 9: fun maps, sound, finished backgrounds

**Four new fun maps** (marked "Fun" in the lobby). Their rules live in `shared/src/constants/maps.ts` (`MAPS[id].rules`)
and their shapes in `shared/src/gameRules/mapLayout.ts`. They work the same online and against the bot.

| Map | What is different |
| --- | --- |
| Sky Islands | Floating islands with open sky between them. Shells fly through the gaps. Two rope bridges can be shot away. Blasts knock tanks sideways, and a tank pushed off an edge falls (counts as a kill). |
| Moon Base | Low gravity (0.42) and no wind. Shells fly much further and the aim line shows it. |
| Junkyard City | Tall buildings and a steel bridge over a river. Buildings and the bridge take hits and collapse. Blasts knock tanks sideways; the river is a drop. |
| Volcano | Every 4 turns the volcano erupts: lava bombs rain down and build new mounds, and the lava rises. A tank that starts its turn in lava takes 15 damage. |

The bot knows the new rules: it aims with the map's gravity, drives out of lava and backs away from edges on maps with knockback.
Tests: `shared/src/match/FunMaps.test.ts`.

**Backgrounds.** Every battlefield now has layered distant ranges in the haze, a horizon glow, stars or high cloud
where they fit, its own landmarks (stone arch and ruins, frozen falls and an observatory, rock spires, floating
islands over a cloud sea, the Earth and a moon base, a city skyline with cranes and smokestacks, a smoking volcano)
and its own weather. Code: `client/src/terrain/scenery.ts`, `mapArt.ts`, `render/sky.ts`, `weather.ts`.
Buildings, bridges and lava: `terrain/structures.ts`, `terrain/lava.ts`.

**Sound.** Everything is made live from oscillators and noise, so there are no audio files and nothing to license.
`client/src/audio/engine.ts` (mixer, limiter, reverb), `sfx.ts` (cannon, explosions by size, nuke, bounce, armour hits,
engine, collapse, eruption, lava, falls, turn chime, timer ticks, victory and defeat), `music.ts` (a small sequencer:
each map and the menu has its own key, tempo, instruments and drums, and writes a new melody every few bars).
Sound starts on the first tap or click (browsers require it). Settings and the match menu have Master, Music and
Effects sliders and a Mute switch; the speaker button in the battle corner mutes quickly. The home screen battle is silent.

## Phase 10: version 1.0

**Mobile camera fix.** On Sky Islands, Junkyard City and Volcano the camera used to zoom in and out while a shell flew.
It measured the ground straight under the shell every frame, and over a gap, the river or a rooftop that ground jumped by
hundreds of units, flipping a zoom threshold on and off. Now (`client/src/game/flightFrame.ts`) gaps are ignored, the
ground line is smoothed, the camera only pulls back during a shot (never pushes in mid-flight), and after the shell lands
it holds a moment and eases back in slowly. On phones, the many resize events while the address bar slides are merged
into one per frame and ignored when nothing really changed.

**Sound fix.** The music used to be played live: hundreds of oscillators a minute, scheduled from the same thread that
draws the 3D battle. On a busy phone the audio ran dry and crackled. Now each tune is rendered once, ahead of time, into a
loop (`client/src/audio/musicSynth.ts`, off the main thread, while you are in the lobby or loading) and played back as one
looping buffer. It still gets new melodies every time it is rendered. On phones and on Low graphics the loop is shorter
and lighter, the reverb is shorter, the audio buffers are bigger (`latencyHint: 'playback'`), and there is a cap on how
many effects can start at once. A soft clipper after the limiter rounds off peaks instead of cracking.

**Bot skill.** Easy, Normal or Hard in the room rules (`BOT_SKILLS` in `shared/src/constants/match.ts`). Normal is the
Phase 6 bot. Hard aims tighter, reads the wind better and uses specials more; it still misses now and then.

**First-match tutorial.** Three short tips in your first match against the bot: aim, fire, then what to try next. They move
on as you do each thing and can be skipped. How to play has a "Replay the tutorial" button.

**Service record.** The home screen's Record button shows your totals on this device: matches, wins, wins against the bot,
accuracy, damage, kills, best match, longest win streak and favourite battlefield. The results screen shows your record
too. Stored in the browser only (`client/src/state/career.ts`).

**Install it, play offline.** The site is now an installable app (Android: Install app / Add to Home screen; iPhone:
Share, then Add to Home Screen). After one visit the whole game is saved on the device by a service worker, so it
opens and plays against the bot with no internet. When a new version is deployed, the home screen offers a Reload.
The service worker is generated at build time by `client/pwa/vitePwa.ts` from `client/pwa/sw.template.js`; it only
runs in the production build, never in `npm run dev`.


## Phase 11: tank classes, four new maps, tidy phone HUD

**Tank classes.** Each player picks a class in the room before the match (the "Your tank" cards). The host can set each
bot's class in the player list, and bots start with a random one. The room rule **Tank classes** turns them off for a
regular match where everyone drives the classic tank. All class numbers are one table: `TANK_CLASSES` in
`shared/src/constants/classes.ts`.

| Class | Size | Health | Notes | Ability (uses) |
| --- | --- | --- | --- | --- |
| Heavy | 1.28 | 120 | slow, 75% fuel | Shield ×1: halves damage taken until your next turn |
| Scout | 0.78 | 85 | fast, double fuel, small target, **hit and run** | Mine ×3, Dash ×2 |
| Artillery | 1.08 | 90 | 20% more range, bigger blasts, **own shells** | Double shot ×2: a bonus shot right after the first lands |
| Sniper | 0.94 | 90 | +35% damage, small blasts | Laser sight ×3: shows the whole path of this shot |
| Rocket | 1.0 | 100 | all-rounder | Guided missile ×2: tap once in flight and it flies straight at that spot |
| Engineer | 1.04 | 100 | all-rounder | Repair ×2 (+30 health), Dirt wall ×2 (a mound of earth in front) |

Size is real: bigger tanks are bigger targets and their barrel is higher and longer, smaller ones are harder to hit.
Each class has its own stylised 3D model (`client/src/entities/tankDesign.ts` for the shape, `tankKits.ts` for the
class parts: armour slabs, wing, stabiliser spades, scope, missile pod, dozer blade and crane). They are merged into
the tank's existing meshes, so they cost phones nothing extra. The bot uses every ability (shield when hurt, dash away
from close enemies, double shot and laser once it has the range, steering its missiles on the way down, repairs and walls).

**Four new fun maps.**
- **Pirate Cove**: two beaches and a pirate ship moored across the bay. Blasts shove tanks; sink the ship and anyone on deck goes into the sea.
- **Haunted Graveyard**: moonlit hills, tombstones and a crypt that block shots until smashed. Shells float a little (gravity 0.8) and the wind is stronger.
- **Jungle Temple**: a stepped temple you can blast apart, a stone shrine on top, and vine bridges over two ravines. Blasts shove tanks.
- **Thunderstorm Plains**: wind up to 18, rain, and every 3 turns lightning strikes near the tanks.

Rules live in `shared/src/constants/maps.ts`, shapes in `shared/src/gameRules/terrain.ts` and `mapLayout.ts`, the look in
`client/src/terrain/mapArt.ts` and the new set pieces in `client/src/terrain/landmarks11.ts`.

**Phone HUD.** On touch screens the HUD is now see-through and split into a top strip (turn and timer, health and fuel
bars in the middle, wind and small round icon buttons on the right) and a bottom row (round drive buttons on the left;
abilities, ammo and a round Fire button on the right). Zoom buttons sit small on the left. The middle of the screen stays clear.

Fixed on the way: rope bridges and other structures turned white once damaged (they now darken from their own colour).

## Phase 11b (version 1.2): class rework, fuller maps, phone HUD fixes

**Classes rebalanced** (all numbers still in `shared/src/constants/classes.ts`):
- **Heavy**: health 150 → 120, normal damage (was +10%), one shield per match (was two).
- **Scout, reworked**: health 85, normal damage. *Hit and run*: after every shot, once it lands, the Scout gets 6 seconds
  to drive away with the fuel it has left (it cannot fire again; press **Done** to finish early). *Mine ×3*: drop a mine
  where you stand. It blows up (32 damage) when an enemy drives onto it. Your own mines show clearly; enemy mines are faint,
  so watch the ground. *Dash ×2* as before.
- **Artillery**: health 80 → 90, double shot twice a match, and two shells only it carries:
  **Barrage ×2** (five shells in a wide spread) and **Bunker Buster ×2** (52 damage and a huge crater). They show in the
  ammo tray only for Artillery; keys 8 and 9.
- **Rocket**: two guided missiles a match (was three), health 95 → 100.
- **Engineer**: health 105 → 100 (its repairs already add up to 60).
- The bot plays all of it: Scouts lay mines and run after shooting, Artillery uses its own shells.

**Maps.** Many more background pieces: Pirate Cove now has an open sea with rocky islands, sea stacks, a harbour with
huts on stilts, sailing boats and seagulls. Haunted Graveyard has a haunted manor, a dead forest, rows of graves behind an
iron fence, jack-o'-lanterns, fog and bats. Thunderstorm Plains has a tornado, a farmstead with silos, hay bales, fields,
poplar rows and power pylons. **Jungle Temple is rebuilt** as a dense jungle: layers of big trees with vines, giant
emergent trees, palms, elephant-ear plants, steep karst hills, mist, a waterfall, overgrown ruins and parrots.
The pieces are in `client/src/terrain/landmarks11b.ts`.

**Phone HUD.** The little silver dots are gone (decorative panel rivets, and the dotted aim line, which is now one
fading dashed line). The bottom-right buttons are lined up on a grid: aim readout and End turn on top, abilities in a row,
then ammo and Fire. The map tip sits at the bottom between the drive buttons and the Fire cluster.



## Version 1.3: bigger maps, open Sky Islands, better tanks, phone fixes

- **Bigger maps.** `WORLD.width` is now 5400 (was 3600). Every map is still drawn on its old
  3600-wide "core" (`WORLD.expand` = 900 is where the core starts, `coreX()` converts old positions),
  so spawns, towers, bridges, the bay and the ravines sit exactly where they were relative to each
  other. The 900 new units at each end are the same land carrying on, plus one extra ridge far back
  on each side to hide behind (`BACK_RIDGE` in `shared/src/gameRules/terrain.ts`). Graveyard got two
  more tombstones out there.
- **Bot.** If its target is more than 3000 units away (out of reach), it drives toward it first.
- **Sky Islands** did not grow. Its border flags are gone: the two end islands now end in a real
  cliff edge with open sky beyond, and getting blasted off kills you like any other gap. The camera
  only roams over the islands (`playSpan()` in `mapLayout.ts`).
- **Tank models** (`client/src/entities/TankModel.ts`, `tankKits.ts`): proper tread outline with a
  raised idler and toothed sprocket, track links, fenders, panelled skirts, gun mantlet, tapered
  barrel with bore evacuator and a two-baffle muzzle brake, turret bustle, hatches, roof machine gun,
  baked shading. Heavy gets reactive-armour bricks, Rocket a missile pod on both sides. Still a few
  merged meshes per tank, so phones draw them as cheaply as before.
- **Phone HUD** restyled (same layout): smoked-glass discs and capsules, glowing Fire button with
  a reticle, drive pad in one capsule. CSS at the end of `client/src/styles/match.css`.
- **Match menu** on phones: dialogs scroll when taller than the screen, and Leave match is the first
  button in the menu.
- Server and client must both be redeployed (the world size changed).


## Version 1.4: match time limit

- The host sets **Match time limit** in the room: Off (default), 3, 5, 8, 10 or 15 minutes
  (`RoomSettings.timeLimit`, choices in `LIMITS.timeLimitOptions`).
- The match clock counts down for everyone (`MatchSnapshot.clock`). The HUD shows it next to the
  wind (below the health bar on phones), turns amber at 1 minute and red at 30 seconds, shows a
  banner and chime at 1 minute and 30 seconds, and beeps a big countdown for the last 10 seconds.
- When it hits zero, a turn being aimed stops at once; a shot already in the air lands first. Then
  the match enters **overtime** (`phase: 'overtime'`): nobody can drive, fire or use abilities,
  shields drop, and every tank loses `OVERTIME.drain` (6) health every second, all at the same
  moment. The last tank (or team) standing wins; tanks that go out together make a draw.
- All numbers are in `OVERTIME` in `shared/src/constants/match.ts`. Tests: `shared/src/match/Overtime.test.ts`.
- Server and client must both be redeployed (new setting and snapshot field).


## Version 1.6: new look for the whole site

Gritty military: gunmetal steel, camo, stencil type, hazard tape. Everything outside the battle was
redesigned; the in-match HUD (desktop and the see-through phone HUD) keeps its v1.5 look on purpose.

- **Logo**: a steel shield badge with a camo rim, a tank on a dune at sunset and a star, next to a
  scratched-steel IRONDUNE wordmark and a hazard-tape tagline. Art in `client/src/ui/emblemArt.ts`
  (used by `Logo.tsx`); the same art made `public/favicon.svg` and the PNGs in `public/icons/`.
- **Theme**: `client/src/styles/theme.css` (tokens, buttons, steel plates, dialogs, switches).
  Textures are small SVGs in `client/src/styles/textures/` (camo, steel camo, desert camo, grain,
  scratches). New display font Black Ops One (`@fontsource/black-ops-one`). `hud-legacy.css` puts the
  old button and panel look back inside the HUD.
- **Home screen** (`ui/MainMenu.tsx`, parts in `ui/home/`): the live 3D battle behind a gunsight
  frame, a big Deploy button (Play vs bot), Create / Join / Watch tiles, a dog tag with your callsign,
  rank and record, and an Armory strip with the 8 classes and a scrolling row of battlefields.
- **Armory** (`ui/ArmoryDialog.tsx`): every class in full (stats, HP, abilities) and every
  battlefield with its rules tip.
- **Ranks** (`client/src/state/rank.ts`): Recruit to General from merit points (1 a match, 3 a win,
  1 a kill), worked out from the service record on the device. For fun only.
- **Lobby**: briefing-room header with a stamped room-code plate, numbered sections, tank cards on
  camo, a crew manifest with tank silhouettes, a rules console with lit switches and recon-photo
  map tiles.
- **Dialogs**: camo header with a hazard edge. Field manual (How to play), grouped Settings,
  personnel-file Service record, Credits.
- **End of match**: a VICTORY / DEFEAT / DRAW stamp across hazard tape, then the after-action report
  with your rank and merit earned. The tutorial coach got the same look.
- Client only: just redeploy the client (the server did not change).


## Version 1.7: Gunsight logo, cleaner lobby, detailed tanks
- **Logo**: the "Gunsight" logo, a steel stencil IRONDUNE whose O is a gunsight reticle. The app icons and favicon are the reticle on dark steel. `client/src/ui/Logo.tsx` (`Logo`, `LogoMark`); the old shield emblem (`emblemArt.ts`) is gone.
- **Look**: camo removed everywhere. Panels are clean graphite steel with orange corner marks; dialog headers are brushed steel with an orange edge; the lobby sits on a dark blueprint grid. Buttons are unchanged.
- **Lobby**: "Your tank" is now a hangar: your selected tank is shown large in a lit bay with its health, stats and abilities, above a strip of the eight classes to pick from.
- **Tank pictures**: every class is redrawn with shading, tracks with road wheels, sprocket and idler, turret, cupola, barrel with muzzle brake, and class kit (Heavy armour bricks and skirts, Scout whip antenna, Artillery recoil spade, Sniper scope, Rocket launcher pod, Engineer dozer blade and crane, Flamer fuel tanks and flame, Driller drill bit). `client/src/ui/tankArt/` (`palette.ts`, `parts.tsx`, `classes.tsx`), used by `TankBadge.tsx`.
- Deleted files: `client/src/ui/emblemArt.ts`, `client/src/styles/textures/camo.svg`, `camo-steel.svg`, `camo-desert.svg`.

## Version 1.8: balance changes, Gravity class, host rearranges teams

- **Heavy**: health 120 → 135 (armour bar 5). It is the toughest class again, still slow and big.
- **Nuke unlock**: a tank cannot fire its Nuke until it has played two of its own turns, so it unlocks on its third.
  The ammo picker shows it greyed out with "in 2 turns" / "next turn". The server refuses an early Nuke and the bot waits too.
  `AMMO_UNLOCK` and `ammoLockTurns()` in `shared/src/constants/ammo.ts`, `TankState.turnsTaken`.
- **Driller**: a shell that blows up underground (after tunnelling) does 25% less damage (`DRILL.undergroundDamage = 0.75`).
  A Driller shell that hits a tank directly in the air is unchanged.
- **Gravity replaces the Scout** (100 health, damage 0.9, blast 1.1). Every Gravity blast shoves tanks within reach away from it,
  up to 130 units, on every map and on top of the map's own knockback: shove enemies off roofs, islands, ledges, into lava or the sea.
  **Magnet shot ×2**: that shell pulls tanks in toward the blast instead, from three times its blast radius. Teammates are spared.
  Numbers in `GRAVITY` in `shared/src/constants/classes.ts`; logic in `Match.gravityForce()`. The bot uses Magnet once it has the
  range, or sooner when its target stands near a drop. New 3D model (coils round the gun, a glowing core in a cage) and Armory picture.
  The Scout's engine pieces (mines, dash, hit and run) are still in the code but no class uses them now.
- **Host rearranges teams**: in a team game the host sees "To Red / To Blue" on every player and bot. When the other team is full
  it says "Swap…": pick who to swap with. "Shuffle teams" deals everyone into fair random teams. Messages `setTeam`
  (with `playerId` / `swapWith`) and `shuffleTeams`. Moved players have to press Ready again.
- Server must be redeployed (the protocol changed).

## Version 1.9: supply drops

- **Crates**: every few rounds a supply crate parachutes onto the battlefield (half the time within a turn's drive of a tank,
  otherwise somewhere near the fight). It is an olive crate with a white cross, an orange and white parachute, a blinking
  beacon and a yellow "SUPPLY" tag over it so it is easy to spot on a phone. The camera follows it down.
- **Opening**: drive into it, or hit it with a shell from anywhere (the shooter gets what is inside). A crate can be shot out
  of the air. Lava bombs and lightning just smash crates. A crate over a gap, or in lava, is lost.
- **Contents** (a surprise until it opens; weights in `DROP_WEIGHTS`):
  Repair kit +30 health · Shield: the next hit does no damage at all · Fuel can: double fuel next turn ·
  Rare shell: either 1 Nuke or 2 Airstrikes (the Nuke still cannot be fired before your third turn) ·
  Double damage on your next shot · Booby trap: it blows up (shoot one next to an enemy and the blast is yours).
- **Host setting** "Supply drops": Off, Rare (every 3 rounds), Normal (every 2, the default), Often (every round). At most 3 crates at once.
- Bonuses show over the tank ("SHIELD", "2× DMG", "FUEL ×2") and in your HUD; the kill feed says who grabbed what.
- **Bot**: drives to a crate it can reach with its fuel (always when hurt), and now and then shoots a far crate open.
- Code: `shared/src/constants/drops.ts` (all numbers), `shared/src/match/supplyDrops.ts` (where and when crates land),
  hooks in `Match.ts` (`openCrate`, `grabCrates`, crate shield in `hurt`, double damage in `explode`), bot `crateRoute` / `crateShot`,
  `client/src/entities/CrateView.ts`, sounds in `audio/sfx.ts`. Tests: `shared/src/match/Drops.test.ts`.
- Server must be redeployed (the protocol changed).


## Version 2.0: Candy Land, Ancient Colosseum, Lava Lake

Three new fun maps, in the map picker, the Random map and the Armory. The bot knows each of them.

- **Candy Land** (`MapRules.softGround`): craters are 1.3 times wider and about 1.75 times deeper (`SOFT_DEPTH`), so you can dig the ground out from under an enemy. A gingerbread house in the middle (`'gingerbread'` structure, 80 hp) is the only hard cover. Background: rainbow, ice-cream mountains, candy castle, layer-cake cliff with a chocolate waterfall, lollipop forest, giant candy canes, gingerbread village, candy-floss clouds and hot-air balloons; sprinkles fall from the sky.
- **Ancient Colosseum** (`MapRules.crush`): eight marble pillars (`'pillar'`, 45 hp) block shots. One that is broken topples toward the middle of the arena (`Structure.topple`), lies there as a mound of stone you can hide behind, and does 25 damage to any tank it lands on, booked to whoever broke it. Background: the stands all the way round with a crowd that cheers and does the wave, the emperor's box, banners, braziers, statues, striped awnings, the city, an aqueduct and circling eagles; rose petals drift down.
- **Lava Lake** (`LavaRules.mode = 'rise'`): no eruptions. At the end of every round (once every tank still alive has had a turn) the lava rises 16, from 702 up to 558, eating the rock terraces from the bottom. A tank that starts its turn in lava takes 15. Background: a lava lake to the horizon with geysers, lava falls down black cliffs, a fortress with glowing forges, obsidian spires, a broken bridge and the bones of a giant beast.
- Bot: on Lava Lake it climbs to ground the lava will not reach next round; in the Colosseum it shoots a pillar down onto an enemy standing where it would fall, and drives out from under a cracked pillar itself.
- Code: rules `shared/src/constants/maps.ts`, ground shapes `gameRules/terrain.ts`, structures `gameRules/mapLayout.ts` (pillar fall in `craters.ts` `wreckStructure`), match `Match.ts` (`crush`, soft craters in `dig`, rising lava in `advance`), bot `match/bot.ts`, tests `match/V20.test.ts`. Client art: `terrain/landmarks20*.ts`, `terrain/structures20.ts`, `terrain/lava.ts` (lake mode), props in `terrain/props.ts`.
