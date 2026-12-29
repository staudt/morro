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
| `src/ui`, `src/audio`, `src/debug` | HUD and menus, synthesized sound, test API and tuning panel |
| `art` | Blender sources and build scripts. Output goes to `public/models` |

## World

Maps are JSON or TypeScript `MapDef`s made of blocks: box, ramp, stairs, wall with openings, cylinder, prism and prefab, on a
0.25 m grid with any yaw. The compiler turns blocks into `ConvexSolid`s. Render meshes and collision planes both come from
their faces, so what you see is what you hit. Overlapping floors and angled walls need nothing special.

The maps are listed in `src/data/maps/index.ts` and share the block helpers in `kit.ts`. `Game.open` builds one: a new
`Sim`, and one group in the scene holding everything that belongs to the map, so changing maps discards it all at once.
`?map=laje` opens a map directly, and `/tools/map.html?map=sereno` shows it without the game.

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
- The forest brings its own mist and ambient light, thinner on trails and thicker in the deep. `scene.ts` blends to it, and
  the sounds of city and forest blend by the same factor.
- `art/forest/build_forest.py` builds `forest.glb` and first versions of the pictures. It leaves existing pictures alone.

## Navigation

`nav.ts` builds a grid of standing places from the compiled map, several per column where floors overlap, linked by walking,
drops and climbs. One flow field towards the player serves the whole crowd and is rebuilt over a few steps, so its cost
doesn't grow with the number of enemies. Each body size in `SIZES` has its own grid.

Solids marked `terrain` are open ground. Where a column holds nothing else, its floor and links are taken directly instead of
being swept, which is what makes a map with 100,000 standing places load in about 2 s.

## Enemies

`enemies.ts` owns the crowd. `enemy.ts` is one enemy's state machine, and each kind is a subclass that only decides and
performs its attacks. `enemySlots.ts` hands out permission to attack. The other `enemy*.ts` files hold one job each:
senses, search, path following, places to shoot from, body, strikes, shots, hitboxes. `orbs.ts` flies the Electricians' lightning balls, the only
projectiles that take time to arrive.

The sim owns the animation clock (`ActorAnim.time`), and the renderer shows that moment, so hitboxes can't drift from the drawn
body. They follow the animation: `enemyPoses.ts` holds bone positions sampled from the `.glb` files. After changing a model or
clip run `MORRO_POSES=1 npx vitest run src/sim/enemyPoses.test.ts`, and match the times in `ENEMY_CLIPS`.

## Raids

A map with an `extraction` entity is played as a raid. `src/sim/raid.ts` holds the containers, the backpack, the alarm and the
way out. The game moves the backpack into the stash when the raid reports `out`. The save has a version number, and
`parseStash` drops whatever it doesn't know.

## Light

The moon and the nearest lamps cast real-time shadows: three lamps on high quality, one on medium, none on low. `lamps.ts`
gives a pool of point lights to the nearest lamps and draws their bulbs and halos. Shots and impacts borrow short-lived lights
from `fx/flashes.ts`. The number of lights only changes with the quality setting, because every change recompiles all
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

## What came from death-grid

| System | Decision |
|---|---|
| Software raycaster, grid map | Replaced. One floor and ceiling per cell can't do overlapping floors, ramps or angled walls |
| Weapon and enemy tuning, perception, noise, infighting | Rules and values kept, geometry rewritten. One death-grid unit is about 2.7 m |
| Synthesized sound | Ported to 3D panning |
| Textures and skies | Copied. The procedural ones were exported to PNG |
| Level editor | To be rebuilt in 3D (M2), keeping its undo, checks and playtest flow |
