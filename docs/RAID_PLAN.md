# Morro raid design and development roadmap

Morro is an open-ended PvE extraction shooter with an optional story campaign. Each raid starts in daylight. Players decide whether to take their haul home or stay as human patrols withdraw and the possessed take over the streets.

## What changes on the large map

The playable beach and town have nine starts and four exits. Today a raid stays in randomly selected daylight or darkness. A predictable sunset lets players plan a route around the changing threats.

The old extraction timer ran backward when players left the zone. The first playable version now schedules arrival and departure. Players can move freely and must return to board.

The larger map is still in development. Use the beach and town to test the full loop before setting timings for longer routes. Named missions, precise timings and individual nest sites below are proposals.

## Raid progression

**Most possessed lie dormant indoors during daylight.** Noise or close contact can wake them. At sunset, the survivors wake across the map.

**Players and living enemies wake sleepers by the same rules.** The same sound at the same place should draw the same response. A player can lure a patrol into waking a group and slip past while they fight.

**Nightfall suspends human hunts.** Factions stop sending hunters. Squads break contact when they can and fall back to hideouts or shelter. They still defend themselves and their territory. A patrol lost earlier cannot return.

**Night gives players a chance to take bigger risks for better rewards.** Deep night then forces them to extract.

**Possessed nests activate at night.** Daylight kills thin the first wave at dusk. After sunset, nests gradually replenish the streets. Their timers run independently of extraction signals. A called ride also brings possessed out of the nearest nests, by day too, see [GAMEPLAY.md](GAMEPLAY.md).

**The last rescue leaves at a known time.** Anyone left behind loses the raid. Set the exact time after testing routes with fights and looting.

**Every active exit gets an automatic final pickup.** Players can board until departure without calling first. A late call cannot extend the raid.

**Proposed warning.** Launch a flare at each active outdoor exit and sound a station alarm at the metro before the last transports arrive. Nearby possessed converge on the signals.

## Faction hideouts and reinforcements

**The raid should never empty out.** Players can clear an area and earn a quiet stretch. Factions can send fresh squads from their hideouts throughout the raid. Those same places shelter survivors at nightfall.

**Heavy losses provoke a hunt.** If the player kills many Militia, expect a Militia squad to come looking for them. The police station is the first example. Vehicles are a possible later way to deliver reinforcements.

**Factions act on sightings, radio reports and missing patrols.** A witness can report the player’s last known position. New sightings can redirect a hunt. If a patrol goes silent before reporting, a missed check-in prompts a delayed search of its post. Investigators need evidence to track the player elsewhere.

**Test the change at dusk.** Lose a pursuing squad near the bank just before sunset. It should head home. Follow it to the police station and the guards should still fight back. No new hunters should leave after dark.

**Proposed base rule.** If the player controls the station yard, use another accessible base or delay the dispatch. Never create soldiers in a room the player just cleared. Stagger departures and limit active squads to prevent endless combat at one doorway.

**Current limitation.** The gunfire alarm sends possessed near the player and stops at 100 living enemies. The full map targets about 340 characters. Replace that limit with room for reinforcements within the measured map budget. Test a hunt after heavy losses on a populated map.

## How the map could support it

The beach and town have 60 possessed among 80 enemies. Place dormant groups near routes that players can see or hear from the street. A few active stragglers could keep shaded approaches dangerous.

**Proposed nest sites.** Try a shuttered shop by the western building site, a service door in the town scrapyard and a warehouse entrance inland from the harbour. Let players hear movement before small groups emerge and spread through nearby streets. Keep the pier, metro stairs and boarding areas clear of nest entrances.

**Playtest the return trip.** Clear a route before dusk and compare leaving immediately with returning after a second loot stop. The first trip should feel quieter. On the second, players should be able to spot where new threats came from and choose another route.

**Proposed wake rules.** A faint noise makes a sleeper stir and gives the player time to back off. Close contact, damage or a loud sound wakes it. A drawer has a base noise range of 4 m and a safe 26 m. Walls already muffle sound.

**Proposed faction encounters.** Keep distant factions from clearing the map offscreen. Test matching player and Militia shots through the same doorway. Today human bursts emit noise on the first shot, and sound around corners can use extra path information for player noise.

**Proposed night reward.** The town has four Militia at the bank, four at the checkpoint and four at the police station. At dusk the bank squad could fall back toward the station while the checkpoint guards cover the route. The vault becomes easier to approach, but the station armoury gets harder to raid. Scavengers seek hiding places. A blocked squad defends nearby cover.

**Proposed retreat routes.** Gangsters fall back uphill and the Legion gathers in the mall. The planned delivery truck sits behind the mall, so check that players can reach it without having to clear the whole camp.

## Extraction

**Regular pickups allow free movement and require manual boarding.** Call at an active exit, then move anywhere while the transport approaches. Return and interact with the transport while it is present. Standing nearby does not extract the player. If it leaves without them, they need another pickup.

**Proposed boarding prompt.** Show time to arrival, then time to departure. When the player faces the open boarding point within reach, give Board priority over loose loot. Require a fresh press so holding the search key cannot end the raid.

**Missing a ride puts only that exit on cooldown.** Other active exits stay available. The automatic final pickup overrides the cooldown. Show when the exit will accept a new call.

**Extraction signals bring the possessed.** The nearest nests send as many as are missing from those already coming, more the darker it is. No signal triggers a faction dispatch. A squad already hunting the player can still arrive during pickup.

**Proposed signal locations.** Use flares outdoors and a platform alarm in the metro. The signal reveals its location. Enemies must still find the player.

**Check the rule at a cleared exit.** With no pursuit underway, call a ride and wait without shooting. Possessed must come out of nearby nests and reach the stop, more at night than by day, and fewer when some are already fighting there. Repeat during the automatic last rescue.

The pier has a narrow approach and the metro has two stairways. Test both before setting the final warning time. The full map plan calls for three or four active exits out of eight, so players will need time to reach an available one.

## Reasons to return

**Night rewards come from three sources.**

- Changing control opens routes to valuables as defenders withdraw.

- Night contracts pay more for objectives that require staying after sunset.

- Rare supernatural encounters offer exclusive rewards.

**Proposed forest encounter.** Track the Curupira by its misleading whistle and bring a trophy home. Trading the first trophy could unlock a lasting reward. Keep everyday equipment available through daylight raids.

**Proposed night contract.** A trader pays for the radio log from the bank squad’s retreat. Recover it after dusk and extract to earn a choice of equipment for a later raid. Daytime raids still pay for useful supplies. The bonus gives players a reason to stay even if they already looted the vault.

## Between raids

Today the browser save tracks cash, quantities of each valuable and raid records. Weapons and medkits do not carry over. Preserve existing items and records when expanding the stash.

**Every carried item is at risk.** Death or missing the final rescue costs the gear brought in and everything found that raid. Stored equipment stays safe. A free starter kit is always available, even with an empty stash.

**Proposed recovery run.** Start with a revolver, 18 rounds, a blade and a small pack. Leave the test marksman rifle out. Search the beach shops, extract with a better weapon, then choose whether to take it into the next raid. Give free supplies no resale value.

**Morro stays open-ended.** Players choose their own raid goals. An optional campaign connects missions across raids, reveals the story and reaches an ending. Players can keep raiding after the ending or skip the campaign entirely.

**Proposed campaign route.** Follow leads from the beach to the Militia cordon, the hilltop, the city, the forest and the airport. Let players explore those places before receiving a mission there.

## What to verify in play

- A player with the free kit can make a worthwhile daylight run. Staying after dusk opens a different opportunity and a harder route home.

- Miss the speedboat and check that the metro still accepts calls. Miss another ride just before the final rescue and confirm the boat still returns. A late call must never delay departure or produce two boats.

- Extract with a weapon and a trophy, then lose the next raid with only the weapon equipped. The trophy and earlier stash contents must remain safe.

# Development milestones

Prove the raid on the beach and in town before scaling it up the hill. The first playable target is a choice between leaving with a small haul now and crossing a changed town for a better one after sunset. Each numbered round ends with a playable build and owner feedback. Split large rounds into separate builds at the checkpoints below.

## 1. Establish the baseline

**Start here.** Play the current large map before changing it. From all nine starts, record the time to a useful find and a reachable exit. Include a beach recovery run, a bank robbery followed by the metro, and a fight at the northern checkpoint. Record searching and combat time separately from sprinting.

**Check.** Is the metro always the obvious choice? Can a solo player pass the checkpoint? Do the 120 town containers create real choices? Repeat the busiest views and population stress test on a quiet PC before adding systems. Apply the performance checks at the end of this page.

## 2. Make the first pickup playable

**After 1.** Start at the pier. In src/sim/raid.ts, replace the reversing timer with a call, approach, boarding window, departure and local cooldown. Keep the ride coming while the player leaves. Give a fresh Board input priority over loose loot at the vehicle. Then add the metro platform signal and adapt the buggy and fishing boat.

**Check.** Call from the pier, hide by a kiosk, then run back to board. Stay on the pier without boarding and miss the ride. Confirm another exit still works. Signals draw existing possessed to the source and never fill the gunfire alarm or call scripted squads. Compare a cleared exit with an uncleared one. Try the current 25-second approach first. Tune boarding and cooldown separately.

## 3. Give the raid a deadline

**After 2.** Use the fixed simulation clock for daylight, dusk, night and final departure. Replace the random starting sky for normal raids. Prepare sky and lamp resources before play. Preserve practice mode and developer lighting controls. Show time to sunset and the last departure, with world and audio warnings.

**Check.** The backpack does not pause a live raid. Pausing the game does. Test an exit on cooldown, a vehicle already boarding and a call about to arrive as final service starts. Reuse or extend an existing pickup so there is only one ride per exit. All active exits serve the final run. Board before departure to escape. At departure an unboarded player loses the raid.

## 4. Make the same street play differently

**After 3.** Place daylight sleepers inside the market and nearby shops. Give them clear poses and sounds. Use the same wake rules for players and humans. At dusk, wake survivors and stagger their movement into the streets. Then test night nests at the building site, scrapyard and inland harbour warehouse.

**Check.** Compare a drawer, a safe and gunfire through the same doorway. Repeat with human gunfire. Clear a building and check that its dead stay dead. New groups must walk from nest entrances on their own schedule. Compare an immediate return to a cleared route with a return after another loot stop. No group should appear at the boarding point.

## 5. Give the Militia a home and a reason to hunt

**After 4.** Use the bank, checkpoint and police station as the first network. First test reports and missed check-ins. Then send squads from the station yard to the reported location. Replace generic alarm waves with faction searches and the separate nighttime nest system. Reserve space for arrivals under the measured population budget. Keep the practice arena independent.

**Check.** Compare an unseen patrol loss with a witnessed attack. Move away before investigators arrive. They should search the post or last report. Occupy the yard and verify no one appears behind you. Cross dusk during a pursuit. Hunters break off, defend themselves and regroup. Check the vault gets easier to approach while the station becomes harder. Keep vehicles as a later experiment.

## 6. Make survival matter across two raids

**After 2 and 3, before expanding the map.** Extend the versioned browser stash in src/core/stash.ts and the inventory handoff in src/game.ts. Preserve old valuables, money and records. Choose a loadout, commit it once at deployment and return carried items once on extraction. Give an empty stash a free kit. Add one trader and one optional night contract using the bank.

**Check.** Load an old save, extract a gun and supplies, reload, deploy just the gun and die. Verify the gun is gone and stored supplies remain. Test restarting, closing mid-raid, missing the deadline and repeated results. Verify recovery from zero without free-kit resale farming. Earn a contract payout exactly once.

**First full playtest after 4–6.** Run the same start twice. Leave early with modest loot, then stay for the bank withdrawal and race for the final boat. Both choices should feel worthwhile. Use observed travel, fighting and search times to set the clock. If one path always wins, adjust rewards and routes before adding districts.

## 7. Connect the hill and forest

**After the first full playtest.** Follow the approved docs/HILL.md geometry. Build the ring road and lower connections first, then the eleven terraces, summit and cable car bend. Integrate the relocated forest once its wider boundary fits. Recheck the town ramp and sealed stairs. Give gangs uphill fallback routes and keep the boss gate on the water tower.

**Check.** Walk and ride from town to the summit. Test a retreat down a second route, visibility from the top and the final rescue after a long descent. Confirm rival factions do not wipe each other out offscreen. Add a forest night hunt with an exclusive trophy as the first rare encounter. Verify a daytime player can still obtain ordinary gear.

## 8. Expand the city and vary the exits

**After 7.** Build the western city and mall in separate rounds. Test the tower helicopter and delivery truck behind the mall. As routes become available, select active exits from reachable ones. The full map target in docs/MAP.md is three or four of eight ordinary exits, excluding the nearest start exit, plus the boss-gated tower. Keep the current four exits for the early tests.

**Check.** For each start and exit selection, verify a reachable escape without defeating the boss. Reconcile the beach buggy and fishing boat with the final exit roster before retiring either. Test whether the mall retreat blocks the truck or the tower dominates the entire city.

## 9. Finish the outer districts and factions

**After 8.** Test the container yard first for close fights. Add the airport and its cargo plane, then the stadium and Kombi. Complete the road exits. Introduce the Legion at the mall in its own round. Extend reports, strongholds and fallback routes to each faction while preserving distinct tactics.

**Check.** Compare crossing the runway with fighting through containers. Test a stadium release at dusk, a defended mall and simultaneous final pickups. Recheck the full population, busiest skyline and long routes. Try vehicle reinforcements only after foot patrols work and roads support them.

## 10. Complete the optional campaign and replay loop

**Build on 6–9.** Use the first trader contract to test saving mission state early. As each district opens, connect optional leads and rewards. A possible route runs from the beach through the cordon, hill, city and forest to the airport. Add a clear ending and let raids continue afterward.

**Check.** Finish a mission, fail the next raid and resume without losing completed progress. Skip the story and test a full equipment recovery and a night hunt. Finish the campaign and start another ordinary raid. Check whether an experienced player still has reasons to choose both day and night.

## Checks for every round

**Performance.** The last recorded town run opened in 506–588 ms and reached 671 draw calls. Slow views took 10.6–11.2 ms. At 313 actors the step averaged 2–3 ms with a 4.2–6.7 ms 99th percentile. Those readings came from a busy PC. They need confirmation, not a new budget.

Run npm run bench and __morro.bench() before and after each district, enemy, effect or system. Record the cost in docs/ROADMAP.md. Target 1,000 ms to open, 2 ms average and 4 ms at the 99th percentile per simulation step with 340 actors, and 8 ms and 700 calls per frame at 1600 × 900 on high. Investigate hitches over 25 ms. If over budget, measure and fix the largest cost first. Otherwise leave it alone.

**Engineering.** Keep timers, spawning, pursuit and outcomes in the 120 Hz simulation. Use ctx.rng and tuning in src/data. Keep rendering, sound and UI as observers. Prepare paths and resources before deployment. Measure simultaneous dusk movement, nest releases and last calls, not just idle streets.

**Release.** Run npm run check, npm run test:browser and npm run build on the project Node version. Use deterministic tests beside each rule and the browser harness for real inputs, warnings and saves. Update docs/GAMEPLAY.md when behaviour changes. Record the owner’s playtest findings and any timing changes before the next round.
