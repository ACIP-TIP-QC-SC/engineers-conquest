# Changelog

## 0.38.0: new menu pictures and loading screens

- **Main menu:** five new pictures by the owner, one for each faction and one of all four engineers. They stand still:
  the moving ones of v0.37.0 are gone.
- **Loading screens:** eight new drawings of the same vehicles. The vehicle's name below them is smaller, clear of the drawing.
- The game takes about a third of the space it took on the iPad. No rules changed, and saved matches still load.

## 0.37.0: menu pictures and loading screens

- **Main menu:** new pictures by the owner. With no saved match it shows the engineers of all four factions; with one it
  shows that match's faction, and that picture moves.
- **Opening the app** now always leads to the main menu. Without a saved match it used to start one at once.
- **Loading screens:** eight drawings of vehicles, two for each faction. One shows for three seconds or more when the app
  opens, the next one each time, and one of your faction when a match starts, goes on or starts again. The match waits
  behind it. The Battle lab and the Controls test start without one.
- All of it is stored on the iPad with the game and works offline. No rules changed, and saved matches still load.

## 0.36.1: the app opens with a running match for every faction

- **Fixed:** with Electrical or Chemical as the last side played and no saved match, the app opened on a battlefield
  where nothing moved, until a new match was started. It now opens with a running match for them too.

## 0.36.0: plainer menus and panels

- **The look:** flat painted panels in one green-grey instead of brushed steel, bolts, hazard tape, squared paper and
  shiny buttons. The faction's color now means one thing: the main button, or a command waiting for its tap. What is
  switched on is a light plate with dark letters.
- **Main menu:** fills the screen, with a picture from the game of the faction you play, and one line for each choice.
  Save now shows only when there is a match to save.
- **Skirmish setup and Battle lab** fill the screen too. Players stand in a table with a line for each of the eight
  places, the map has more room, and the options say what they do in one short line each.
- **On the battlefield** the buttons, commands, minimap, Scrap and panels join the edges of the screen instead of floating
  as separate tiles.
- **Paused:** settings in rows. The stress test's buttons show only while the Stress panel is on.
- **Help** is sorted into eight topics.
- Text uses Barlow, the wider sister of the letters on the buttons.
- No rules changed, and saved matches still load.

## 0.35.0: faster big battles

- **Drawing** a crowded battle takes the graphics chip about a quarter of the model work it took before. Shadows and far
  crowds use plainer models, models share their corners, and only what is in view is sent. The look stays the same.
- **Rules** take about a third less time in the 1,000-unit fight. Every battle plays out exactly as before.
- When the frame rate stays below 56, the picture first becomes slightly less sharp, and only then do models become
  simpler. Sharpness comes back when the fight calms down. The speed test now does this too, keeps its models, and its
  end screen says how far the sharpness went down.
- No rules changed, and saved matches still load.

## 0.34.0: maps for five, six and eight players

- **Crater Basin** for five: dark lava ground, bases in a ring, and a green plateau with a crater lake in the middle.
- **River Delta** for six: a base between each two arms of the river, bridges to both neighbors, and an island with four fields.
- **Grand Junction** for eight: autumn country round a city where the roads of all eight bases meet.
- **Units:** a match holds 1,000 in all, shared out equally: 200 each with five players, 166 with six, 125 with eight.
  With up to four players it stays 250 each.
- **Speed:** when a building goes up or comes down, routes are worked out again only where the map changed. The slowest
  updates of the rules take less than half as long, on the older maps too. Results are the same to the last unit.
- Saved matches still load.

## 0.33.0: the skirmish setup screen and match options

- **Skirmish setup** replaces the list of choices in the main menu. One row for each player: who plays there and how
  well (or Closed), Side, Color (8), Start and Team (Alpha, Beta, Omega, Epsilon, Gamma, or none). The map is chosen
  in a list that can be sorted by name or by players, and its picture shows who starts where.
- **Game types:** Battle (teams by hand), Free for all, and Team alliance (two even teams).
- **Options:** Short game, Crates appear, Superweapons, Build off allies, Destroyable bridges, Instant capture, Game
  speed (Slow, Medium, Fast) and Credits (2,500 to 20,000).
- **Crates** fall on parachutes. The first ground unit to reach one opens it: Scrap, a gift for the units near it,
  repairs, a look at the enemies, or a new unit.
- **Destroyable bridges** fall after a lot of Force fire or Capstone strikes, with everything on them.
- **Instant capture off:** a player fights on without an HQ until the last building but walls is gone, and can start
  no new ones.
- Units and buildings wear the color chosen for each player in every match, also in a match of two.
- Your choices from the old menu carry over, and saved matches still load.

## 0.32.0: Engineers and tech buildings

- **Engineers**, a new unit for every faction, trained at its barracks for 400 Scrap: unarmed, each dressed and equipped
  as an engineer of their field. They repair buildings for free, 24 HP a second; Civil Engineers 36.
- **Tech buildings** stand on every map and belong to nobody at first. Only an Engineer can occupy one, one Engineer in
  each: the **Tech Oil Derrick** makes Scrap grow back faster in the fields your harvesters work, the **Tech Hospital**
  heals your soldiers near it, and the **Tech Outpost** repairs your vehicles near it, as a repair building does.
- A tech building can't be destroyed: shot down to nothing, its Engineer is driven out and it is free again.
- The computer players train Engineers, occupy tech buildings and repair their bases with them.
- Three new voice lines, for a tech building taken and lost. Saved matches still load; tech buildings come with a new match.

## 0.31.1: units no longer stop moving

- **Force fire could stop the whole match.** With a unit without a weapon among those selected (a harvester, Sky
  Crane, Tunnel Boring Machine, EMP Van, Recovery Rig or Fume Carrier), or with a Gyrocopter or Static Drone sent to a
  spot far away, the rules hit an error in every update from then on. Units still answered, but nothing moved. Units
  without a weapon now carry on with what they were doing, and aircraft fly there.
- A saved match that stopped this way goes on again with Continue.
- **An army spread over the map** no longer waits for its farthest units: those at the front could stand still for more
  than a minute after an order. Units far apart now set off at once, as groups of their own.
- Should the rules ever hit an error again, the game says so and keeps the last good save.

## 0.31.0: volume sliders, enemy health bars, more trees, and a longer Bastion Cannon

- **Volumes:** Music, Sound effects and Voices are sliders from Off to 100%. Your old setting carries over.
- **Enemy units and buildings** always show their health bar while you can see them. Enemy walls show it once damaged.
- **Bastion Cannon:** 20% more range (15.6 tiles instead of 13), and it sees far enough for it. It can't fire at
  anything within 3 tiles of its walls. Placing or tapping it shows both circles: orange for its reach, red for too close.
- **Timber Valley:** about 1,300 more trees, alone and in small groves. Units go round them, nothing can be built on
  them, and shots pass over them. The main ways for armies stay open.
- Saved matches still load.

## 0.30.0: a new look and sound

- **Infantry** rebuilt: every soldier is an engineer of their field, with the clothes, tools and gear of the trade.
- **Mechs, vehicles, aircraft and buildings** with far more detail, bevelled edges, and shade where parts meet.
- **Ground, trees, rocks and snow** are sharper and richer.
- **Effects:** moving pictures for explosions, acid, fire and lightning; shots glow.
- **Interface:** steel panels, picture cards, a new typeface, faction emblems and colours, a blueprint minimap.
- **Sound effects** rewritten: guns, explosions, metal, lightning, engines and mech steps.
- When the frame rate stays below 50 for four seconds, models become simpler until the next match.
- No rules changed, and saved matches still load.

## 0.29.1: roads that meet carry on

- Where two roads meet end to end, as on the bridges of Timber Valley and Canyon Crossing, they no longer fade out in
  the middle. No rules changed, and saved matches still load.

## 0.29.0: interface polish (art and sound, part 6; completes Phase 6)

- **Pictures** of every building and unit on the build cards, in the building panel and in the Battle lab, taken from
  the game's own 3D models.
- **Maps** show a small picture of their ground when you choose one.
- **Icons** on the command bar and the buttons on the left, with their names still below.
- Panels and buttons look like steel plates; the panels of the match no longer cover the menus.
- The build list can be scrolled with a finger when it is longer than the screen.
- Roads fade into the ground at their ends instead of stopping with a straight cut.
- No rules changed, and saved matches still load.

## 0.28.0: sound effects, music and voices (art and sound, part 5)

- **Sound effects** for every weapon, hit, explosion, collapse, engine, building site and Capstone, placed left or
  right and near or far by where you look. Wind, water, birds and gulls fit each map.
- **Music** of the game's own, one tune for each faction, that changes from calm to battle with the fighting.
- **Voices:** 77 lines for the crews of the four factions and the site office, for now spoken by a free speech tool.
  Your own recordings replace them one by one.
- **Menu:** Music, Sound effects and Voices with Off, Low, Mid and Full, and Captions that show every line as text.
- All effects and music are made on the iPad by the game's code, so they add almost nothing to the download. The voices
  add 0.7 MB. No rules changed, and saved matches still load.

## 0.27.0: fire, smoke and weapon effects (art, part 4)

- **Explosions** with a flash, fire, smoke, sparks, flying pieces and a scorch mark that stays for a while. Large
  buildings come down in several blasts and a ring of dust; aircraft fall burning.
- **Every kind of shot looks different:** tracers, shells that trail smoke, lobbed artillery, blue bolts, acid that
  splashes, and flak that bursts in the air.
- **Damage shows:** buildings and vehicles smoke below 60% health and burn below a third or less.
- **Life in the base:** chimneys smoke, vats steam, and building sites spark while they are worked on.
- **Driving** raises dust and leaves tracks of treads and tyres on open ground, not on streets.
- Detail: Simple draws fewer puffs and no tracks. No rules changed, and saved matches still load.

## 0.26.0: detailed buildings (art, part 3)

- **All 58 buildings have their own detailed model:** a site office with a tower crane, a foundry with a gear clock,
  coils and insulators, acid pools and tanks, and four Capstones you can tell apart at once.
- **They work:** fans, gears, dishes and rings turn, windows and lamps are lit, and defense guns swing round smoothly
  and kick back when they fire. A pulse puts out the lights and stops everything.
- **Construction:** a building grows layer by layer inside its scaffolding.
- **Walls join up** along straight lines, corners and crossings, in the style of each faction.
- **Placing:** the see-through building is now its real model on a green or red plate.
- Buildings outside the view aren't drawn at all. No rules changed, and saved matches still load.

## 0.25.0: detailed landscapes (art, part 2)

- **Every map has its own country:** snow and pines, desert and dry brush, green river land, red canyon rock, an island
  city in the sea, and a timber valley. Each has its own light and sky.
- **Ground you can look at closely:** grass, gravel, rock and paving blend into each other, and cliffs have rounded rims.
- **Water** moves, shines, and gets lighter toward the shore.
- **Roads, streets and a city** with buildings of several kinds, landmarks, and bridges with railings.
- **Trees, bushes, rocks, reeds and grass** beside the paths, and heaps of scrap on the salvage fields.
- The ground goes on past the edge of the map, so there is no more empty border.
- The setting **Unit detail** is now called **Detail**, and Simple makes the landscape lighter too.
- No rules changed, and saved matches still load.

## 0.24.0: detailed units (art, part 1)

- **All 36 units have their own detailed model** instead of plain boxes: road rollers with a steel drum, a dump truck
  full of scrap, a cement mixer with a turning drum, walking mechs, coil tanks, tankers, drones and masked soldiers.
- **They move:** wheels roll, tracks run, legs walk, rotors and the drill turn, and guns kick back.
- **Surfaces:** painted panels, vents, treads, glass, rust and hazard stripes, with shine and dust.
- **Sharper shadows:** they are fitted to what you see, so they are finest close up.
- **Menu > Stress panel > Unit detail:** Full or Simple. From far away units are always drawn in the simple version.
- Units outside the view aren't drawn at all. No rules changed, and saved matches still load.

## 0.23.0: the computer opponent, part 2 (tactics)

- **Attacks from two sides:** Hard and Expert send their quickest units round the flank while the rest come straight.
- **Raids:** Expert sends a few quick units after your harvesters.
- **Special units:** the computer now uses EMP Vans, Fume Carriers, Recovery Rigs, Sky Cranes that set down
  Pillboxes, Tunnel Boring Machines that come up behind your HQ, and Demolition Crews.
- **Garrisons:** its soldiers man its Pillboxes, from Moderate on.
- **Danger:** on Hard and Expert, units run from a marked Capstone strike and out of gas.
- Matches saved by 0.10.0 and later still load.

## 0.22.0: the computer opponent, with four levels

- **Easy, Moderate, Hard and Expert**, chosen in the New match menu for every computer in the match.
- **A fair opponent:** it starts with an HQ and 5,000 Scrap like you, pays the same prices and sees only what
  its side sees. The levels differ only in how well they play.
- **It builds a real base:** economy first, then an army, defenses, labs and its Capstone, and it builds again
  what you destroy.
- **Hard and Expert** take more salvage fields and train what beats the units they have seen. Expert saves its
  army for big attacks and sends damaged vehicles home for repair.
- It uses Overdrive, Stim and Surge, scouts, and goes after whoever attacks its base.
- **The main menu** is wider, so that everything fits without scrolling on maps for four too.
- Matches saved by 0.10.0 and later still load, with the simple opponent they started with.

## 0.21.0: Tier 3, part 2 (Capstones)

- **Capstones:** each faction's great weapon, for 5,000 Scrap after the Tier 3 lab. It charges for
  6 minutes while every player sees the countdown, then strikes any spot on the map. The square it will
  hit is marked for 4 seconds, and it hurts the owner's own units and buildings too.
- **Civil:** Pile Driver Array. Seismic Strike breaks buildings and leaves rubble that slows for 30 seconds.
- **Mechanical:** Grand Trebuchet. Wrecking Slug flattens almost any building.
- **Electrical:** Blackout Pulse Emitter. It switches off vehicles, aircraft, defenses and power plants for
  20 seconds.
- **Chemical:** Corrosion Plume Launcher. A cloud of acid for 30 seconds.
- **An HQ** loses at most half of its health to one strike, so a Capstone alone never ends a match.
- **New match** has a Capstones switch, On or Off.
- **The computer** saves for its Capstone from minute 16 and uses it on your most valuable buildings.
- Matches saved by 0.10.0 and later still load.

## 0.20.0: Tier 3, part 1 (elite units)

- The Tier 3 labs now unlock one elite unit for each faction.
- **Civil:** the Tunnel Boring Machine burrows to any spot you have explored in 15 seconds, and comes up
  with up to 8 soldiers or 2 vehicles.
- **Mechanical:** the Colossus Walker fires at the ground and at aircraft at the same time, and steps on
  soldiers and light vehicles.
- **Electrical:** the Railgun Carriage reaches 12 tiles, and its beam goes through every enemy on its line.
- **Chemical:** the Apex Mutant leaps up to 6 tiles, stuns the vehicles where it lands, and heals by itself.
- **Catalyst Vats** heal your soldiers near them.
- **The computer** builds its Tier 3 lab after 12 minutes and trains these units.
- Matches saved by 0.10.0 and later still load.

## 0.19.0: Tier 2, part 3 (aircraft)

- **Aircraft** for all four factions. They fly over walls, water, cliffs and mountains, and only weapons
  that hit aircraft can hurt them. The Flak Nest, Flak Turret, Spark Gap AA and Flare Stack now have work.
- **Civil:** the Helipad makes the Sky Crane, which carries one vehicle or five soldiers, or sets a
  finished Pillbox down anywhere for 400 Scrap.
- **Mechanical:** the Gyrocopter fires rockets at vehicles and buildings.
- **Electrical:** the Static Drone is fast and hunts aircraft and soldiers.
- **Chemical:** the Crop Duster flies over its target and back, leaving a line of gas.
- **Artillery** now fires over mountains and city blocks.
- **The computer** trains aircraft, and builds anti-air defenses when it sees yours.
- Matches saved by 0.10.0 and later still load.

## 0.18.0: Tier 2, part 2

- **Civil:** the Concrete Pumper sprays quick-set concrete that halves enemies' speed for 5 seconds, and
  patches damaged buildings and walls for free. The Thick Wall has twice the HP; draw it over Concrete
  Walls to thicken them at once.
- **Mechanical:** the Recovery Rig mends vehicles near it and takes wrecks apart for a quarter of their
  price. The Machine Shop researches Plated Armor (+20% health), Geared Transmission (+15% speed) and
  Autoloader (+15% fire rate) for every vehicle and mech.
- **Wrecks:** destroyed vehicles leave a wreck for a minute, on every side.
- Matches saved by 0.10.0 and later still load.

## 0.17.0: Tier 2, part 1

- **Tier 2 labs now unlock things.** Cards say which lab is still needed.
- **Civil:** Rockfall Launcher (artillery) and Bastion Cannon (the longest-reaching defense).
- **Mechanical:** Hammerfall Walker (artillery mech that braces before it fires) and Twin Howitzer Turret.
- **Electrical:** EMP Van (Pulse switches off enemy vehicles, mechs and defenses near it for 6 seconds) and
  Capacitor Bank (30 seconds of backup power for defenses, and Surge: defenses fire 50% faster for 20 seconds).
- **Chemical:** Catalyzed Bruiser (heals by itself, can't be run over), Corroder (a tank whose acid corrodes)
  and Canister Mortar Truck (artillery whose shells leave gas for 8 seconds).
- **The computer** keeps three harvesters, builds its Tier 2 lab after minute 7 and trains what it unlocks.
- Matches saved by 0.10.0 and later still load.

## 0.16.0: Timber Valley

- **Timber Valley**, the second map for four players: a tall pine valley with a river across the middle,
  three bridges, and plateaus to hold on both banks. In 2 v 2 your ally has the other base on your bank.
- **From minute 25** of a match of four, the computers attack with everything they have, so matches end.
- Matches saved by 0.10.0 and later still load.

## 0.15.0: four-player matches

- **Canyon Crossing for four players**: pick it in the main menu, then **2 v 2** with a computer ally or
  **Free for all**, and a faction for each of the three computers.
- **Allies** share what they see, don't hurt each other, and don't trigger each other's gas or fences.
  Move & guard on an ally's unit escorts it.
- **Player colors** on roofs, turrets, helmets, health bar edges and the minimap: you are green, your
  ally blue, the others red and yellow. Unit and building bodies keep their faction's color.
- **A player whose HQ falls is out**, and what they had left goes too. In 2 v 2 the match goes on when
  yours falls: you watch your ally, win if they win, and can leave at any time.
- The end screen shows all four players. Matches of four are saved and continued like the others.
- Each computer player attacks the nearest enemy base.
- Matches saved by 0.10.0 and later still load.

## 0.14.0: the 1,000-unit speed test

- **Canyon Crossing**, the first map for four players, is in the Battle lab: four bases on plateaus, a
  river with four bridges, and an island with two fields in the middle. The lab holds up to 500 units
  a side on it. Four-player matches themselves come next.
- **Speed test: 1,000 units**, a button in the Battle lab: 500 against 500 with gas, lightning and fog
  of war. Both armies attack by themselves.
- **After every Battle lab fight** the end screen shows the frame rate: the average and the slowest
  second.
- The rules take about a quarter less time in a battle that large, with exactly the same results.
- Matches saved by 0.10.0 and later still load.

## 0.13.0: Chemical Engineering

- **The fourth faction, Chemical Engineering** (Tier 1): 12 buildings and 6 units, among them the
  Masked Trooper, Sprayer, Acid Grenadier, Stim Runner and Fume Carrier. Its soldiers cost less and
  train 25% faster; its buildings have 20% less HP.
- **Gas:** sprays leave green clouds for 5 seconds. Soldiers without a mask lose 10 HP a second in
  them. Vehicles, buildings and all Chemical soldiers are safe.
- **Sprays** hit everyone in front of them, and a Sprayer does triple damage to a soldier inside a
  Pillbox.
- **Corrode:** Acid Grenadiers turn what they hit yellow; it takes 25% more damage for 10 seconds.
- **Fume Carrier:** tap it with soldiers selected and up to 5 climb in; Unload lets them out. Its
  Ability leaves a trail of gas.
- **Stim:** Stim Runners run half as fast again for 6 seconds.
- **Scrubber Tower** (minimap) clears enemy gas near it. The **Decon Bay** mends vehicles and washes
  acid off units.
- **Buttons:** Pause, Continue and Sell no longer miss a tap now and then.
- Help no longer mentions the limit of 60 selected units, which went in 0.8.1.
- Matches saved by 0.10.0 and later still load.

## 0.12.0: Electrical Engineering

- **A third faction, Electrical Engineering** (Tier 1): 12 buildings and 5 units, among them the
  Volt Rifleman, Coilgunner, Arc Rover and Stormcoil Tank.
- **Chain lightning:** hits jump to one or two more enemies close by, for half the damage.
- **Grid Surplus:** spare power makes powered defenses fire up to 25% faster. The bonus shows next
  to Power.
- **Fence Pylons:** draw a line of them; a live fence links them. Enemy soldiers can't pass and
  enemy vehicles are shocked. Your own units walk through.
- **Induction Hauler:** a harvester that unloads twice as fast.
- **Main menu:** pick any faction for yourself and for the computer, also the same one.
- Large battles take less work to calculate, for every faction.
- Matches saved by 0.10.0 and later still load.

## 0.11.0: bridges, Desert Lake and Island City

- **Two new maps**, chosen in the main menu and the Battle lab:
  - **Desert Lake** (224 x 144): open bases at both ends, two ways round a lake, and plateaus with
    salvage fields above both.
  - **Island City** (180 x 180): four islands joined by eight wide bridges. You start on one, the
    computer on the opposite one, and the two between are there to be taken.
- **Bridges:** the only way over water. Two armies can cross one in opposite directions, or fight
  on it. Nothing can be built on them and they can't be destroyed. Shots pass over water.
- In the Battle lab on Island City, the armies start at the two ends of a bridge.
- Matches saved by 0.10.0 and 0.10.1 still load.

## 0.10.1: no more invisible buildings

- **Every building is drawn,** however many there are. The screen stopped at 256 buildings a
  match, counting both sides, every wall segment and everything already sold or destroyed, so
  later ones worked but couldn't be seen.
- Matches saved by 0.10.0 load, and their invisible buildings show.

## 0.10.0: high ground and the new Snowline City

- **The new Snowline City:** 192 x 192 tiles, more than twice the area of the old one. Both bases
  stand on snowy plateaus in opposite corners, with a dense city, mountains and two lakes
  between them, and 12 salvage fields.
- **Plateaus, cliffs and ramps.** Cliffs can't be crossed; units go up and down by the ramps.
  Buildings stand on one level only, never on a ramp or a cliff. Plateaus hide nothing.
- **High ground:** units and defenses on a plateau reach one tile farther when they fire at low
  ground.
- **Rock stops shots,** for both sides: mountains and city blocks. Units ordered to attack move
  until they have a clear line; units choosing for themselves pick what they can hit. Shots pass
  over cliffs, water, buildings and walls.
- **Rough ground** stops harvesters, except the Scrap Crawler (Mechanical).
- **Large groups** close up at ramps and spread out again behind them.
- **Choosing a map** in the main menu and the Battle lab, ready for the maps to come.
- Matches saved by 0.9.2 and older can't be continued, because the map is new. The game says so
  once and starts a new match.

## 0.9.2: no routes round walls nobody has seen

- **Fog of war covers routes too.** Units used to plan their way round enemy walls and
  buildings their side had never seen. Now each side plans only with the buildings it has seen,
  and changes its way when it discovers one. The same goes for your units and the computer's.
- A building that was destroyed or sold out of sight is still gone round until someone sees that
  it is gone.
- Routes no longer bend round enemy units standing out of sight.
- Matches saved by 0.9.1 still load.

## 0.9.1: patrols, pausing and bigger garrisons

- **Patrols stop for enemies:** when units on patrol meet an enemy, the patrol waits while they
  deal with it, then carries on. They don't chase farther than 26 tiles from their round.
- **Less shaking:** units in a group no longer swing back and forth on open ground, and much less
  between buildings. A unit that got ahead of its group waits for it.
- **Pause, Continue and Cancel** for a building that is going up and for a repair, in the
  building's panel.
- **Garrisons:** the Pillbox (Civil) now holds 12 soldiers. The building turns blue while the selected soldiers are on their way in.
- **Overdrive** costs 20% of HP, was 10%, worn off bit by bit over the 8 seconds instead of all
  at the start.
- **Field Maintenance** starts after 10 seconds without firing or taking damage, was 8, and
  is slower: 1.5% of full HP a second, was 2%.
- **Repair buildings** mend vehicles at half the speed: 2.5% of HP a second. The Repair Gantry
  (Mechanical) is faster, at 3.75%.
- Matches saved by 0.9.0 still load.

## 0.9.0: battle systems

- **Fog of war**, for both sides. You see only around your own units and buildings. Enemy
  units out of sight are hidden; enemy buildings stay as you last saw them. A powered minimap
  tower sees 22 tiles. The computer is held to the same rules. The Battle lab has a switch.
- **Ability button:** Hardhats dig in (a third less damage, no moving), Demolition Crews go
  for the nearest enemy building within 12 tiles, Striders and Bulwarks go into Overdrive
  (30% faster and quicker to fire for 8 seconds, for 10% of their HP, every 30 seconds).
  The button names what it does and counts down.
- **Pillbox garrison:** select soldiers and tap the Pillbox; two fit, and fire from inside.
  Ability lets them out. They step out unhurt when it is sold or destroyed.
- **Ranks:** a unit that destroys 3 times its own price becomes a Veteran (+10% damage and
  HP), at 7 times Elite (+20%, and it heals slowly). Chevrons show over the unit.
- **Crushing:** Compactors kill enemy soldiers they drive over.
- **Field Maintenance:** Mechanical vehicles, mechs and turrets mend themselves for free, up
  to full HP, after 8 seconds without fighting.
- The minimap no longer covers the corner of a menu.
- Matches saved by earlier versions can't be loaded.

## 0.8.6: repair buildings for vehicles

- New Tier 1 building for each faction: the Motor Pool (Civil, 800 Scrap) and the Repair
  Gantry (Mechanical, 1,000 Scrap), after the vehicle factory. It mends your vehicles,
  mechs and harvesters within 9 tiles, 5% of their HP a second; a full repair costs a
  quarter of the vehicle's price. Soldiers are not mended.
- Select damaged vehicles and tap the building to send them, or park them in its green
  circle. The circle shows while you place it and when it is selected, and vehicles being
  mended show their health bar.
- Half speed in a power shortage; it stops without power or Scrap. A second one nearby
  does not mend faster.

## 0.8.5: walls are obstacles, not targets

- Units never pick a wall as a target. They go for buildings and units, and round walls
  where there is a way. Only Force fire breaks a wall; tapping an enemy wall says so.
- The computer plays by the same rule: when walls close off every way to its goal, its
  units force fire at the wall in their way and go on through the gap.

## 0.8.4: range circles

- While you place a defense, a circle shows how far it will fire: orange for ground
  targets, blue for aircraft only.

## 0.8.3: repairs always finish

- A repair goes on until the building has all its HP back. A second tap no longer stops
  it; the button shows the progress, or "Waiting for Scrap".
- The Flak Nest and the Flak Turret now say "hits aircraft only" on their cards and panels.

## 0.8.2: whole armies fight, the opponent repairs

- Back rows: once part of an army is fighting, the rest joins in instead of holding
  formation. Units in front step closer when friends behind need room, units pick a new
  target as soon as the old one is gone, and units that stand or hold also help. One
  scout does not pull a whole army away.
- The computer opponent repairs its damaged buildings and pays for it.
- Repairs take four times as long and cost the same.

## 0.8.1: bigger queues, no selection limit

- No limit on how many units you can select at once.
- Each barracks and factory queues up to 20 of every unit it trains (it was 5 in all).
  All of the first unit are trained before the next kind starts. The queue shows each
  kind once with its number.
- "Each tap 1, 5, 20" in the building panel and the Units tab sets how many a tap adds
  or takes off.

## 0.8.0: fixes from the Phase 3 and 4A1 iPad test

- No more builders, for any faction: a building starts going up the moment you tap
  Place, several at once, each in the same time as before. Units standing there step
  aside. The Surveyor and the Fitter are gone; the HQ trains nothing.
- Repair works by itself: tap a damaged building, then Repair (Stop repair stops it).
  Same price as before; Civil buildings still mend 50% faster.
- Losing the HQ loses the match, whatever else still stands.
- Routes: vehicles no longer pick gaps too narrow for them. When a way or a
  destination is blocked while units are moving, they take the next shortest way, or
  go to the nearest spot they can reach. Units told to attack also go round walls.
  Units stuck behind a standing crowd look for a way round it.
- Back rows fight: on an attack move, units close in on enemies within 13 tiles and
  go round friends who are already firing. Idle units join a fight close by.
- Force fire stops once the unit or building it was aimed at is destroyed.
- What your selected units were told to attack is marked in red.
- No selection box while a building or wall is dragged into place.
- Matches saved by 0.7.0 can't be loaded (the save format changed).

## 0.7.0: Phase 4 step 4A1, combat core

- Fighting: every unit and defense has a weapon (damage, damage type, range,
  reload, shot speed, splash) and every unit an armor class; damage follows the
  damage-and-armor table in `data/combat.json`, in whole numbers. Splash hurts
  enemies only, except Force fire.
- Civil infantry and vehicles: Hardhat (rifle squad), Demolition Crew (walks up to a
  building and plants a charge that blows after 5 seconds), Compactor (heavy, splash).
  Mechanical: Rivetman, Exo Trooper (shrugs off a quarter of rifle damage, rockets),
  Strider (fast mech, also shoots at aircraft) and Bulwark (heavy, splash).
- Barracks now train infantry; the HQ keeps training builders. The test tank is gone
  from matches (still in the tank battle and the stress test).
- Buildings take damage and are destroyed; health bars show over damaged ones.
  Defenses aim and fire on their own: half rate in a power shortage, off with no
  power at all (the Pillbox needs no power). Units fire back when hit.
- Tap an enemy building with units selected to attack it; Attack move attacks
  anything on the way.
- The opponent: its base starts built up (power, refinery and harvester, barracks,
  factory, a defense). It trains units, and its first wave attacks after 4 minutes,
  then every 3 minutes, larger each time.
- Winning: destroy every enemy building except walls. Losing all of yours loses. A
  Victory or Defeat screen shows the time and the units and buildings built, lost
  and destroyed, with Play again and Main menu. A finished match's save is cleared.
- "Base under attack" message and tone (at most every 8 seconds); Last alert jumps
  there.
- Battle lab (main menu): pick each side's faction and units (up to 250 a side),
  open ground or Snowline City, and whether the enemy attacks or holds.
- Looks: infantry as small figures, mechs raised on legs, tanks as before, all in
  faction colours; small blasts for infantry, big ones for buildings.
- At most 250 units a side in a match. Saves from 0.6.0 can't be loaded (the save
  format changed); start a new match.

## 0.6.0: Phase 3c, saving

- A match saves itself every minute and whenever you leave the app (Home, app
  switcher, or the screen locking). Main menu > Save now saves at once.
- Opening the app with a saved match shows the main menu with Continue, which says
  the faction and how long it has been played. Continue carries the match on from
  the moment it was saved; New match replaces the save at its first autosave.
- The reload check: a save holds the whole rules state plus its checksum. After
  Continue, the loaded match must give the same checksum, and a message says
  "reload check passed" (or, if it ever fails, the two numbers to report).
- Works offline; the save stays on the iPad.
- The HQ now trains builders, as the faction design says (tap the Site Office or
  Assembly Hall). Barracks also train them until their infantry arrive in Phase 4.

## 0.5.0: Phase 3b, production, repair, sell, walls and the minimap

- Tap one of your buildings to select it. A panel shows its HP, power and, for a
  barracks or factory, its queue. Hold, Close, or tapping a unit lets it go.
- Production: barracks train builders; factories train harvesters and the Phase 1
  test tank (a stand-in until the real fighting units come in Phase 4). Up to 5 in
  each queue, paid as they are made (60 Scrap a second, half in a power shortage),
  pausing at 0 Scrap and waiting while the match is full. Tap a queued unit to take
  it off; what it cost so far comes back.
- Build menu: a new Units tab queues at whichever building has the shortest queue,
  and says what a locked unit needs.
- Rally points: with a barracks or factory selected, tap the ground. New units drive
  there; new harvesters go straight to work.
- Sell: tap Sell twice. A finished building gives half its price back; a site not
  finished gives back everything it took. The HQ can't be sold.
- Repair: tap Repair (the nearest builder goes), or select builders and tap a damaged
  building. A full repair costs half the building's price; Surveyors repair 50%
  faster. Until fighting arrives in Phase 4, a test tank's Force fire at your own
  building is the way to damage one.
- Walls: Concrete Wall (Civil) and Steel Plate Wall (Mechanical) in the Defenses tab.
  Drag one finger to draw a straight line (up to 24 segments); red segments are left
  out. Builders that finish a site move on to the nearest unstaffed site within 8
  tiles by themselves, so a line of wall goes up without more taps.
- Minimap in the bottom-left corner: ground, buildings, units and the view. Tap or
  drag on it to look there. It is dark without a finished Survey Tower or Gyro Tower,
  and during a power shortage.

## 0.4.0: Phase 3a, the economy core

- A match starts by default on Map 1, Snowline City: a city of blocks in the middle,
  snowy ground and forests toward the corners, and eight salvage fields. The map is
  the same turned half a turn, so neither start has an edge.
- Pick Civil or Mechanical Engineering from the main menu. You start with your HQ,
  one builder and 5,000 Scrap; the other faction's base stands still (fighting comes
  in Phase 4, the computer opponent in Phase 5).
- Build menu (the Build button): every Tier 1 building of both factions and the
  Tier 2 and Tier 3 labs, with cost and power. Locked cards say what they need.
- Placing by touch: a see-through building appears where it fits; drag or tap to
  move it (green fits, red doesn't, the bar says why), then tap Place. Hold cancels.
  Buildings must be within 6 tiles of yours (Civil defenses 12).
- Builders walk to the site and raise it, paying Scrap as it goes and pausing at 0.
  Several builders build faster. Civil builds 25% faster.
- Power: plants make it, other buildings use it. In a shortage, building runs at half
  speed and the power bar turns red.
- Refineries come with a harvester that works the nearest salvage field and brings a
  load about every 40 seconds. Tap a field with a harvester selected to send it
  there; moved harvesters go back to work by themselves. Fields grow back slowly.
- Quarry Pits (Civil, at most 3) add 150 Scrap a minute.
- The Phase 2 tank battle is in the main menu (or `?mode=play`).

## 0.3.4: messages clear the top strip

- Messages such as "Your units are under attack" fade out and disappear completely.
  Before, the deeper strip meant a hidden message still showed half inside it.

## 0.3.3: 60-unit selection limit

- At most 60 units can be selected at once. When a box, Same type, All on screen or
  a group would take more, the 60 nearest the middle are selected and a message
  says how many were left out. Groups therefore hold up to 60 units.

## 0.3.2: formation moves for big groups

- Moves and queued moves keep the group in formation. One leader point follows the
  route and every tank keeps its own place beside it, so each tank drives its own
  lane and members don't cross each other's paths or bunch into a line. The leader
  slows down for stragglers and waits briefly for tanks held up in a fight on an
  attack move. Near rock, places squeeze in toward the leader and spread out again
  in the open. Checked with groups of 20 to 250 tanks on four routes: every group
  finishes, so no limit on group size is needed.
- The black strip at the top is half again as deep (36 points on the Home Screen).

## 0.3.1: fixes from the first Phase 2 iPad test

- Queued moves with large groups no longer jam. Every stop now routes the whole group
  by one shared route (before, each tank needed its own and the route cache ran out).
  Blocked tanks sidestep to the right, so two meeting head-on pass each other. Tanks
  drive straight to their spot only when no rock is in the way, and a tank whose slot
  lies behind rock routes to it. Checked with groups of 20 to 250 tanks.
- Scatter spreads the group 6 tiles out from its centre (it was 3 tiles in a random
  direction).
- A tank that dies leaves its groups and the selection, and is not a member when it
  comes back.
- Hold acts when you lift your finger after the ring fills, so there is time to tap
  with a second finger (hold-tap). Sliding away after the ring fills calls the hold off.
- A black strip under the status bar at the top, where iPadOS blurs the picture.

## 0.3.0: Phase 2 camera and controls

- You command the orange tanks; the blue tanks keep fighting in computer-run squads.
- Gestures: tap, double-tap (same type on screen), 10-point drag box, 500 ms hold with
  a filling ring (deselect or cancel), hold-tap with a second finger, two- and
  three-finger scroll, pinch with a 10% start threshold. A second finger cancels a box;
  lifting fingers after moving the map never gives an order.
- Camera: anchored scroll and pinch, close, normal and wide views (View button), stops
  at the map edges.
- Orders in the rules: move (tanks spread into a formation; spots on rock move to open
  ground), attack, attack move, force move, force fire, guard, escort, scatter, stop,
  and queued moves with patrol loops. Each order is stamped with its rules update, so
  a recorded game replays to the same checksum.
- Left side column, 14-button command bar (Ability greyed out), unit groups 1 to 9,
  Main menu, pause Menu with a 30 fps battery saver and the stress panel, Help, a
  turn-your-iPad screen, selection rings, health bars and order markers.
- Short confirmation tones made by the app; a mouse works too.
- The Phase 1 stress test moved into the Menu.

## 0.2.1

- Home Screen app fills the whole screen on iPadOS 26 and later, which opens these
  apps about one status bar short and left a dark strip at the bottom.
- The panel and the test report show the view and screen sizes, and whether the game
  runs as a Home Screen app or in a browser tab.

## 0.2.0: Phase 1 stress test

- Two teams of simple tanks (box hull, turret, barrel) in squads of ten. They drive
  along flow-field paths around rock, keep apart from each other, aim their turrets,
  fire shells with recoil and a muzzle flash, explode and come back at their start area.
- Buttons for 100 to 500 tanks, 3D resolution 1.5 or 2, and shadows on or off. The
  choices are remembered.
- Panel: fps, lowest fps over 10 seconds, rules time, draw calls, triangles, memory
  (JavaScript memory where the browser reports it; Safari does not), tank and shell
  counts, checksum.
- 15-minute test: records each minute, saves as it goes, and reports pass or fail for
  last-minute fps, rules time, memory, slowdown, crashes and a repeat check, with a
  Copy results button. Keeps the screen awake where iPadOS allows it.
- Rules: angle lookup tables (4,096 steps a turn), whole-number square root, flow-field
  pathfinding with a fixed cache, map buckets for neighbour searches. Values in
  `data/stress-test.json`.
- `npm run lint` blocks decimal math, `Math.random` and the clock in `src/sim/`; CI runs it.

## 0.1.0: Phase 0 setup

- Installable offline web app with a rules worker, placeholder units and an fps readout.
