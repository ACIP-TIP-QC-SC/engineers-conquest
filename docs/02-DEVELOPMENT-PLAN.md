# Engineer's Conquest: development plan

Updated 2026-12-24 at v0.30.1: Phases 0 to 3 are done, Phase 4 up to step 4B2 (Chemical), and the four-player step (the 1,000-unit speed test, matches of four, Canyon Crossing and Timber Valley). The owner has approved Phases 4, 5 and 6 in advance: Claude plans, builds, pushes and publishes them without asking each time, and stops before Phase 7, which both do together.

Earlier, Hand-off 2 · Date: 2026-12-21. Last change: Phase 1 stress test passed at 300 tanks (60 fps for all 15 minutes; a 500-tank run is pending); the owner answered every open question: single-player only, three maps (city and snow, desert lake, island city with bridges), four difficulty levels, separate factory queues, fog of war and unit abilities, detailed models after the owner's art reference, free music and replaceable English voice lines. The plan now lives in the public repository at `docs/02-DEVELOPMENT-PLAN.md`. Read `docs/01-HANDOFF.md` first for the current state. In this plan, "you" is the owner and main developer.

## Contents

1. Summary
2. What is needed from you
3. Version 1 scope
4. Game design
5. Touch controls
6. Technical design
7. Performance budget
8. Phases
9. How we work together
10. Risks
11. Phase 3 plan: base and economy
12. Phase 4 plan: combat (approved 2026-12-21)
13. Step 4A3 plan: terrain and maps
14. Next steps
15. Appendix A: faction design (approved)

## Summary

We build **Engineer's Conquest**, an original real-time strategy game in the spirit of Red Alert 2, as a web app that installs on an iPad (10th gen) Home Screen and plays offline. It costs nothing to build, host or install, and needs no Mac or App Store. No step of the project uses a paid service or subscription.

Four factions, each built on an engineering discipline, fight over Scrap:

- **Civil Engineering** out-builds everyone: the cheapest, toughest buildings, passive income and front-line defenses.
- **Mechanical Engineering** is balanced: gun turrets, walking mechs and mecha tanks that repair themselves.
- **Electrical Engineering** runs on surplus power: high-output plants and lightning that chains between targets.
- **Chemical Engineering** wins with numbers: cheap masked infantry, enhanced mutants and lingering gas.

Version 1 is one player against one computer opponent, or three on the four-player maps, at four difficulty levels, on five maps, with the approved faction design built in playable stages. It is single-player only. Anyone with the link can install and play it.

Phase 0 has passed: the app installs from https://acip-tip-qc-sc.github.io/engineers-conquest/ and opens in Airplane Mode. Phase 1 has passed: 300 simple tanks fought for 15 minutes on the iPad at a steady 60 fps, with rules updates at 6 ms or less and no slowdown from heat. A 500-tank run also held 60 fps, so the largest battle is planned at 500 tanks. You approved Phase 1 on 2026-12-21. Phase 2 (camera and controls) was built on 2026-12-21 (v0.3.0), fixed after your iPad tests (v0.3.1 to v0.3.4) and approved on 2026-12-21. Phase 3 (base and economy) was approved on 2026-12-21; step 3a is published (v0.4.0), step 3b (v0.5.0) and step 3c (v0.6.0); the full Phase 3 test on the iPad is next.

## What is needed from you

All questions were answered on 2026-12-21.

### Device and schedule

| # | Question | Default | Your answer |
| --- | --- | --- | --- |
| 1 | Which iPadOS version is installed? (Settings > General > About) | Update to the latest | iPadOS 27.2.1 |
| 2 | How much free storage does the iPad have? | At least 2 GB | At least 30 GB |
| 3 | Do you have a GitHub account, and can the code be public? | Answered | Public, on GitHub Pages |
| 4 | What will you develop on: Windows, Mac, or only the iPad? | Claude Code on the web, so any device works | Claude Code on Windows |
| 5 | How many hours a week can you test and give feedback? | None: this sets the schedule | No fixed amount or time |
| 16 | Should each phase get a timebox, a rough time limit such as "about two weeks"? | Answered | No timeboxes |

### Before the game rules (Phases 2 to 4)

| # | Question | Default | Your answer |
| --- | --- | --- | --- |
| 6 | Is Red Alert 2 the base, with only a few Red Alert 3 ideas? | Yes | Yes. Take three ideas from Red Alert 3: separate factory queues, fog of war and unit abilities |
| 7 | Is it single-player only, or do you want to play with others: online, or offline with people nearby? Offline nearby play is hard in a web app, so answer this one early. | Single-player, built so online can be added || Single-player only |
| 8 | Is it only for you, or will you share it? | Only you and friends | Made for you, but anyone can install it from the link and play single-player |
| 9 | Which two factions should be built first? | Answered | Civil and Mechanical first, then Electrical and Chemical, then Tier 2 and Tier 3 |
| 10 | Are the Capstone superweapons in Version 1? | Answered | Yes, built in the last stage. A match setting can switch them off |
| 11 | How long should a match last? | 15 to 25 minutes | 12 to 20 minutes with two players, 15 to 30 with four (changed 2026-12-22; it was 15 to 25). Targets: no clock ends a match |

### Before art, AI and sound (Phases 5 and 6)

| # | Question | Default | Your answer |
| --- | --- | --- | --- |
| 12 | What art style? Two or three reference pictures help most. | Clean, detailed 3D models with a slightly stylized look, made in Blender (free), in each faction's colours | Detailed models in the style of your reference pictures (see "Art style"). No Blender connection is available, so Claude builds the models in code |
| 13 | What map setting: desert, snow, city, farmland? | Temperate farmland with a small town and salvage yards | Three maps: a city centre with snowy borderlands; a desert with a central lake and small towns; a city on four islands joined by bridges. Two four-player maps were added on 2026-12-22 (see "Maps") |
| 14 | How should the computer opponent feel: rushing, defensive, balanced? | Balanced, with Easy and Medium | Four levels: Easy, Moderate, Hard and Expert |
| 15 | What music and voice style, and in which language? | Our own or free-licensed (CC0 or CC BY) music, short English voice lines; nothing bought | Free-licensed music and short English voice lines. Every voice line can be replaced by your own recording; Claude gives the complete list on request (see "Sound") |

### From the Phase 1 results

| # | Question | Default | Your answer |
| --- | --- | --- | --- |
| 17 | How many tanks should the largest battle allow? | 300, or 500 if the 500-tank run passes | 500 (confirmed 2026-12-21, after the 500-tank run held 60 fps). Rechecked in Phase 4 with faction effects and Phase 6 with finished models; 300 is the fallback |
| 18 | Where should this plan be kept? | A file kept outside the repository | In the public repository, `docs/` |

### Throughout

Your iPad is the only real test device, so each build needs three things from you: the fps shown on screen (first and last minute), whether the iPad got hot, and what felt wrong. Test with your usual apps open in the background. A screen recording is best.

## Version 1 scope

The approved faction design has 53 buildings and 40 units across four factions. Version 1 builds all of it, but in stages (see "Build stages" under Phase 4), so there is a playable game long before the last unit is done. Anything not listed here waits for a later version.

| Area | Version 1 | Later versions |
| --- | --- | --- |
| Mode | You against one computer opponent, or a four-player match with three computers (2 against 2 or free-for-all); single-player only | Campaign |
| Maps | Five maps with salvage fields, plateaus, cliffs, ramps and mountains: three for two players, two for four (see "Maps"). Water blocks ground units; bridges cross it | More maps, map editor, navy |
| Factions | Civil, Mechanical, Electrical and Chemical Engineering, never mixed | More engineering disciplines |
| Units | Infantry, vehicles, mechs and one or two aircraft per faction (Appendix A) | Navy, heroes |
| Economy | Scrap from salvage fields, harvesters and refineries; Civil Quarry Pits; Mechanical wreck salvage | Capturable neutral buildings |
| Base | Build radius, power, three tech tiers, each faction's walls and defenses | Linked defenses beyond the Electrical fence |
| Powers | One Capstone superweapon per faction, Tier 3 (confirmed for Version 1) | Support powers |
| Controls | Touch gestures, pinch zoom, side buttons, unit groups, 14-button command bar, mouse | Custom button layout, keyboard shortcuts |
| Combat | Five damage types and five armor classes, crushing, veterancy, fog of war, Pillbox garrisons, transports | Garrisoning any building, disguise, sabotage |
| Difficulty | Easy, Moderate, Hard and Expert | Custom AI settings |
| Sound | Free-licensed music, short English voice lines that your own recordings can replace | More voices and languages |

A new idea goes to the later column by default. It enters Version 1 only if something of similar size comes out.

## Game design

Gather Scrap, power a base, build an army, and destroy the enemy HQ. The rules follow the genre, while names, art, maps and story are our own. The full design, with every building and unit, is in Appendix A. This section is the summary that the code is built around.

### Shared rules

All four factions share one economy, power grid and set of tech tiers, and each faction bends one rule in its favour. That keeps them easy to balance and easy to learn on a tablet.

- **Start:** 5,000 Scrap and an HQ. There is no mobile base vehicle.
- **Scrap** is the only currency. Harvesters haul it from salvage fields to a refinery: 500 Scrap a load, about a 40-second round trip.
- **Power** comes from power plants (+100 each; Electrical +150). Below 100% power, production runs 50% slower, powered defenses fire at half rate and the minimap goes dark. At 0 power, powered defenses shut off.
- **Build time** is 1 second per 60 Scrap before bonuses.
- **No builders** (your decision, 2026-12-22): a building starts going up as soon as it is placed, and repairs itself when told to, for every faction. Older text in this plan that mentions builders is replaced by this.
- **Tech tiers:**
  - Tier 1: HQ, power, refinery, barracks, vehicle factory, minimap tower, basic defenses, walls.
  - Tier 2 (needs the faction's Tier 2 lab): support vehicles, artillery, aircraft, heavy defenses.
  - Tier 3 (needs the Tier 3 lab): one or two elite units and the Capstone.
- **Capstone Project:** each faction's superweapon. Tier 3, 5,000 Scrap, 200 or more power, one per player. It charges for 6 minutes and every player sees the countdown.
- **Factions never mix.** No player can build another faction's units or buildings, even by capturing an HQ.

### Ideas taken from Red Alert 3

Red Alert 2 is the base. Three ideas come from Red Alert 3 (confirmed, question 6):

- **Separate factory queues:** each barracks, vehicle factory and airfield has its own queue, so extra factories build in parallel instead of speeding up one shared queue.
- **Fog of war:** areas your units and buildings can't see show the ground as last seen, without enemy units.
- **Unit abilities:** many units have one special action, used from the command bar's Ability button (see Appendix A).

### Maps

Version 1 has five maps with real terrain: plateaus with cliffs and ramps, and mountains. No map is flat. Layouts, start points and salvage fields are stored in `data/maps/`. Rules and build steps are in "Step 4A3 plan".

| Map | Players | Tiles | Setting | Layout |
| --- | --- | --- | --- | --- |
| 1. Snowline City | 2 | 192 × 192 | City and snow | Bases on snowy plateaus in opposite corners; a dense city in the centre splits the fighting into lanes |
| 2. Desert Lake | 2 | 224 × 144 | Desert | A central lake with land on both sides, two large plateaus with fields, small towns |
| 3. Island City | 2 | 180 × 180 | City | Four islands joined by eight bridges, each with a plateau |
| 4. Canyon Crossing | 4 | 240 × 160 | Canyon | Bases on plateaus in the corners, a river with four bridges, an island in the middle |
| 5. Timber Valley | 4 | 160 × 240 | Pine forest | A river with three bridges between two halves, with plateaus to hold on each side |

Maps 1 to 3 are the same turned half a turn; Maps 4 and 5 are mirrored both ways, so no start has an edge. Maps 1 to 3 come in step 4A3, Maps 4 and 5 in the four-player step, and all five get their finished look in Phase 6.

### Difficulty levels

| Level | How it plays (proposed) |
| --- | --- |
| Easy | Builds slowly, attacks late with small mixed squads, doesn't use abilities or the Capstone well |
| Moderate | Builds a full base, scouts, attacks in waves, uses abilities |
| Hard | Expands to more salvage fields, counters the units you build, attacks from more than one side, uses the Capstone |
| Expert | Plays like Hard with faster decisions and tighter timing, harasses harvesters, and retreats damaged units for repair |

No level gets hidden bonuses such as free Scrap or vision through fog (proposed): harder levels win by playing better.

### Art style

You supplied ten screenshots of another strategy game as a style reference (question 12). They are kept outside the public repository. We take the general look only; every unit, building, logo and screen is our own design.

- **Colour:** bold, saturated faction colours on every unit and building, readable at a glance against the ground.
- **Shapes:** chunky machines with slightly exaggerated proportions: big turrets, long barrels, heavy armour plates, visible panel lines, rivets, vents and hazard stripes.
- **Detail:** separate moving parts on every vehicle (hull, turret, barrel, hatches, rolling wheels, moving tracks, stepping legs), plus textures. Buildings have pads with hazard-striped edges and moving parts such as cranes, fans and lights.
- **Light:** warm, strong sunlight with long, sharp shadows.
- **Ground:** busy, believable detail: roads and crossings, crates, fences, sandbags, barrels, plants, rocks, snow and sand.
- **Effects:** big explosions with fire and lasting smoke, muzzle flashes, scorch marks and wrecks.

Claude builds the models in code, because no Blender connection is available, and checks them against the reference at normal zoom on the iPad. Detail is budgeted against the stress test: models must still pass when Phase 6 reruns it.

### Sound

- **Music and effects (as built in v0.28.0):** the game's own, made by code on the iPad (`src/audio/`), so no tracks or samples of others are used. `CREDITS.md` lists the rest.
- **Voice lines:** short English lines for units (selected, order given, attacking, under fire, destroyed) and for the base (construction complete, unit ready, low power, base under attack, Capstone ready and launched, salvage field empty). Each line is listed in `data/voice-lines.json` with an ID, the text, who says it and a file name.
- **Your recordings:** ask for the complete list at any time and Claude gives it, ready to record. Upload a file named after its ID (`.m4a` from the iPad's Voice Memos, or `.mp3`), and it replaces the placeholder without code changes. Until then, placeholder audio plays (proposed: made with a free offline speech tool), and every line also shows as text.
- **Safari rule:** sound starts from the first tap on Play, because iPadOS blocks audio until then.

### Damage by type and armor

Every weapon has one damage type and every target has one armor class. The percentage is how much damage lands. Values are whole numbers stored in `data/`.

| Damage type | Infantry | Light vehicle | Heavy (tanks, mechs) | Structure | Air |
| --- | --- | --- | --- | --- | --- |
| Ballistic (all-rounder) | 100% | 75% | 40% | 30% | 75% |
| Explosive (anti-armor, anti-building) | 60% | 100% | 110% | 125% | 0% |
| Electric (anti-machine) | 80% | 125% | 125% | 60% | 100% |
| Chemical (anti-infantry) | 150% | 60% | 40% | 50% | 25% |
| Flak (anti-air) | 25% | 25% | 10% | 0% | 150% |

Cost bands: infantry 100 to 600 Scrap, light vehicles 600 to 900, heavy vehicles 1,000 to 1,400, Tier 3 elites 1,800 to 2,400, buildings 300 to 2,000, Capstones 5,000.

### Factions at a glance

| Faction | Colours | Strength | Price it pays | Buildings / units | Capstone |
| --- | --- | --- | --- | --- | --- |
| Civil Engineering | Safety orange, concrete grey | Buildings cost 20% less, build 25% faster, have 30% more HP; Quarry Pits give passive Scrap; defenses can be built near any Civil building | Units cost 10% more; no mobile anti-air; weak late-game army | 15 / 9 | Seismic Strike |
| Mechanical Engineering | Gunmetal blue, brass | Vehicles and mechs self-repair out of combat; Machine Shop upgrades; mech Overdrive | Electric damage hits nearly its whole army at 125% | 13 / 10 | Wrecking Slug |
| Electrical Engineering | Electric yellow, navy | Power plants give +150; spare power speeds up defenses; lightning chains | Loses the most when power plants fall | 13 / 9 | Blackout Pulse |
| Chemical Engineering | Toxic green, violet | Infantry cost 15% less and train 25% faster; gas lingers; Corrode weakens targets | Buildings have 20% less HP; fewest defenses | 12 / 12 | Corrosion Plume |

The factions form a loose loop, each edge a slight edge (about 55 to 45), not a hard counter: Civil beats Electrical, Electrical beats Mechanical, Mechanical beats Chemical, and Chemical beats Civil. Civil against Mechanical and Electrical against Chemical are even.

### Rules the factions add to the engine

The faction design needs these systems beyond a basic RTS. Each one is a rules feature with its own tests.

| System | Used by |
| --- | --- |
| Passive income buildings | Civil Quarry Pit |
| Build radius from any building, not just the HQ | Civil Rapid Formwork |
| Garrisoned bunkers | Civil Pillbox (12 infantry) |
| Out-of-combat regeneration | Mechanical Field Maintenance, Chemical Bruiser and Apex Mutant, Catalyst Vats |
| Researched upgrades | Mechanical Machine Shop |
| Timed self-buffs with a cost | Mechanical Overdrive, Chemical Stim |
| Power surplus bonuses and blackout backup | Electrical Grid Surplus, Capacitor Bank |
| Chain damage to nearby targets | Electrical weapons |
| Disable effects (stun, switch off) | EMP Van, Blackout Pulse, Apex Mutant landing |
| Linked fences between pylons | Electrical Fence Pylon |
| Lingering area clouds and masks | Chemical gas, Scrubber Tower |
| Damage-taken debuff | Chemical Corrode |
| Slow effects and rubble | Concrete Pumper, Seismic Strike |
| Transports and burrowing | Sky Crane, Fume Carrier, Tunnel Boring Machine |
| Line-piercing shots | Railgun Carriage |
| Crushing and stepping on units | Compactor, Colossus Walker |
| Deployed stances | Hardhat dig-in, Hammerfall Walker brace |
| Wreck salvage | Mechanical Recovery Rig |

## Touch controls

The control scheme is based on screenshots of an existing iPad strategy app's guide, chosen by you. We use the ideas only. Wording, icons and layout are our own. That guide's step 1 is left out, so its step 2 is our step 1.

### Gestures

| Action | Gesture |
| --- | --- |
| Select a unit, press a button, move or attack | Tap with one finger |
| Select a group of units | Drag one finger to draw a box |
| Deselect, cancel an order, or cancel a build in the side panel | Hold one finger still for half a second |
| Same cancel action at an exact spot | Hold one finger, then tap the spot with a second finger |
| Move the map | Drag two or three fingers; the map follows them |
| Zoom in or out | Pinch or spread two fingers |
| Select all of one type on screen | Double-tap a unit, or use the Same type button |

How pinch and two-finger scrolling share the same fingers:

- With two fingers down, the point between them moves the map, and the gap between them sets the zoom. Both can happen in one motion, as in a maps app.
- Zoom only starts once the gap changes by more than about 10% from where the fingers landed. A straight two-finger scroll never zooms by accident.
- Three fingers always scroll and never zoom.
- Zoom stops at the close and wide view limits. The View size button still jumps straight to close, normal or wide.

Rules that prevent accidental orders:

- A touch becomes a drag once it moves about 10 points. Before that, it is a tap or a hold.
- A second finger landing during a drag cancels the box and starts moving or zooming the map.
- Lifting fingers after moving or zooming the map never gives an order.
- A hold shows a small filling ring, so you can see the cancel coming.

### Side buttons

A column at the left edge, with the build panel on the right.

| Button | What it does | When shown |
| --- | --- | --- |
| Main menu (top) | Leaves the match; "Resume" returns to it | Always |
| Menu | Opens or closes the pause menu | Always |
| View size | Chooses close, normal or wide view, even mid-battle | In a match |
| Help | Opens the controls guide | Always |
| Groups | Shows or hides the numbered group buttons | In a match |
| Production | Lights up while something is being built; tap to pause, resume or cancel | In a match |
| Commands (bottom) | Shows or hides the command bar | In a match |

### Unit groups

1. Tap Groups to show numbers 1 to 9.
2. Select units, then hold a number until its ring fills. The units are now that group.
3. Tap the number to select the group again. It stays green while selected.
4. Tap the number twice to jump to the group.

### Command bar

Select units first, then tap a command.

| Command | What it does | Type |
| --- | --- | --- |
| Ability | Uses the selected units' special action, such as dig in, brace, Overdrive, Stim, decon shower or EMP pulse | Immediate, or next tap for aimed abilities |
| Guard | Holds position, attacks enemies that come near, then returns | Immediate |
| Stop | Cancels the current order | Immediate |
| Scatter | Spreads the units out | Immediate |
| Force fire | Attacks the spot you tap, whatever is there | Next tap |
| Force move | Moves to the spot you tap, whatever is there | Next tap |
| Attack move | Moves there and fights anything on the way | Next tap |
| Move and guard | Guards the area you tap, or escorts the unit you tap | Next tap |
| Queue moves | Each tap adds a stop; tap the first stop to make a patrol loop; tap the button again to send them | Stays on |
| Same type | Selects that type on screen; tap twice for the whole map | Immediate |
| All on screen | Selects all fighting units on screen; tap twice for the whole map | Immediate |
| Next unit | Selects your next unit | Immediate |
| Home | Jumps to your base | Immediate |
| Last alert | Jumps to where the last alert came from | Immediate |

"Next tap" commands light up, apply to one tap, then switch off. Tapping a lit button cancels it. Loading and unloading transports and garrisons is done by tapping: select infantry, then tap the transport or Pillbox; select the transport and tap Ability to unload.

### Mouse

A connected mouse works alongside touch: left button to select and order, right button to cancel, scroll wheel to zoom.

### Changes from the reference app

| Reference app | Our game | Why |
| --- | --- | --- |
| The device ticks when a group is saved | A filling ring and a sound | The iPad 10th gen has no vibration |
| Keyboard button | Left out | Version 1 only needs typing for save names, where the iPad keyboard opens by itself |
| Game library button | Main menu button | There is only one game |
| View size by button only | Button plus two-finger pinch | Pinch is faster; the 10% start threshold keeps it from disturbing two-finger scrolling |
| Deploy button for the base vehicle | Ability button | We start with an HQ, and many units have abilities |
| Multiplayer with people nearby | Left out | Single-player only, your choice (question 7) |
| Guide step 1 | Left out | Your choice; the guide starts at its step 2 |

## Technical design

The game is a TypeScript web app with 3D drawn by Three.js. The rules run separately from the drawing, so a large battle can't freeze your touch controls.

```mermaid
flowchart LR
    A["Screen and touch, 60 fps<br/>Gestures, 3D world, 2D panels, sound"]
    B["Game rules, 15 updates a second<br/>Whole-number math only<br/>Economy, pathfinding, combat, fog, AI<br/>Runs in a background worker"]
    C["Saved on the iPad<br/>Game files for offline play, saved matches"]
    D["Game data files<br/>Factions, units, buildings, damage table, maps, AI plans"]
    A -- "commands: move, build, attack" --> B
    B -- "positions, health, events" --> A
    C --> A
    D --> B
```

### Repeatable results

The rules give the same result from the same commands every time, on any device. That makes bugs repeatable and allows replays and saved games that load the same on any device. Decimal math can round differently between devices and browsers, so the rules use whole numbers (fixed-point math) only.

- **Positions and distances** are whole numbers of sub-tiles, with 1,024 sub-tiles to a tile (`src/sim/fixed.ts`, built). Speeds are sub-tiles per update.
- **Angles** are whole numbers from 0 to 4,095 for a full turn. Sine and cosine come from a lookup table, never from `Math.sin` (to build in Phase 1).
- **Health, damage, costs and percentages** are whole numbers. Damage is base damage × percentage ÷ 100, rounded down. Faction bonuses such as "20% cheaper" are applied the same way. Square roots use a whole-number method (built).
- **Random numbers** come from our own seeded generator (`src/sim/rng.ts`, built). The seed is saved with each match.
- **Time** is the update count at a fixed 15 updates a second, never the system clock.
- **Order** is fixed: units are processed by ID, and each command is stamped with the update it applies to.
- **Checks:** the rules compute a checksum of the game state (built). Tests replay recorded commands and fail if any checksum differs; the golden checksum test changes only when rules change on purpose. A lint rule blocks `Math.random`, `Date`, `performance.now` and decimal math functions inside `src/sim/` (to build in Phase 1).
- **Drawing** may use decimals freely, because it only smooths what the rules decide and never feeds back into them.

### Tools

Every tool is free. Hosted services are used only on free plans with no payment method added.

| Need | Choice | Why |
| --- | --- | --- |
| Language and build | TypeScript, Vite | Catches errors early, fast builds; free and open source |
| 3D drawing | Three.js on WebGL 2 | Mature, and draws many copies of one model in one draw call; free and open source |
| 3D models | Built in code by Claude: Three.js shapes assembled into detailed models with separate moving parts, saved as glTF files by a script | No Blender connection is available to Claude; Blender (free) stays an option for you |
| Music | Free-licensed tracks (CC0, or CC BY with credit in `CREDITS.md`) | Nothing bought |
| Voice lines | A list in `data/voice-lines.json`: one ID, line of text and file name per line; placeholder audio until your recordings replace it | Your recordings drop in without code changes |
| Menus and panels | HTML and CSS | Sharp text and easy touch targets |
| Offline play | Service worker (vite-plugin-pwa) | Keeps all game files on the iPad |
| Saved games | IndexedDB, plus file export | Handles large saves offline |
| Tests | Vitest, Playwright (iPad WebKit and Chromium), run in GitHub Actions | Checks rules and screens on every change; free for public repositories |
| Hosting | GitHub Pages | Free for public repositories, with the secure link that installing needs |

## Performance budget

The limits are set for an iPad 10th gen running 20% slower than new. That reserve covers heat build-up during long matches and other apps running in the background. An iPad that is 20% slower takes 1.25 times as long per frame, so a fresh iPad must beat each frame-rate limit by 25% to pass.

| iPad 10th gen | As new | Planned as (80%) |
| --- | --- | --- |
| Chip | A14: 6-core CPU, 4-core GPU | 80% of measured speed |
| Memory | 4 GB, shared with iPadOS and other apps | Game uses at most 400 MB |
| Screen | 60 Hz, 2360 × 1640 | 3D drawn at a capped resolution scale (1.5 to 2) |

| Measure | Target | Limit | Pass on your iPad (with 20% reserve) |
| --- | --- | --- | --- |
| Frame rate in normal play | 60 fps | 45 fps | 56 fps or better |
| Frame rate in the largest battle | 45 fps | 30 fps | 37.5 fps or better |
| Time per rules update | 15 ms | 30 ms | 24 ms or less |
| Memory in use | 350 MB | 500 MB | 400 MB or less |
| Slowdown from heat, first to last minute of a 15-minute run | None | 20% | Under 20% (the reserve) |
| Units on the map | 300 | 500 | 500 at the battle pass rate (confirmed after Phase 1) |
| Download size | 60 MB | 100 MB | 100 MB or less |

Frame rates count only when measured in the last minute of a 15-minute run, when the iPad is warm. A 30 fps battery-saver setting is added in Phase 2 for long sessions.

Phase 0 reference point: 300 placeholder boxes at 60 fps, with rules taking 1 to 2 ms per update.

Phase 1 result (2026-12-21, iPad, usual apps open, resolution 2, shadows on): 300 tanks at 60.0 fps in every minute of 15, lowest second 60, rules 0.7 ms on average and 6 ms at most, about 15 draw calls and 21,000 triangles, graphics memory about 61 MB, no slowdown and no crash. 500 tanks (same day, same settings) also held 60.0 fps in every minute, with rules 1.0 ms on average and 5 ms at most, about 34,000 triangles and no slowdown. On both runs the iPad's checksum matched the build computer's exactly (1962410547 for 300 tanks, 1340616550 for 500), so the rules give identical results across devices. 60 fps is the screen's limit, so the true ceiling is higher still. Effects the factions add, such as gas clouds, chain lightning and Capstone blasts, are budgeted in Phase 4 and rechecked with the stress test.

## Phases

Eight phases lead to Version 1, and each ends with a build you can play or measure on the iPad. We move on only when its test passes.

```mermaid
flowchart TD
    P0["Phase 0: Setup (passed)"] --> P1["Phase 1: Stress test (passed)"]
    P1 --> G{"300 tanks at 37.5 fps<br/>in the last minute?"}
    G -- "no: simplify, retest" --> P1
    G -- yes --> P2["Phase 2: Camera and controls (passed)"]
    P2 --> P3["Phase 3: Base and economy"]
    P3 --> P4["Phase 4: Combat, in four build stages"]
    P4 --> P5["Phase 5: Computer opponent"]
    P5 --> P6["Phase 6: Art and sound"]
    P6 --> P7["Phase 7: Balance and polish"]
    P7 --> V1["Version 1 on iPad"]
```

If simplifying still leaves the stress test under the pass rate, we lower the battle size before Phase 2. A native app is not an option, because it needs a paid Apple account.

| Phase | What gets built | Your part | Passes when |
| --- | --- | --- | --- |
| 0. Setup (passed 2026-12-21) | Godot removed; web app, fixed-point rules worker, automatic tests, GitHub Pages, offline install | Install the app from the link | Opens in Airplane Mode. Result: passed, 60 fps with 300 boxes |
| 1. Stress test (passed 2026-12-21) | 300 simple tanks (box hull, turret, barrel) driving, avoiding each other and firing; angle table and lint rule; fps, memory and heat panel | Run it for 15 minutes with your usual apps open | 37.5 fps or better in the last minute, rules under 24 ms, memory under 400 MB, same seed gives the same result, no crash. Result: passed, 60 fps in every minute, rules 6 ms at most, no slowdown, no crash, same checksum as on the build computer |
| 2. Camera and controls (passed 2026-12-21) | Map, camera, pinch zoom, gestures, side buttons, selecting and moving the test tanks, unit groups, 30 fps battery-saver setting | Play with the controls for 10 minutes | No accidental orders, pinch and scroll never fight, and every gesture rule has an automatic test |
| 3. Base and economy | Scrap, salvage fields, harvesters, refineries, power, builders, construction, build radius, three tiers, saving; Civil and Mechanical buildings first | Build a full base from nothing | You reach Tier 3 without help, power shortages behave as designed, and a save reloads |
| 4. Combat | Units, damage table, crushing, veterancy, fog, garrisons, transports, abilities, command bar, Capstones, in the four build stages below | Fight set battles and try every command at each stage | Every unit has a job and a counter, every command works by touch, and the stress test still passes with faction effects |
| 5. Computer opponent | Building, scouting, harvesting, attack squads, Capstone use, Easy, Moderate, Hard and Expert, for each faction, on all five maps | Play five full matches | It plays every faction, finishes a match alone and beats a passive player |
| 6. Art and sound | Full-detail models with textures, hatches, rolling wheels, moving tracks and stepping legs, in each faction's colours and the reference style; finished look for all five maps; effects, music, voice lines ready for your recordings | Approve each faction's look | Units are recognizable at normal zoom, and a rerun of the stress test with finished models still passes |
| 7. Balance and polish | Tutorial, in-game controls guide, menus, settings, balance of the four-faction loop, bug fixes | Play ten matches; get one friend to try | No crash in ten matches, each matchup lands near 55 to 45, and the friend learns without you |

### Build stages inside Phases 3 and 4

The faction design is large, so it is built in four stages, in the order you confirmed. Each stage ends with a playable match against a simple scripted opponent.

| Stage | Content | Why this order |
| --- | --- | --- |
| A | Civil and Mechanical, Tier 1 buildings and units | The prototype's units already belong to them, and they cover buildings-first and balanced play |
| B | Electrical and Chemical, Tier 1 | Adds power play, chain lightning, gas and Corrode |
| C | All four factions, Tier 2: labs, artillery, support vehicles, aircraft, heavy defenses | Aircraft and Flak need every faction's anti-air in place |
| D | All four factions, Tier 3: elite units and Capstones | The biggest effects come last, once the base game is fun |

Phases 1 to 5 use plain placeholder shapes on purpose, each faction tinted with its colours. Rules change often there, and finished art would be redone. Full detail and textures arrive together in Phase 6.

There are no calendar dates or timeboxes, by your choice. Your testing time (question 5) sets the pace.

## How we work together

You decide and test; Claude designs, codes and checks. You don't need to write code, but you have the last word on every phase.

| You | Claude |
| --- | --- |
| Answer the questions above | Draft defaults for anything unanswered |
| Play each build on the iPad | Write the code, models, effects and tests |
| Say what is fun, unclear or unfair | Turn feedback into changes and re-balance |
| Approve the plan of each new phase, and of the four-player step | Report what works, what doesn't and what is left |

### Each work session

1. Name one goal, such as "harvesters return to the nearest refinery".
2. Claude builds it, runs the tests and publishes the new version to GitHub Pages.
3. Claude adds what to check to your test list and goes on with the next step. When you have time, you reopen the Home Screen app, accept "New version ready", play for ten minutes and report back.
4. We fix problems first, then save the version.

### Files that keep the project on track

- `01-HANDOFF.md`: current state, decisions and next task.
- `02-DEVELOPMENT-PLAN.md`: this plan, including the faction design.
- `SPEC.md`: the agreed rules, taken from this plan (Phase 3).
- `CLAUDE.md`: short working rules, such as test commands, the no-payment rule and the derated performance budget.
- `data/`: faction, unit, building and map numbers, so balance changes need no code.
- `CHANGELOG.md`: what changed in each build.

### Which Claude setup to use

Use one Claude Code session through Phase 4, because the core systems depend on each other. From Phase 5, a Claude Code Project can run separate threads for AI, art and sound at once, which uses up plan limits faster.

## Risks

The biggest risk is scope, not the iPad.

| Risk | Early sign | What we do |
| --- | --- | --- |
| The four-faction design is too big to finish | Stage A takes far longer than expected | Trim the least-needed Tier 2 units first, with your approval. Capstones stay in Version 1 |
| Too many features before the game is fun | New units requested before Phase 5 | Hold to the Version 1 table and Appendix A |
| Faction effects slow big battles | Gas clouds, chain lightning or Capstones drop fps | Cap active clouds and chain jumps, use simple particle effects, rerun the stress test in Phase 4 |
| Big battles run slowly | Stress test under 37.5 fps | Lower the unit limit and simplify effects and distant models |
| iPad overheats or drains fast | Fps drops more than 20% between the first and last minute | 30 fps battery-saver setting and fewer effects |
| Finished models undo the stress-test result | Phase 6 rerun under the pass rate | Simpler models at a distance, fewer triangles per vehicle and mech |
| One faction dominates | One side wins well over 55% of a matchup | Adjust numbers in `data/`; never add new rules to fix balance in Version 1 |
| Results differ between runs or devices | A replay checksum mismatch | Whole-number rules, lint rule, replay tests on every change |
| Units jam or take silly routes | Harvesters stuck at the refinery | Test pathfinding with crowds from Phase 1 |
| Computer opponent is dull or unfair | You win or lose the same way each time | Vary its attack plans; no hidden bonuses at any level, so Hard and Expert win by playing better |
| Five maps and four levels add work | A map or Expert holds up Version 1 | Map 1 and Easy to Hard come first; Expert is tuned last; Maps 4 and 5 come last, with the four-player step |
| Units jam on ramps and bridges | Armies queue for long at a ramp, or at a bridge on Map 3 | Automatic crowd tests on every map in step 4A3 |
| Four-player matches are too heavy | The 1,000-unit test is under 60 fps | Show the owner the numbers; the owner chooses |
| Touches are misread, such as a scroll that zooms or gives an order | Units move or the view jumps when you only scrolled | Automatic tests for each gesture rule; tune the hold time, drag distance and pinch threshold on the iPad |
| Saved games are lost | iPadOS clears the app's data, or the app is deleted | Export saves to the Files app |
| Something starts to cost money | A free limit is reached, or a tool asks for a card | Stop and pick a free alternative; never add a payment method |
| Private material ends up in the public repository | The reference guide or screenshots get committed | Keep them outside the repository; check before each commit |
| Art or names too close to Red Alert | A unit you would recognize at a glance, or a borrowed name such as "Tesla" | Redesign or rename it before it ships |

## Phase 3 plan: base and economy (approved 2026-12-21)

**Goal:** start a match with an HQ, a builder and 5,000 Scrap, and build a full base up to Tier 3 by touch. Harvesters gather Scrap on their own, power shortages slow you down as designed, and the match saves and reloads. Fighting between factions comes in Phase 4 and the computer opponent in Phase 5, so the other side is a still, passive base for now.

**Pass (from the phase table):** you reach Tier 3 without help, power shortages behave as designed, and a save reloads to the same match.

### What gets built

| Part | Details |
| --- | --- |
| Match start | New match screen: pick Civil or Mechanical. You start with the faction's HQ, one builder and 5,000 Scrap; the other faction's passive base stands in the far corner. The stress and controls tests stay in the Menu |
| Map 1 (first layout) | City and snow: a block of city streets in the centre that splits the map into lanes, snowy open ground and forests toward the corners, two start areas and eight salvage fields. Placeholder shapes; the finished look comes in Phase 6. Stored in `data/maps/map1.json` |
| Buildings | Every Tier 1 building of both factions, plus the Tier 2 and Tier 3 labs (Materials Testing Lab, Structural Research Center, Machine Shop, Proving Grounds). Footprints on the tile grid that block movement; routes around them update when one is placed or removed. Each has HP, a power value and a tier. Numbers in `data/factions/civil.json` and `mechanical.json` |
| Builders | Surveyor and Fitter. Pick a building from the build menu, place it, and the builder walks over and raises it. Several builders on one site build faster. Builders repair buildings (Surveyors 50% faster) |
| Build radius | A building's footprint must be within 6 tiles of one of your buildings. Civil's Rapid Formwork: defenses and walls within 12 tiles of any Civil building |
| Paying | Scrap drains while a building or unit is made and pauses at 0 Scrap. Build time is 1 second per 60 Scrap, with Civil's buildings 25% faster and 20% cheaper |
| Selling | Sell a building for half its cost back |
| Scrap and harvesting | Salvage fields hold Scrap and slowly grow back. Refineries come with a harvester. Harvesters drive to the nearest field, load 500 Scrap (Dump Hauler 600), return to the nearest refinery and repeat on their own: about a 40-second round trip. You can send one to another field. Quarry Pits add 150 Scrap a minute, at most 3 |
| Power | Plants give +100; other buildings use power. Below 100%: production runs 50% slower, the minimap goes dark, and powered defenses show as half rate (they start firing in Phase 4). At 0, powered defenses shut off |
| Tiers | Tier 2 needs the faction's Tier 2 lab; Tier 3 needs the Tier 3 lab. Locked cards in the build menu say what they need. Tier 2 and 3 units, defenses and the Capstone come in Phase 4 |
| Production | Separate queues for each barracks and vehicle factory (up to 20 of each unit since v0.8.1; it was 5 items). In this phase they make builders and harvesters, plus the Phase 1 test tank as a placeholder so you can try queues and rally points; the factions' fighting units come in Phase 4. Tap the ground with a factory selected to set its rally point |
| Defenses and walls | Placed and powered like other buildings; walls placed by dragging a line. They fire from Phase 4 |
| Build menu | A panel on the right with tabs for Buildings, Defenses and Units, showing cost, time and power on each card. Tap a card, then drag the see-through building where you want it (green fits, red doesn't), then tap the tick. Selecting a building shows its queue, Repair and Sell |
| Top bar | Scrap, and a power bar (made and used) that turns red during a shortage |
| Minimap | Bottom-left, on while you have a working minimap tower and enough power. Tap it to look there |
| Saving | The match saves itself to the iPad every minute and when you leave the app; Continue on the main screen reloads it. Works offline. A reloaded match carries on with the same checksum |

### Build order and test points

1. **3a, economy core:** match start, Map 1, placement, builders, power, Scrap, refinery and harvesters, top bar and build menu with a few buildings. Published for a short look on the iPad (placing buildings by touch is the riskiest part, so it gets checked early).
2. **3b, full Tier 1 to Tier 3:** every building listed above for both factions, tiers, labs, production queues, rally points, Quarry Pits, repair, sell, walls, minimap.
3. **3c, saving:** autosave, Continue, and the reload check. Then the full Phase 3 test on the iPad.

### Checks

- Unit tests: costs and build times, power shortage effects, the harvest loop (about 40 seconds), Quarry Pit income, tier locks, build radius, paying and pausing at 0 Scrap, selling, and save then reload giving the same checksum.
- Browser tests: place a building by touch, queue a unit, save and continue.
- The 500-tank stress test still holds 60 fps; the rules stay whole-number and repeatable.

### Your test at the end of Phase 3 (about 20 minutes)

Start a match as each faction, build to Tier 3, let harvesters run, build too few power plants on purpose and watch production slow, then close the app and Continue.

## Phase 4 plan: combat (approved 2026-12-21)

**Goal:** every unit, defense and Capstone of the four factions fights by the rules in Appendix A, with fog of war, veterancy, crushing, garrisons, transports and abilities, all by touch. Each stage ends with a match you can win or lose against a simple scripted opponent, and a Battle lab for set battles. The real computer opponent (building, scouting, difficulty levels) is Phase 5.

**Pass (from the phase table):** every unit has a job and a counter, every command works by touch, and the stress test still passes with faction effects.

### What gets built

| Part | Details |
| --- | --- |
| Weapons and armor | Each unit and defense gets one or two weapons in `data/` (damage, damage type, range, reload, shot speed, splash radius, targets ground and/or air). Damage lands by the damage-and-armor table above, in whole numbers. Shells fly as now; splash hurts enemies only (your own units are safe except from Force fire and Capstones) |
| Buildings in the fight | Buildings and walls take damage and are destroyed (wrecks block for a moment, then clear). Defenses aim and fire. Below 100% power, powered defenses fire at half rate; at 0 they shut off. Your units fire back at defenses automatically |
| Winning and losing | Destroy the enemy HQ to win (changed 2026-12-22). A victory or defeat screen shows match time, units lost and built, and buttons for a new match or the main menu. Losing your HQ loses, even with units left |
| Infantry | Smaller units that stand closer together, five per tile at most. They can't be crushed by other infantry; tanks with the crush rule (Compactor, Colossus Walker) drive over them |
| Veterancy | Units earn rank from the value of what they destroy: Veteran (+10% damage, +10% HP), Elite (+20%, +20%, slow self-heal). A chevron shows over the health bar |
| Fog of war | Each side sees only around its own units and buildings. Unseen ground shows as last seen, without enemy units; enemy buildings show as last seen. Minimap towers reveal a wide area. Fog lives in the rules, so the Phase 5 opponent can't cheat. The Battle lab can switch it off |
| Abilities | The command bar's Ability button runs the selected units' action: dig in, Demolition charge, Overdrive, Stim, decon shower, EMP pulse, brace, leap and others, each with its cooldown shown on the button |
| Garrisons and transports | Pillbox holds two infantry who add their fire; Fume Carrier, Sky Crane and Tunnel Boring Machine carry units. Load by selecting units and tapping the carrier; unload with Ability. A destroyed carrier drops or loses its load as the design says |
| Faction rules | Everything in "Rules the factions add to the engine" above, each with its own tests: regeneration, upgrades, timed buffs, power surplus, chain damage, disable, linked fences, gas clouds and masks, Corrode, slows and rubble, burrowing, piercing shots, crushing, deployed stances, wreck salvage |
| Air | Aircraft fly over walls, water and cliffs at their own height; only weapons that hit air can hit them; Flak defenses come alive. Each aircraft lands at its own pad or factory to rearm where the design says so |
| Terrain and maps | Step 4A3, planned below. Desert lake and island city with bridges. Water blocks ground units; bridges carry them (they can't be destroyed in Version 1). Laid out as plain shapes; finished looks in Phase 6. The main menu picks the map and both factions |
| Scripted opponent | A stand-in until Phase 5: the other base starts built up, trains a fixed mix of its faction's units and attacks your base along the shortest lane every few minutes, larger each time. It rebuilds nothing and never uses the Capstone before stage D |
| Battle lab | A menu screen for set battles: pick each side's faction and units (up to 250 a side), fog on or off, then fight on open ground or a map. Used for your tests and to check every counter in the matchups table |
| Look | Plain placeholder shapes in faction colours, as now: infantry as small figures, mechs on legs, aircraft as flat shapes with a shadow, gas as see-through green discs, lightning as bright lines, Capstones as a big flash and a marked area. Finished art is Phase 6 |
| Sound | Simple tones for firing, hits and explosions, kept quiet; real sound is Phase 6 |

### Build order and test points

The four build stages already agreed (A to D), with stage A split in three because it brings in the shared combat systems and the terrain. Each step is published for a short iPad check before the next starts.

1. **4A1, combat core (Civil and Mechanical, Tier 1):** weapons, damage table, infantry, Hardhat, Demolition Crew, Compactor, Rivetman, Exo Trooper, Strider, Bulwark; barracks train infantry instead of builders (builders were removed in v0.8.0); defenses fire; buildings are destroyed; victory and defeat; the scripted opponent; the Battle lab; the test tank leaves the build menu.
2. **4A2, battle systems:** fog of war, veterancy, crushing, the Pillbox garrison, the Ability button with dig in, Demolition charge and Overdrive, and Field Maintenance. (Vehicle repair was built ahead of this step, in v0.8.6, as a repair building.)
3. **4A3, terrain and maps:** 4A3a (levels, ramps, mountains, the new Map 1), then 4A3b (water, bridges, Maps 2 and 3). See "Step 4A3 plan" below.
4. **4B, Electrical and Chemical, Tier 1:** both factions' Tier 1 buildings and units; chain lightning, Grid Surplus, Fence Pylons, gas clouds and masks, Corrode, Stim, decon shower, the Fume Carrier; the main menu picks any faction. Stress test rerun with gas and lightning. Built in two parts: **4B1 Electrical** (v0.12.0), then **4B2 Chemical** (v0.13.0). Your decisions, 2026-12-22: the decon shower goes on Chemical's repair building; neither faction has a garrison.
5. **Four-player matches:** Maps 4 and 5, 2 against 2 or free-for-all (see "Step 4A3 plan"). Its own plan and approval.
6. **4C, Tier 2 for all four factions:** labs unlock artillery, support vehicles, aircraft and heavy defenses; air movement and Flak; Machine Shop upgrades, Thick Wall, Capacitor Bank, EMP Van, Recovery Rig wreck salvage, Concrete Pumper, Sky Crane (with the prefab Pillbox drop), brace, Crop Duster gas lines, Catalyzed Bruiser.
7. **4D, Tier 3 and Capstones:** Tunnel Boring Machine, Colossus Walker, Railgun Carriage, Apex Mutant, Catalyst Vats; the four Capstones with a 6-minute charge and a countdown every player sees, and a match setting to switch Capstones off. Final stress test with every effect.

### Checks

- Unit tests: damage by type and armor for every pair, splash, range and reload, building destruction and victory, veterancy, fog (what each side sees), crushing, garrisons, transports, each ability, each faction rule, aircraft against ground and Flak, bridges, Capstones; replays and saves still give the same checksum.
- A balance check in the rules tests: set battles of equal Scrap from the Battle lab run without the screen; each counter in the matchups table must win its fight, and no unit may be useless against every target.
- Browser tests: attack by touch, use an ability, load and unload a transport, win a short match, start a Battle lab fight.
- Stress test with faction effects (gas, chain lightning, splash, aircraft) at each stage: 500 units must still pass the frame-rate limits in the performance budget.

### Your tests in Phase 4

- **After each step (about 15 minutes):** a short list in the hand-off, such as fighting the scripted opponent with one faction and trying the new units and abilities in the Battle lab.
- **End of Phase 4 (about 40 minutes):** win a match with each faction against the scripted opponent, try every command and ability by touch, run each matchup once in the Battle lab, and run the 15-minute stress test with effects.

### Decisions (approved 2026-12-21 with the proposed answers in brackets)

1. **Winning:** destroy the enemy HQ. (Changed by you on 2026-12-22; it was every building except walls.) In four-player matches: a player is out when their HQ falls, and the last team standing wins.
2. **Unit limit:** the match holds 512 units. Split it as 250 per side, builders and harvesters included? (Yes; it keeps a full battle inside the 500 tested in Phase 1.)
3. **Splash on your own units:** should splash from your own weapons hurt your units? (No, except Force fire and Capstones, so crowded armies stay usable on a small screen.)
4. **Scripted opponent:** first attack after 4 minutes, then every 3 minutes, each wave larger? (Yes; tune after your first test.)
5. **The Phase 1 test tank:** remove it from matches once real units arrive in 4A1, keeping it for the stress test and tank battle? (Yes.)

## Step 4A3 plan: terrain and maps (your answers, 2026-12-22)

**Goal:** every map has real terrain (plateaus with cliffs and ramps, mountains, water, bridges) and is bigger than 128 × 128. Built before 4B. Map designs start from the owner's map brief; its reference pictures and PDF stay out of the repository.

### Your decisions

1. **High ground:** units on high ground fire 1 tile farther at targets on low ground.
2. **Plateaus hide nothing.** Sight works as in v0.9: a circle round each unit and building, whatever the level.
3. **Match length:** 12 to 20 minutes with two players, 15 to 30 with four. These are targets: no clock ends a match.
4. **Rock stops shots:** mountains and city blocks. (Until v0.9.1, shots pass over everything.)
5. **Map 3 is 180 × 180**, with shorter and wider bridges.

### Terrain rules

- **Levels:** each tile is low or high. Cliffs form where levels meet without a ramp, and block ground units. Shots pass over cliffs.
- **Ramps:** entered only from the two ends. No building on ramps or bridges; a building stands on one level.
- **Mountains and water** block ground units and building; aircraft fly over. Water doesn't stop shots. Bridges can't be destroyed in Version 1.
- **Rough ground** stops harvesters except the Scrap Crawler, and is never the only way to a field.
- **Shots and rock:** a unit or defense fires only with a clear line to its target. Without one, a unit with an attack order moves until it has one, and a unit or defense choosing for itself picks a target it can hit. Force fire at a point behind rock moves the unit too. Buildings and walls don't stop shots, as now. Artillery and aircraft fire over rock (since v0.19.0).

### Build steps

| Step | Content | Test on the iPad |
| --- | --- | --- |
| 4A3a (v0.10.0) | Maps with width and height; levels, ramps, mountains, rough ground; rock stops shots; the +1 range; large groups narrow at ramps and spread out again; raised ground on screen, with taps, rings, bars, range circles and shells at the ground's height; camera and minimap for rectangles; the new Map 1; choosing a map in the menu and the Battle lab (which keeps its flat ground) | Tap and build on a plateau, send 100 units up a ramp, shoot round a mountain, play a match, 200 against 200 |
| 4A3b (v0.11.0) | Water, lakes, bridges; armies crossing bridges both ways; Maps 2 and 3; field amounts and attack times tuned to 12 to 20 minutes on all three | Cross a bridge with 100 units, meet an army on one, a match on each new map |

New code doesn't assume two sides, so the four-player step can build on it.

### Measured on the draft maps (build computer, 2026-12-22)

| | v0.9.1 | Map 1 | Map 2 | Map 3 (192) | Map 4 |
| --- | --- | --- | --- | --- | --- |
| One route | 1.1 ms | 2.3 ms | 1.9 ms | 1.7 ms | 2.4 ms |
| 200 against 200, average / slowest update (66 ms available) | 2.9 / 24 ms | 6.7 / 35 ms | 5.6 / 34 ms | 5.7 / 26 ms | 7.1 / 29 ms |
| One soldier, base to base | 68 s | 109 s | 101 s | 97 s | 139 s |
| Half of 200 units, base to base | 99 s | 212 s | 161 s | 325 s (270 s at 180 × 180) | 289 s |

As built on Map 1 (v0.10.0): one route 1.3 ms; 200 against 200, 4.3 ms average and 25 ms slowest; half of 100 units base to base in 148 s against 109 s for one soldier (1.35 times); half of 200 in 163 s. The clear-line check for shots costs nothing measurable (4.0 ms average with it, 3.8 without, fighting in the city). No size has to shrink for speed; the iPad decides. Crowds at ramps and bridges are the weak point.

Maps 2 and 3 as built (v0.11.0), base to base: one soldier 101 s and 98 s, half of 100 units 124 s and 126 s (1.23 and 1.29 times). 200 against 200: at most 1.7 ms on average and 19 ms slowest. Two groups of 100 cross one bridge in opposite directions in 29 s. Map 3 differs from the draft: the terrace on each home island stands farther from the bridges, and the mountains between bridge ends are gone, because armies got stuck there.

### Checks

- Map tests: every HQ and field reachable by a wide vehicle, no single ramp or bridge as the only way, room for a base, equal starts, no field on a road.
- Half of 100 units arrive within 1.4 times one soldier's time on every map (v0.9.1: 93 s against 68 s).
- 200 against 200 on every map. The stress test's flat map and its checksum stay as they are: the new rules apply to matches only.
- **Saves:** matches saved before 4A3a stop loading, because Map 1 is replaced. Saves are stored more compactly.

### Four-player matches (approved 2026-12-23)

Maps 4 and 5: you and three computers, 2 against 2 or free-for-all, chosen in the menu. 250 units a player, 1,000 in all. Single-player only. 15 to 30 minutes is a target, with no clock.

1. **A player is out when their HQ falls,** and all their units and buildings go. The last team standing wins.
2. **A 2 against 2 goes on when your HQ falls.** You watch through your ally's eyes, win if they win, and can leave at any time.
3. **Allies** share what they see and never hurt each other. Each has their own Scrap, power and units.
4. **Colours:** units and buildings keep their faction's body colour. The trim, the edge of the health bar and the dot on the minimap show the player: you green, the others blue, red and yellow.
5. **From minute 25** the computers attack with everything they have, so matches end.

| Release | Content | Test on the iPad |
| --- | --- | --- |
| v0.14.0, speed test | Canyon Crossing in the Battle lab, 500 against 500, frame rate on the end screen | One tap, about 5 minutes |
| v0.15.0, four players | Teams, three computer players, both kinds of match, menu, colours, shared sight, end screen, saves; on Canyon Crossing | A match of each kind, your HQ falling, saving and continuing |
| v0.16.0, second map | Timber Valley, the push from minute 25, length tuned to 15 to 30 minutes | A match on each map, with its length |

If 1,000 units don't hold 60 fps on the iPad, the owner sees the numbers and chooses, for example fewer units a player in four-player matches. Until then the limit stays at 250.

Measured for v0.14.0 on the build computer, 500 against 500 on Canyon Crossing with fog: 5 to 6 ms an update on average and 22 ms or less in 99 of 100, with 66 ms available. Rules work that gives the same results (`isqrt` from a better first guess, fewer buckets searched for neighbours, routes built with less overhead) took off about a quarter.

## Next steps

- [x] Claude: remove Godot, set up the web app and publish it on GitHub Pages
- [x] You: install it and confirm it opens in Airplane Mode (passed 2026-12-21)
- [x] Both: agree the four-faction design (approved 2026-12-21)
- [x] You: choose the build order, Capstones and timeboxes (answered 2026-12-21)
- [x] Claude: build and publish the Phase 1 stress test (v0.2.0)
- [x] You: run it on the iPad for 15 minutes (passed 2026-12-21: 300 tanks at 60 fps)
- [x] You: answer questions 1 to 16 (answered 2026-12-21)
- [x] You: run the 500-tank test (passed 2026-12-21: 60 fps)
- [x] You: confirm the battle size: 500 tanks (2026-12-21)
- [x] Claude: publish the fix for the dark strip under the Home indicator (v0.2.1)
- [x] You: confirm the dark strip is gone (confirmed 2026-12-22, view 1180x820)
- [x] You: approve Phase 1 (2026-12-21)
- [x] Claude: plan Phase 2 (camera and controls) for your approval (approved 2026-12-21)
- [x] Claude: build and publish Phase 2 (v0.3.0); fixes from your iPad tests in v0.3.1 to v0.3.4 (formation moves, deeper top strip, 60-unit selection limit, messages clear the strip)
- [x] You: play with the controls on the iPad for 10 minutes, using the checklist in the hand-off
- [x] You: approve Phase 2 (2026-12-21)
- [x] Claude: plan Phase 3 (base and economy) for your approval (see "Phase 3 plan" above)
- [x] You: approve the Phase 3 plan (2026-12-21)
- [x] Claude: build and publish step 3a, the economy core (v0.4.0)
- [x] You: check 3a on the iPad (with the full Phase 3 test)
- [x] Claude: build and publish step 3b: production, rally points, repair, sell, walls, minimap (v0.5.0)
- [x] Claude: build and publish step 3c: autosave, Continue and the reload check (v0.6.0)
- [x] You: run the full Phase 3 test on the iPad and send feedback (2026-12-22)
- [x] Claude: plan Phase 4 (combat) for your approval (see "Phase 4 plan" above)
- [x] You: approve Phase 4 plan, with the proposed answers (2026-12-21)
- [x] Claude: build and publish step 4A1, the combat core (v0.7.0)
- [x] You: check 4A1 on the iPad (2026-12-22, with feedback)
- [x] Claude: publish the fixes from that feedback (v0.8.0): no builders, losing the HQ loses, routes, back rows, Force fire, red targets, no box while placing
- [x] Claude: queues of 20 per unit and no selection limit (v0.8.1)
- [x] You: check v0.8.1 on the iPad (2026-12-22: all passed except the back rows)
- [x] Claude: whole armies fight, the opponent repairs, slower repairs (v0.8.2)
- [x] You: check v0.8.2 on the iPad (passed 2026-12-22)
- [x] Claude: repairs always finish, anti-air defenses say so (v0.8.3); range circle while placing a defense (v0.8.4); walls are obstacles, broken only by Force fire, also for the computer (v0.8.5)
- [x] You: check v0.8.5 on the iPad (passed 2026-12-22)
- [x] You: decide who repairs vehicles without the Fitter: a repair building (2026-12-22)
- [x] Claude: repair buildings, the Motor Pool and the Repair Gantry (v0.8.6)
- [x] You: say go for 4A2, with Field Maintenance up to 100% (2026-12-22)
- [x] Claude: build step 4A2: fog of war, veterancy, crushing, Pillbox garrison, abilities, Field Maintenance (v0.9.0)
- [x] Claude: publish v0.9.0 (2026-12-22)
- [x] You: check v0.9.0 and the v0.8.6 repair buildings on the iPad (2026-12-22)
- [x] Claude: build v0.9.1 with your changes: patrols, pausing, garrisons, Overdrive, repair speeds
- [x] You: say yes to publishing v0.9.1 (2026-12-22)
- [x] You: check v0.9.1 on the iPad (2026-12-22: all passed)
- [x] Claude: routes use only what each side has seen (v0.9.2)
- [x] You: say yes to publishing v0.9.2 (2026-12-22)
- [x] You: answer the 4A3 plan's questions (2026-12-22)
- [x] Claude: step 4A3a, levels, ramps, mountains, rock that stops shots, the new Map 1 (v0.10.0)
- [x] You: say yes to publishing v0.10.0 (2026-12-22)
- [x] You: check v0.10.0 on the iPad (2026-12-22: passed; match length left as it is for now)
- [x] Claude: draw any number of buildings (v0.10.1)
- [x] You: say yes to publishing v0.10.1 (2026-12-22; the checks on GitHub failed, so it goes live with v0.11.0)
- [x] Claude: step 4A3b, water, bridges, Maps 2 and 3 (v0.11.0; match length and attack times left as they are, your choice)
- [x] You: say yes to publishing v0.11.0 (2026-12-22)
- [x] Claude: step 4B1, Electrical Tier 1 (v0.12.0)
- [x] You: say yes to publishing v0.12.0 (2026-12-22)
- [x] Claude: step 4B2, Chemical Tier 1 (v0.13.0)
- [x] Claude: plan the four-player step for your approval (approved 2026-12-23)
- [x] Claude: the 1,000-unit speed test (v0.14.0)
- [ ] You: run the speed test, and check v0.11.0, v0.12.0 and v0.13.0 on the iPad
- [x] Claude: four-player matches on Canyon Crossing (v0.15.0)
- [x] Claude: Timber Valley and match length (v0.16.0)
- [x] Claude: step 4C, part 1: artillery, heavy defenses, EMP Van, Capacitor Bank, Corroder, Catalyzed Bruiser (v0.17.0)
- [x] Claude: step 4C, part 2: Concrete Pumper, Recovery Rig and wrecks, Machine Shop upgrades, Thick Wall (v0.18.0)
- [x] Claude: step 4C, part 3: aircraft (v0.19.0)
- [x] Claude: step 4D, part 1: the four Tier 3 units and Catalyst Vats (v0.20.0)
- [x] Claude: step 4D, part 2: the four Capstones (v0.21.0)
- [x] Claude: Phase 5, part 1: the computer opponent with four levels (v0.22.0)
- [x] Claude: Phase 5, part 2: special units, flank attacks and raids on harvesters (v0.23.0)
- [ ] You: the end-of-Phase-4 test
- [x] Claude: Phase 6, part 1: detailed models for all units (v0.24.0)
- [x] Claude: Phase 6, part 2: textured ground, water, city and scenery (v0.25.0)
- [x] Claude: Phase 6, part 3: detailed buildings (v0.26.0)
- [x] Claude: Phase 6, part 4: fire, smoke and weapon effects (v0.27.0)
- [x] Claude: Phase 6, part 5: sound effects, music and voice lines (v0.28.0)
- [x] Claude: Phase 6, part 6: interface polish and the speed check (v0.29.0)
- [ ] You and Claude: Phase 7, tuning together

## Phase 5 plan: the computer opponent (2026-12-23, under the owner's approval in advance)

**Goal:** an opponent that starts with what you start with and plays by the same rules, at four levels, for every faction and map.

| Part | How it works |
| --- | --- |
| Fairness | Same HQ, same 5,000 Scrap, same prices, times and limits, and only what its side sees. Levels differ in how often it decides and how well |
| Base | Each decision looks at what stands and builds the first thing missing, so it recovers from any loss |
| Army | Trains by a weight for each unit; from Hard on, more of what beats the units it has seen |
| Attacks | Waves of a set worth that grow with each wave; Expert waits for a big army. Everything defends when the base is attacked |
| Part 2 (v0.23.0) | EMP Van, Fume Carrier, Tunnel Boring Machine, Sky Crane and Pillbox garrisons; attacks on the flank from Hard on; raids on harvesters by Expert; soldiers leave gas |
| Checks | Computers play each other on all maps and factions: each level beats the one below it, matches end in 15 to 30 minutes, rules stay under 24 ms |

## Phase 6 plan: art, sound and polish (2026-12-23, under the owner's approval in advance)

**Goal:** the finished look and sound, at 60 fps on the iPad 10th gen, all made by the game's own code.

| Part | How it works |
| --- | --- |
| Models | Built in code from blocks, wheels, tracks and barrels (`src/render/kit.ts`), so there are no files to download and nothing of anyone else's. Each kind of unit is one or two draw calls. 300 to 1,500 triangles each, about half from far away |
| Surfaces | Sixteen small pictures painted by code (`src/render/skins.ts`): panels, treads, glass, concrete, brick, rust and so on, with how much each shines |
| Movement | Wheels, tracks, legs, rotors and drills are turned by the graphics chip, which costs the main processor nothing |
| Ground | Painted textures for grass, sand, snow, rock, dirt and road that blend into each other; moving water; trees, bushes, ruins, lamps and wrecks beside the paths |
| Light | Warm sun, cool shade, shadows fitted to the view |
| Buildings | All of them with their own models, turning parts, smoke when damaged, and scaffolding while going up |
| Effects | Muzzle flashes, tracers, fire, smoke, sparks, dust behind vehicles, scorch marks |
| Sound | Effects and music made by code on the iPad; voice lines with placeholder audio until the owner records them |
| Checks | Every unit and building has a model within its budget; the 1,000-unit speed test on the iPad after the last part |

## Appendix A: faction design (approved)

Approved by the owner on 2026-12-21, including the Civil buff. This is a copy of the [faction design doc](https://claude.ai/artifact/FKAkJ371KxiSES9ZHXT7fd) as of that date. If the two ever differ, the newer one wins; update this appendix when the doc changes. All numbers are first drafts for playtesting and move into `data/` when built.

### Shared rules

All four factions run on the same economy, power grid and tech tiers, and each one bends one rule in its favour. That keeps them easy to balance against each other and easy to learn on a tablet.

- **Scrap** is the only currency. Every faction’s harvester hauls it from salvage fields to a refinery: one load is 500 Scrap, about a 40 s round trip. Players start with 5,000 Scrap, an HQ.
- **Power** comes from power plants (+100 each; Electrical +150). Most buildings use some. Below 100% power, production runs 50% slower, powered defenses fire at half rate and the minimap goes dark. At 0 power, powered defenses shut off.
- **Build time** is 1 s per 60 Scrap before bonuses (a 600-Scrap building takes 10 s).
- **No builders:** every structure goes up by itself once placed, and mends itself when told to (changed 2026-12-22). The unit entries for builders below are dropped; the Fitter's vehicle repair moved to a repair building (v0.8.6), the Process Tech's decon shower needs a new home in 4B.
- **Repair buildings** (your decision, 2026-12-22): Civil Motor Pool (800 Scrap, −30 power, 1,300 HP) and Mechanical Repair Gantry (1,000 Scrap, −30 power, 1,250 HP), both 3 × 3, Tier 1, after the vehicle factory. They mend own vehicles, mechs and harvesters within 9 tiles at 5% of full HP a second, for 25% of the price over a full repair. Electrical and Chemical need theirs in 4B.
- **Tech tiers**:
  - Tier 1: HQ, power, refinery, barracks, vehicle factory, minimap tower, basic defenses, walls.
  - Tier 2 (needs the faction’s Tier 2 lab): support vehicles, artillery, aircraft, heavy defenses.
  - Tier 3 (needs the Tier 3 lab): one or two elite units and the Capstone.
- **Capstone Project** is each faction’s superweapon: Tier 3, 5,000 Scrap, 200+ power, one per player. It charges for 6 minutes and every player sees the countdown.

#### Damage and armor

Every weapon has one damage type, and every target has one armor class. The percentage is how much damage lands.

| Damage type | Infantry | Light vehicle | Heavy (tanks, mechs) | Structure | Air |
| --- | --- | --- | --- | --- | --- |
| Ballistic (all-rounder) | 100% | 75% | 40% | 30% | 75% |
| Explosive (anti-armor, anti-building) | 60% | 100% | 110% | 125% | 0% |
| Electric (anti-machine) | 80% | 125% | 125% | 60% | 100% |
| Chemical (anti-infantry) | 150% | 60% | 40% | 50% | 25% |
| Flak (anti-air) | 25% | 25% | 10% | 0% | 150% |

Cost bands: infantry 100 to 600, light vehicles 600 to 900, heavy vehicles 1,000 to 1,400, Tier 3 elites 1,800 to 2,400. Buildings run 300 to 2,000, plus the 5,000 Capstone.

#### The four factions at a glance

| Faction | Colours | Strength (bends the rules) | Price it pays | Buildings / units |
| --- | --- | --- | --- | --- |
| Civil Engineering | Safety orange, concrete grey | Buildings cost 20% less, build 25% faster, have 30% more HP; Quarry Pits give passive Scrap | Units cost 10% more; fewest unit types; weak late-game army | 15 / 9 |
| Mechanical Engineering | Gunmetal blue, brass | Vehicles and mechs self-repair out of combat; Machine Shop upgrades | Electric damage hits nearly its whole army hard | 13 / 10 |
| Electrical Engineering | Electric yellow, navy | Power plants give +150; spare power speeds up defenses | Loses the most when power plants fall | 13 / 9 |
| Chemical Engineering | Toxic green, violet | Infantry cost 15% less, train 25% faster; gas clouds linger | Buildings have 20% less HP; fewest defenses | 12 / 12 |

### Civil Engineering: the builders

Civil Engineering wins by out-building everyone: the richest economy, the toughest base, and the power to raise defenses at the front line. Its army is small and pricey, so it fights from behind concrete and artillery.

**Faction traits**

- **Cheap, fast, tough buildings:** structures cost 20% less, build 25% faster and have 30% more HP.
- **Quarry Pits:** a passive Scrap trickle that no other faction has.
- **Rapid Formwork:** defenses and walls can go up anywhere within 12 tiles of any Civil building, not just near the HQ.
- **Weakness:** units cost 10% more, and there is no mobile anti-air unit.

**Buildings** (costs include the faction bonus)

| Building | Tier | Scrap | Power | What it does |
| --- | --- | --- | --- | --- |
| Site Office | 1 | Start | 0 | HQ. Everything else needs it. |
| Generator Yard | 1 | 480 | +100 | Standard power plant. |
| Batching Plant | 1 | 1,440 | -20 | Refinery; comes with one Dump Hauler. |
| Quarry Pit | 1 | 800 | -10 | +150 Scrap a minute with no harvesting. Max 3. Pays for itself in about 5 minutes. |
| Worker Camp | 1 | 320 | -10 | Barracks. |
| Heavy Equipment Depot | 1 | 1,440 | -25 | Vehicle factory. |
| Survey Tower | 1 | 640 | -40 | Turns on the minimap and reveals a wide area. |
| Concrete Wall | 1 | 24 a segment | 0 | Upgrades to Thick Wall (double HP) at Tier 2. |
| Pillbox | 1 | 400 | 0 | Machine-gun bunker (Ballistic). Two infantry can garrison it and add their fire. Works without power. |
| Flak Nest | 1 | 560 | -20 | Anti-air guns (Flak). |
| Materials Testing Lab | 2 | 1,200 | -50 | Tier 2 lab. |
| Helipad | 2 | 480 | -20 | Builds and rearms the Sky Crane. |
| Bastion Cannon | 2 | 960 | -40 | Heavy, long-range cannon (Explosive). The longest-range defense in the game. |
| Structural Research Center | 3 | 1,600 | -100 | Tier 3 lab. |
| Pile Driver Array | 3 | 5,000 | -200 | **Capstone: Seismic Strike.** A 6x6-tile quake: 2,000 damage to structures, 600 to units, and rubble that halves movement speed for 30 s. Capstones get no discount. |

**Units** (costs include the faction penalty)

| Unit | Tier | Scrap | Armor | Weapon | Role |
| --- | --- | --- | --- | --- | --- |
| ~~Surveyor~~ | | | | | Dropped with the builders. Civil buildings still mend 50% faster. |
| Hardhat | 1 | 130 | Infantry | Rifle (Ballistic) | Basic infantry. Can dig in: +50% armor, can’t move. |
| Demolition Crew | 1 | 440 | Infantry | Charges (Explosive) | Plants a charge on a building that blows 5 s later. Base raider. |
| Dump Hauler | 1 | 1,550 | Heavy | None | Harvester. Carries 600 Scrap instead of 500. |
| Compactor | 1 | 1,200 | Heavy | Cannon (Explosive) | Main battle tank: a heavy roller that crushes infantry it drives over. |
| Concrete Pumper | 2 | 900 | Light | Quick-set spray | Slows enemies in a cone by 50% for 5 s; also patches walls and buildings. |
| Rockfall Launcher | 2 | 1,300 | Light | Boulder lobber (Explosive) | Artillery. Outranges every enemy defense except the Bastion Cannon. |
| Sky Crane | 2 | 1,300 | Air | None | Heavy-lift helicopter. Carries one vehicle or five infantry, or drops a prefab Pillbox anywhere for 400 Scrap. |
| Tunnel Boring Machine | 3 | 2,200 | Heavy | None | Burrows to any explored spot in 15 s and surfaces with up to 8 infantry or 2 vehicles. |

### Mechanical Engineering: the machinists

Mechanical Engineering is the balanced faction: solid gun turrets at home and an army of walking mechs and mecha tanks that keep themselves running. It wins long fights by repairing and upgrading while the enemy bleeds.

**Faction traits**

- **Field Maintenance:** vehicles and mechs regain 1.5% HP a second after 10 s out of combat, all the way to full HP (your decision, 2026-12-22). Turrets do the same.
- **Machine Shop upgrades:** one-time research that improves every vehicle and mech.
- **Overdrive:** mechs can trigger +30% speed and fire rate for 8 s, at the cost of 20% of their HP, drained over the 8 s.
- **Weakness:** nearly the whole army is Light or Heavy armor, so Electric weapons hit it at 125%.

The prototype’s Rivetman and Bulwark move to this faction.

**Buildings**

| Building | Tier | Scrap | Power | What it does |
| --- | --- | --- | --- | --- |
| Assembly Hall | 1 | Start | 0 | HQ. |
| Combustion Plant | 1 | 600 | +100 | Standard power plant. |
| Salvage Mill | 1 | 1,800 | -20 | Refinery; comes with one Scrap Crawler. |
| Fitters’ Barracks | 1 | 400 | -10 | Barracks. |
| Fabrication Bay | 1 | 1,800 | -30 | Builds vehicles, mechs and Gyrocopters. |
| Gyro Tower | 1 | 800 | -40 | Turns on the minimap. |
| Steel Plate Wall | 1 | 30 a segment | 0 | Wall. |
| Rotary Cannon Turret | 1 | 600 | -15 | Spinning multi-barrel gun (Ballistic). Anti-infantry. |
| Flak Turret | 1 | 700 | -20 | Anti-air (Flak). |
| Machine Shop | 2 | 1,500 | -50 | Tier 2 lab. Researches Plated Armor (+20% HP, 1,000), Geared Transmission (+15% speed, 800), Autoloader (+15% fire rate, 1,200). |
| Twin Howitzer Turret | 2 | 1,100 | -35 | Two heavy barrels (Explosive). Anti-vehicle. |
| Proving Grounds | 3 | 2,000 | -100 | Tier 3 lab. |
| Grand Trebuchet | 3 | 5,000 | -200 | **Capstone: Wrecking Slug.** A giant counterweight engine hurls a steel slug anywhere on the map: 4,000 damage in a 3x3 area, enough to flatten almost any building. |

**Units**

| Unit | Tier | Scrap | Armor | Weapon | Role |
| --- | --- | --- | --- | --- | --- |
| ~~Fitter~~ | | | | | Dropped as a builder. Vehicles are mended at the Repair Gantry (v0.8.6). |
| Rivetman | 1 | 120 | Infantry | Rivet gun (Ballistic) | Basic infantry, best in groups. |
| Exo Trooper | 1 | 350 | Infantry | Launcher (Explosive) | Anti-vehicle soldier in a hydraulic exosuit. Takes 25% less Ballistic damage; slow. |
| Scrap Crawler | 1 | 1,400 | Heavy | None | Harvester on spider legs; crosses rough ground other harvesters can’t. |
| Strider | 1 | 600 | Light | Twin machine guns (Ballistic) | Fast two-legged mech. Anti-infantry; can fire at aircraft at half damage. |
| Bulwark | 1 | 1,000 | Heavy | Slug cannon (Explosive) | Main battle mecha tank: tracked walker. |
| Hammerfall Walker | 2 | 1,300 | Light | Mortar (Explosive) | Artillery mech. Must brace its legs before firing. |
| Gyrocopter | 2 | 1,000 | Air | Rockets (Explosive) | Anti-vehicle aircraft. |
| Recovery Rig | 2 | 800 | Heavy | None | Repairs nearby vehicles and salvages wrecks for 25% of their cost in Scrap. |
| Colossus Walker | 3 | 2,400 | Heavy | Twin cannons (Explosive) + flak (Flak) | Huge mech. Steps on light vehicles; hits ground and air. |

### Electrical Engineering: the grid

Electrical Engineering runs on surplus power: its plants make 50% more, and every spare unit of power makes its defenses deadlier. Its lightning weapons chain between targets and melt machines, but cutting its power cripples it.

The Arc Tower, Stormcoil Tank and Volt Rifleman fill the tesla tower, tesla tank and lightning-gun trooper roles. They carry new names because “Tesla Coil”, “Tesla Tank” and “Tesla Trooper” are unit names from Red Alert 2, and the game must stay original.

**Faction traits**

- **High-output plants:** Turbine Plants give +150 power, not +100.
- **Grid Surplus:** every 50 spare power gives powered defenses +5% fire rate, up to +25%.
- **Chain lightning:** Electric weapons jump to one or two nearby targets at half damage.
- **Weakness:** losing power plants shuts down Arc Towers, slows every queue, and removes the surplus bonus at once.

**Buildings**

| Building | Tier | Scrap | Power | What it does |
| --- | --- | --- | --- | --- |
| Main Substation | 1 | Start | 0 | HQ. |
| Turbine Plant | 1 | 600 | +150 | High-output power plant. |
| Smelter | 1 | 1,800 | -20 | Refinery; comes with one Induction Hauler. |
| Lineworker Depot | 1 | 400 | -10 | Barracks. |
| Motor Works | 1 | 1,800 | -30 | Vehicle factory; also builds Static Drones. |
| Signal Mast | 1 | 800 | -40 | Turns on the minimap. |
| Rewind Shop | 1 | 1,000 | -30 | Repair building (added in 4B1). |
| Fence Pylon | 1 | 100 | -5 | Links to other pylons within 5 tiles with a live fence. Blocks infantry and shocks vehicles that cross. |
| Arc Tower | 1 | 800 | -75 | Lightning tower (Electric). Chains to 2 extra targets. Needs power. |
| Spark Gap AA | 1 | 700 | -30 | Anti-air arcs (Flak). |
| Power Electronics Lab | 2 | 1,500 | -50 | Tier 2 lab. |
| Capacitor Bank | 2 | 1,000 | 0 | Keeps defenses running for 30 s during a blackout. Surge ability: +50% defense fire rate for 20 s, every 3 minutes. |
| High-Voltage Lab | 3 | 2,000 | -100 | Tier 3 lab. |
| Blackout Pulse Emitter | 3 | 5,000 | -250 | **Capstone: Blackout Pulse.** A 10x10-tile pulse deals 200 damage and switches off vehicles, aircraft, defenses and power plants for 20 s. |

**Units**

| Unit | Tier | Scrap | Armor | Weapon | Role |
| --- | --- | --- | --- | --- | --- |
| ~~Lineworker~~ | | | | | Dropped with the builders. |
| Volt Rifleman | 1 | 150 | Infantry | Lightning rifle (Electric) | Basic infantry. Short range; each hit jumps to one more target. |
| Coilgunner | 1 | 400 | Infantry | Magnetic rifle (Electric) | Long-range anti-vehicle soldier. |
| Induction Hauler | 1 | 1,400 | Heavy | None | Harvester with a magnetic lifter; unloads twice as fast. |
| Arc Rover | 1 | 600 | Light | Arc projector (Electric) | Fast raider. Chains through groups of infantry. |
| Stormcoil Tank | 1 | 1,000 | Heavy | Twin coils (Electric) | Main battle tank. Strong against mechs and vehicles. |
| EMP Van | 2 | 900 | Light | Pulse | Switches off vehicles and defenses within 4 tiles for 6 s. 30 s cooldown. |
| Static Drone | 2 | 800 | Air | Zapper (Electric) | Fast drone. Hunts aircraft and infantry. |
| Railgun Carriage | 3 | 2,200 | Heavy | Railgun (Explosive) | Very long range. Each shot pierces every unit in a line. |

### Chemical Engineering: the swarm

Chemical Engineering wins with numbers: cheap, fast-training masked infantry and chemically enhanced mutants, backed by gas that lingers on the battlefield. Its base is thin, so it has to attack early and keep attacking.

**Faction traits**

- **Mass infantry:** infantry cost 15% less and train 25% faster.
- **Lingering gas:** Chemical weapons leave clouds that deal 10 damage a second to unmasked infantry for 5 s. All Chemical infantry wear masks and are immune.
- **Corrode:** some weapons make the target take +25% damage from every source for 10 s. This is how a gas army cracks armor.
- **Weakness:** buildings have 20% less HP, there are only three defense types, and gas does little to tanks and mechs.

**Buildings**

| Building | Tier | Scrap | Power | What it does |
| --- | --- | --- | --- | --- |
| Process Control Center | 1 | Start | 0 | HQ. |
| Biogas Digester | 1 | 500 | +100 | Cheaper standard power plant. |
| Leach Refinery | 1 | 1,800 | -20 | Refinery; comes with one Slurry Tanker. |
| Muster Hall | 1 | 300 | -10 | Barracks. |
| Tanker Depot | 1 | 1,600 | -30 | Vehicle factory; also builds Crop Dusters. |
| Scrubber Tower | 1 | 800 | -40 | Turns on the minimap; clears enemy gas within 6 tiles. |
| Chain-link Fence | 1 | 20 a segment | 0 | Light wall. Cheap, but low HP. |
| Vapor Sprayer | 1 | 600 | -15 | Gas nozzle (Chemical) that sprays a cone and leaves a cloud. Anti-infantry. |
| Flare Stack | 1 | 700 | -20 | Flame jet into the sky (Flak). Anti-air. |
| Synthesis Lab | 2 | 1,500 | -50 | Tier 2 lab. Unlocks the enhanced infantry. |
| Catalyst Vats | 3 | 2,000 | -100 | Tier 3 lab. Infantry near it heal 1% HP a second. |
| Corrosion Plume Launcher | 3 | 5,000 | -200 | **Capstone: Corrosion Plume.** An 8x8-tile cloud for 30 s: 40 damage a second to unmasked infantry, 15 to vehicles and buildings, and Corrode on everything inside. |

**Units** (costs include the faction bonus)

| Unit | Tier | Scrap | Armor | Weapon | Role |
| --- | --- | --- | --- | --- | --- |
| ~~Process Tech~~ | | | | | Dropped as a builder. The decon shower is on the repair building, the Decon Bay (3 × 3, 1,000 Scrap, −30 power), built in 4B2. |
| Masked Trooper | 1 | 100 | Infantry | Carbine (Ballistic) | Basic infantry; fires at aircraft at half damage. |
| Sprayer | 1 | 200 | Infantry | Gas sprayer (Chemical) | Short-range cone. Deals triple damage to infantry hiding in garrisons and bunkers. |
| Acid Grenadier | 1 | 300 | Infantry | Acid grenades (Chemical) | Applies Corrode. The faction’s early answer to tanks. |
| Stim Runner | 1 | 150 | Infantry | SMG (Ballistic) | Fast enhanced scout. Stim ability: +50% speed for 6 s. |
| Slurry Tanker | 1 | 1,400 | Heavy | None | Harvester. |
| Fume Carrier | 1 | 700 | Light | None | Transport for 5 infantry. Can leave a gas trail behind it. |
| Catalyzed Bruiser | 2 | 600 | Infantry | Fists (Explosive) | Chemically enlarged brawler with triple infantry HP. Regenerates; can’t be run over. |
| Corroder | 2 | 1,000 | Heavy | Acid cannon (Chemical) | The only tank. Applies Corrode to vehicles and buildings. |
| Canister Mortar Truck | 2 | 1,000 | Light | Gas shells (Chemical) | Artillery. Each shell leaves an 8 s cloud. |
| Crop Duster | 2 | 900 | Air | Spray boom (Chemical) | Lays a line of gas along its flight path. |
| Apex Mutant | 3 | 1,800 | Heavy | Slam (Explosive) | Giant enhanced soldier. Leaps up to 6 tiles; landing stuns vehicles for 2 s. Regenerates. |

### Matchups

The factions form a loose loop: Civil beats Electrical, Electrical beats Mechanical, Mechanical beats Chemical, and Chemical beats Civil. Each edge is a slight advantage (about 55 to 45), not a hard counter, so a better player still wins.

| Matchup | Favoured | Why |
| --- | --- | --- |
| Civil vs Electrical | Civil | Rockfall Launchers and Bastion Cannons outrange Arc Towers, and Demolition Crews knock out the power plants Electrical depends on. |
| Electrical vs Mechanical | Electrical | Electric damage hits every mech and vehicle at 125%, and EMP Vans stall mech pushes. |
| Mechanical vs Chemical | Mechanical | Gas does only 40% to Heavy armor, and Field Maintenance repairs the chip damage. Chemical must land Corrode to win. |
| Chemical vs Civil | Chemical | Gas drifts over walls, Sprayers empty Pillboxes, and cheap infantry swarm Civil before its economy pays off. |
| Civil vs Mechanical | Even | Thick walls and Bastion Cannons against Bulwarks, Hammerfall Walkers and the Grand Trebuchet. |
| Electrical vs Chemical | Even | Chain lightning thins infantry blobs, but gas melts Volt Riflemen and Coilgunners. |

### Scope decisions

- **Names:** the factions keep their plain names: Civil, Mechanical, Electrical and Chemical Engineering.
- **Air and sea:** each faction gets one or two aircraft for now. There is no navy.
- **Older draft factions:** the Foundry Compact and Tideline Syndicate are retired. The Surveyor goes to Civil; the Rivetman and Bulwark go to Mechanical.
- **Unit names:** stay as drafted.
- **Mixing factions:** factions stay separate. No player can build another faction’s units or buildings, even by capturing an HQ.
