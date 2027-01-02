# The final map

The plan for the 500 x 500 m map, approved by the owner on 2026-12-31. Nothing here is built unless it says so. Building began with the beach, on a new map (`rio`) that
grows north and replaces the old one (`sereno`), which stays for testing. How the game behaves today is in
[GAMEPLAY.md](GAMEPLAY.md). The [picture](https://claude.ai/artifact/DCkXzKwT3DwJLxYgxGNLEp) shows it to scale, but only the owner can open it, so the
numbers are repeated here.

## The owner's decisions

- 500 x 500 m, 5 to 7 districts, 250 to 400 enemies and NPCs, with maps like DMZ's as inspiration.
- The favela is a real hill and the hot zone. It needn't be in the exact centre. Ways out are nearer the edges, where it is calmer.
- The favela's 180 x 185 m and the town's 180 x 108 m are confirmed: districts shouldn't be too small.
- The mall is inside the city, in the west. The town (today's downtown) grows, the city is a bit smaller than first drawn.
- The north-east gets a small area like Call of Duty's Shipment, and ground kept free for later.
- Gangs hold the favela. The Militia surrounds and contains them, and holds military places: the airport, police stations, the higher-end parts of
  the city. The two don't share ground.
- A more primitive faction comes later, like Caesar's Legion in New Vegas, spread across the city.
- The factions in today's game stay where they are until the owner asks for the move.

Everything else on this page was proposed by Claude and approved as part of the whole, so it is easy to change: exact numbers, checkpoints, the container yard as a Militia
depot, the names, the Legion's blades and spears.

## Layout

Metres from the north-west corner, x east, y south. In the game's own coordinates that is x - 280 and z = y - 279, so today's favela and downtown stay where they are.
The beach is built in the same coordinates: city front at z 144, avenue 148 to 162, promenade to 170, waterline at 198. It has its
full width, x -280 to 220. The town lies behind its middle, z 49 to 120. The plan's waterline at y 463 (z 184) moved 14 m south to make room for sand. Its side streets line up with those of `centro.ts`.

| District | x | y | Enemies and NPCs | State |
|---|---|---|---|---|
| Favela | 190 to 370 | 140 to 325 | 120: 50 Gangsters, 6 Scavengers, 64 possessed | Lower south face built |
| Town | 186 to 366 | 328 to 436 | 45: 12 Militia, 5 Scavengers, 28 possessed | Built on the new map, with 51 enemies. Its southern 37 m are the beach front |
| City and beach | 8 to 170, beach to 345 | 176 to 463 | 35: 10 Militia, 12 Legion, 2 Scavengers, 11 possessed | New |
| Mall, inside the city | 10 to 102 | 214 to 309 | 30: 8 Legion, 6 Scavengers, 16 possessed | New |
| Stadium | 32 to 148 | 40 to 145 | 25 possessed | New |
| Airport | 388 to 486 | 50 to 418 | 25: 16 Militia, 9 possessed | Built on the new map |
| Container yard | 366 to 446 | 60 to 144 | 20: 9 Militia, 2 Scavengers, 9 possessed | New |
| Forest | 198 to 342 | 4 to 148 | 20: 3 Militia by the jeep, 5 Scavengers, 12 possessed | Built, has to move |
| Cordon and roads | | | 20: 12 Militia, 3 possessed, 5 friendly traders | New |
| Free for later | 366 to 492 | -30 to 48 | | Reaches past the northern edge, trim it when it is used |

Together 340, the number in `src/data/budgets.ts`. Until the Legion exists, possessed take its 20 places. The sea is south of y 463 and in the south-east.

- **The hill** goes from 12 to 30 m. Today's five levels are its lower south face. Six more go on top, a north slope comes down to 12 m, where the forest starts,
  and a road winds up to the summit with the boss's house and the water tower.
- **The forest** moves 93 m north and 10 m west.
- **The Militia's ground:** airport, container yard, the town's police station and square, the city's seafront and its tallest tower. The cordon follows the
  ring road, with checkpoints of three at (180, 236), (281, 325), (383, 236) and (362, 136).
- **The Legion's ground:** the city blocks behind the seafront, with a camp in the mall.
- **The cable car** gets a stop at the summit, about 340 m in all.

## Materials ready for the build

The new tiles in `public/textures` are 128 × 128 px. These are suggested repeat widths in metres.
Build stalls, shop interiors, seats and vehicles in 3D. Keep the roofs and awnings on sloped or folded geometry.

| Area | Surfaces and placement |
|---|---|
| Hill | `favela_stone` on retaining walls (3 m), `favela_clay` on exposed cuts (2 m), `favela_roof` on pitched roofs (2 m, channels downhill). Keep the existing brick, render and tin. |
| Ring road and cordon | `road_double` and `road_edge` each cover a 2 m strip centred on the marking. Fill between strips with `aero_runway`, which shares their asphalt. Use `plywood` on barricades (2 m). |
| Forest | Reuse the existing `mata_*` ground and `flora_*` set. Blend into the exposed clay at the north cut. |
| Town market street | `feira_red` and `feira_green` on canvas canopies (2 m). Use existing boards and metal for counters and frames. |
| Town roads | `centro_dirt` on packed earth, `centro_gravel` on shoulders and yards, `centro_setts` on old stone streets (2 m). Use `centro_asphalt` and `centro_rain` for dry and wet stretches without repeating drains (2 m). |
| Town sidewalks and walls | `centro_walk` at 1.5 m gives 75 cm slabs. Use `centro_render` for bare cement, `centro_limewash` for faded house walls and `centro_shuttering` for board-formed concrete under the viaduct (2 m). |
| City, mall and beach | `cidade_azulejo` on walls (1.5 m), `cidade_pavers` outside (2 m), `shopping_inlay` inside (3 m), `praia_sand` on shore (2 m). `praia_sea` is the open water (4 m), drawn by `render/sea.ts`. Bullets splash on it. |
| High-rises | `cidade_precast` on structural walls (3 m), `cidade_stone` on travertine cladding (2 m), `cidade_pastilha` on tiled towers (1 m). Use opaque `cidade_spandrel` between floors (2 m). Leave actual window openings in the geometry. |
| Construction | `cidade_hollow` on unfinished clay block walls (1.6 m), `cidade_steel` along primed steel beams (1 m), `cidade_plate` on metal stairs and walkways (0.5 m). |
| Sidewalks | `cidade_calcada` for Portuguese stone paving (2 m), `cidade_hex` for concrete pavers (1.6 m). Run `cidade_guide` ribs along paths and put `cidade_warning` dots at crossings (0.4 m each). |
| Interiors | `cidade_marble` in lobbies (1.6 m), `cidade_walnut` on walls (1 m), `cidade_parquet` in apartments (1.2 m), `cidade_carpet` on office floors (2 m) and `cidade_acoustic` on suspended ceilings (2.4 m). |
| Tide line | `praia_wet` on damp sand (2 m), `praia_shallows` and `praia_surf` on scenic water (3 m). Wrap boulders in `praia_granite` above and `praia_algae` below (2 m). |
| Pier and shelters | `praia_deck` on boardwalks (1.5 m), `praia_timber` along posts (1 m), `praia_rust` on steelwork (1 m). Run `praia_sheet` ribs, `praia_canvas` stripes and `praia_thatch` fronds down roof slopes (2 m). |
| Airport | `aero_runway` and yellow `aero_taxi` at 2 m. Use parallel 2 m strips of `aero_threshold` at runway ends. Use `aero_apron` for concrete slabs (4 m) and `aero_panel` for metal cladding (3 m). |
| Airfield | Run `aero_center` and `aero_rubber` along the runway (2 m). Place a single row of `aero_hold` across a taxiway with solid lines facing approaching aircraft (2 m). Align `aero_limit` with the apron grid (4 m). Use `aero_infield` on dry grass (2 m). |
| Hangars and cargo | `aero_hangar` on ribbed walls (2 m), `aero_epoxy` on workshop floors (2 m), `aero_check` on airfield structures (4 m). Wrap `aero_skin` around the cargo plane and `aero_fuel` around tanks (2 m). |
| Terminal | `aero_terrazzo` on concourses (2 m), `aero_louvre` on ventilation panels (1 m) and `aero_belt` along baggage conveyors (1 m, slats across the belt). |
| Container yard | `porto_blue`, `porto_red` and `porto_gold` on container sides (2.5 m, ribs vertical). Fit `porto_doors` once across the end of a blue container. |
| Stadium | `estadio_turf` on the pitch and `estadio_track` on the running surface (2 m). Place field lines separately. |

For road bends, run the texture's vertical axis along the road and keep the horizontal coordinates continuous across the strip.
`python art/build_surfaces.py` generates missing geometric materials using the downtown palette and dithering. The other PNGs are original artwork.

## Raids on it

- Three or four of the eight ways out are open, never the one nearest to the start: jeep (331, 19), metro (260, 362, under the town's square), delivery truck behind the mall (7, 253), cargo plane
  (469, 62), speedboat (400, 478), fuel truck (490, 255), helicopter on the tallest tower (59, 328), Kombi behind the stadium (14, 60).
- The water tower opens only once the boss is dead.
- Starts: (207, 14), (335, 428), (484, -20), (492, 392), (90, 455), (10, 170), (14, 20). The third has to move inside the edge.

## Order

Each round ends with a deployed build and the owner's playtest.

1. **The hill** and the ring road, see [HILL.md](HILL.md). Everything else hangs off them.
2. **Move the forest, extend the town, move the factions.** Gangs leave the bank and police station, the Militia leaves the first lane.
3. **City, mall and beach.** The owner began here: all 500 m of beach are built. The sand reaches x 122, although the picture ends it near 65, and a harbour and a
   lighthouse close it in the east. The town came next, before the hill: its checkpoint already watches the favela's way out.
4. **Airport and container yard.** The airport is built, its wall towards the yard has a gate that is welded shut. The yard is small, a test of close fights.
5. **Stadium.**
6. **The Legion**, with a plan of its own.

## What today's code can't do yet

| Today | Needed | With step |
|---|---|---|
| The forest joins the back of a favela 72 m wide (`join`, `FLANK` and `GAPS` in `mata.ts`) | A hill 180 m wide, 93 m farther north | 1 and 2 |
| Opening the map took 4.5 s, the budget is 1 s | Done: paths and meshes are prepared at build time | 1 |
| A cable car has two stations and a straight line (`src/world/cableway.ts`) | A stop at the summit, with a bend | 1 |
| All ways out are always open (`src/sim/raid.ts`) | Three or four of eight, depending on the start. The water tower after the boss | 3 |

## To watch

- Sprinting crosses the map in about a minute, so walls, height and danger have to make it feel large.
- The favela has fewer enemies per square metre than today, even with 120.
- From the summit everything could be in view at once. Mist has to hide the far side.
- Checkpoints close to the hill could have the Militia and the gangs fighting before the player arrives. Break the line of sight, and check it in simulated raids.
