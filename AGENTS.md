# Morro

Quake-style low-poly 3D shooter with modern Call of Duty movement, growing into a PvE extraction shooter in a favela.
TypeScript, Three.js, Vite. Deployed to GitHub Pages from `main`. It derives from death-grid (`C:\git\raycaster`), and
its models come from `C:\git\hero\assets`. Treat both as read-only references.

Read "Where we left off" in [docs/ROADMAP.md](docs/ROADMAP.md) first. [docs/GAMEPLAY.md](docs/GAMEPLAY.md) records how combat
behaves now and the owner's tuning decisions: update it when behaviour changes. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
covers module boundaries.

## Commands

- `npm run dev`: http://localhost:5180. `npm run check`: types and fast tests, also the pre-commit hook (budget 10 s).
- `npm run test:browser`: Playwright smoke test, run in CI and on demand. `npm run build`: production bundle.
- `npm run bench`: what opening the map and a sim step cost, against `src/data/budgets.ts`. `__morro.bench()` does the same for frames.
- `window.__morro` exists in dev and with `?test=1`: step the sim, set input, teleport, read state.

Use Node 22.12 or newer, as CI does. On an older 22.x npm skips the bundler's native module; until Node is updated run
`npm i --no-save --force @rolldown/binding-win32-x64-msvc@<rolldown version>` after each install.

## Rules

- **Units are metres, Y up.** Yaw 0 looks along -Z and grows to the left. A body's position is its feet.
- **The sim is separate.** `src/sim` and `src/world` never touch the DOM, audio or rendering, and run in Node. They read an
  `InputFrame` and emit `GameEvent`s. Rendering, audio and UI react to events and read state, and never change it.
- The sim runs at a fixed 120 Hz. All sim randomness comes from `ctx.rng`. Don't allocate per step in hot paths.
- **Tuning is data** in `src/data`, with a comment saying what a number does. No magic numbers in logic.
- Strict TypeScript, two spaces, single quotes, semicolons, camelCase files. Comments explain why. No new dependencies
  without asking.
- Tests sit beside the code and cover rules that break silently. Skip tests that restate the code. The whole suite stays
  under 5 seconds.
- Textures: drop a PNG in `public/textures`, add its name to `src/data/textures.ts`. Power-of-two sizes, tileable. The owner
  makes new ones with ChatGPT; never overwrite them.
- Models are built by the Python scripts in `art/`. Change the script, rebuild, and never hand-edit a `.glb`.

## Performance

The map will grow to about four times its size, with 250 to 400 enemies. Optimizing is a small part of every step, never a big pass.

- After adding a district, enemy, NPC, effect or system, run the benchmark before and after, and write the cost into its notes in the roadmap.
- Within budget: optimize nothing. Over budget: fix the largest cost before adding more.
- A new effect with a cost that can be measured gets a row in `src/data/graphics.ts` when it is made. Nothing that tells the player something is optional.
- No optimization without numbers before and after. What doesn't show in them is taken out again, and nothing may make maps, enemies or looks harder to change.
- Nothing slow in the middle of a raid: no work over the whole map, and nothing made on first use that takes more than a few milliseconds.
- "Left alone for now" in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) says which ideas wait, and for what.

## Agents

One session coordinates: it owns `src/core`, `src/sim/types.ts`, `src/sim/sim.ts`, `src/main.ts`, integration and commits. Other agents
edit only the files named in their brief, don't commit, and ask for a contract change in their report instead of making it.
