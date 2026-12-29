# Roadmap

Combat and enemies are iterated first. Maps and the extraction loop get their own detailed plans after the owner signs off on combat.

| Step | State |
|---|---|
| M0 Foundation: repo, assets, hooks, CI, contracts | Done |
| M1 round 1: guns and movement against targets | Done, approved by the owner |
| M1 round 2: Possessed and Sprinter | Built, waiting for the owner's playtest |
| M1 round 3: Electrician, Bruiser, mixed groups | Next, after sign-off |
| M1 round 4: waves, pacing, performance with 25 enemies | |
| M2 World: 3D block editor, prefabs, baked light, first district | Outline only |
| M3 Extraction loop: loot, backpack, stash, extractions, contracts, saves | Outline only |
| M4+ Human factions, threat director, traders, folklore bosses | Outline only |

Each round ends with a deployed build and the owner's playtest. The next one starts only after sign-off.

## Where we left off

Round 2 is live at https://staudt.github.io/morro/ and waits for the owner's playtest. Every push to `main` runs the tests
and deploys. [GAMEPLAY.md](GAMEPLAY.md) describes how the enemies behave and how to call them.

Worth asking the owner:
- Is a group of five Possessed threatening enough? A test bot with perfect aim took almost no damage from it, but 45 to 109
  from five plus two Sprinters (of 250 with plates). Levers: `CROWD.attackers`, `CROWD.gap`, `CLAW` and the speeds.
- Is the sound ring too busy with several enemies in front? Levers: `stepCue` and `CROWD.stepGap`.
- Shots on the range don't bring the enemies placed around the house. Should they?

### Round 3: Electrician and Bruiser

- A new kind needs entries in `ENEMIES`, `ENEMY_CLIPS` and `DROPS`, a subclass of `Enemy` with `plan`, `beginAttack` and
  `attack`, a line in `CLASSES` in `src/sim/enemies.ts`, and its clips from `art/enemy_clips.py`. Then regenerate the
  hitbox poses (see ARCHITECTURE.md).
- The navigation grid fits one body size. The Bruiser needs a second grid.
- There is no climbing clip. Enemies scramble up ledges with their Run.

Asked for later: a dive.

Known gaps:
- Lamps don't cast shadows and shine through walls. Baked lighting in M2 fixes both. Only the moon casts shadows.
- Mantling fails on ledges that slope away, and on a crate behind a curb.
- The Electrician and the Bruiser have no reaction and death clips yet (`art/enemy_clips.py`).
- A player on a perch no enemy can climb is safe: they gather below it.
- The low-ammo warning levels are hardcoded in the HUD.
