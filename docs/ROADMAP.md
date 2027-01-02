# Roadmap

Combat and enemies are iterated first. The owner signed off on it, so maps and the extraction loop come next.

| Step | State |
|---|---|
| M0 Foundation: repo, assets, hooks, CI, contracts | Done |
| M1 round 1: guns and movement against targets | Done, approved by the owner |
| M1 round 2: Possessed and Sprinter | Played by the owner, notes fixed |
| M1 round 3: Electrician, Bruiser, mixed groups | Approved by the owner |
| M1 round 4: waves, pacing, performance with 25 enemies | Approved by the owner. Balance comes later |
| M2 World: first district | Built, waiting for the owner's playtest |
| M2 World: forest round 1, a 60 x 60 m test of the look | Approved by the owner |
| M2 World: forest round 2, the whole forest above the hilltop, hiding and rustling | Built, waiting for the owner's playtest |
| M2 World: forest round 3, its own threat | Idea: the Curupira, who whistles from where it isn't |
| M2 World: downtown, the ruined city below the favela | Built, waiting for the owner's playtest |
| M2 World: cable car from downtown over the favela to the forest | Built, waiting for the owner's playtest |
| M2 World: 3D block editor, baked light, doors and ladders | Not started |
| M3 Extraction loop: loot, backpack, stash, extractions, saves | First version built, waiting for the owner's playtest |
| M3 Extraction loop: inventory after DMZ's, two guns, things on the ground | Built, waiting for the owner's playtest |
| M3 Extraction loop: contracts, loadouts, vests, something to spend the stash on | Not started |
| M4 Human factions: models and animations of the Scavenger and the Gangster | Done, look approved by the owner |
| M4 Human factions: behaviour, places on the maps, sounds | First version built, waiting for the owner's playtest |
| M4 Human factions: the Militia, squads that take cover and fight as a unit | Built, waiting for the owner's playtest |
| Groundwork for the large map, round 1: budgets, cheaper crowds, bodies and shadows | Built, waiting for the owner's playtest |
| Groundwork, round 2: graphics settings for slower PCs | Built, waiting for the owner's playtest |
| Large map: paths and meshes prepared at build time | Done. The old map opens in 0.9 s instead of 4 to 5, the beach in 0.15 instead of 2.3 |
| Large map: loaded in tiles | Only if the benchmark asks for it |
| Final map: layout and faction territories, see [MAP.md](MAP.md) | Approved by the owner |
| Final map 1: the favela becomes a hill, with the ring road, see [HILL.md](HILL.md) | Plan approved by the owner, not started. The owner chose to begin with the beach |
| Final map 2, the rest: forest moved, gangs and Militia on their own ground | Not started. The owner wants the factions left as they are for now |
| Final map 3, first part: 200 m of beach, promenade, avenue and city front, on a new map of its own | Built, waiting for the owner's playtest |
| Final map 3, second part: 170 m of beach in the west, with a fort, a football pitch, a skate plaza, a building site and an arcade | Built, waiting for the owner's playtest |
| Final map 3, third part: the last 130 m of beach in the east, with a harbour and a lighthouse | Built, waiting for the owner's playtest |
| Final map 2, first part: the town behind the beach, with the Militia at the favela's way out | Built, waiting for the owner's playtest |
| Final map 3: the city and the mall | Not started |
| Final map 4, first part: the airport | Built, waiting for the owner's playtest |
| Final map 4, second part: the container yard | Not started |
| Final map 5: stadium | Not started |
| M4 Human factions: the Legion (working name), a primitive faction across the city | Later, needs a plan of its own |
| Several players in the sim, for co-op later | Before NPCs, new loot and menus |
| M4+ Threat director, traders, folklore bosses | Outline only |

Each round ends with a deployed build and the owner's playtest. The next one starts only after sign-off.

## Where we left off

**Overnight development, 31 December 2026.** Follow [the approved raid plan](RAID_PLAN.md) alongside [the map](MAP.md) and [the hill](HILL.md).
The design covers future work. [Gameplay](GAMEPLAY.md) describes what can be played now. The owner approved continuing through reversible decisions overnight.

**1. Rio baseline.** Run `node tools/raidRoutes.mjs` to compare all nine starts and five named routes. The tool uses standing walk links, a reachable container face and at least R$50 in expected finds for ordinary routes.
All nine reach loot and an exit. Estimated sprint, search and pickup take 35.8–50.0 s. Four lead to the metro, two each to the buggy and speedboat and one to the fishing boat.
Times exclude acceleration, inventory and fighting. They establish short routes, not a raid duration. The solo checkpoint fight, search density and perceived safety of the metro still need human play.

| Start and route | Sprint travel | Search | Earliest boarding estimate |
|---|---:|---:|---:|
| 7, promenade kiosk to pier | 15.5 s | 1.4 s | 41.9 s |
| 9, bank vault to metro | 17.4 s | 4.0 s | 46.4 s |
| 8, checkpoint cargo to metro | 13.0 s | 2.6 s | 40.6 s |
| 1, fort safe to buggy | 19.2 s | 5.0 s | 49.2 s |
| 4, harbour cargo to fishing boat | 12.9 s | 2.6 s | 40.5 s |

**2. Scheduled pickups.** The first version uses existing vehicle scenery and exit volumes. Press F to signal, move freely and press F again during boarding. One call at a time.
First tuning is 25 s approach, 15 s boarding and 90 s local cooldown on a miss. Signal and arrival use the horn sound. A flare or platform pulse attracts existing possessed once.
The flare cannot trigger the gunfire alarm. No scripted extraction waves. Physical vehicle movement and distinct audio remain to review.

| Rio, Node 22.24 | Before (88bcb86) | After pickup changes |
|---|---:|---:|
| Open | 444 ms | 461 ms |
| 80 enemies, average / p99 | 0.46 / 1.17 ms | 0.47 / 1.30 ms |
| 313 surviving in the normal stress run, average / p99 | 1.74 / 3.70 ms | 1.81 / 3.93 ms |

Hardware check on the RTX 2070 SUPER at 1600 × 900 High, 18 spawn views per sky. At night both versions took 4.0–7.6 ms with up to 557 calls.
Day went from 4.2–7.8 ms and 605 calls to 4.4–11.2 ms and 531 calls. The view mix and load varied, so repeat the worst views in isolation.
Cold combat also hit frames above 25 ms on the original build. The outdoor flare alone added two calls and a median 0.1 ms in 30 paired views per sky.
It carries pickup information and stays visible on all presets. Idle exits have no extra calls. The metro uses its existing beam.

**Full population.** Run `node tools/bench.mjs --full` to replace casualties between timed steps and keep the player alive. At 340 enemies the initial average / p99 was 2.02 / 4.82 ms.
Path fields led the CPU profile. Skipping unused paths to directly reachable rivals and clues gave 1.98 / 4.34 ms. Cutting path work per tick delayed answers without fixing spikes, so that change was removed.
The slowest steps recurred every 36 ticks when all Scavengers looked for threats. Staggering their first check with each one's existing random roll gave 1.99 / 3.17 ms, still checking every 0.3 s. Little average headroom remains.

**Verification.** Type checking, 234 tests, production build and all three browser tests passed. Browser tests used the installed Chromium cache and an isolated Vite server on port 5298 because the default runner held 5188. The raid smoke test leaves the exit, waits for the ride, returns and boards manually.
The unit suite took 9–10 s in isolation and 17 s during concurrent work, over the 5 s target. For local runs put the cached Node 22.24 bin directory first on PATH and set PLAYWRIGHT_BROWSERS_PATH to the user's AppData/Local/ms-playwright.

**3. Raid clock and last rescue, 1 January 2027.** Normal raids start in daylight. Sunset at 15 minutes, darkness at 18 and departure at 30 are provisional.
The backpack leaves time running. At 29:20 all active stops answer, overriding missed rides and extending existing pickups. Board manually by 30:00 or lose the haul.
The sky, fog, sun and lamps fade together. The practice arena and fixed lighting previews remain available.

**Cost.** Before the clock the 340-enemy run under load opened in 469 ms and took 2.73 / 10.56 ms per step (average / p99).
Afterwards two runs opened in 477 and 439 ms and took 2.33 / 4.66 and 2.20 / 4.93 ms. With preparation omitted, three simulation repeats gave 1.98–2.05 / 3.15–3.29 ms.
Standard Rio opened in 436 ms and took 0.47 / 1.28 ms at 80 and 1.73 / 2.96 ms at 313.
RTX 2070 Super High at 1600 × 900, 18 views per phase, peaked at 7.8 ms by day, 8.1 at dusk, 8.8 at night and 7.8 in final service, at most 599 calls.
Close views hit 11.6 ms, above the 8 ms target. A fixed-view sunset sweep peaked at 5.7 ms over 121 frames with no new shader programs, textures or geometries.

**4. Daylight sleeper pilot.** Five of Rio's 80 enemies now lie inside the beach market and town shops. Each has a walkable route to a checked exterior destination.
Daylight disturbance, human and player noise, death and the staggered sunset wake are covered in simulation tests. Most of the map still uses its earlier daytime population.
After the change standard Rio opened in 436 ms and took 0.48 / 1.47 ms at 80 and 1.63 / 2.81 ms at 312. A quiet 340-enemy run opened in 440 ms and took 2.01 / 3.63 ms.
A repeat in isolation passed at 1.98 / 3.24 ms. The same stress run alongside other jobs took 2.70 / 4.76 ms. Leave the 2 / 4 ms limits intact.

**Verification.** Type checks, 247 tests, production build and all four browser tests passed. The live Rio test advances the clock through sunset, checks sleepers wake and all stops answer, and misses departure with the backpack open. Unit tests took 11.58 seconds alongside the benchmark, still above target.

**4. Night nests, 1 January.** Rio now uses three independent entrances in place of the generic gunfire squads. The western construction site, inland warehouse and scrapyard have walk routes of 14.5, 11.8 and 9.5 m to the street. The nearest boarding area is at least 41.8 m away.
In a seeded Rio run all three released walkers that made it outside. One congested entrance initially issued another pair too soon. A partial release now consumes its normal interval.
Each nest allows six surviving walkers. An occupied or visible door holds them back. Timing, order and limits are provisional. Verify the warning by ear, compare a cleared street immediately and after a detour, and check how often humans disturb the five daylight sleepers.

**Cost.** Before and after nests, isolated 340-enemy average / p99 both measured 1.98 / 3.24 ms. Opening went from 440 to 442 ms. Standard Rio after nests took 0.44 / 1.24 ms at 80 and 1.64 / 2.83 ms at 312.
Run `node tools/bench.mjs --transitions` for short windows that jump the raid clock and keep actors alive between samples. Dusk measured 0.46 / 1.42 ms. First nest windows measured 0.72 / 1.18, 0.31 / 1.00 and 0.32 / 0.90 ms. The most expensive step adding an enemy took 1.25 ms. Final call measured 0.58 / 1.17 ms. The jumps can bring overdue nest timers together.

**Verification.** Type checks, 253 tests, the production build and four browser tests passed. The unit suite still took 9.82 seconds against a 5 second target.

**Owner's changes, 1 January 2027.** The machete costs stamina, and V and E both kick with a gun in hand. The Militia hold their posts until one of them is attacked or killed, then one or two go at a time.
They leave a part loaded .38 or SMG. Guns the player already has are unloaded instead of taken, and bodies leave fewer rounds. Sightings alone no longer bring a team from the station.
Cost at 311 enemies, alternating runs on a busy machine: the median of four was 2.26 ms before and 2.18 after, p99 4.25 and 4.54 ms, which is within the noise. Both are over the 2 ms average. Waiting for the owner's playtest.

**5. Rio police station.** All twelve authored Militia check in at the bank, checkpoint or station. Direct sightings can reach the station after two seconds. A silent loss prompts a search of the assigned post after 35 seconds.
One response squad leaves on foot. Its search point changes on a new report. At sunset it and the field guards withdraw to the yard. The station guards remain on duty.
The gate is 18 m walking distance from the bank approach and 32.8 m from the checkpoint, with a 1.5 m rear doorway on the checkpoint route. Watching the gate or occupying the yard delays departures.
The first pass counts missed check-ins regardless of who killed the soldier. Try the radio message frequency, the 15 m gate clearance and the difficulty of following a team home. Other human factions and vehicles are outside this pilot.

**Cost and verification.** Standard Rio before and after at 80 actors was 0.44 / 1.24 and 0.44 / 1.17 ms. At 312 it was 1.64 / 2.83 and 1.69 / 2.90 ms. Opening went from 449 to 441 ms.
At 340 the earlier 1.98 / 3.24 ms became 2.02 / 3.49 and 1.99 / 3.50 ms. The average is still near the 2 ms ceiling. In a seeded Rio run, removing four bank guards brought four replacements to the bank while the player stayed at the beach. Dispatch averaged 0.37 ms with p99 1.26 ms. The most expensive arrival step took 0.82 ms. Twenty seconds into sunset all four and the checkpoint squad were back at the yard (0.56 / 1.12 ms).
Type checking, 259 tests, all four browser checks and production build passed. Unit duration was 10.28 seconds, still above target.

**6. Stash and loadout.** The pre-raid menu shares Tab's inventory panel. Click to move one or drag stacks between the filtered stash, weapon slots, backpack and spare plate counter. Back cancels packing. Trader purchases and sales are immediate, with drafted finds excluded. The v2 save preserves v1 records and valuables. The optional bank log pays R$700 on extraction.
Type checking, 289 tests, five browser checks and production build passed. Browser coverage includes packing and returning a medkit, leaving without deploying, buying a rifle, recovering the log, extracting, reloading and missing the next departure. The unit suite took 11.19 seconds against the 5 second goal.
Standard Rio opened in 447 ms (previously 441). Average / p99 at 80 went from 0.44 / 1.17 to 0.43 / 1.10 ms and at 312 from 1.69 / 2.90 to 1.61 / 2.69 ms. Draft operations run outside the live simulation.

**Navigation polish.** Both existing raid maps have a rotating minimap, a north-up zoomable tactical map and one shared waypoint. Middle-click works in both the world and the tactical map. Static canvas generation during load took 29–50 ms for Rio and 19–21 ms for Sereno in headless Chrome. The overlay redraws at most 24 times per second. The Node benchmark excludes canvas work. Rio opening went from 443 to 450 ms and average / p99 at 312 actors from 1.67 / 3.14 to 1.71 / 3.14 ms. Type checking, 289 unit tests, six browser tests and production build passed. Live browser checks covered pointer capture, map zoom and closing with Escape.

**Rides after the owner's playtest.** On the owner's request: no horn, fireworks instead of the flare, no key to board, and a longer wait. A signal takes 30 s to be answered, then the ride needs 45 s. The last call moved from 24:20 to 23:30 so that it covers both.
Boats and trains are now solid while docked. The player walks or climbs on, and after 5 s without a break it leaves. Stepping off sends it away empty. Decided without the owner, easy to change: the boat passenger can be hurt during those 5 s, a bell replaces the horn at the metro and the last call, and a ride stepped off during the last rescue doesn't return.
The metro lies below sea level, so everybody waded there at 42 % speed and bullets splashed. Water now ends 9 m inland of the shore line (`WADE.inland`), which keeps the harbour's slipway wet.
Fireworks: one draw call and 15,300 points per exit. At 1024 x 768 on the RTX 2070 Super a frame took a median 5.5 ms with them and 5.6 without. Sim step on a slow day for the PC, commit 88bcb86 / now: 0.59 / 0.43 ms at 80 enemies, 2.88 / 2.09 at 313 and 319, over the budget of 2 both times. Opening 577 / 551 ms.
307 unit tests, six browser tests and the production build pass.

**Calls bring the possessed.** On the owner's request: a called ride draws possessed out of the nearest nests, more the darker it is and fewer when some are already there, the ride takes 20 s to leave instead of 5,
and the text says that nobody has to wait after the signal. Decided without the owner, easy to change: 4, 6, 10 and 14 at the start, dusk, nightfall and last call (`RAID.answer`), and possessed board boats and trains after the player,
at most four on a boat. Before that they couldn't get onto a boat, so 20 s there would have been safe.
Cost with Rio's own enemies at night, player at the Metro, four seeds: 0.57 ms a step without a call, 0.60 with one (100 enemies instead of 94). Standard benchmark, three runs: 0.33 to 0.38 ms at 80 enemies, 1.98 to 2.60 at 310,
which is around the budget of 2 as before. Opening 474 ms. 315 unit tests, six browser tests and the production build pass.

**The airport,** on the owner's request. Terminal, control tower, two hangars, air cargo, apron and a 300 m runway with a crashed airliner and a cargo plane. See Airport in [GAMEPLAY.md](GAMEPLAY.md).
Decided without the owner, easy to change: the cargo plane is a third way out and always there, like the metro. The town's two roads and two streets by the harbour are open towards it. The fuel truck of the plan is no way out yet.
The container yard is a wall with a welded gate and stacks behind it. Guards more than 70 m from the police yard have no radio to the station (`RAID.station.district`). Three new nests, two of them by the cargo plane, because a call only reaches 130 m.
To review by playing: is the runway too open, does the tower see too much, and are four Militia at the plane enough for the loudest way out.
As first built 15 of 160 views had over 700 draw calls, 974 at most. Chunks now grow to 192 m and 2400 triangles (96 m and 1000 before), shadow chunks to 64 m, and bushes cast no shadow: 2 of 144 are over, 720 at most.

| Same code without / with the airport, Node 22.4 | Without | With |
|---|---:|---:|
| Open, two runs each | 425, 435 ms | 661, 631 ms |
| Step at the map's own number of enemies (80 / 113), average | 0.33, 0.35 ms | 0.37, 0.36 ms |
| Step at 317 / 448 enemies, average | 1.67, 1.71 ms | 1.95, 1.84 ms |
| Step at 317 / 448 enemies, p99 | 2.78, 2.99 ms | 3.73, 3.59 ms |
| 64 views of beach and town by day, 1600 x 900: median, worst | 7.5, 15.1 ms | 8.7, 15.4 ms |
| Draw calls in them: mean, worst | 333, 536 | 434, 704 |
| 80 views from the airport: median, worst | | 7.3, 14.9 ms |

The PC was busy, so frames were slow without the airport too: 28 of 64 over the 8 ms, now 39. Measure them again on a quiet one. Steps were measured with 33 new enemies, eight of them were taken out afterwards to match the plan's 25.
332 unit tests, six browser tests and the production build pass.

**Plates after DMZ's.** On the owner's request: G instead of X puts plates in with both hands, the gun goes down for it, and holding or pressing again adds more. New model and clip from `art/plate/build_plate.py`,
also used on the ground and as the icon. Decided without the owner, easy to change: the practice waves moved from G to N, a tap can't be taken back by letting go, a click, kick or weapon key calls it off, and with the spares gone G says so. The first pace of 1 s a plate was too fast for the owner, who asked for half of it: 2 s.
To review by playing: the plate covers the crosshair for about half a second while it is held up.
Cost: 0.34 ms a step at 80 enemies and 2.02 at 310, before 0.33 to 0.38 and 1.98 to 2.60. Opening 452 ms. Posing the hands takes the same 0.01 to 0.02 ms as with a gun. 1,912 triangles, 344 KB. 331 unit tests, six browser tests and the production build pass.

**Open ways from the beach into the town,** on the owner's request. Seven alleys through the beach front, side doors in the market, the bar and the flats, and a back door and yard for the hotel. Its windows used to open onto concrete.
The containers in the three middle streets now stand along the kerb, and an alley clears the bakery's side windows. Two to four metres of some apartment blocks went for it.
Decided without the owner, easy to change: the hotel's terrace now overlooks the town as well as the beach. The arcade in the west and two buildings by the harbour still have windows onto walls, because no city stands behind them yet.
Map before / after with the same code: worst of 792 views at 1600 x 900 at night, without enemies, 569 / 582 draw calls, median frame 4.3 / 4.4 ms. Step with 320 enemies, three runs each on a busy PC: 2.43–2.80 / 2.31–2.47 ms, over the budget of 2 both times. Opening 496 / 576 ms, one run each, other code changed in between.

**Next.** New districts are on hold by owner request. Polish the beach and town loop. Play the same start twice. Compare leaving early with the free kit against staying for the bank log and racing to the final boat. Review prices, mission timing and how easily the entrances can be found.

### Previous town build

**The town stands behind the middle of the beach,** on the owner's request: a richer street next to the beach, then tyre shops, small markets, bars and a square, a police station held by
the Militia, and the Militia at the way out of the favela, which comes later. What is there is under Town in [GAMEPLAY.md](GAMEPLAY.md).

Decided without the owner, easy to change:
- The plan's 108 m of depth include the beach front that already stood there, so the town itself is 71 m deep.
- The metro below the square is a fourth way out, and two starts in the main street make nine.
- Only the ramp leads to the favela. The stairs on both sides are sealed.
- The Militia also holds the bank, as one of the richer places. There are no gangs.
- Three Sprinters, an Electrician and a Bruiser, which the beach doesn't have. 51 enemies instead of the planned 45.
- The air is a little thicker than at the beach: `bairroAir` in `bairro.ts`.
- The six shop signs `vila_*` are the script's first versions, for the owner to replace.

| | Before | After |
|---|---|---|
| Opening it in Node, without drawing | 359 ms | 506 to 588 ms, budget 1000 |
| Download of its prepared file | 2.5 MB | 4.1 MB |
| Triangles | 284,000 | 470,000 |
| Draw calls in the worst view, 1600 x 900 | 573 at the starts | 671 in the town, budget 700 |
| Frame | 3.3 to 5.1 ms at the starts | 6 to 7 ms in the middle of the 72 worst views, the slowest 10.6 to 11.2, **over the budget of 8** |
| Sim step with the map's own enemies | 0.12 ms with 29 | 0.5 to 0.7 ms with 80 |
| Sim step with four times as many | 0.56 ms with 116 | 2.0 to 3.0 ms with 313, p99 4.2 to 6.7, **over the budget of 2 and 4** |

As first built the worst view had 1041 calls. What brought it down: meshes that only cast shadows are no longer drawn in the picture (`SHADOW_LAYER`), a muzzle flash is only drawn while it
burns, and chunks are larger (`fullChunk` 1000, `shadowChunk` 40).
The timings were taken on a busy PC and differ from run to run: the old map was over the step's budget too, 2.4 ms with 344 enemies instead of the 1.6 to 1.85 of earlier. Measure both again on a quiet one
before the next district. Path fields are the largest part of a step, 27 %.
Two simulated minutes from starts 1 and 7 killed nobody.

Questions for the playtest: is the checkpoint too strong to pass alone, are 120 containers too many, and is the metro too easy a way out?
Next: the owner's playtest, then the favela's hill or the city in the west.

Before that:

**The beach has its whole width,** 500 m. What is there is under Beach in [GAMEPLAY.md](GAMEPLAY.md). The owner asked for a small football pitch, since the stadium comes in the north-west.
Decided without the owner, easy to change: the fort, the skate plaza, the building site and the arcade, the harbour with its warehouse, customs house and lighthouse. There are now
26 possessed, three Scavengers, seven starts and three ways out.

| | 200 m | 370 m | 500 m |
|---|---|---|---|
| Opening it in Node, without drawing | 133 ms | 265 ms | 350 ms |
| Download of its prepared file | 1.2 MB | 1.9 MB | 2.5 MB |
| Triangles | 143,000 | 219,000 | 284,000 |
| Frame at 1600 x 900, worst of the long views | 5.8 ms, 509 calls | 6.2 ms, 548 calls | 7.2 ms, 641 calls |
| Sim step with 40 / 80 enemies | 0.20 ms / not measured | 0.20 / 0.33 ms | 0.18 ms with 58 enemies, 0.64 with 116 |

By day two views near the lighthouse were just over the budget of 700 calls (704 and 706). Chunks now grow until they hold 420 triangles instead of 260 (`fullChunk` in `mapMesh.ts`): 641 at
most, for the same frame time. The city will add more, so draw calls are the number to watch.

Before that:

**Recorded sounds are in,** on the owner's request: guns, voices of enemies and player, reloads, hits, steps on earth and leaves, and the waves and crickets in the background. The Bruiser has a voice of his own. 822 KB in 122 clips, all CC0, loaded
beside the map. The sim doesn't change, and opening the map stays within budget. The owner approved them all, except the recorded steps on concrete and in water, which are
generated again: `/tools/sounds.html` compares old and new. [SOUNDS.md](SOUNDS.md) lists which is which.
How it works is under Sound in [ARCHITECTURE.md](ARCHITECTURE.md). 

Before that:

**Maps are prepared at build time,** and on the owner's request loot and stairs are easier to see: a container glows when aimed at (no other marks, the owner didn't want
light bars), and stairs in buildings have red sides, yellow edges and lamps. Next, agreed with the owner: their playtest, then the rest of the beach, 170 m west and 130 m east.

| Node, without drawing | Before | After | Download |
|---|---|---|---|
| Opening the beach | 2300 ms | 150 ms | 1.2 MB |
| Opening the old map | 4500 to 5100 ms | 900 ms, 570 of it the forest | 3.0 MB, only when it is picked |

A build takes about 10 s longer when every map has changed, and in development a changed map a few seconds, once.

Before that:

**The inventory is in,** on the owner's request, after Call of Duty's DMZ. How it behaves is under Raids in [GAMEPLAY.md](GAMEPLAY.md), how it is built under Inventory in
[ARCHITECTURE.md](ARCHITECTURE.md). Decided without the owner, easy to change:
- Medkits aren't collected by themselves any more: they go into the backpack and are used with 4.
- Gangsters and Scavengers leave their gun. It is the only way to an SMG or a shotgun in a raid, so on the beach, where there are no Gangsters, there is none.
- The owner set 4 coffees and 2 medkits to a slot. The other numbers are guesses: small things 3 or 4, larger ones 2, the biggest and most valuable 1.
- Prices are on every slot and pickup, on the owner's request. Those of guns (R$ 250 to 700) and medkits (R$ 60) are guesses and don't count towards the haul yet.
- Guns and medkits brought home are not kept, until the stash can be chosen from.
- The machete can't be dropped, and keys 1 and 2 are the guns, 3 the machete.
- Rounds for guns the player doesn't carry are no longer dropped by kills, and those on the beach became rounds for the two at the start.

What it costs: a sim step as before (0.06 / 0.20 ms with 10 / 40 enemies). Twenty things on the ground add 40 draw calls (374 to 414) and nothing measurable to a frame of 4 ms.

Questions for the playtest: are 8 slots right now that guns and medkits need them too but small things share one, is the revolver's ammo too scarce, and should the player be this free to walk with the menu open?

Before that:

**The final map has begun, from the south.** The owner decided: a new map from scratch that replaces Morro do Sereno, only the beach for now, growing north. The old map stays
in the menu for testing. Each raid is by day or by night at random. The sea can be waded to the waist. A few possessed and one Scavenger, no Militia or gangs yet.
The map is `rio.ts`, its first district `praia.ts`: 200 of the 500 m, between two headlands that move outwards as it grows. What is there is under Beach in [GAMEPLAY.md](GAMEPLAY.md).

Decided without the owner, easy to change: two ways out (speedboat at the end of the pier, buggy by the western tunnel), the hotel, market and bar as the only buildings to enter,
9 possessed, and the old map also gets day or night at random.

What it costs (Node 22.4.1, frames at 1600 x 900 on the owner's PC):

| | Before | After |
|---|---|---|
| Opening the old map, all / its meshes | 4746 / 2439 ms | 4500 to 5100 / 2000 to 2350 ms |
| Opening the new map, all / its meshes | 2669 / 2035 ms as first built | 2300 / 1100 to 1470 ms, **over the budget of 1000** |
| Triangles, new map / old map | 207,000 / 248,000 | 143,000 / 205,000 |
| Frame at the starts, by day and night | | 4 to 9 ms, 170 to 500 calls. The budget is 8 |
| Sim step with 10 / 40 enemies | | 0.05 / 0.20 ms |
| The sea across the whole picture | | 0.7 ms, at 3840 x 2160 2.2 ms, plain 1.5 |

The meshes were the largest cost: `mapMesh.ts` now leaves out whatever is buried in another solid, and only asks the solids nearby for corner shade. The pictures are the same.
Baking at build time is what brings opening under a second. It has to come before the map gets much larger.

Two faults came up on the way and are fixed for every map: rooms under tall towers were missing from the path grid, and invisible walls darkened whatever stood in them.

Questions for the playtest: is the beach too open against a Scavenger's rifle, is the avenue too dark by day, does wading feel right, is the surf too loud?
Still to come from the owner: pictures for the front of the flats, palm fronds and signs.

Before that, both old maps got the Rio night horizon. `?sky=day` or `?sky=night` picks the time of day, with matching sun, ambient light and haze.
Rebuild the two 2048 × 512 panoramas with `python art/build_skies.py`. They share the existing dome and only one loads per session.
The Node benchmark excludes sky rendering. On Node 22.4, Sereno opened in 4659 ms before and 5136 ms after (1000 ms budget).
At 344 enemies the step averaged 1.74 / 1.85 ms, p99 3.40 / 3.83 ms. A separate Node 24 run reached 4.32 ms p99 at 339 enemies.

The owner approved M1 and asked to go on with the roadmap. Built since and deployed: their playtest
notes (faster movement, higher climbs, wider spread, a stronger Sprinter, noise), then the first district and a raid loop on
it, at https://staudt.github.io/morro/. Every push to `main` runs the tests and deploys.
[GAMEPLAY.md](GAMEPLAY.md) describes how everything behaves.

Built after that, on the owner's request: more blood, dirt and old stains on walls and floors, a darker picture, glowing
bullet streaks, and enemies who stand in the way. It costs no more frame time than before (12 enemies at 1080p: 6.4 ms before,
6.5 ms after), because the bodies got a cheaper material. Waiting for the owner's playtest.

Then the forest above the hilltop, joined to Sereno, with its places, finds, enemies, a start and the jeep as a way out.
`?start=3` begins every raid there. A frame costs 2.3 to 3.3 ms in the forest at 1600 x 900 on the owner's PC, no more than in the
favela, and the map opens in 1.9 s. The `mata_*` and `flora_*` pictures are the script's first versions, for the owner to
replace. The next round is its own threat, which gets a plan of its own.

Then two human factions, the Scavengers and the Gangsters, in Sereno and its forest. The owner's brief:
- **Scavengers** wear gas masks, roam the map hiding and looting, and typically ambush the player when they see them. Their gun varied until the owner gave them all the marksman rifle.
- **Gangsters** wear T-shirts as masks, are much less sneaky, usually carry shotguns and attack on sight, often in groups.

The owner chose a pale cloak and faintly glowing lenses for the Scavenger, so that he can be found, and three looks on one body for
the Gangster. How they behave is under Factions in [GAMEPLAY.md](GAMEPLAY.md). In simulated raids nobody died in the first two minutes while the
player stood at the start, and everybody fought once the player got close. In the practice arena H calls Gangsters, J a Scavenger.
The owner then asked for Scavengers who avoid fights, run and are hard to kill. Next for them is the smoke grenade: `bolt()` in `enemyScavenger.ts` is where
he starts to run.

A third faction followed: the Militia, dressed and armed like the special police. Three looks on one body: an operator, a breacher in
heavy armour and a veteran in black. On the owner's request they fight as an organized squad: cover, covering fire, one man
around the side. See Factions in [GAMEPLAY.md](GAMEPLAY.md). Three squads hold the first lane, the square downtown and the jeep, in place of nine possessed. L calls one in the
practice arena. Their guns borrow the player's sounds at another pitch. A sim step costs about 0.15 ms more.

Then downtown, on the owner's request: ruins of a city below the favela's street, opposite the forest. `?start=4` begins every raid there.
It is described under Downtown in [GAMEPLAY.md](GAMEPLAY.md). A frame takes 7.5 to 10.3 ms there at 1600 x 900 on the owner's PC. In the favela it takes
0.4 to 0.5 ms more than before in the lanes, and 2 to 3.6 ms more on the street, which now looks out over the city. A sim step went from
0.56 to 1.06 ms, because the map holds 85 enemies instead of 53. The `centro_*` pictures are the script's first versions, for
the owner to replace.

Then a cable car on the owner's request, from downtown over the favela to the forest and back, to jump out of anywhere. See Cable car in
[GAMEPLAY.md](GAMEPLAY.md). To move it change `centroStation` in `centro.ts` or `forestStation` in `mata.ts`: height, pylons and the cut through the trees follow. It adds
about 65 draw calls and no frame time that could be measured. The sign `teleferico.png` is the script's first version.

Then a marksman rifle after the Kar98k, on the owner's request: iron sights, stripper clip and single rounds, its own
inspection. It is described under Weapons in [GAMEPLAY.md](GAMEPLAY.md). `art/rifle/build_rifle.py` builds it, in Blender itself or through
its MCP add-on. The sounds each gun's clips make are now data, `sounds.cues` in `weapons.ts`. Waiting for the owner's playtest.

Then groundwork for the final map, on the owner's request: about four times as large (500 x 500 m, 5 to 7 districts, 250 to 400 enemies and NPCs), seamless, 60 fps on a mid-range
gaming PC, PvE, with co-op for 2 to 4 friends later, one of whom hosts. The owner doesn't want one big optimization or an early one, but a little along the way: the rules are in `AGENTS.md`, the numbers and what waits under
Performance in [ARCHITECTURE.md](ARCHITECTURE.md). Nothing should look different.

Round 2 made the graphics configurable, which the owner asked for: resolution, shadows, lights, surfaces (dirt, wet shine) and view distance, with Low, Medium and High as presets. High looks as before. Particles,
blood, stains and plants have no row, because they cost nothing measurable, so Low now shows all of them. What is next, districts and loading, waits until the large map starts.

Then the final map was planned with the owner: districts, ways out, who holds which ground, and the order to build it in. It is in [MAP.md](MAP.md). None of the new parts is built yet.

Choices made without the owner, all easy to change:
- Medium sees 90 m and Low 65 m, where the mist isn't closer anyway: enemies fight from up to 65 m. Without shadows, Low is a little brighter. Levers: `PRESETS` in `graphics.ts`.
- Calm enemies more than 140 m away stand still, except Scavengers. Levers: `sleep` and `drowsy` in `CROWD`.
- The rifle's numbers.
- The cable car always runs, needs nothing and is safe to jump from at any height, since there is no fall damage. Levers: `CABLEWAY` in `cableway.ts`.
- Its bell draws no enemies, and nobody else rides.
- The invisible walls over two rows of houses had to go, so those roofs are now places to stand.
- Downtown added its 32 enemies to the others instead of spreading the old number. So `RAID.alarm.most` went from 60 to 100, or the alarm
  would never bring anyone.
- Two gangs hold the bank and the police station, although gangs were meant for the top of the hill. The spawns are in `centro.ts`.
- The forest has no flashlight. Levers for its light and mist: `air` in `mata.ts`, `FOREST` in `flora.ts`.
- The guns at the start are free every raid. Losing gear needs a loadout screen first.
- Both exits are always open, so the Kombi beside one of the starts is a safe way out with little to show for it.
- Calm enemies see 24 m instead of 32, so that sound decides more than sight. Lever: `SENSES.calmRange`.
- The stash is only a number so far. Traders or contracts would give it a purpose.

Worth asking the owner:
- Is the rifle too strong with one shot for most enemies, or too slow between shots? Levers: `rifle` in `weapons.ts`. A scope could come later.
- Does the cable car make crossing the map too easy or the ride too long, and should it cost noise or something else? Levers: `speed`, `wait`.
- Is downtown the right size, open enough to feel different from the favela, and too dangerous to cross? Lever: the wrecks in `centro.ts`.
- Is the metro as the only way out down there tense or a trap?
- Do Scavengers ambush too rarely or too often, is the warning fair, and are they worth chasing or just annoying? Levers: `PROWL.spring`, `found`, `shy`
  and `wait` in `humans.ts`, their `hp` and `speed` in `enemies.ts`.
- Is one rifle shot of 45 from a Scavenger fair from as far as 30 m, by somebody the player hasn't seen? Levers: `HUMAN_GUNS.rifle`, `PROWL.spring` (16 m) and
  `behind` (30 m). He kills a Gangster with one shot.
- Are the Militia's squads too hard to beat alone, and does one sit on too many ways out (square, jeep)? Levers: `SQUAD.movers`, `flank`, `pin` and `HUMAN_GUNS` in
  `humans.ts`, their `hp` in `enemies.ts`.
- Are three gangs on the way to the water tower too much, and do the gangs' guns hurt too much? Levers: `HUMAN_GUNS`, the spawns in `sereno.ts`.
- The alarm and the exits still bring only possessed. Should gangs come too?
- Is the forest dark enough and still readable, and is the deep part too thick to fight in? Lever: `GROWTH.room`.
- Does hiding work too well or too rarely? Levers: `COVER` and each plant's `cover` in `flora.ts`.
- Is the walk between places too long, and are 15 enemies too few? The places are in `mata.ts`.
- Is it too dark, and do the bodies block too much or too little? Levers: `ambient` in the maps, `yields` and `bars` in
  `enemies.ts`.
- Is the favela the right size, and are 38 enemies in it too many? The spawns are at the end of `sereno.ts`.
- Does the alarm come too soon? Levers: `RAID.alarm.rise` and `squads`.
- Is holding out 25 s at the exit tense or too much? Levers: `RAID.exit`.

There is no climbing clip. Enemies scramble up ledges with their Run.

Asked for later: a dive.

Known gaps:
- Only the nearest lamps cast shadows, the others shine through walls. Baked lighting in M2 fixes that.
- Mantling fails on ledges that slope away, and on a crate behind a curb.
- A player on a perch no enemy can climb is safe from the Possessed and Sprinters: they gather below it.
- A Bruiser left alone at the end of a wave can't reach a player deep inside the house's upper floor, so the wave waits for
  them to come to a window.
- A district frame takes up to about 600 draw calls and 6 ms at 1600 x 900 on the owner's PC. Slower machines are untested.
- Opening Sereno freezes the page for about 4 s, and that grows with the map.
- The low-ammo warning levels are hardcoded in the HUD.
