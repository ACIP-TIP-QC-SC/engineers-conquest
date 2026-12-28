# Engineer's Conquest: working notes

Lessons for whoever continues, person or AI assistant. They cost time to learn and are not obvious from the code. The rules to follow are in `docs/01-HANDOFF.md`; pitfalls of the iPad and each system are there too.

## How the owner works

- Since 2026-12-22: build, push and publish the approved plan step by step without waiting, and keep the owner's test list up to date (see "How releases work now" in the hand-off). Before that, every publish waited for a yes. Plans for a new phase and for the four-player step still wait for approval.
- Feedback comes as a numbered list matching the test list. Fix what it finds before anything new.
- Answer questions directly ("why does X do nothing?") as well as fixing things.
- Test lists stay short: what to tap, and what should happen.

## Building and checking

- Run all of these before every publish: `npx tsc --noEmit -p .`, `npm run lint`, `npm test`, `npm run build`, then the browser tests. `npm test` runs the speed checks (`tests/speed/`) alone at the end; `npx vitest run` runs them beside the others, where they can fail for no reason.
- To run GitHub's checks without publishing, start the workflow by hand on the working branch. Do this before pushing to `main`: `gh api -X POST repos/ACIP-TIP-QC-SC/engineers-conquest/actions/workflows/ci.yml/dispatches -f ref=<branch>`. It takes 20 to 30 minutes and doesn't deploy.
- **Check that the build succeeded before the browser tests.** They run against `dist/`; when a type error stops the build, they silently test the old version. A type error in `e2e/` stops the build too.
- A leftover `vite preview` blocks the browser tests' own server. Stop yours first.
- In the cloud sandbox: `CHROMIUM_PATH=/opt/pw-browsers/chromium npx playwright test --project=chromium --trace off --workers=4 --fully-parallel` (about 2 minutes). WebKit runs in CI only.
- Sometimes GitHub stalls while downloading its test browsers and stops after 10 minutes, before any browser test ran (v0.12.0). Nothing is wrong with the game: rerun the failed job with `gh api -X POST repos/ACIP-TIP-QC-SC/engineers-conquest/actions/runs/<run>/rerun-failed-jobs`.
- To prove that old saves still load: check out the old version, run a match for some minutes, write `saveState()` and the checksum 900 updates later to a file outside the repository; load it with the new code and compare. Use a temporary test, and remove it before building.
- CI machines are slow. Browser tests must not depend on speed: use ranges and polling, and do two-finger touches in one page call.
- Publishing is a push to `main` of the very commit that passed the run started by hand: CI finds that run, builds and deploys without testing again. A commit without one (a merge commit, or a changed line in `docs/`) gets all tests first, 20 to 30 minutes, and goes live only if they pass. Then check that the live page's script holds the new version number. Never publish while the owner runs a timed test.

## Rules code

- **An error in the rules stops the match for good:** every update throws again, while the screen, selecting and the crews' answers go on, so it looks as if units ignore orders. `tests/unit/freeze.test.ts` gives random orders of every kind to every unit type of each faction; a new command or unit belongs in it. A unit can lack a weapon (`weapon` is -1), and there are no routes for size class `AIR`.
- **Groups:** `World.together` splits an order's units into groups of those that stand close; within a group, units ahead wait for the leader point.
- **Players and sides:** never compare `team` or `owner` with `===` to tell friend from foe, and never write `1 - team`: ask `World.foes`. Anything one side knows (fog bits, `seenBy`, `ghostFor`, `linkSeen`, `viewOf`) is indexed by side, not player.
- `e2e/fixtures/engineers.json` is a match on Snowline City with an Engineer and a hurt Hardhat by the Tech Hospital and an Engineer below the damaged HQ. Make it again when `SAVE_FORMAT` goes up.
- `e2e/fixtures/hq-falling.json` is a match of four saved seconds before the player's HQ falls. Make it again when `SAVE_FORMAT` goes up.

- **Making the rules faster:** profile the 1,000-unit fight (bundle a small script with `npx rolldown`, run it with `node --cpu-prof`) and compare the checksum at the end before and after. Only changes that keep it are speed work; the rest is a rules change.
- What made the 1,000-unit fight a third faster: buckets know which sides stand in them (`holds` in `spatial.ts`), the search for an enemy goes outward ring by ring, tiles with nothing near them (`near` in `map.ts`) skip the checks for rock and fences, and places in a formation are kept (`places` in `world.ts`, not saved). Whatever changes what `near` is made of must go through `relabel` or `setFootprint`. What is left at the peaks is `FlowFieldBuilder.build`, up to four a tick; packing its queue tighter gained nothing.
- Judge fights with 200 against 200. A fix that looked right with 60 units was wrong with real armies.
- The stress checksum 1962410547 (300 tanks) must never change by accident. Other recorded results are updated with `npx vitest run -u`, only when the rules changed on purpose.
- Old saves: new typed arrays load as 0 from older saves. Don't add new state to the checksum unless you also raise `SAVE_FORMAT`, or the reload check fails.
- **New building types go at the end of the list,** because saves store type numbers: give them the next `later` number in the faction file (1 was 0.8.6, 2 is 0.12.0, 3 is 0.13.0) and raise the loop in `catalog.ts`. Weapons are numbered as units and buildings are added, and shells in the air are saved by weapon number: a new faction must go in after all older units **and** buildings, `later` ones included. Check with a save that has shots in the air. Units added to an older faction (4C) will need the same care.
- **Aircraft** are size class `AIR` in `map.ts`: one area that covers the whole map, so groups, stops and places work as for other units, and `clearLine` is always free. Ask `World.flies(i)` before anything that touches the ground (gas, crushing, pushing apart, wrecks). `Weapon.over` is for shots that rock doesn't stop.
- **Under the ground:** `inside` is `BURIED`, and `x`, `y` are already where it comes up. **Leaping:** `drive` counts down, `landX`, `landY` say where to; such a unit isn't steered, pushed or firing (`World.leaping`). **A second weapon** (`UnitType.second`) has its own target and reload. **Aimed abilities** (`AIMED` in `catalog.ts`) send `CMD_ABILITY` with a spot.
- **Match options** are optional fields of `MatchSetup`, and what is left out must play as before: older saves and most tests have none. Which spot a player has is `Base.start(p)`, never `map.hq[p]`, and a map may have more spots than there are players: count `sideOf.length`. The colors are for the screen only.
- **A fallen bridge** changes the map during a match (`bridges.ts`, `sink`): its tiles turn into water, all routes are thrown away, and a loaded save sinks it again. The screen gets every bridge's health with each picture and takes the bridge, its road and its rails away.
- **Game speed** is only how long the worker waits between updates (`tickMs`); the rules never see it. Anything on the screen that counts seconds must use `seconds()` in `main.ts`, or it is wrong on Slow and Fast.
- **Tech buildings** have role `tech`, faction -1 and owner `NEUTRAL` (-1) while nobody holds them. So never use an owner or faction as an index before checking it; `isFoe(-1)` and `World.foes` are false. `Base.changeHands` is the only place that sets their owner, and `EV_OCCUPIED` tells the screen. On screen they show their holder's colour also with two players, and stand still with their lights off while nobody holds them.
- **Capstones** (`src/sim/strikes.ts`): `Building.charge` fills up, `Base.strikes` holds the strikes under way, and `EV_STRIKE` tells every player each phase. `BuildingType.strike` has the numbers. On screen `src/render/strike-marks.ts` draws the squares, the slug and the rubble, and `controls.ts` aims with the placing code (`Placement.strike`).
- **Live fences** (`Base.updateFences`): each pylon holds its links (`link`) and what the other side last saw (`linkSeen`). `Base.fence` is the real fence, for running into things; `TileMap.fence` on a side's own map is what it plans with.
- **Balance of a new faction:** compare armies of equal Scrap, each unit against each and mixed armies, from both starting sides. The side that is attacked in its lab formation has an edge, so always average the two.
- **Numbers from the design are not enough for area weapons.** Sprays and gas grow with the size of the battle: with the first numbers Chemical won every large battle easily and lost the small ones. Measure at 5,000, 10,000 and 15,000 Scrap a side.
- **Never rewrite a button's text on every update** (`setText` in `main.ts` skips it when nothing changed). In the iPad's browser engine a tap can get lost when the text is replaced while the finger is down. This is the likely cause of taps on Pause and Sell missing in GitHub's WebKit runs of v0.12.0 and v0.13.0.
- When something should gather around a building, test with 20 or more: the first repair building reached 6 tiles, but 20 vehicles park up to 8 tiles out.
- In tests, put units on open ground (`snapToReachable`); one placed inside a rock block can't be shot.

- Tests of a fight that isn't about fog should start the match with `fog: 0`, or units placed far apart won't see each other.
- `World.map` is the real ground, for running into things. Anything that plans (routes, straight lines, group places, spots beside a building) must use `viewOf(team)`, the map as that side knows it. The tests "routes know only what their side has seen" run two matches, with and without a hidden wall, and compare every step.
- Sight must be longer than weapon range, or a unit can't use its gun alone (`battle.test.ts` checks every unit and defense).

- Tests about fights, routes or buildings that need open flat ground import `tests/unit/flat-city.ts`, which puts the old 128 × 128 city in place of Map 1. `maps.test.ts` and `map-play.test.ts` check every real map; a new map is covered as soon as it is in `MAPS`.
- A plateau's outline must run to the map's edge (y 192, not 191), or a cliff appears along the edge.
- The browser tests use `vite preview`; one left open on another port makes the whole run fail at the start.
- GitHub's computers draw without a graphics chip, on 2 workers. A heavier picture makes browser tests there run out of time while they still pass here. Compare a change with `taskset -c 0,1 npx playwright test ... --workers=2`. Tests that aren't about drawing start with shadows off and 30 fps (`e2e/light-drawing.ts`), and only retries are recorded.
- Keep the ground at a bridge's ends open for ten tiles and more (`maps.test.ts` checks it). A terrace six tiles from a bridge made an army of 100 take 1.45 times a soldier's time. March times jump by about 0.1 with small layout changes, so measure 70, 100 and 130 units before choosing.
- **Trees units go round** are `forests` in a map's file: rectangles, mirrored like everything else, one tree a tile. They slow large armies: scattered at random over Timber Valley, a hundred units took up to a third longer to cross. Kept 5 tiles off the shortest ways between the bases and to the fields, with 3 free tiles between groves, they cost nothing.
- New maps go at the end of `MAPS`: saves name a map by its number. A map whose middle is water needs `lab` in its file.
- Building numbers are never used again, and every wall segment is one: a long match passes 256 easily. Never put a fixed limit on buildings; the meshes grow (`makeRoom` in `scene.ts`).

- Judge a change to the computer opponent only by many matches, with both seats swapped: one setting changed 24 matches from 7-7 to 19-3, while faster decisions, more harvesters or more defenses alone changed nothing. Saving up for one big attack, repairs and an earlier lab made Expert better than Hard.

- **Models** (`src/render/kit.ts`): face +x, stand on y = 0, sizes in tiles. Mark parts nobody misses from afar `fine: true`. A new unit needs an entry in `UNIT_MODELS` under its catalog id (`models.test.ts` checks it, and its triangles). Moving parts take a `rig`; anything that turns with the gun goes in `top`. `ModelMesh.next` may move its arrays to larger ones, so use the array it returns, never one kept from before.
- **A new building** needs an entry in `BUILDING_MODELS`: `base`, `top` for a defense (turns to its target, points along +x), `arm` for a wall (from the middle to the edge along +x, drawn once for each neighbour). Its front looks along +z, toward the player.
- `updateBuildings` takes in a snapshot, 15 times a second; `drawBuildings` places what is in view, every frame. A building going up is cut off at a height by the graphics chip (`iMove.y` below 0 in `kit.ts`), and its shadow too.
- **Effects** (`effects.ts`): a puff is written once and then moved by the graphics chip, so give it everything at the start (speed, drag, fall, sizes, colours, a start in the future if needed). There is room for 2,600; the oldest make way. Things that go on (chimneys, fires, dust) use `due` in `scene.ts`, which spreads them over time. `Math.random` is fine here, never in the rules.
- **Moving pictures** of explosions, splashes and lightning are rows of one sheet, `src/render/pictures/effects.webp`, made by `scripts/make_effects.py`. `blasts.ts` picks the row. A new kind of file must be in the `globPatterns` of `vite.config.ts`, or it is missing offline.
- **Levels of detail:** `Kit` builds each model at level 0 (close), 1, 2 (far) and 3 (barest: shadows, and crowds of over 170 seen from far); `models.test.ts` holds the limits. All levels of a model lie in one buffer (`stacked` in `kit.ts`), and `ModelMesh.use` picks the range just before the model or its shadow is drawn. `occlusion.ts` bakes the shade between parts into the corners once, when a model is built; it is the slowest part of starting a match.
- **What costs frames on the iPad is the number of corners the graphics chip works out**, not draw calls or JavaScript (v0.30.0 worked out 5 to 6 million a picture in the 1,000-unit fight; its own work in JavaScript was 1 to 5 ms). Look there first: shadows draw every model a second time, small scenery is drawn by the hundred, and triangles must share corners (`shared` in `kit.ts`). Count `drawElementsInstanced` corners, not only `renderer.info` triangles.
- Every frame, send only the used part of an instance buffer: `show(mesh, count)` in `scene.ts` does it and hides the mesh at 0.
- **`ease.ts`** acts when the frame rate stays low: first fewer dots (100, 86, 75%), then simpler models. Dots come back when the fight thins out. The speed test eases dots only, and says so on its end screen; the long stress run doesn't ease.
- To look at effects, draw one recipe at several times next to each other; a single picture of a game shows little.
- **Sound** (`src/audio/`): Claude can't hear it. Check the numbers instead (peak, average loudness, a picture of the spectrum with ffmpeg's `showspectrumpic`), and ask the owner how it sounds. Voices are checked with speech recognition (faster-whisper); very short lines are misheard, so reword them.
- A new sound: a recipe in `synth.ts`, then `scene.hear(...)` where its effect starts, or `sound.play(...)` for the player's own. Keep everything under 24 MB; a second costs 128 KB.
- A new voice line: add it to `data/voice-lines.json`, run `scripts/make_voices.py`; the tests check that every line has a file.
- **A new map** needs its look in `PLACES` (`landscape.ts`): colours, plants, sun and sky. `landscape.test.ts` checks every map for holes, folded ground and weight.
- **Scenery** stands only where nobody can drive, and is drawn in squares of 40 tiles, so what is out of view costs nothing. `buildLandscape` takes up to a second on the build computer; keep it there.
- To look at models, bundle a small page with `npx rolldown` that draws them in rows, and take a picture with Playwright.

- **The look of menus and panels** (since v0.36.0, top of `src/style.css`): flat paint, no gradients, bevels, glow, textures or bolts. `--accent` only for the main button (one a screen) and a command waiting for its tap; `--plate` for what is switched on; panels join the screen's edges. Say a thing once, in few words.
- **Menu pictures and loading screens** (since v0.37.0) are the owner's. `menu-pictures.ts` picks the one behind the main menu. The moving ones of v0.37.0 are in its commit; Safari needs a film read whole into memory, because it asks for films in parts and the offline store can't answer that. `loading-screen.ts` covers the start of the app and of a match; index.html picks the first drawing, so that it shows before the code is read. The worker makes one update for the picture behind it, then waits.
- `./?quick` opens straight on a match, without menu or loading screens. Browser tests start with it, all but `opening.spec.ts`.
- A bar as wide as the battlefield must let a little through (`--bar-paint`): behind a solid one, Chromium leaves a gap at the top of the 3D picture.

## Known gaps

- Civil loses battles of equal Scrap in the open against Electrical, and Chemical beats Electrical by too much there (see "Balance to watch" in the hand-off).
- The computer knows at once when a building it had seen is sold or destroyed out of its sight (`targetable`), and when a tech building changes hands.
- Battles of 250 against 250 take 5 to 8 ms at their slowest on the build computer, near the 8 ms limit of the speed check.
- One rules update of 161 ms and a dip to 13 fps on the owner's iPad (v0.10.0, 124 units, over 250 buildings, screen being recorded). Not reproduced: the slowest here was 27 ms with walls going up and being sold, attack waves and 60 separate squads.
- Fog is drawn as a flat sheet over the ground, so the top of a tall building at the edge of sight can look darker than its foot.
- The computer carries no vehicles with its Sky Cranes and no soldiers in its Fume Carriers, and doesn't build walls or Fence Pylons.
- The computer leaves a lone enemy alone that stays more than 13 tiles from its buildings, unless its units there are in range.
- Only one save, and no export to the Files app yet.
- Civil has no unit that can hit aircraft, only the Flak Nest (the design).
