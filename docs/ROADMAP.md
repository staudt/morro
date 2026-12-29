# Roadmap

Combat and enemies are iterated first. Maps and the extraction loop get their own detailed plans after the owner signs off on combat.

| Step | State |
|---|---|
| M0 Foundation: repo, assets, hooks, CI, contracts | Done |
| M1 round 1: guns and movement against targets | Done, approved by the owner |
| M1 round 2: Possessed and Sprinter | Played by the owner, notes fixed |
| M1 round 3: Electrician, Bruiser, mixed groups | Built, waiting for the owner's playtest |
| M1 round 4: waves, pacing, performance with 25 enemies | Built, waiting for the owner's playtest |
| M2 World: 3D block editor, prefabs, baked light, first district | Outline only |
| M3 Extraction loop: loot, backpack, stash, extractions, contracts, saves | Outline only |
| M4+ Human factions, threat director, traders, folklore bosses | Outline only |

Each round ends with a deployed build and the owner's playtest. The next one starts only after sign-off.

## Where we left off

The owner's five notes on round 2 are fixed, and rounds 3 and 4 are built. All of it is committed locally and **not pushed**:
https://staudt.github.io/morro/ still shows round 2. Every push to `main` runs the tests and deploys. Press G for waves.
[GAMEPLAY.md](GAMEPLAY.md) describes how everything behaves.

Worth asking the owner:
- Is the minigun fair? It did most of the damage to the test bot, which never takes cover. Levers: `ROTARY.damage`,
  `shots`, `track` and `rest`.
- Do the waves ramp up well, and is wave 1 too quiet? Levers: `WAVE_LIST`, `WAVES.every` and `squad`.
- The Electrician goes off when killed mid-throw. Fun or confusing? `VOLT.volatileFrom` above 1 turns it off.
- After a shot from the .38 the gun lowers for sprinting before the next shot is ready. Holding it up a little longer would
  look calmer but delay the sprint.
- Is the sound ring too busy with several enemies in front? Levers: `stepCue` and `CROWD.stepGap`.
- Shots on the range don't bring the enemies placed around the house. Should they?

There is no climbing clip. Enemies scramble up ledges with their Run.

Asked for later: a dive.

Known gaps:
- Only the nearest lamps cast shadows, the others shine through walls. Baked lighting in M2 fixes that.
- Mantling fails on ledges that slope away, and on a crate behind a curb.
- A player on a perch no enemy can climb is safe from the Possessed and Sprinters: they gather below it.
- A Bruiser left alone at the end of a wave can't reach a player deep inside the house's upper floor, so the wave waits for
  them to come to a window.
- The low-ammo warning levels are hardcoded in the HUD.
