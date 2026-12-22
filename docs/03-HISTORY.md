# Engineer's Conquest: project history

From the first commit to v0.12.0. What each version changed in detail is in `CHANGELOG.md`; this file tells how the project got here and why. Everything so far was built on 2026-12-21 and 2026-12-22.

## Timeline

| Step | Version | Commit | What happened |
| --- | --- | --- | --- |
| Before the web app | none | `40dead2`, `d06e05a` | Started as a Godot 4.8 project, tuned for the iPad 10th gen |
| Phase 0, setup | 0.1.0 | `5f15c4f` to `cdc1e57` | Godot dropped for an offline web app: a native app would need a paid Apple account or a Mac with weekly reinstalls. The owner installed it and it ran in Airplane Mode |
| Phase 1, stress test | 0.2.0, 0.2.1 | `81bdeec` to `830c4b5` | Tanks, pathfinding, whole-number math, 15-minute test. Passed with 300 tanks, then 500, at a steady 60 fps. The iPad's checksums matched the build computer's. Battle size set to 500 |
| Phase 2, controls | 0.3.0 to 0.3.4 | `2f2c8d3` to `80e1ae3` | Gestures, camera, 14-button command bar, groups. Two rounds of iPad fixes: big groups jamming, Scatter, respawned group members, hold-tap, the blurred top strip, messages stuck in the strip |
| Phase 3a, economy | 0.4.0 | `44c50a0` | Map 1, HQs, placing by touch, power, Scrap, harvesters, Quarry Pits |
| Phase 3b, production | 0.5.0 | `a46b4e5` | Queues, rally points, repair, sell, walls, minimap |
| Phase 3c, saving | 0.6.0 | `f13c2f6` | Autosave, Continue, the reload check |
| Phase 4 step 4A1, combat | 0.7.0 | `fc20467` to `ab324bb` | Weapons and armor, Tier 1 infantry and vehicles, defenses, victory and defeat, scripted opponent, Battle lab |
| Owner's test of Phase 3 and 4A1 | 0.8.0 | `8b7e526` | 22 checks. Led to: no builders, HQ loss ends the match, new routes when blocked, back rows fight, Force fire stops, red targets |
| Owner's additions | 0.8.1 | `2299712` | No selection limit, queues of 20 for each unit |
| Whole armies fight | 0.8.2 | `9f5a63b` | Back rows fixed properly; the opponent repairs; slower repairs at the same cost |
| Repairs finish | 0.8.3 | `4c1560c` | A repair runs to 100%; "hits aircraft only" on the Flak Nest and Flak Turret |
| Range circles | 0.8.4 | `25fda46` | A defense shows its range while being placed |
| Walls are obstacles | 0.8.5 | `d33ece8` | Only Force fire breaks a wall, for both sides |
| Repair buildings | 0.8.6 | `c03350e` | Motor Pool and Repair Gantry mend vehicles |
| Phase 4 step 4A2, battle systems | 0.9.0 | see `git log` | Fog of war, ranks, crushing, the Ability button, Pillbox garrison, Field Maintenance |
| Changes after the owner's check of 4A2 | 0.9.1 | see `git log` | Patrols wait while they fight, less shaking, Pause and Continue, a Pillbox for 12, draining Overdrive, slower repairs |
| Routes and fog | 0.9.2 | see `git log` | Units no longer go round walls their side has not seen |
| Terrain | 0.10.0 | see `git log` | Step 4A3a: plateaus, cliffs, ramps, rock that stops shots, the new 192 × 192 Snowline City |
| Invisible buildings | 0.10.1 | see `git log` | The owner found that buildings after the 256th were not drawn |
| Bridges and maps | 0.11.0 | see `git log` | Step 4A3b: Desert Lake and Island City |
| Electrical | 0.12.0 | see `git log` | Step 4B1: chain lightning, Grid Surplus, Fence Pylons, any faction for both sides |

## What the owner reported and what came of it

| When | Report | Result |
| --- | --- | --- |
| Phase 1 | A dark strip under the Home indicator | Page made screen-tall in Home Screen mode (0.2.1); confirmed gone, view 1180 × 820 |
| Phase 2, first test | Big groups jam on queued moves; Scatter hardly moves; dead tanks stay in groups; hold-tap fails; top of the screen blurred | All fixed in 0.3.1 |
| Phase 2, second test | Groups still bunch into a line; strip should be half again as deep; limit a selection to 60 | Formation moves and deeper strip (0.3.2), limit (0.3.3) |
| Phase 2, third test | Messages stay behind in the strip | Fixed in 0.3.4; Phase 2 approved |
| Phase 3 and 4A1 | Units stall when their way is blocked; back rows dawdle; box drawn while placing; builders not wanted; Force fire never stops; no mark on attacked buildings; losing the HQ should lose | 0.8.0 |
| After 0.8.0 | Remove the 60 limit; queue 20 of each unit | 0.8.1 |
| After 0.8.1 | Back rows still confused; the opponent should repair; slow down repairs, same cost | 0.8.2 |
| After 0.8.2 | A repair should run to 100%; why does the Flak Nest do nothing? | 0.8.3. The Flak Nest only hits aircraft, which come in 4C |
| After 0.8.3 | Show a defense's range while placing; only Force fire should hit walls | 0.8.4, 0.8.5 |
| After 0.8.5 | All six checks passed. A repair building for vehicles, not a repair unit | 0.8.6 |
| Before 4A2 | Start it, with Field Maintenance to 100% rather than the proposed 50% | 0.9.0 |

The lowest frame rate the owner has reported in any test is 60 fps, the screen's limit.

## Decisions that changed along the way

| First | Now | Why |
| --- | --- | --- |
| Godot | Web app (TypeScript, Vite, Three.js) | Free and permanent install on the iPad |
| Builders walk to a site and raise it | Buildings go up by themselves | Owner's choice; also removed stuck builders |
| Win by destroying every building | Win by destroying the HQ | Owner's choice |
| 60 units at most in a selection | No limit | Formation moves removed the reason for it |
| 5 in a queue | 20 of each unit | Owner's choice |
| Fitters repair vehicles in the field | Repair building near the base | Fitters went with the builders |
| Repair can be stopped | Repair always finishes unless paused or cancelled | A second tap stopped it by accident; from 0.9.1 it has its own Pause and Cancel buttons |
| Units shoot walls in range | Walls are only obstacles | Armies wasted fire on them |
