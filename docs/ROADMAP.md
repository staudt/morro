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
| M2 World: 3D block editor, baked light, doors and ladders | Not started |
| M3 Extraction loop: loot, backpack, stash, extractions, saves | First version built, waiting for the owner's playtest |
| M3 Extraction loop: contracts, loadouts, something to spend the stash on | Not started |
| M4+ Human factions, threat director, traders, folklore bosses | Outline only |

Each round ends with a deployed build and the owner's playtest. The next one starts only after sign-off.

## Where we left off

The owner approved M1 and asked to go on with the roadmap. Built since and deployed: their playtest
notes (faster movement, higher climbs, wider spread, a stronger Sprinter, noise), then the first district and a raid loop on
it, at https://staudt.github.io/morro/. Every push to `main` runs the tests and deploys.
[GAMEPLAY.md](GAMEPLAY.md) describes how everything behaves.

Built after that, on the owner's request: more blood, dirt and old stains on walls and floors, a darker picture, glowing
bullet streaks, and enemies who stand in the way. It costs no more frame time than before (12 enemies at 1080p: 6.4 ms before,
6.5 ms after), because the bodies got a cheaper material. Waiting for the owner's playtest.

Choices made without the owner, all easy to change:
- Weapons and ammo are free every raid, and death costs only the backpack. Losing gear needs a loadout screen first.
- The backpack swaps out the cheapest find by itself. An inventory screen is the alternative.
- Both exits are always open, so the Kombi beside one of the starts is a safe way out with little to show for it.
- Calm enemies see 24 m instead of 32, so that sound decides more than sight. Lever: `SENSES.calmRange`.
- The stash is only a number so far. Traders or contracts would give it a purpose.

Worth asking the owner:
- Is it too dark, and do the bodies block too much or too little? Levers: `ambient` in the maps, `yields` and `bars` in
  `enemies.ts`.
- Is the district the right size, and are 38 enemies too many? The spawns are at the end of `sereno.ts`.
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
- A district frame takes about 1000 draw calls and 8 ms at 1080p on the owner's PC. Slower machines are untested.
- The low-ammo warning levels are hardcoded in the HUD.
