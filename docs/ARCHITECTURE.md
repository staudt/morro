# Architecture

```
input -> Sim.step (120 Hz) -> events + state -> render, audio, ui (every frame, interpolated)
```

| Folder | Holds |
|---|---|
| `src/core` | Loop, input, settings, RNG, maths, event types |
| `src/data` | Tuning and registries: weapons, movement, health, textures, sounds, maps |
| `src/world` | Convex solids, map format and compiler, collision traces, navigation |
| `src/sim` | Player, weapons, health, targets, enemies |
| `src/render` | Scene, map meshes, viewmodel, actors, effects |
| `src/ui`, `src/audio`, `src/debug` | HUD and menus, synthesized sound, test API and tuning panel |
| `art` | Blender sources and build scripts. Output goes to `public/models` |

## World

Maps are JSON or TypeScript `MapDef`s made of blocks: box, ramp, stairs, wall with openings, cylinder, prism and prefab, on a
0.25 m grid with any yaw. The compiler turns blocks into `ConvexSolid`s. Render meshes and collision planes both come from
their faces, so what you see is what you hit. Overlapping floors and angled walls need nothing special.

Collision sweeps an axis-aligned box against convex planes, as Quake does. Players, enemies, bullets and sight all use it.

## Light

The moon casts the only real-time shadows. Lamps are a pool of point lights given to the nearest ones. Corner darkness is
baked into vertex colours by `mapMesh.ts`. The colour grade in `grade.ts` replaces three's tone-mapping function, so it
runs inside every material without an extra pass.

## What came from death-grid

| System | Decision |
|---|---|
| Software raycaster, grid map | Replaced. One floor and ceiling per cell can't do overlapping floors, ramps or angled walls |
| Weapon and enemy tuning, perception, noise, infighting | Rules and values kept, geometry rewritten. One death-grid unit is about 2.7 m |
| Synthesized sound | Ported to 3D panning |
| Textures and skies | Copied. The procedural ones were exported to PNG |
| Level editor | To be rebuilt in 3D (M2), keeping its undo, checks and playtest flow |
