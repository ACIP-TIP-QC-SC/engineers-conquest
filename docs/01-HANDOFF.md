# Engineer's Conquest: project hand-off

Hand-off 10 (in progress) · Last updated: 2026-12-26, at v0.36.1. Read this file first. Then `SPEC.md` (the rules as built), `docs/02-DEVELOPMENT-PLAN.md` (the full plan and design), `docs/03-HISTORY.md` (how it got here) and `docs/04-WORKING-NOTES.md` (lessons).

## Where the project stands

| Item | State |
| --- | --- |
| Done | Phase 0 (setup), Phase 1 (stress test: 500 tanks at 60 fps), Phase 2 (camera and controls), Phase 3 (base and economy), Phase 4 step 4A1 (combat for Civil and Mechanical, Tier 1) and the fixes after it (v0.8.0 to v0.8.6). The owner's checks passed up to v0.8.5 |
| Then | Step 4A2, battle systems (v0.9.0, with the owner's changes in v0.9.1 and v0.9.2): checked, all passed. Step 4A3a, terrain and the new Map 1 (v0.10.0): checked, passed; match length left as it is. v0.10.1: any number of buildings is drawn. Step 4A3b, bridges, Desert Lake and Island City (v0.11.0): published, not checked by the owner yet |
| Now | v0.38.0, new pictures by the owner in place of those of v0.37.0, all still. v0.37.0 brought the owner's pictures: a main menu with all four engineers or the faction of the saved match, and eight loading screens of three seconds or more. Before it v0.36.1, a fix for the app opening on a battlefield that stood still after a match as Electrical or Chemical with nothing saved. Before it v0.36.0, plainer menus and panels, asked for by the owner: flat paint instead of steel, bolts and hazard tape; a main menu with a picture of the faction you play; skirmish setup and Battle lab that fill the screen; help by topic (see "The look" in the working notes). Before it v0.35.0, faster big battles, asked for by the owner ahead of Phase 7: lighter models for shadows and crowds, faster rules with the same results, and a picture that loses a little sharpness before models get simpler. Its speed on the iPad is not measured yet (test 35-1). Before it v0.34.0, maps for five, six and eight players: Crater Basin, River Delta and Grand Junction, with 1,000 units a match shared out equally. Before it v0.33.0, the skirmish setup screen: a row for each player (side, color, start, team), maps in a list, and match options (short game, crates, Superweapons, build off allies, destroyable bridges, instant capture, game speed, credits). Before it v0.32.0, Engineers and tech buildings: every faction has an unarmed Engineer who repairs buildings and occupies the oil derricks, hospitals and outposts that stand on every map. Before it v0.31.1, a fix for matches in which every unit stood still, and v0.31.0, changes from the owner's tests: volume sliders, health bars over all enemies, 1,300 more trees on Timber Valley, and a Bastion Cannon that reaches farther but not close to it. Before it v0.30.0, a new look and sound after Phase 6: rebuilt infantry, mechs and vehicles, richer buildings and ground, moving pictures for effects, a new interface and new sound effects. The owner approved it from previews. Its speed on the iPad with 1,000 units: 54 fps hands off, 32 moving around up close (target 60). Before it v0.29.0, the sixth and last part of Phase 6: pictures on cards, icons, steel panels. Phase 6 is complete. Before it v0.28.0, the fifth part: sound effects, music, voices and captions. Before it v0.27.0, the fourth part: fire, smoke, dust and weapon effects. Before it v0.26.0, the third part: detailed buildings. Before it v0.25.0, the second part: textured ground, water, city and scenery. Before it v0.24.0, the first part: detailed models for all units. Before it v0.23.0, the second part of Phase 5: the computer's special units, flank attacks, raids, garrisons and getting out of danger; Phase 5 is complete. Before it v0.22.0, the first part: the computer opponent with four levels, which starts with only an HQ and plays by the same rules. Before it v0.21.0, the second part of Tier 3: the four Capstones, which completes Phase 4. Before it v0.20.0, the first part of Tier 3: one elite unit for each faction, and Catalyst Vats that heal. Before it v0.19.0, the third part of Tier 2: aircraft for all four factions, the Helipad, and artillery over rock. Before it v0.18.0, the second part: Concrete Pumper, Thick Wall, wrecks, Recovery Rig and Machine Shop research. Before it v0.17.0, the first part: artillery, heavy defenses, EMP Van, Capacitor Bank, Corroder and Catalyzed Bruiser. Before it v0.16.0, Timber Valley and the all-out push from minute 25: the four-player step is done. Before it v0.15.0 (four-player matches on Canyon Crossing), v0.14.0 (the 1,000-unit speed test), v0.13.0 (Chemical) and v0.12.0 (Electrical). The owner has not tested these yet |
| Next task | Phase 7, balance and tuning, together with the owner: it starts only once they approve it. The tests of whole matches wait for it (`docs/05-THINGS-TO-TEST.md`) |
| Approval | The owner approved Phases 4, 5 and 6 in advance (2026-12-23): plan, build and publish without asking. Stop before Phase 7, which is done together. Nothing that costs money |
| Live app | https://acip-tip-qc-sc.github.io/engineers-conquest/ (`docs/06-PUBLISHED.md` lists every version that went live) |
| Working branch | `claude/project-thread-clgihp` |
| Repository | https://github.com/ACIP-TIP-QC-SC/engineers-conquest (public, branch `main`) |
| Plan | `docs/02-DEVELOPMENT-PLAN.md`, including the faction design (Appendix A) |
| Waiting on the owner | Their yes to start Phase 7 |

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

There are four factions, each built on an engineering discipline: **Civil, Mechanical, Electrical and Chemical Engineering**. Version 1 is single-player against a computer opponent at four levels (Easy, Moderate, Hard, Expert) on three maps, plus two maps for four-player matches against three computers.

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
| Five maps with real terrain, 180 to 240 tiles on the long side: Maps 1 to 3 for two players, 4 and 5 for four | Confirmed | Owner's choice, 2026-12-22. Replaces three flat maps of 128 × 128 |
| Order: 4A3 terrain and maps, 4B, four-player matches, 4C, 4D | Confirmed | Owner's choice, 2026-12-22 |
| High ground gives +1 tile of range; plateaus hide nothing | Confirmed | Owner's choice, 2026-12-22 |
| Rock (mountains, city blocks) stops shots | Confirmed | Owner's choice, 2026-12-22. Built in 4A3a |
| Four-player matches: 2 against 2 or free-for-all, 250 units a player, still single-player only | Confirmed | Owner's choice, 2026-12-22 |
| Bridges cannot be destroyed in Version 1; Map 1 first, then Maps 2 and 3 with water | Built | Keeps the scope finishable |
| Four difficulty levels: Easy, Moderate, Hard, Expert | Confirmed | Owner's choice |
| No hidden bonuses at any difficulty | Proposed | Harder levels win by playing better |
| Matches last 12 to 20 minutes with two players, 15 to 30 with four | Confirmed | Owner's choice, 2026-12-22 (was 15 to 25). Targets: no clock ends a match |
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
| Field Maintenance repairs all the way to 100%, not only to 50% | Confirmed | Owner's choice, 2026-12-22. The Repair Gantry is the faster way, for Scrap |
| Field Maintenance: 1.5% a second after 10 seconds without firing or taking damage | Confirmed | Owner's choice, 2026-12-22 |
| Garrisons: Civil strongest, 12 in the Pillbox; none for Mechanical | Confirmed | Owner's choice, 2026-12-22. Other factions 5 to 12 where they have one |
| Overdrive drains 20% of HP over its 8 seconds, for +30% speed and fire rate | Confirmed | Owner's choice, 2026-12-22 |
| Repair buildings at half speed, Mechanical faster | Confirmed | Owner's choice, 2026-12-22. 2.5% and 3.75% a second |
| Pause, Continue, Cancel for construction and repair | Confirmed | Owner's choice, 2026-12-22. A second tap right after Repair doesn't pause it |
| A patrol waits while its units fight | Confirmed | Owner's choice, 2026-12-22 |
| Decon shower on Chemical's repair building | Confirmed | Owner's choice, 2026-12-22 |
| No garrison for Electrical or Chemical | Confirmed | Owner's choice, 2026-12-22 |
| Build, push and publish go on automatically | Confirmed | Owner's instruction, 2026-12-22: no yes needed for each publish. What there is to test goes in a running list (see "How releases work now") |

## Open questions

1. **Four-player matches:** decided 2026-12-23. A 2 against 2 goes on when the owner is out; they win if the ally wins and can leave.

## Rules to follow

1. **Original content only.** Do not use Red Alert names, characters, story, maps, art, sounds or logos. Common genre ideas, such as harvesters and tech tiers, are fine. Do not copy code from other games or from projects that recreate their engines (ra2-engine was reviewed and rejected). The same goes for the reference app behind the touch controls: use the ideas, not its text, icons or layout. "Tesla" unit names are Red Alert's; ours are Arc Tower, Stormcoil Tank and Volt Rifleman.
2. **Nothing paid.** No paid tools, hosting, libraries, assets, fonts, sounds or subscriptions. Use free plans that need no card, and stay inside their limits. Assets must be our own or under a free licence that allows this use (for example CC0, or CC BY with credit).
3. **The repository is public.** Never commit secrets, and keep the owner's reference guide, the reference app's screenshots and the art reference pictures out of it.
4. **Hold the scope.** New ideas go to "Later versions" unless something of similar size comes out.
5. **One step at a time, in the plan's order.** Within the approved plan, build, push and publish without waiting; the owner tests as time allows. Fix what the owner reports before anything new. A new phase, and the four-player step, still need their plan approved first.
6. **The iPad is the judge.** Desktop or simulator speed does not count as a pass. Tests run with the owner's usual apps open in the background, not after a fresh restart.
7. **Keep 20% in reserve.** Every performance limit is set for an iPad 10th gen running 20% slower than new. See "Performance budget" in the plan.
8. **Numbers live in data files.** Unit, building and map values go in `data/`, never in code. Rules values are whole numbers.
9. **Keep the rules repeatable.** The same commands must give the same result on any device: fixed time step, seeded random numbers and whole-number (fixed-point) math. In `src/sim/`, never use `Math.random()`, `Date`, `performance.now()` or decimal math such as `Math.sin`. The golden checksum test changes only when the rules change on purpose.
10. **Vehicle quality bar, in the art phase.** Finished vehicles need accurate detail: separate hull, turret and barrel, hatches, fenders, road wheels that roll and tracks that move, legs that step for mechs, plus textures. Before Phase 6, simple shapes are expected.
11. **Work offline.** Bundle every file; the service worker precaches everything. No online libraries, fonts, analytics or services while playing.

## What is in the repository now

Built in Phases 0 to 3 and Phase 4 steps 4A1, 4A2, 4A3a, 4A3b, 4B1 and 4B2, the speed test (v0.14.0) and four-player matches (v0.15.0 and v0.16.0) and Tier 2 (v0.17.0 to v0.19.0):

| Part | What it does |
| --- | --- |
| `index.html`, `src/style.css`, `vite.config.ts` | Page shell with iPad Home Screen settings and the full-height fix; build, manifest and offline caching |
| `src/main.ts` | Starts the rules worker and draw loop; wires touch, buttons, groups, menus and the test run; `window.__ec` hook for browser tests. Starts a match (or a Battle lab fight: `MatchSetup` in `src/sim/world.ts`); victory and defeat screen; "Base under attack" message; `?mode=play` starts the Phase 2 tank battle; `?units=` and `?testMinutes=` link options. Build menu (Buildings, Defenses, Units), placement bar (walls drawn by dragging), selected-building panel (queue, Repair, Sell), minimap, Scrap and power bar; autosave, Continue and the reload check message |
| `src/sim/save.ts` | Saving: every whole-number array and counter of the world and base by name, plus the route cache, squads, moving groups and the random-number state (`World.saveState`, `World.fromSave`) |
| `src/sim/fixed.ts`, `angle.ts`, `angle-tables.ts` | Whole-number math: 1,024 sub-tiles per tile, square root, sine, cosine and atan2 from tables (4,096 steps a turn) |
| `src/sim/map.ts`, `flowfield.ts`, `spatial.ts` | Tile map with rock and building footprints (largest open area counts as reachable), open steps and connected areas for soldiers and for wide units (`steps`, `region`), flow-field pathfinding with a fixed cache that resets when buildings go up, map buckets for neighbour searches |
| `src/sim/base.ts`, `placement.ts`, `catalog.ts` | Match rules: buildings (rising, done) that go up by themselves, paying as it builds (Scrap in hundredths), power and the shortage slowdown, salvage fields, harvester loop, Quarry Pits, production queues and rally points, sell, repair, wall lines, buildings taking damage and being destroyed, defenses aiming and firing (`updateDefenses`), repair buildings (`updateBays`), victory check, the scripted opponent (`updateComputer`) and the Battle lab armies (`startLab`, `updateLabOpponent`); placement rules shared with the screen; faction, economy and Map 1 data joined into one list each |
| `src/sim/computer.ts`, `data/computer.json` | The computer opponent: `think` looks at the match and gives orders every `thinkTicks` updates; the four levels and the weight of each unit. `MatchSetup.levels` says who plays; without it (older saves, some tests) the simple stand-in in `base.ts` runs |
| `src/sim/tactics.ts` | The computer's special units, garrisons, flank attacks, raids and getting out of danger; it remembers nothing, so saves need nothing for it |
| `src/sim/world.ts` | Rules: match mode (with `base.ts`) with combat (`updateCombatMatch`, `combatUnit`, `updateShellsMatch`, `hurtUnit`: weapons, armor, splash, fire back), and tank squads that drive, keep apart, aim, fire shells and respawn; in play mode team 0 follows player orders (move in formation groups that keep their shape along the route, attack, attack move, force move, force fire, guard, escort, scatter, stop, waypoints and patrol); every command logged with its tick; FNV-1a checksum |
| `src/sim/terrain.ts` | Turns a map's shapes (plateaus, ramps, mountains, water, rough ground, blocks) into tiles: kind, level, what blocks movement, shots and building |
| `src/sim/fog.ts` | Fog of war: sight circles on whole tiles, and the values the screen gets for each tile |
| `src/sim/crates.ts`, `bridges.ts`, `data/crates.json` | Supply crates (falling, opening, what is inside) and bridges that can be destroyed. The match options are optional fields of `MatchSetup` in `world.ts`; left out, a match plays as before |
| `src/ui/skirmish.ts`, `setup-screen.ts`, `dropdown.ts`, `players.ts` | The skirmish setup: `skirmish.ts` holds the choices and makes the `MatchSetup` (no page, tested alone), `setup-screen.ts` shows them; the lists and the sliders with stops; the 8 colors and the players' names |
| `src/sim/commands.ts` | Command and order numbers shared by the screen and the rules |
| `src/sim/sim.worker.ts`, `verify.worker.ts`, `protocol.ts` | Rules thread at 15 updates a second (start with a mode, commands, pause); repeat check in its own thread |
| `data/` | All rules values, whole numbers: `stress-test.json` (tanks, orders), `economy.json`, `combat.json` (damage table, splash, opponent waves, Battle lab), `factions/civil.json`, `mechanical.json`, `electrical.json` and `chemical.json` (Tier 1 buildings with defense weapons, the Tier 2 and 3 labs, harvester and Tier 1 fighting units), `maps/map1.json` (Snowline City: plateaus, ramps, mountains, lakes, city blocks, 12 salvage fields, the same turned half a turn), `map2.json` (Desert Lake), `map3.json` (Island City: islands and bridges) and `map4.json` (Canyon Crossing, for four: one quarter of the map, mirrored both ways) |
| `src/render/landscape.ts` | The ground's height at any point, the look of each map (`PLACES`), the ground, cliffs, water, roads and streets, and the minimap's picture |
| `src/render/ground.ts`, `noise.ts` | The materials of ground and water, their close-up pictures, and the noise they are painted with |
| `src/render/scenery.ts`, `models/nature.ts`, `models/city.ts` | Where trees, bushes and rocks stand; the models of plants, scrap heaps, city blocks, landmarks and bridge sides |
| `src/render/kit.ts`, `skins.ts` | The kit all models are built with, its material, the instanced mesh that draws all of a kind, and the painted surfaces |
| `src/render/models/units.ts`, `buildings.ts` | The model of every unit and building, by catalog id, and the scaffolding |
| `src/render/effects.ts`, `blasts.ts` | Puffs and marks on the ground, moved by the graphics chip in one draw call each; the recipes for explosions, muzzle flashes, fires, smoke and dust |
| `src/render/portraits.ts`, `src/ui/icons.ts` | Pictures of units and buildings for the cards, taken from the models one a frame; the line pictures of the buttons |
| `src/render/scene.ts`, `camera-rig.ts` | Units and buildings from their models (only those in view), building health bars, shells, lightning, gas, shadows, selection rings, health bars, order markers; camera with anchored scroll and pinch, three view sizes and map-edge stops |
| `src/audio/synth.ts`, `synth.worker.ts` | Every sound effect and instrument as a recipe, cooked in a worker after the first tap |
| `src/audio/battle.ts`, `limits.ts` | What each weapon, hit and engine sounds like, how loud and from which side; how many sounds at once |
| `src/audio/music.ts` | The four tunes as notes, and how they change with the fighting |
| `src/audio/voices.ts`, `data/voice-lines.json`, `data/voices/` | The voice lines, who says what when, and their files; `recorded/` wins over `placeholder/` |
| `src/audio/sound.ts` | The mixer: volumes, loops, voices, music, waking up and sleeping |
| `src/ui/gestures/recognizer.ts` | Every touch rule in one pure state machine (tap, double-tap, box, hold, hold-tap, scroll, pinch threshold, mouse) |
| `src/ui/controls.ts` | What taps, boxes, holds, the command bar and groups mean, without the DOM; also placing (walls by dragging), selecting a building and its rally point |
| `src/ui/minimap.ts` | The minimap: ground painted once, buildings, units and the view outline drawn a few times a second; dark without a minimap tower or in a power shortage |
| `src/ui/` (others) | Panel, 15-minute test run and report, offline registration |
| `scripts/lint-sim.mjs` | Blocks decimal math, `Math.random` and the clock in `src/sim/` (`npm run lint`, in CI) |
| `tests/unit/`, `e2e/` | 388 unit tests (rules, Electrical (`electrical.test.ts`), Chemical (`chemical.test.ts`), terrain and real maps (`terrain-rules.test.ts`, `maps.test.ts`, `map-play.test.ts`), battle systems and fog (`battle.test.ts`), orders and replay, large-group routes, blocked ways and back rows (`routing.test.ts`), match economy, production, sell, repair, walls, saving, combat and counters, opponent, Battle lab, placement, gestures, camera, controls, test run); 46 browser tests in iPad WebKit and Chromium |
| `.github/workflows/ci.yml` | Lint, build, tests and publish to GitHub Pages on `main`; a commit that has passed a run started by hand isn't tested again there; browser install limited to 10 minutes |
| `SPEC.md`, `docs/` | The rules as built; this hand-off, the development plan, the history and the working notes |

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

## How releases work now

Since 2026-12-22 the owner wants building, pushing and publishing to go on automatically. For each step:

1. Build it with tests, and update `SPEC.md`, `CHANGELOG.md` and the files in `docs/`. Raise the version.
2. Run every check here (see the working notes), push the working branch, and start GitHub's checks on it by hand.
3. When they pass, push that same commit to `main`, as a fast-forward and with nothing added. That run sees the passed one, so it only builds and deploys, in about 2 minutes. Any other commit gets the full tests there first. If only the browser download stalled, rerun the failed job. One full test run for each update is the owner's choice (2026-12-29).
4. Check that the live page holds the new version number. Only then is it published.
5. Update the owner's test list, `docs/05-THINGS-TO-TEST.md`, and add a line to the published record, `docs/06-PUBLISHED.md`. Send both to the owner.
6. Go on with the next step. Read new results from the owner first and fix those before anything new.

Never publish while the owner says a timed test is running. Keep versions small enough to test in 5 to 15 minutes, and keep old saves loading, or say clearly that they won't.

## Next task in detail

### 1. The owner's iPad results

Not checked yet, all possible in v0.21.0 (Menu > Stress panel shows the version). The full list is in `docs/05-THINGS-TO-TEST.md`:

- **Main menu:** Skirmish, pick Electrical for yourself and any side for the computer, then Start game.
- **Lightning:** Battle lab, Arc Rovers against a crowd of Rivetmen. Bolts jump from one to the next.
- **Fence Pylons:** draw a line across the enemy's way. Soldiers go round or break a pylon; vehicles cross and get hurt.
- **Spare power:** build plants, and the fire bonus next to Power goes up.
- **A match** as Electrical, and one against it. Too strong or too weak, above all against Civil?
- **Chemical:** gas, acid, the Fume Carrier, and a match as Chemical and one against it.
- **From v0.11.0:** the old walled match shows all its buildings; 100 units over a bridge; a fight on a bridge; a match on Desert Lake and one on Island City.

### 2. Balance to watch

Step 4B2 (Chemical, v0.13.0) is built. The design wants Civil to beat Electrical, Electrical to beat Mechanical, Mechanical to beat Chemical and Chemical to beat Civil, each about 55 to 45, with Electrical against Chemical even. Measured for v0.13.0 with equal Scrap on open ground without buildings, as the difference in the share of each army's value left, averaged over both starting sides, three army sizes and two mixes:

| Match-up | Result | Design |
| --- | --- | --- |
| Chemical against Civil | Chemical by 15 | Chemical |
| Chemical against Mechanical | Mechanical by 12 | Mechanical |
| Chemical against Electrical | Chemical by 33 | Even |

Chemical is too strong against Electrical in the open; Fence Pylons, which stop soldiers, and Arc Towers aren't in that measurement. It is weak in small fights and strong in large ones. Civil still loses to Electrical in the open where the design wants it to win. The owner has been asked to judge both. Results depend on the army mix, so measure several.

Tier 2, part 1 (v0.17.0), measured the same way against a Tier 1 army of equal Scrap, for tuning in Phase 7: Bruiser mixes come out even against Civil and Mechanical and win clearly against Electrical; Corroder mixes come out about even; mixes with artillery lose a little in the open, where range doesn't count for much (artillery is for defenses). An army with EMP Vans loses in the open unless the vans are used well. Choices: artillery has no minimum range; the Bruiser's fists have a splash of half a tile and it takes 75% of Ballistic damage, because without that it lost to everything but Electrical.

Tier 2, part 2 (v0.18.0): Civil armies with Concrete Pumpers come out about even with those without. Choices: the pumper patches for free; a rig mends for free but slower than a Repair Gantry; wrecks lie for 60 seconds and block nothing; research stays when the Machine Shop is lost.

Tier 2, part 3 (v0.19.0), a fifth of each army in aircraft, against Tier 1 armies of equal Scrap: Gyrocopter mixes from -0.3 (against Mechanical) to +0.25 (against Electrical), Static Drone mixes about as good as Stormcoil Tanks and clearly better against Gyrocopters, Crop Duster mixes about +0.2. (The numbers are the share of its own army the winner keeps.) Aircraft alone beat any army that can't fire at them and lose to 30 Striders or many Masked Troopers. Civil has no unit that hits aircraft, only the Flak Nest, as the design has it: to judge in Phase 7. Choices: aircraft hover and need no pad to rearm, except the Sky Crane for its Pillbox; an EMP Van doesn't reach aircraft (the Blackout Pulse will); the Pillbox is finished at once and paid in full.

Tier 3, part 1 (v0.20.0), about a third of each army in the elite unit, against Tier 1 armies of equal Scrap: Colossus mixes 0 to +0.3, Railgun mixes 0 to +0.3, Apex mixes +0.1 against Civil, +0.35 against Mechanical and -0.25 against Electrical. Alone at equal Scrap each beats the faction tanks it meets, except Railgun Carriages against Stormcoil Tanks. Choices: the Apex Mutant also leaps by itself at what it attacks; the Tunnel Boring Machine's load gets out by itself, and everyone who sees the spot sees the ground shake for the last 3 seconds; the Colossus Walker has Overdrive, as every mech has.

Capstones (v0.21.0): an HQ loses at most half of its HP to one strike. The approved numbers would let one Wrecking Slug (4,000) destroy any HQ (2,400 to 3,900 HP) and so end a match, because since 2026-12-22 losing the HQ loses. `hqPercent` in `data/combat.json`; 100 restores the plain numbers. The warning of 4 seconds is also our choice. The stand-in computer rarely gets a Capstone finished: by minute 20 the two salvage fields it uses are empty, and it doesn't open new ones until Phase 5.

Computer levels (v0.22.0), from test matches between computers on Snowline City, Desert Lake and Island City with seats swapped, stopped at 22 to 30 minutes: Moderate beat Easy 8 times and lost none (4 undecided); Hard beat Moderate 11 times and lost none (1 undecided); Expert beat Hard 32 of 48 and lost 11. Hard already uses its Scrap well, so Expert's edge comes from bigger attacks and repairs. With the tactics of v0.23.0, on the same maps, Expert beat Hard 22 of 48 and lost 11. The tactics alone hardly change who wins between computers; they are there to make the opponent more interesting to play. Tune in Phase 7 with the owner's results.

Choices made while building, open to change: acid grenades corrode but leave no gas; Stim costs no HP; soldiers in a destroyed Fume Carrier get out with half their HP; passengers don't fire; the repair building is called Decon Bay.

### 3. Four-player matches

Done in v0.14.0 to v0.16.0: the speed test, Canyon Crossing, Timber Valley, and every computer pushing all out from minute 25 (`allOutTicks`). Four computers against each other finish in 18 to 30 minutes on both maps. If the speed test runs under 60 fps on the iPad, the owner decides about the limit of 250 units a player.

In the code, `team` and `owner` are players (0 is the owner of the iPad); `World.sideOf[player]` is their side, and `World.foes(a, b)` says whether two players are enemies. Fog, what is known of buildings and fences, and route maps are kept per side; gas, Scrap and power per player.

### 4. After that

4C (Tier 2 and aircraft), 4D (Tier 3 and Capstones), Phase 5 (the real opponent, four difficulty levels), Phase 6 (art, sound, polish). 4C and 4D belong to the approved Phase 4 plan; Phases 5 and 6 are approved in advance; Phase 7 is done together with the owner.

## Known iPad and web app pitfalls

- **Status bar blur:** in a Home Screen app, iPadOS blurs the picture under the status bar. The battlefield starts below a black strip (`--top-strip`, 1.5 times the status bar: at least 36 points), so touch positions are measured from the canvas corner, not the page.
- **Buildings and routes:** a building blocks its tiles from the moment it is placed (`B_RISING`). Every footprint change must call `TileMap.refresh()` and `World.mapChanged()` (both in `Base.mapChanged`): it drops the cached routes, moves units out of the footprint (`stepOut`) and restarts groups whose way or destination changed (`replan`). Tanks are wider than a tile, so routes, areas and straight lines exist for two size classes (`SMALL`, `WIDE`); always pass the unit's class. Tiles where units stand still cost extra in new routes (`parked`, refreshed every `parkedTicks`; a route is rebuilt after `rerouteTicks`). Events from commands (such as a refused placement) are kept for the next update's snapshot (`commandEvents` in `world.ts`).
- **Terrain:** `TileMap` has three size classes: soldiers, wide units, and harvesters that rough ground stops (`classOf`). Ask `World.canShoot` before any unit or defense fires, never distance alone: it knows the reach from high ground and whether rock is in the way. On screen, everything takes its height from `scene.heightAt`, and touches use `scene.pick`, not `screenToGround`.
- **Saving:** a save holds every whole-number array and counter of `World` and `Base` by field name (`src/sim/save.ts`). New rules state must live in a typed array or a number field on them, or be added by hand to `saveState` and `loadState` (as the route cache, squads, moving groups and buildings are). The save tests in `tests/unit/save.test.ts` compare the whole state of a reloaded world with the original after hundreds of updates, so a forgotten field shows up there. Bump `SAVE_FORMAT` in `world.ts` (5 since 0.10.0) when the shape changes: older saves are then refused with a message instead of loading wrong. Saving is offered in match mode only; the app keeps one save (`ec-save` in localStorage).
- **Production and building snapshots:** each building in a snapshot has `BUILDING_STRIDE` (33) values, including its queue (up to `QUEUE_GROUPS` pairs of unit type and number), the first unit's progress and its rally point (`BS_*` in `src/sim/base.ts`); add new values at the end and update the stride. A finished unit waits in its building while the match is full (`World.addUnit` returns -1). New units reach their rally point through `World.moveUnit`, which is not a player command and so is not logged.
- **Big groups and routes:** a move makes a formation group (`MoveGroup` in `src/sim/world.ts`): one leader point follows the route (one shared route per stop) and each unit drives to its own place beside it. Never give each unit its own route: one route per unit overflows the route cache (64 routes, 4 builds per update in a match) and units stand still waiting. Stops and the leader keep a tank's width from rock (`roomy`), or the leader can be pushed back from a stop forever. Speed and waiting: `groupSpeed`, `groupLagDistance`, `groupWaitTicks`; blocked units sidestep right (`blockedTicks`, `dodgeTicks`, `dodgeAngle`), all in `data/stress-test.json`.
- **Shaking:** measure it, don't judge by eye. Count hull turns that change direction and steps that go backward (`drives smoothly` in `tests/unit/battle.test.ts`). The causes so far: aiming at a place that a fast unit has just passed (now it aims ahead, along the way the leader really went: `hx`, `hy`), a unit ahead of its group switching between "on to the stop" and "back to my place" (`isAhead`: it waits), and several pushes at once in a crowd adding up to more than the overlap (`computeSeparation`).
- **Patrols:** a move group with `loop` 1 whose members have an attack-move order. `updateGroups` holds the leader point while a member has a target; `COMBAT.patrol` has the leash and the time after which a fight without shots is given up.
- **New fields and old saves:** `Building.paused` and the group's `hx`, `hy` are filled in with 0 on loading and left out of the checksum while 0, so 0.9.0 saves load without a new `SAVE_FORMAT`.

- **Combat:** a unit's target is -1, a unit index, or `count + buildingId` for a building (`World.unitCount` is the split). Shells carry their weapon, side, source and Force fire flag; building shots use source `-1 - id`. Damage is `damage × damagePercent[type][armor] / 100` (at least 1), then the Exo Trooper's `ballisticTaken`. An idle unit hit by an enemy it can hurt guards its spot and fires back (`hitBy`); without that, the side that waits wins every fight. On an attack move, units go after enemies within `engageRadius`. When part of a group is firing, members without a target are called to that fight (`groupsTarget`, `groupCallRadius`); idle units and units guarding of their own accord (`GUARD_AUTO`) join friends close by (`friendsTarget`, `helpRadius`, `callRadius`). `needsMore` stops the call at `callCrowd` units for each enemy there. A unit with a friend stuck behind it steps closer (`press`, `pressPercent`), and others slide round (`closeIn`, `goRound`). Judge changes with 200 against 200, not with small groups: 60 units hid the problem in v0.8.0.
- **Walls:** never a target (`validTarget`, `buildingInRange`, `CMD_ATTACK`); only Force fire hits them. The computer's units that stand with nothing in range and can't get near their goal force fire at the wall in the way (`wallInTheWay`, `forceFireAt` in the opponent's update).
- **Repair buildings:** `Base.updateBays` runs once a second for buildings with the role `repair`; values are `bayRadius`, `bayTenthsPerSecond` and `bayCostPercent` in `data/economy.json`, times the faction's `vehicleRepairPercent`. They hold no state of their own. Tapping one with vehicles selected sends only the vehicles (`controls.ts`).
- **Fog of war:** `World.fogNow` and `fogEver` hold one bit a side per tile, worked out every `fog.everyTicks` updates (`updateFog`). Every rule that picks a target must ask `sees(team, x, y)` for units and `Base.known(id, team)` for buildings. The player's side only gets what it may know: `writeUnits(out, 0)`, `writeBuildings(0)` (enemy buildings as last seen, the `m...` fields of `Building`) and `eventsFor(0)`. A new event type must be sorted into `eventsFor`, or it tells the player about hidden things. A base match has fog unless `MatchSetup.fog` is 0; the lab has none unless it is 1.
- **Units inside a building:** `World.inside` holds the building number. They are alive and count for the unit limit, but are in no grid, get no orders and can't be hit; loops over living units must skip them (`onMap`). The screen gets them with `STATE_INSIDE` and doesn't draw them.
- **Units inside a carrier:** `World.inside` holds `ABOARD` + the carrier's number, so one value serves buildings and carriers. The carrier's `U_STATE` holds the number of soldiers above `STATE_LOAD_SHIFT`, for its own side only. `Base.getOut` lets them out, also when `kill` takes the carrier.
- **Gas:** `World.gas` holds, for each side and tile, the update at which its gas is gone; `gasTiles` lists the tiles with any, and is rebuilt on loading. One value a tile is what merges the clouds. `writeGas(viewer)` gives the screen the tiles in sight. A snapshot without `gas` means none is in sight.
- **Ranks and Overdrive:** full HP depends on rank (`World.maxHp`, `fullHp` on the screen); never use `UNITS[t].hp` as the limit. A shell carries the damage bonus of its firer from the moment it is fired (`shellBoost`).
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

## Repository layout

```text
CLAUDE.md                short working rules and test commands
README.md                install and development guide
CHANGELOG.md             what changed in each build
SPEC.md                  the game rules as built
data/                    factions, units, buildings, damage table, maps
src/sim/                 game rules, whole-number math only, no drawing code
src/render/              3D world and effects
src/ui/                  panels, minimap, side buttons, command bar
src/ui/gestures/         turns touches and mouse input into commands
docs/                    hand-off, development plan, history, working notes
tests/unit/              rule tests and replay checks
e2e/                     browser tests
```

## Files in this hand-off

| File | Use |
| --- | --- |
| `docs/01-HANDOFF.md` | Current state, decisions, rules and next task; start here |
| `SPEC.md` | The rules and every number as built |
| `docs/02-DEVELOPMENT-PLAN.md` | Scope, game design, maps, difficulty, art and sound, controls, technical design, phases, risks, answers to every question, and the faction design (Appendix A) |
| `docs/03-HISTORY.md` | Every version, what the owner reported and which decisions changed |
| `docs/04-WORKING-NOTES.md` | Lessons on building, testing and publishing |
| `docs/05-THINGS-TO-TEST.md` | The running list of what the owner still has to check on the iPad |
| `docs/06-PUBLISHED.md` | Every version that went live, and when |

Kept elsewhere, out of the public repository: the owner's reference guide, the five reference screenshots of the controls guide, and the ten art reference pictures. Inspiration only.

## Starting prompt for a new Claude Code session

```text
Continue Engineer's Conquest in the repository ACIP-TIP-QC-SC/engineers-conquest.
Read docs/01-HANDOFF.md, SPEC.md, docs/02-DEVELOPMENT-PLAN.md and
docs/04-WORKING-NOTES.md first, on the working branch named in the hand-off.
Then build the steps of the approved plan in order. You may push and publish
each one without asking me, once every check passes. After each release,
update my list of things to test and send it to me. Fix what my iPad results
find before anything new. Plan each new phase, and the four-player step, and
wait for my approval before you build it. Nothing we use may cost money, and
all content must be original.
```

## Reference app for the controls

The owner supplied five screenshots of the "How to play" guide in ChronoARM: RA2. Its step 1 is left out on purpose, so the guide's step 2 is our step 1, and its steps 2 to 11 become our steps 1 to 10. Nothing more is needed from the owner here.

## Keeping this file useful

At the end of each phase, update "Where the project stands", "Decisions so far" and "Open questions", and bump the hand-off number. Add the date, the published link and the iPad test results.
