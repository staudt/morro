# Roadmap

Combat and enemies are iterated first. Maps and the extraction loop get their own detailed plans after the owner signs off on combat.

| Step | State |
|---|---|
| M0 Foundation: repo, assets, hooks, CI, contracts | Done |
| M1 round 1: guns and movement against targets | Done, approved by the owner |
| M1 round 2: Possessed and Sprinter | Next, see below |
| M1 round 3: Electrician, Bruiser, mixed groups | |
| M1 round 4: waves, pacing, performance with 25 enemies | |
| M2 World: 3D block editor, prefabs, baked light, first district | Outline only |
| M3 Extraction loop: loot, backpack, stash, extractions, contracts, saves | Outline only |
| M4+ Human factions, threat director, traders, folklore bosses | Outline only |

Each round ends with a deployed build and the owner's playtest. The next one starts only after sign-off.

## Where we left off

Round 1 is approved and live at https://staudt.github.io/morro/. Every push to `main` runs the tests and deploys. Round 2
is next.

### Round 2: Possessed and Sprinter

Goal: the first enemies that fight back in Laje, fun and readable to kill. Port death-grid's rules and values from
`C:\git\raycaster\src\game` (`zombie.ts`, `noise.ts`, `pathing.ts`); one of its units is about 2.7 m.

- **Navigation:** a multi-level grid built from the compiled map, with links for stairs, drops and ledges. Tests: a path
  between overlapping floors, none through walls.
- **Behaviour:** sight cone, hearing (`ctx.noise` already reports shots, steps and impacts), searching, attacks,
  infighting. The Possessed swarms, the Sprinter leaps. An attack limiter keeps a crowd from hitting all at once.
- **Reactions:** flinches, leg shots trip, kicks and shotgun blasts knock down, get-up, several deaths. `Damage` already
  carries force, knockdown and direction. Machete guarding should now reduce damage.
- **Clips:** the Possessed has its set. The Sprinter needs the same one through `art/enemy_clips.py`. The Possessed's walk
  is 0.55 to 0.85 m/s, so use Run at combat speed or its feet will slide.
- **Drops and spawning:** enemies drop ammo, plates and medkits, replacing `ARENA_SUPPLY`. Add a simple way to spawn them in
  the arena and in `window.__morro`.
- **Feedback:** enemy sounds pass `cue` so they show on the grey ring. Attacks need a clear wind-up.

Work was planned as one agent for navigation, one for enemy AI (kept through round 3), one for the Sprinter's clips, with
the session itself doing integration and tuning. Before handing over: play it in the browser, check frame time, deploy,
then stop for the owner's playtest.

Asked for later: a dive.

Known gaps:
- Lamps don't cast shadows and shine through walls. Baked lighting in M2 fixes both. Only the moon casts shadows.
- Mantling fails on ledges that slope away, and on a crate behind a curb.
- Guarding with the machete shows but doesn't reduce damage yet. That comes with the first melee enemies.
- Only the Possessed has reaction and death clips. The other three enemies need them (`art/enemy_clips.py`).
- `art/possessed/possessed.blend` is older than its build script. The `.glb` is right.
- The low-ammo warning levels are hardcoded in the HUD.
