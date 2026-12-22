# Engineer's Conquest: project hand-off

Hand-off 4 · Last updated: 2026-12-21 (Phase 2 approved; Phase 3 plan approved on 2026-12-21; step 3a, the economy core, published as v0.4.0; step 3b, production, repair, sell, walls and minimap, published as v0.5.0; step 3c, saving, published as v0.6.0; Phase 4 plan approved on 2026-12-21; step 4A1, the combat core, published as v0.7.0). Read this file first, then `docs/02-DEVELOPMENT-PLAN.md`.

## Where the project stands

| Item | State |
| --- | --- |
| Current phase | **Phase 4 (combat), step 4A1 published (v0.7.0)**: weapons and armor from `data/combat.json`, Civil and Mechanical Tier 1 infantry and vehicles, defenses that fire, buildings destroyed, victory and defeat, a scripted opponent that attacks in waves, and the Battle lab. **Phase 3 (base and economy)**, all three steps published (v0.6.0), still waits for the owner's full iPad test: a match on Map 1 with HQs, builders, placement by touch, construction, power, Scrap, refineries, harvesters and Quarry Pits (3a); production queues, rally points, repair, sell, walls drawn by dragging, builders moving on to the next site, and the minimap (3b); autosave, Continue and the reload check (3c). Phase 2 (camera and controls) passed and was approved on 2026-12-21 (v0.3.4). The iPad tests led to fixes in v0.3.1 (Scatter, big-group routes, respawned group members, hold-tap, top strip), v0.3.2 (formation moves, deeper strip), v0.3.3 (60-unit selection limit, `MAX_SELECTION` in `src/ui/controls.ts`) and v0.3.4 (messages hide fully instead of resting in the strip) |
| Next task | The owner runs the Phase 3 test and the 4A1 check (both below) and sends feedback; fix what they find. Then build step 4A2 (fog of war, veterancy, crushing, Pillbox garrison, the Ability button), as in the Phase 4 plan in `docs/02-DEVELOPMENT-PLAN.md` |
| Live app | https://acip-tip-qc-sc.github.io/engineers-conquest/ (v0.7.0) |
| Repository | https://github.com/ACIP-TIP-QC-SC/engineers-conquest (public, branch `main`) |
| Plan | `docs/02-DEVELOPMENT-PLAN.md`, including the faction design (Appendix A) |
| Waiting on the owner | The full Phase 3 test and the 4A1 check below, and feedback; confirm the dark strip under the Home indicator is gone (Menu > Stress panel shows view height 820) |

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

Built in Phases 0 to 3 and Phase 4 step 4A1, on `main` (v0.7.0):

| Part | What it does |
| --- | --- |
| `index.html`, `src/style.css`, `vite.config.ts` | Page shell with iPad Home Screen settings and the full-height fix; build, manifest and offline caching |
| `src/main.ts` | Starts the rules worker and draw loop; wires touch, buttons, groups, menus and the test run; `window.__ec` hook for browser tests. Starts a match (or a Battle lab fight: `MatchSetup` in `src/sim/world.ts`); victory and defeat screen; "Base under attack" message; `?mode=play` starts the Phase 2 tank battle; `?units=` and `?testMinutes=` link options. Build menu (Buildings, Defenses, Units), placement bar (walls drawn by dragging), selected-building panel (queue, Repair, Sell), minimap, Scrap and power bar; autosave, Continue and the reload check message |
| `src/sim/save.ts` | Saving: every whole-number array and counter of the world and base by name, plus the route cache, squads, moving groups and the random-number state (`World.saveState`, `World.fromSave`) |
| `src/sim/fixed.ts`, `angle.ts`, `angle-tables.ts` | Whole-number math: 1,024 sub-tiles per tile, square root, sine, cosine and atan2 from tables (4,096 steps a turn) |
| `src/sim/map.ts`, `flowfield.ts`, `spatial.ts` | Tile map with rock and building footprints (largest open area counts as reachable), flow-field pathfinding with a fixed cache that resets when buildings go up, map buckets for neighbour searches |
| `src/sim/base.ts`, `placement.ts`, `catalog.ts` | Match rules: buildings (planned, rising, done), builders, paying as it builds (Scrap in hundredths), power and the shortage slowdown, salvage fields, harvester loop, Quarry Pits, production queues and rally points, sell, repair, wall lines, builders moving on to the next site, buildings taking damage and being destroyed, defenses aiming and firing (`updateDefenses`), victory check, the scripted opponent (`updateOpponent`) and the Battle lab armies (`startLab`, `updateLabOpponent`); placement rules shared with the screen; faction, economy and Map 1 data joined into one list each |
| `src/sim/world.ts` | Rules: match mode (with `base.ts`) with combat (`updateCombatMatch`, `combatUnit`, `updateShellsMatch`, `hurtUnit`: weapons, armor, splash, fire back), and tank squads that drive, keep apart, aim, fire shells and respawn; in play mode team 0 follows player orders (move in formation groups that keep their shape along the route, attack, attack move, force move, force fire, guard, escort, scatter, stop, waypoints and patrol); every command logged with its tick; FNV-1a checksum |
| `src/sim/commands.ts` | Command and order numbers shared by the screen and the rules |
| `src/sim/sim.worker.ts`, `verify.worker.ts`, `protocol.ts` | Rules thread at 15 updates a second (start with a mode, commands, pause); repeat check in its own thread |
| `data/` | All rules values, whole numbers: `stress-test.json` (tanks, orders), `economy.json`, `combat.json` (damage table, splash, opponent waves, Battle lab), `factions/civil.json` and `mechanical.json` (Tier 1 buildings with defense weapons, the Tier 2 and 3 labs, builder, harvester and Tier 1 fighting units), `maps/map1.json` (Snowline City: city blocks, forests, 8 salvage fields, the same turned half a turn) |
| `src/render/scene.ts`, `camera-rig.ts` | Instanced tanks (hull, turret, barrel), infantry figures and mechs on legs in faction colours, defense guns, building health bars, shells, flashes, explosions, rocks, shadows, selection rings, health bars, order markers; camera with anchored scroll and pinch, three view sizes and map-edge stops |
| `src/ui/gestures/recognizer.ts` | Every touch rule in one pure state machine (tap, double-tap, box, hold, hold-tap, scroll, pinch threshold, mouse) |
| `src/ui/controls.ts` | What taps, boxes, holds, the command bar and groups mean, without the DOM; also placing (walls by dragging), selecting a building and its rally point |
| `src/ui/minimap.ts` | The minimap: ground painted once, buildings, units and the view outline drawn a few times a second; dark without a minimap tower or in a power shortage |
| `src/ui/` (others) | Sound tones, panel, 15-minute test run and report, offline registration |
| `scripts/lint-sim.mjs` | Blocks decimal math, `Math.random` and the clock in `src/sim/` (`npm run lint`, in CI) |
| `tests/unit/`, `e2e/` | 192 unit tests (rules, orders and replay, large-group routes, match economy, production, sell, repair, walls, saving, combat and counters, opponent, Battle lab, placement, gestures, camera, controls, test run); 32 browser tests in iPad WebKit and Chromium |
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

### Check of step 4A1 on the iPad (owner, about 15 minutes)

Open the app from the Home Screen while online so it updates (Menu > Stress panel shows the version, 0.7.0). A saved match from 0.6.0 can't be loaded (the save format changed): start a new one.

1. **Battle lab:** Main menu > Battle lab. Your army: Civil, 10 Hardhats. Enemy: Mechanical, 10 Rivetmen. Open ground, Attacks, Start battle. The enemy army walks over and both sides fire. Watch the shots, the small blasts and the health bars; the end screen says Victory or Defeat, with the units lost and destroyed. Play again sets up the same fight.
2. **Counters in the lab:** try a few: Exo Troopers against Compactors (Exo Troopers should win), Hardhats against Exo Troopers (Hardhats), Striders against Hardhats (Striders), one Compactor against two Striders (the Compactor). Try Snowline City and Holds once.
3. **A base match:** Main menu > New match: Civil Engineering. Build power, a Batching Plant and a Worker Camp. The Worker Camp now trains Hardhats and Demolition Crews; the Heavy Equipment Depot trains Compactors. The HQ still trains Surveyors.
4. **Defenses:** build a Pillbox and a Flak Nest near your base. When the enemy's first wave comes (about 4 minutes in, toward your nearest building), the Pillbox fires on its own. "Base under attack" shows and Last alert jumps there.
5. **Attacking:** select a group, then tap an enemy building: they walk up and fire at it. Attack move then tap the ground near the enemy base: they fight everything on the way. A Demolition Crew sent at a building plants a charge that goes off after 5 seconds.
6. **Win or lose:** destroy every enemy building except walls (Victory), or let your base fall (Defeat). The screen shows the time and the numbers. Main menu after a finished match has no Continue for it.
7. **Mechanical:** one short match as Mechanical (Rivetmen, Exo Troopers, Striders, Bulwarks; Rotary Cannon Turret).

**Pass:** units, defenses and buildings fight as described, the counters in step 2 come out that way, and a match can be won and lost. **Say:** anything that feels too strong or too weak, too fast or too slow (the opponent's waves too), hard to see or tap, and fps in a large fight.

### Full Phase 3 test on the iPad (owner, about 25 minutes)

Open the app from the Home Screen while online so it updates. Since 0.7.0 barracks train infantry (not builders), the factory no longer trains the Test tank, and the opponent attacks after 4 minutes; damage a building for step 6 with Force fire from any unit. A Civil match starts: the Site Office (HQ), one Surveyor, 5,000 Scrap.

1. **Placing and building:** Build > Generator Yard. Drag or tap to move the see-through building (red where it can't go; the bar says why), then Place. The Surveyor walks over and builds it. Build a Worker Camp and a Batching Plant: a Dump Hauler comes out and brings Scrap back about every 40 seconds.
2. **Minimap:** it says "Needs a Survey Tower". Build one: it lights up. Tap or drag on it to look there.
3. **Training and rally:** tap the Site Office (HQ) or the Worker Camp. Queue two units, take the second off again, then tap the ground to set the rally flag; the new Surveyor drives there. Build > Units does the same from the menu.
4. **Factory:** build a Heavy Equipment Depot; queue a Dump Hauler (it goes to work by itself).
5. **Walls:** Build > Defenses > Concrete Wall. Drag one finger along a line, tap Place; the builders put up the whole line.
6. **Repair and sell:** select a fighting unit, tap Force fire, tap your Generator Yard; after a few hits tap Stop. Tap the Generator Yard > Repair. Then Sell something (tap twice): half its price comes back.
7. **Power:** build Survey Towers until power runs short. Power turns red, buildings and units go at half speed, the minimap goes dark ("Low power"). Build a Generator Yard to fix it.
8. **Tier 3:** build the Materials Testing Lab (Tier 2), then the Structural Research Center (Tier 3). Quarry Pits add Scrap by themselves (at most 3).
9. **Saving:** note your Scrap, then close the app from the app switcher (swipe it away). Open it again: the main menu shows "Continue: Civil Engineering, m:ss played". Tap Continue: the base comes back and the message says "reload check passed". Main menu > Save now also saves at once.
10. **Mechanical:** Main menu > New match: Mechanical Engineering, and repeat steps 1 to 9 quickly (Fitters, Scrap Crawlers, Steel Plate Wall, Gyro Tower, Machine Shop, Proving Grounds). A new match replaces the saved one after a minute.

**Pass:** you reach Tier 3 without help, power shortages behave as described, and a save reloads to the same match (reload check passed). **Say:** anything that is hard to use, see or tap, and fps if you notice a drop.

## Known iPad and web app pitfalls

- **Status bar blur:** in a Home Screen app, iPadOS blurs the picture under the status bar. The battlefield starts below a black strip (`--top-strip`, 1.5 times the status bar: at least 36 points), so touch positions are measured from the canvas corner, not the page.
- **Buildings and routes:** a building blocks its tiles only once work starts (`B_RISING`). Every footprint change must call `TileMap.refresh()` and `World.resetRoutes()` (both in `Base.mapChanged`), or units route through buildings. Builders work from outside the footprint, or the rising walls push them away mid-job. Events from commands (such as a refused placement) are kept for the next update's snapshot (`commandEvents` in `world.ts`).
- **Saving:** a save holds every whole-number array and counter of `World` and `Base` by field name (`src/sim/save.ts`). New rules state must live in a typed array or a number field on them, or be added by hand to `saveState` and `loadState` (as the route cache, squads, moving groups and buildings are). The save tests in `tests/unit/save.test.ts` compare the whole state of a reloaded world with the original after hundreds of updates, so a forgotten field shows up there. Bump `SAVE_FORMAT` in `world.ts` (2 since 0.7.0) when the shape changes: older saves are then refused with a message instead of loading wrong. Saving is offered in match mode only; the app keeps one save (`ec-save` in localStorage).
- **Production and building snapshots:** each building in a snapshot has `BUILDING_STRIDE` (18) values, including its queue, the first unit's progress and its rally point (`BS_*` in `src/sim/base.ts`); add new values at the end and update the stride. A finished unit waits in its building while the match is full (`World.addUnit` returns -1). New units reach their rally point through `World.moveUnit`, which is not a player command and so is not logged. Builders freed by a finished or sold site look for the nearest unstaffed site within `nextSiteRadius` tiles (`Base.nextSite`); this is what makes a wall line go up by itself.
- **Big groups and routes:** a move makes a formation group (`MoveGroup` in `src/sim/world.ts`): one leader point follows the route (one shared route per stop) and each unit drives to its own place beside it. Never give each unit its own route: one route per unit overflows the 32-route cache at 2 builds per update and units stand still waiting. Stops and the leader keep a tank's width from rock (`roomy`), or the leader can be pushed back from a stop forever. Speed and waiting: `groupSpeed`, `groupLagDistance`, `groupWaitTicks`; blocked units sidestep right (`blockedTicks`, `dodgeTicks`, `dodgeAngle`), all in `data/stress-test.json`.

- **Combat:** a unit's target is -1, a unit index, or `count + buildingId` for a building (`World.unitCount` is the split). Shells carry their weapon, side, source and Force fire flag; building shots use source `-1 - id`. Damage is `damage × damagePercent[type][armor] / 100` (at least 1), then the Exo Trooper's `ballisticTaken`. An idle unit hit by an enemy it can hurt guards its spot and fires back (`hitBy`); without that, the side that waits wins every fight. Counter fights in `tests/unit/combat.test.ts` run with both sides attacking, in both directions; rerun them after any change to weapons in `data/`.
- **Match end:** `Base.winner` is checked every 15 updates; the snapshot carries it as `winner`. The screen shows the end once (`overShown` in `main.ts`), stops the rules and clears the save. The Battle lab is never saved.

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
ACIP-TIP-QC-SC/engineers-conquest. "Where the project stands" in the hand-off
says what is published, what is next and what is waiting on me. Fix what my
iPad results find first, then build the next step of the approved plan,
publish it to GitHub Pages and tell me how to test it on my iPad. Plan each
new phase and wait for my approval before you build it. Nothing we use may
cost money, and all content must be original.
```

## Reference app for the controls

The owner supplied five screenshots of the "How to play" guide in ChronoARM: RA2. Its step 1 is left out on purpose, so the guide's step 2 is our step 1, and its steps 2 to 11 become our steps 1 to 10. Nothing more is needed from the owner here.

## Keeping this file useful

At the end of each phase, update "Where the project stands", "Decisions so far" and "Open questions", and bump the hand-off number. Add the date, the published link and the iPad test results.
