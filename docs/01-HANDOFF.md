# Engineer's Conquest: project hand-off

Hand-off 3 · Last updated: 2026-12-21 (Phase 2, camera and controls, published as v0.3.0; the owner's first iPad test found five issues, fixed in v0.3.1; the re-test asked for formation moves and a deeper strip, in v0.3.2, plus a 60-unit selection limit in v0.3.3; waiting for a re-test). Read this file first, then `docs/02-DEVELOPMENT-PLAN.md`.

## Where the project stands

| Item | State |
| --- | --- |
| Current phase | **Phase 2 (camera and controls)**: v0.3.0 tested on the iPad on 2026-12-21. Steps 1 to 6, 12 and 13 passed; Scatter, queued moves with large groups, group membership after respawn and hold-tap needed fixes, fixed in v0.3.1. The v0.3.1 re-test passed Scatter, respawn groups and hold-tap; big-group queued moves still bunched into a line, so v0.3.2 moves groups in formation, and the top strip is 1.5 times deeper. At the owner's request v0.3.3 limits a selection to 60 units (`MAX_SELECTION` in `src/ui/controls.ts`; the nearest 60 to the middle are kept) |
| Next task | The owner re-tests step 8 (queued moves with a big group) the top strip and the 60-unit selection limit on v0.3.3. After approval: **plan Phase 3 (base and economy)** and wait for approval |
| Live app | https://acip-tip-qc-sc.github.io/engineers-conquest/ (v0.3.3) |
| Repository | https://github.com/ACIP-TIP-QC-SC/engineers-conquest (public, branch `main`) |
| Plan | `docs/02-DEVELOPMENT-PLAN.md`, including the faction design (Appendix A) |
| Waiting on the owner | The Phase 2 test results; confirm the dark strip under the Home indicator is gone (Menu > Stress panel shows view height 820) |

### Phase 1 results (iPad 10th gen, iPadOS 27.2.1, usual apps open, resolution 2, shadows on)

| Run | Average fps, every minute | Lowest second | Rules time, average / slowest | Triangles | Slowdown | Checksum (iPad = build computer) |
| --- | --- | --- | --- | --- | --- | --- |
| 300 tanks, 15 min | 60.0 | 60 | 0.7 ms / 6 ms | about 21,000 | none | 1962410547 |
| 500 tanks, 15 min | 60.0 | 60 | 1.0 ms / 5 ms | about 34,000 | none | 1340616550 |

- 60 fps is the screen's limit, so the true ceiling is higher. Graphics memory was about 61 MB; Safari does not report JavaScript memory, so memory passed on no crash.
- The iPad's checksums matched the build computer's exactly, so the whole-number rules give identical results across devices.
- Resolution 2 with shadows on passed; resolution 1.5 and shadows off were not needed.

## What we are building

**Engineer's Conquest** is an original real-time strategy game in the spirit of Red Alert 2, with three ideas from Red Alert 3 (separate factory queues, fog of war, unit abilities): gather Scrap, power a base, build an army and destroy the enemy base. It mixes a 3D world with 2D panels, minimap and icons.

There are four factions, each built on an engineering discipline: **Civil, Mechanical, Electrical and Chemical Engineering**. Version 1 is single-player against a computer opponent at four levels (Easy, Moderate, Hard, Expert) on three maps (city and snow, desert lake, island city with bridges).

It is a web app (PWA) that installs from Safari to the Home Screen of an iPad 10th gen and plays fully offline. It costs nothing to build, host or install. It is made for the owner, and anyone with the link can install it and play.

## Who does what

- **Owner:** main developer and decision-maker. Develops with Claude Code on Windows, plays each build on the iPad and approves each phase.
- **Claude:** design drafts, code, models, tests and builds.

## Decisions so far

"Confirmed" came from the owner. "Proposed" is Claude's recommendation; the owner can change it. The full list of answers is in the plan's "What is needed from you".

| Decision | Status | Reason |
| --- | --- | --- |
| Runs on iPad 10th gen only (A14, 4 GB, 60 Hz, 2360 × 1640), iPadOS 27.2.1, 30 GB or more free | Confirmed | The owner's device |
| Installs on the iPad and plays offline | Confirmed | Core goal |
| No payment, paid services or subscriptions at any point | Confirmed | Core goal |
| Web app (PWA), not native | Confirmed, done | Free, permanent install, no Mac needed |
| Repository public, hosted on GitHub Pages; plan and hand-off in `docs/` | Confirmed, done | Free for public repositories |
| Single-player only; anyone with the link can play | Confirmed | Owner's choice |
| Red Alert 2 rules as the base, plus separate factory queues, fog of war and unit abilities from Red Alert 3 | Confirmed | Owner's choice |
| Four factions (Civil, Mechanical, Electrical, Chemical) with the approved design, never mixed | Confirmed | Owner's design |
| Build stages: Civil and Mechanical first, then Electrical and Chemical; Tier 1, 2, then 3 and Capstones | Confirmed | Each stage is playable |
| Capstone superweapons in Version 1, built last | Confirmed | Owner's choice |
| Three maps, 128 × 128 tiles: city and snow, desert lake, island city with bridges | Confirmed | Owner's choice |
| Bridges cannot be destroyed in Version 1; Map 1 first, Maps 2 and 3 with water in Phase 4 | Proposed | Keeps the scope finishable |
| Four difficulty levels: Easy, Moderate, Hard, Expert | Confirmed | Owner's choice |
| No hidden bonuses at any difficulty | Proposed | Harder levels win by playing better |
| Matches last 15 to 25 minutes | Confirmed | Owner's choice |
| Largest battle: 500 tanks, rechecked in Phases 4 and 6; 300 is the fallback | Confirmed | 500 held 60 fps in Phase 1 |
| Art: detailed models in the style of the owner's reference pictures; our own designs only | Confirmed | Owner's choice |
| Models built in code by Claude (Three.js parts saved as glTF), since no Blender connection is available | Confirmed | Owner's note |
| Free-licensed music; short English voice lines listed in `data/voice-lines.json`, replaceable by the owner's recordings | Confirmed | Owner's choice. Give the complete list when asked |
| Placeholder voice audio from a free offline speech tool | Proposed | Until the owner records |
| Stress test with simple shapes; full detail in Phase 6 | Confirmed | Cheap way to find the limit |
| Phase 2 split: camera and controls first, then base and economy | Confirmed | An earlier build to play |
| Performance budget derated 20% | Confirmed | Heat and background apps |
| Whole-number (fixed-point) rules, angle tables, lint rule | Confirmed, built | Same result on every device; proven on the iPad |
| Two-finger pinch zooms the map | Confirmed | Alongside two-finger scrolling |
| Reference controls guide: its step 1 is left out | Confirmed | Owner's choice |
| ra2-engine is not used | Confirmed | It rebuilds another game and needs its files |
| No timeboxes | Confirmed | Owner's choice |

## Open questions

None. Every question in the plan was answered on 2026-12-21.

## Rules to follow

1. **Original content only.** Do not use Red Alert names, characters, story, maps, art, sounds or logos. Common genre ideas, such as harvesters and tech tiers, are fine. Do not copy code from other games or from projects that recreate their engines (ra2-engine was reviewed and rejected). The same goes for the reference app behind the touch controls: use the ideas, not its text, icons or layout. "Tesla" unit names are Red Alert's; ours are Arc Tower, Stormcoil Tank and Volt Rifleman.
2. **Nothing paid.** No paid tools, hosting, libraries, assets, fonts, sounds or subscriptions. Use free plans that need no card, and stay inside their limits. Assets must be our own or under a free licence that allows this use (for example CC0, or CC BY with credit).
3. **The repository is public.** Never commit secrets, and keep the owner's reference guide, the reference app's screenshots and the art reference pictures out of it.
4. **Hold the scope.** New ideas go to "Later versions" unless something of similar size comes out.
5. **One phase at a time.** Do not start a phase until the previous one passes its test and the owner approves it.
6. **The iPad is the judge.** Desktop or simulator speed does not count as a pass. Tests run with the owner's usual apps open in the background, not after a fresh restart.
7. **Keep 20% in reserve.** Every performance limit is set for an iPad 10th gen running 20% slower than new. See "Performance budget" in the plan.
8. **Numbers live in data files.** Unit, building and map values go in `data/`, never in code. Rules values are whole numbers.
9. **Keep the rules repeatable.** The same commands must give the same result on any device: fixed time step, seeded random numbers and whole-number (fixed-point) math. In `src/sim/`, never use `Math.random()`, `Date`, `performance.now()` or decimal math such as `Math.sin`. The golden checksum test changes only when the rules change on purpose.
10. **Vehicle quality bar, in the art phase.** Finished vehicles need accurate detail: separate hull, turret and barrel, hatches, fenders, road wheels that roll and tracks that move, legs that step for mechs, plus textures. Before Phase 6, simple shapes are expected.
11. **Work offline.** Bundle every file; the service worker precaches everything. No online libraries, fonts, analytics or services while playing.

## What is in the repository now

Built in Phases 0 to 2, on `main` (v0.3.3):

| Part | What it does |
| --- | --- |
| `index.html`, `src/style.css`, `vite.config.ts` | Page shell with iPad Home Screen settings and the full-height fix; build, manifest and offline caching |
| `src/main.ts` | Starts the rules worker and draw loop; wires touch, buttons, groups, menus and the test run; `window.__ec` hook for browser tests. `?units=` and `?testMinutes=` link options |
| `src/sim/fixed.ts`, `angle.ts`, `angle-tables.ts` | Whole-number math: 1,024 sub-tiles per tile, square root, sine, cosine and atan2 from tables (4,096 steps a turn) |
| `src/sim/map.ts`, `flowfield.ts`, `spatial.ts` | Tile map with rock, flow-field pathfinding with a fixed cache, map buckets for neighbour searches |
| `src/sim/world.ts` | Rules: tank squads that drive, keep apart, aim, fire shells and respawn; in play mode team 0 follows player orders (move in formation groups that keep their shape along the route, attack, attack move, force move, force fire, guard, escort, scatter, stop, waypoints and patrol); every command logged with its tick; FNV-1a checksum |
| `src/sim/commands.ts` | Command and order numbers shared by the screen and the rules |
| `src/sim/sim.worker.ts`, `verify.worker.ts`, `protocol.ts` | Rules thread at 15 updates a second (start with a mode, commands, pause); repeat check in its own thread |
| `data/stress-test.json` | All rules values, including the `orders` block, whole numbers |
| `src/render/scene.ts`, `camera-rig.ts` | Instanced tanks (hull, turret, barrel), shells, flashes, explosions, rocks, shadows, selection rings, health bars, order markers; camera with anchored scroll and pinch, three view sizes and map-edge stops |
| `src/ui/gestures/recognizer.ts` | Every touch rule in one pure state machine (tap, double-tap, box, hold, hold-tap, scroll, pinch threshold, mouse) |
| `src/ui/controls.ts` | What taps, boxes, holds, the command bar and groups mean, without the DOM |
| `src/ui/` (others) | Sound tones, panel, 15-minute test run and report, offline registration |
| `scripts/lint-sim.mjs` | Blocks decimal math, `Math.random` and the clock in `src/sim/` (`npm run lint`, in CI) |
| `tests/unit/`, `e2e/` | 122 unit tests (rules, orders and replay, large-group routes, gestures, camera, controls, test run); 20 browser tests in iPad WebKit and Chromium |
| `.github/workflows/ci.yml` | Lint, build, tests and publish to GitHub Pages on `main`; browser install limited to 10 minutes |
| `docs/` | This hand-off and the development plan |

### Commands

```sh
npm install
npm run dev          # local server with hot reload
npm test             # rules tests (Vitest)
npm run lint         # whole-number rules check for src/sim/
npm run build        # type check and production build into dist/
npm run test:e2e     # browser tests against the build
```

In the Claude Code cloud sandbox, Playwright browser downloads are blocked. Run browser tests with `CHROMIUM_PATH` set to the installed Chromium and `--project=chromium`; WebKit runs in CI.

## Next task in detail

### Phase 2 test on the iPad (owner, about 10 minutes)

Open the app from the Home Screen while online so it updates to the latest version (Menu > Stress panel shows the version). Then:

1. Tap one orange tank: a green ring and health bar appear. Tap the ground: it drives there and a marker flashes.
2. Drag one finger to box a group; tap the ground: they spread out around the spot.
3. Hold one finger still until the ring fills, then lift it: the selection clears.
4. Scroll with two fingers in every direction, then with three. The map follows your fingers and never zooms.
5. Pinch in and out; then scroll again. Zoom starts only after a clear pinch. Tap View to cycle close, normal and wide.
6. Start a box, then put a second finger down: the box disappears and the map moves. Lift: nothing is ordered.
7. Select tanks, tap an enemy (blue): they attack. Try Attack move, Force move, Force fire, Move & guard (spot, and on a friendly tank to escort), Guard, Stop and Scatter.
8. Queue moves: tap three spots, then the first one again: they patrol. Hold to cancel a waiting command.
9. Double-tap a tank, then Same type and All on screen (tap twice for the whole map), Next unit, Home and Last alert.
10. Groups: select tanks, hold 1 until the ring fills, deselect, tap 1 (it turns green), tap twice to jump.
11. Hold one finger anywhere and tap a selected tank with a second finger: only that tank leaves the selection.
12. Menu: the battle pauses; try 30 fps battery saver and Resume. Turn the iPad upright: the "turn your iPad" screen shows.
13. Optional: with 500 tanks (Menu), turn on Stress panel and play for a minute: it should stay at 60 fps.

**Pass:** no accidental orders, pinch and scroll never fight, every gesture rule has an automatic test (done: `tests/unit/gestures.test.ts`), and 60 fps with 500 tanks.

### After approval: Phase 3 (base and economy)

As in the plan's phase table: Scrap, salvage fields, harvesters, refineries, power, builders, construction, build radius, three tiers and saving, with Civil and Mechanical buildings first; also Map 1 (city in the centre, snow at the borders), the minimap and the separate factory queues. Claude plans it first and waits for approval.

## Known iPad and web app pitfalls

- **Status bar blur:** in a Home Screen app, iPadOS blurs the picture under the status bar. The battlefield starts below a black strip (`--top-strip`, 1.5 times the status bar: at least 36 points), so touch positions are measured from the canvas corner, not the page.
- **Big groups and routes:** a move makes a formation group (`MoveGroup` in `src/sim/world.ts`): one leader point follows the route (one shared route per stop) and each unit drives to its own place beside it. Never give each unit its own route: one route per unit overflows the 32-route cache at 2 builds per update and units stand still waiting. Stops and the leader keep a tank's width from rock (`roomy`), or the leader can be pushed back from a stop forever. Speed and waiting: `groupSpeed`, `groupLagDistance`, `groupWaitTicks`; blocked units sidestep right (`blockedTicks`, `dodgeTicks`, `dodgeAngle`), all in `data/stress-test.json`.

- **Fast shared memory:** `SharedArrayBuffer` needs server headers that GitHub Pages can't set. Pass transferable `ArrayBuffer`s between threads instead.
- **Site address:** the game sits in the `/engineers-conquest/` subfolder. Keep Vite's relative `base` and the service worker scope relative, or set both to that subfolder.
- **Free limits:** GitHub Pages and Actions are free for public repositories. Keep the built site well under 1 GB and avoid needless deploys.
- **Screen resolution:** the iPad 10 screen is 2360 × 1640. Cap the 3D resolution scale (1.5 to 2) and keep menus at full sharpness.
- **Home indicator strip:** iPadOS 26 and later open a Home Screen app about one status bar short of the screen (the iPad reported a 1180 × 788 view, not 820), leaving a dark strip at the bottom. v0.2.1 makes the page at least screen-tall in Home Screen mode (`src/style.css`) so iPadOS gives it the full height; the panel shows the view size to confirm. Keep buttons inside the safe-area insets.
- **Timer precision:** Safari reports times to about 1 ms inside workers, so rules times read in whole milliseconds.
- **Auto-update:** the app updates itself when a new version is published. Never publish to `main` while the owner is running a timed test.
- **Sound:** Safari blocks audio until the first tap. Start it from the "Play" button.
- **Gestures:** handle all touches with Pointer Events in one place (`src/ui/gestures`). Decide tap, drag, hold, scroll or pinch there, and send only finished commands to the rules. Test each rule in the plan automatically.
- **Pinch:** block Safari's own page zoom over the game (`touch-action: none` and a fixed viewport), or it will fight the map zoom.
- **Hold gesture:** Safari has its own long-press behavior. Block it over the game, or it will compete with hold-to-cancel.
- **No vibration:** the iPad 10th gen can't vibrate. Confirm holds with a filling ring and a sound.
- **Button size:** at least 44 × 44 points, clear of the screen edges where iPadOS uses swipes.
- **Touch:** turn off page scrolling, zooming, text selection and the long-press menu over the game.
- **Rotation:** do not rely on the manifest to lock landscape. Show a "turn your iPad" screen in portrait.
- **Leaving the app:** autosave when the app is hidden, pause the match and restore the 3D view if iPadOS drops it.
- **Saved games:** the Home Screen app does not share storage with Safari. Deleting the app deletes the saves, so include export to the Files app.
- **Updates:** show "New version ready" and update only between matches.
- **Decimal math in the rules:** JavaScript numbers are decimals by default. In `src/sim/`, keep values whole with `| 0` or `Math.trunc`, and multiply with `Math.imul` where 32-bit overflow matters.

## Repository layout as it grows

```text
CLAUDE.md                short working rules and test commands
README.md                install and development guide
CHANGELOG.md             what changed in each build
SPEC.md                  agreed game rules (written at the start of Phase 3)
data/                    factions, units, buildings, damage table, maps, AI plans
src/sim/                 game rules, whole-number math only, no drawing code
src/render/              3D world and effects
src/ui/                  panels, minimap, side buttons, command bar
src/ui/gestures/         turns touches and mouse input into commands
src/save/                saving, loading, export
docs/                    development plan and this hand-off
tests/unit/              rule tests and replay checks
e2e/                     browser tests
```

Keep `01-HANDOFF.md` and `02-DEVELOPMENT-PLAN.md` with the owner. They can go in the repository's `docs/` folder too, since they hold no secrets.

## Files in this hand-off

| File | Use |
| --- | --- |
| `docs/01-HANDOFF.md` | Current state, decisions, rules and next task; start here |
| `docs/02-DEVELOPMENT-PLAN.md` | Scope, game design, maps, difficulty, art and sound, controls, technical design, phases, risks, answers to every question, and the faction design (Appendix A) |

Kept elsewhere, out of the public repository: the owner's reference guide, the five reference screenshots of the controls guide, and the ten art reference pictures. Inspiration only.

## Starting prompt for a new Claude Code session

```text
Read docs/01-HANDOFF.md and docs/02-DEVELOPMENT-PLAN.md in the repository
ACIP-TIP-QC-SC/engineers-conquest. Phase 2 (camera and controls) is
published as v0.3.0. Once I report my iPad results and approve Phase 2, plan
Phase 3 (base and economy), wait for my approval, build it, publish it to
GitHub Pages and tell me how to test it on my iPad. Nothing we use may cost
money, and all content must be original.
```

## Reference app for the controls

The owner supplied five screenshots of the "How to play" guide in ChronoARM: RA2. Its step 1 is left out on purpose, so the guide's step 2 is our step 1, and its steps 2 to 11 become our steps 1 to 10. Nothing more is needed from the owner here.

## Keeping this file useful

At the end of each phase, update "Where the project stands", "Decisions so far" and "Open questions", and bump the hand-off number. Add the date, the published link and the iPad test results.
