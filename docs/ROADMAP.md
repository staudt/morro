# Roadmap

Combat and enemies are iterated first. Maps and the extraction loop get their own detailed plans after the owner signs off on combat.

| Step | State |
|---|---|
| M0 Foundation: repo, assets, hooks, CI, contracts | Done |
| M1 round 1: guns and movement against targets | Built, waiting for the owner's playtest |
| M1 round 2: Possessed and Sprinter | Next |
| M1 round 3: Electrician, Bruiser, mixed groups | |
| M1 round 4: waves, pacing, performance with 25 enemies | |
| M2 World: 3D block editor, prefabs, baked light, first district | Outline only |
| M3 Extraction loop: loot, backpack, stash, extractions, contracts, saves | Outline only |
| M4+ Human factions, threat director, traders, folklore bosses | Outline only |

Each round ends with a deployed build and the owner's playtest. The next one starts only after sign-off.

## Where we left off

Round 1 is deployed at https://staudt.github.io/morro/. First feedback: feels great, wanted more kick, a stronger shotgun and
toggled sprint. Those are in and wait for another playtest. Don't start round 2 before the owner signs off.

Asked for later: a dive.

Known gaps:
- Lamps don't cast shadows and shine through walls. Baked lighting in M2 fixes both. Only the moon casts shadows.
- Mantling fails on ledges that slope away, and on a crate behind a curb.
- Guarding with the machete shows but doesn't reduce damage yet. That comes with the first melee enemies.
- Only the Possessed has reaction and death clips. The other three enemies need them (`art/enemy_clips.py`).
- `art/possessed/possessed.blend` is older than its build script. The `.glb` is right.
- The low-ammo warning levels are hardcoded in the HUD.
