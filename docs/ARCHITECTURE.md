# Architecture

```
input -> Sim.step (120 Hz) -> events + state -> render, audio, ui (every frame, interpolated)
```

| Folder | Holds |
|---|---|
| `src/core` | Loop, input, settings, the saved stash, RNG, maths, event types |
| `src/data` | Tuning and registries: weapons, movement, health, textures, sounds, maps |
| `src/world` | Convex solids, map format and compiler, collision traces, navigation |
| `src/sim` | Player, weapons, health, targets, enemies, raids |
| `src/render` | Scene, map meshes, viewmodel, actors, effects |
| `src/ui`, `src/audio`, `src/debug` | HUD and menus, recorded and synthesized sound, test API and tuning panel |
| `art` | Blender sources and build scripts. Output goes to `public/models`. The weapons, the kicking leg and the armour plate share `viewmodel_kit.py`, and their `.glb` is copied over by hand |

## World

Maps are JSON or TypeScript `MapDef`s made of blocks: box, ramp, stairs, wall with openings, cylinder, prism and prefab, on a
0.25 m grid with any yaw. The compiler turns blocks into `ConvexSolid`s. Render meshes and collision planes both come from
their faces, so what you see is what you hit. Overlapping floors and angled walls need nothing special.

The maps are listed in `src/data/maps/index.ts` and share the block helpers in `kit.ts`. `Game.open` builds one: a new
`Sim`, and one group in the scene holding everything that belongs to the map, so changing maps discards it all at once.
`?map=laje` opens a map directly, and `/tools/map.html?map=rio&sky=day` shows it without the game.

A district can live in a file of its own that exports blocks and entities for the map to include: `centro.ts` is the downtown part
of `sereno.ts`. Its `WAYS` are the gaps that `sereno.ts` leaves in its last row of houses. `art/centro/build_pictures.py` painted the
first versions of the `centro_*` pictures and leaves existing ones alone.

`rio.ts` is the final map, made of districts the same way. `city.ts` has what its districts share with downtown: rooms with windows, stairs, lamps, containers.
Cylinders can taper (`taper`, 0 is a point) for rocks, roofs and parasols, or lie along x (`lying`, with `rise` to lift the far end) for aircraft and tanks, and `texTurn` turns the pictures of floors, for road markings along x.

A map can have a `sea`: a height, a shore and a slope. The sim only knows how deep somebody stands in it (`sim/water.ts`). `render/sea.ts` draws it and the damp sand in two
draw calls. `palms` are planted by hand (`render/palms.ts`) with the forest's shapes, palms unless `kind` names another plant. Trunks are solid. They are drawn in squares of 110 m, and bushes cast no shadow.

Day and night are the same map: `daylight()` changes its sky, sun and mist, and `Game.light()` swaps them without building anything again. Lamps with `dusk` are off by day.

A wall without pictures that lets shots through is the invisible edge of a map (`isEdge`): it gives no shade and its top is no floor.

**Prepared maps:** path grids and meshes are the slow part of opening a map, so `src/bake/bake.ts` works them out beforehand and `tools/prepareMaps.ts`, a Vite plugin,
serves them. A build writes `prepared/<map>-<hash>.bin`, in development the server makes it when the page asks. It is done again only when a map's solids, the
navigation settings or the code behind it change, otherwise it comes from `node_modules/.cache/prepared-maps`. Nothing has to be started by hand, and maps are
written as before. `src/core/pack.ts` stores the numbers so that they compress well. Without the file, or when its number of solids doesn't match, the game works
everything out itself. New code that the result depends on must be in `CODE` in the plugin, new settings in `SETTINGS` in `bake.ts`.

`mapMesh.ts` merges faces into square chunks, which grow where there is little in them, so that open ground doesn't cost a draw
call for every few triangles. Shadows come from meshes of their own, `shadow:*`: one per chunk for all solid faces, whatever their pictures, invisible in the
picture itself. They are on `SHADOW_LAYER`, which `Stage` shows to the camera only while shadow maps are drawn, so they cost the picture no draw calls. Only wires and other cut-outs cast their own. Chunks wholly behind the mist aren't drawn.

Collision sweeps an axis-aligned box against convex planes, as Quake does. Players, enemies, bullets and sight all use it.

## Forest

A map can hold a `forest` (`ForestDef` in `mapFormat.ts`): the lie of the land, trails, clearings, a stream and a seed.

- `world/terrain.ts` turns it into a grid of triangles. Each becomes a prism for collision and navigation, and the same
  triangles are drawn.
- `world/scatter.ts` plants it, the same way every time for a seed. Trunks, rocks and logs block bodies and bullets, leaves
  block nothing. Species and spacing are in `src/data/flora.ts`.
- `world/undergrowth.ts` keeps how high and thick the leaves are in every half metre. Leaves aren't in the collision world, so
  whoever asks about sight uses `ctx.sees`, and whoever asks whether a shot or a body gets through uses `world.clear`.
- Blocks and entities with `onGround` count their height from the ground there. A clearing can have an exact height, so that
  buildings on it use plain coordinates. Nothing grows where blocks stand.
- `join` keeps the ground level where the forest meets the rest of the map. `mata.ts` holds the forest of `sereno.ts`.
- `render/forest.ts` merges the plants into 24 m squares, a few draw calls each. Shrubs and low plants stop at `lowRange`.
  Light through the leaves is baked into vertex attributes, and close to the player the real moon shadows take over.
- The forest brings its own mist and ambient light, thinner on trails and thicker in the deep. Other parts of a map can bring theirs
  with `airs` in the `MapDef`, as downtown does. `render/airs.ts` blends them all, `scene.ts` shows the result, and
  the sounds of city and forest blend by the same factor.
- `art/forest/build_forest.py` builds `forest.glb` and first versions of the pictures. It leaves existing pictures alone.

## Cable car

A map names two stations (`cableway` in the `MapDef`), each with its spot on the ground and the height of its deck. Everything else follows when the map compiles,
so moving a station is changing its coordinates.

- `world/cableway.ts` looks at what lies below the line, places the pylons, hangs the cable high enough over buildings, lamps, ground and
  trees, and adds stations, pylons and lamps to the map. The forest leaves out trees that would reach into the way, and gives a station in it a level clearing.
  What can't work is a compile error that says where: too steep, no place for a pylon, a station over a hole or inside something, an invisible wall across.
- `sim/cableCar.ts` runs the cabins by a clock and carries the player. In a cabin the player's velocity is relative to it.
- `CollisionWorld.movers` are small worlds that move without turning. Sweeps, rays and sight meet them too, and `TraceHit.mover` says which.
  Navigation is built before they are added and ignores them. Marks aren't left on them, or they would hang in the air.
- `render/cableCar.ts` draws cabins, wheels and cables. What they look like is in `data/cableway.ts`, made of the same blocks as maps.
- `/tools/map.html?map=sereno&ride=0.5` shows the cabins halfway.

## Navigation

`nav.ts` builds a grid of standing places from the compiled map, several per column where floors overlap, linked by walking,
drops and climbs. One flow field towards the player serves the whole crowd and is rebuilt over a few steps, so its cost
doesn't grow with the number of enemies. Each body size in `SIZES` has its own grid.

Solids marked `terrain` are open ground: the forest's, and blocks with the `ground` flag, meant for large flat slabs. Where a column holds nothing else, its floor and links are taken directly instead of
being swept, which is what lets a map with 155,000 standing places compile and build both grids in about 2.3 s.

## Enemies

`enemies.ts` owns the crowd. `enemy.ts` is one enemy's state machine, and each kind is a subclass that only decides and
performs its attacks. `enemySlots.ts` hands out permission to attack. The other `enemy*.ts` files hold one job each:
senses, search, path following, places to shoot from, body, strikes, shots, hitboxes. `orbs.ts` flies the Electricians' lightning balls, the only
projectiles that take time to arrive.

The sim owns the animation clock (`ActorAnim.time`), and the renderer shows that moment, so hitboxes can't drift from the drawn
body. Bodies behind the mist or out of view are taken out of the scene and not animated, unless they are within `SHADOW_REACH`, where their shadow may
still fall into view. Hitboxes follow the animation: `enemyPoses.ts` holds bone positions sampled from the `.glb` files. After changing a model or
clip run `MORRO_POSES=1 npx vitest run src/sim/enemyPoses.test.ts`, and match the times in `ENEMY_CLIPS`.

Most of a large map is far from the player. `Enemies.sleeps` skips calm enemies there (`CROWD.sleep`), and an enemy says with `rests` whether it may be skipped.
`actorGrid.ts` finds neighbours without comparing everybody with everybody. Whatever else needs the enemies near a place should use it once there are many.

### Humans

`enemyHuman.ts` aims and shoots, `enemyGangster.ts`, `enemyScavenger.ts` and `enemyMilitia.ts` decide when. `squad.ts` holds what the
men of one Militia squad share: where the player was seen, who may run and who goes around. `EnemyDef.faction` says who fights whom, and
`Enemy.wants` whether one starts it. A Scavenger's paths to hiding places are in `Ways.near`: they reach only 45 m, so they are ready in a few
steps, while a field over the whole map takes 0.25 s and waits for its turn. An enemy's target is its `rival`, or the player when it has none. Tuning is in `src/data/humans.ts`.

`art/human_kit.py` holds what the models share, and each build script only its own body and paint.

- **Guns:** `Actor.dress` names the gun and the look, and `actors.ts` shows them. The Gangster holds `_GunSmg`, `_GunShotgun` with `_GunShotgunPump`, and `_GunRevolver` on the bone `gun`: show one, hide the
  others. The Scavenger holds only `_GunRifle` with `_GunRifleBolt`, from `art/bolt_rifle.py`. A new gun needs an entry in `HUMAN_GUNS`, its grip at the origin, plus something to hold at `SUPPORT` if it takes two hands.
- **Clips:** the plain ones are for long guns, those starting with `Pistol` for the revolver. The SMG loops `FireAuto`, the shotgun plays
  `FirePump`, the revolver `PistolFire`, the rifle `FireBolt`, in which the right hand leaves the gun to work the bolt. The Scavenger has no `Pistol` clips. Reactions, falls and deaths suit every gun. Only the Scavenger has `Hide`, `Sneak` and `Loot`.
- **Looks:** the Gangster's three lie side by side in one texture. Shift it by 0.25 for each (`map.offset.x`), and show
  `Gangster_Jeans` only with look 1.
- **Militia:** `militia.glb` carries the guns of `art/military_guns.py`: `_GunCarbine`, `_GunFal`, `_GunLmg` and `_GunPistol`. The carbine and the machine
  gun loop `FireAuto`, the battle rifle plays `FireSemi` (there is no `FirePump`), the pistol the `Pistol` clips. `Hide` is kneeling behind cover. Its three looks shift the texture like the
  Gangster's, and `Militia_Look0`, `_Look1` and `_Look2` hold what only that one wears. `HUMAN_GEAR.militia.kits` pairs each look with a gun.
- The rig's `clips` and `guns` properties list lengths, paces and muzzles.

## Raids

A map with an `extraction` entity is played as a raid. `src/sim/raid.ts` holds the containers, the alarm and the
way out. The game moves what the player carries into the stash when the raid reports `out`. The save has a version number, and
`parseStash` drops whatever it doesn't know.

Boats and trains can be stood on while they wait. `src/sim/dock.ts` adds their shape to the world's movers on arrival and opens the barrier in front of
them, a block whose `gate` is the exit's name. Navigation always sees the barrier closed. When the ride leaves, the barrier closes again and puts whoever stands in it ashore.
Enemies after a player on board ask `Dock.way` how to follow, since no path leads there. `src/sim/summons.ts` has the nests send possessed to a called ride.

## Inventory

- `data/items.ts` lists everything that can lie in a slot and what type it is. `isAuto` says what is collected without asking.
- `sim/inventory.ts` holds the backpack and what is open. `Weapons.slots` holds the two guns and the blade: the inventory moves items in and out, and the weapons notice by
  themselves that the one in hand is gone. An `Item` is one object that moves around, so a gun keeps its rounds.
- The menu (`ui/bag.ts`) never changes anything. It sends `Order`s, which the sim carries out in its next step, and shows the slots as they are.
- While it is open the browser's mouse cursor is free (`BrowserInput.cursor`), and `Game.showBag` captures it again afterwards. If the browser refuses, the game pauses.
- `render/items.ts` has the shape of each item, one draw call each, and photographs them all for the menus when the game loads. A new item needs an entry in `LOOT` and
  one in `PARTS`. Guns use their viewmodels without the hands.

## Light

The moon and the nearest lamps cast real-time shadows, three lamps at most. `lamps.ts`
gives a pool of point lights to the nearest lamps and draws their bulbs and halos. Shots and impacts borrow short-lived lights
from `fx/flashes.ts`. The number of lights only changes with the graphics settings, because every change recompiles all
materials. Corner darkness is baked into vertex colours by `mapMesh.ts`. The colour grade in `grade.ts` replaces three's
tone-mapping function, so it runs inside every material without an extra pass.

## Dirt, blood and marks

`grime.ts` adds dirt to the map materials by world position, from one small noise texture made at startup, so it hides that
the pictures repeat. `stains.ts` scatters old stains over a map when it opens, the same ones every time, in one draw call.
What a surface looks like up close is set by `GRIME` and `STAINS` in `src/data/fx.ts`.

`fx/decals.ts` is a ring of marks in one draw call. Bullet marks and blood have one each, so a fight's blood doesn't push out
the holes. `fx/surface.ts` lifts marks onto thin floor coverings, which bullets don't collide with, and keeps them off wire
fences. Bodies carry their own blood, which grows as they lose health.

Marks and bodies use the plain matt material on purpose. Shine is paid for once per lamp and per layer: on blood it cost four
times the blood itself.

## Performance

Budgets are in `src/data/budgets.ts`, the rules in `AGENTS.md`. On the owner's PC (RTX 2070 Super), before and after the first round of groundwork for
the large map:

| What | Before | After |
|---|---|---|
| Sim step with 86 enemies, average / 99th percentile | 0.8 / 1.5 ms | 0.3 / 1.0 ms |
| Sim step with 344 enemies | 8.3 / 11.0 ms | 1.6 / 3.2 ms |
| Frame on the street (start 1), 1600 x 900, high | 9.2 ms, 1468 calls | 5.5 ms, 564 calls |
| The same, looking the other way | 7.7 ms, 1238 calls | 3.3 ms, 293 calls |
| Downtown (start 4) | 7.4 ms, 974 calls | 4.7 ms, 509 calls |
| Longest frame on the way from downtown to the forest | 379 ms | 32 ms, the first one |
| Opening the map, without a browser | 4.5 s | 4.5 s |

On the street the shadow meshes save 1.3 ms and the bodies 1.8 ms. The long frame was the forest's background sound, made when it was first heard: `audio/beds.ts` now makes both in a worker.
Other sounds are made in short slices during the first seconds, and until all variations are ready a finished one is played.

`__morro.drive()`, then `__morro.bench()` has `spots()`, `fight()`, `run(4, 3)` and `ride()`. The last three list the worst frames, where they happened and what was new in them. Reload the
page first to see what happens only once.

### Graphics settings

`src/data/graphics.ts` has a row for each thing the player can turn down, and the presets. A save on a preset gets it as it is now, a changed row makes it Custom.
View distance pulls the mist in, so nothing pops up. Surfaces get new materials (`setSurface`), everything else applies in place. A change pauses the game for up to 0.15 s
while materials compile.

What the graphics card needs for a frame at the first start / in the forest / downtown, in ms. Runs differ by up to 1 ms at 3840 x 2160:

| | 1600 x 900 | 3840 x 2160 |
|---|---|---|
| High | 3.0 / 2.8 / 2.1 | 7.7 / 9.2 / 6.4 |
| Medium | 1.6 / 1.7 / 1.3 | 4.1 / 6.2 / 4.1 |
| Low | 0.6 / 0.6 / 0.4 | 1.5 / 2.3 / 1.4 |

The processor's part goes from 6.1 / 1.9 / 4.3 ms on High to 2.2 / 1.7 / 1.4 on Low. Shadows save the most, then resolution and lights. View distance saves mostly
the processor's time. Wet shine costs 1 to 1.6 ms at the larger size where the ground is wet, dirt only 0.2.

Plain water saves 0.7 ms at 3840 x 2160 when the sea fills the picture, and nothing that can be measured at 1600 x 900.

No row, because nothing could be measured: 1,500 particles at once, 560 blood marks, old stains, low plants beyond 22 m. They are the same on every setting.

### Left alone for now

| Not now | Do it when |
|---|---|
| Preparing the rest of a map too: compiling, mostly the old map's forest, and collision | Opening the large map is over its budget again |
| Texture atlases, instanced buildings | The picture itself, without shadows, exceeds 700 calls. The worst view in the town has 671 with shadows |
| Cheaper path fields, 27 % of a sim step on the new map | A step with the enemies really on the map comes near its budget |
| Hiding what is behind walls | A dense district misses the frame budget |
| Simpler animation far away, automatic resolution, a preset proposed on the first visit | The graphics settings aren't enough for somebody with a slower PC |
| Simpler far models of buildings | The mist is made much thinner |
| Sim in a worker, collision or navigation streamed | A step exceeds 4 ms, or the map goes far beyond four times its size |
| Loading enemy models by district | Models exceed 20 MB |
| Skipping containers, pickups and lamps far away | They show up in the benchmark |

## Sound

Every sound has a recipe in `synth.ts`. Those listed in `src/data/samples.ts` also have recordings in `public/sounds`, which start loading with the page and take over one sound at a time.
A clip that is missing or can't be played leaves the generated sound in place. Each clip is made as loud as the generated one, so the mix is still set by `level` in `synth.ts`;
`SAMPLE_TRIM` moves a recording away from that.

`art/build_sounds.py` cuts the clips from CC0 packs, which aren't in the repo; it names each pack and the file behind every clip. Guns are a close take for the crack and a distant one for the tail.
The beach and the forest have a recorded loop (`BED_LOOPS`) over a thinner generated one. The clips may take 1 MB together, which a test checks.
`/tools/sounds.html` plays everything, and has a button to compare with the generated sounds.

## What came from death-grid

| System | Decision |
|---|---|
| Software raycaster, grid map | Replaced. One floor and ceiling per cell can't do overlapping floors, ramps or angled walls |
| Weapon and enemy tuning, perception, noise, infighting | Rules and values kept, geometry rewritten. One death-grid unit is about 2.7 m |
| Synthesized sound | Ported to 3D panning. Some have recordings since, see [SOUNDS.md](SOUNDS.md) |
| Textures and skies | Copied. The procedural ones were exported to PNG |
| Level editor | To be rebuilt in 3D (M2), keeping its undo, checks and playtest flow |
