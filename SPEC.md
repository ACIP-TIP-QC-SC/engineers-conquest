# Engineer's Conquest: game rules as built (v0.37.0)

What the game does today, taken from `data/` and `src/sim/`. The full design, including everything not built yet, is in `docs/02-DEVELOPMENT-PLAN.md` (Appendix A). When the two differ on something already built, this file and the data files win. Numbers live in `data/`; if you change one there, change it here too.

## The match

- One player against one computer opponent, on a map chosen on the skirmish setup screen. Every map is the same turned half a turn: Snowline City (192 × 192 tiles, 12 salvage fields), Desert Lake (224 × 144, 10 fields) and Island City (180 × 180, 12 fields). The player picks a faction for each side: Civil, Mechanical, Electrical or Chemical. Both may play the same one.
- **Four players:** Canyon Crossing (240 × 160, 20 fields) and Timber Valley (160 × 240, 20 fields), both mirrored both ways, have room for four, the player and up to three computers, each with their own faction, in any teams.
- **Five, six and eight players:** Crater Basin (232 × 208, 18 fields, five bases round a crater lake on high ground), River Delta (240 × 224, 28 fields, six bases between the six arms of a river, with an island in the middle) and Grand Junction (264 × 240, 32 fields, eight bases round a city). The bases lie in a ring, each about as far from both its neighbors. Crater Basin is mirrored left to right only.
- Each side starts with an HQ and 5,000 Scrap, or as many Credits as the setup screen says. The opponent's base starts built up.
- **Winning:** destroy the enemy HQ. Losing your HQ loses, even with units left (unless Instant capture is off, see Match options). With four, a player whose HQ falls is out and everything they had left is destroyed within seconds (one building and 8 units an update). The last side standing wins. In 2 v 2 your ally fights on when you are out: you watch, can't give orders, win if they win, and can leave. In a free for all the match ends when you are out.
- The match holds 512 units, at most 250 a side, harvesters included; a map for four players holds 1,024. With more players the 1,000 units of a match are shared out equally: 200 each with five, 166 with six, 142 with seven, 125 with eight. There is no selection limit.
- The rules run 15 updates a second. Distances are sub-tiles, 1,024 to a tile.

### Opening the app

- A loading screen shows for three seconds or more: a drawing of a vehicle, the next of eight at each start. Then the main menu opens. Its picture is of the faction of the match under way or saved, or of all four without one.
- Starting, continuing or restarting a match shows a vehicle of the player's faction the same way. The match begins when it goes. The Battle lab and the Controls test have none.

### Setting up a match

- **Players:** one row for each starting spot of the map. Row 1 is you; the others are computers (Easy to Expert) or closed, so a map takes from two players up to all it has room for. Players on your team are allies, all others enemies.
- **Side:** one of the four factions. **Color:** Blue, Red, Yellow, Green, Orange, Violet, Pink or Cyan. **Start:** a numbered spot, shown on the map's picture. No two players have the same color or spot: taking one that is in use swaps.
- **Team:** Alpha, Beta, Omega, Epsilon, Gamma, or none (alone). A match needs two sides.
- **Game type:** Battle leaves the teams to you, Free for all has none, Team alliance makes two teams as even as can be and puts allies side by side.
- **Maps** are in a list, sorted by name or by number of players, up or down.

### Match options

All values are in `data/crates.json` and `data/combat.json`. The options are part of the match and its save.

- **Short game** (off): building, training, research, income and Capstones go twice as fast, and the computer runs through its timetable twice as fast. Fighting and moving stay the same.
- **Crates appear** (off): the first falls after a minute, then one every 30 seconds until one more than there are players lie on the map, never within 9 tiles of a building. It lands after 3 seconds. The first ground unit to reach it opens it. Inside, at random: 1,500 Scrap; for the player's units within 4 tiles, for good, 25% more damage, 25% less damage taken, 20% more speed, or a rank; all their units and buildings whole again; the enemies' places shown for 30 seconds; or a new unit. Blue crosses beside a unit show its gifts.
- **Superweapons** (on): off leaves out the Capstones.
- **Build off allies** (off): buildings may also stand near an ally's base.
- **Destroyable bridges** (off): a bridge has 16,000 HP, as a building, and only Force fire and Capstone strikes hurt it. A damaged one shows a health bar. When it falls, all on it are lost and its tiles are deep water; routes change for everybody at once.
- **Instant capture** (on): a fallen HQ puts a player out. Off, they fight on until their last building is gone (walls and fences don't count), but can start no new buildings. They keep training and research in what still stands.
- **Game speed** (Medium): the whole match runs at 75, 100 or 150%.
- **Credits** (5,000): the Scrap everybody starts with, 2,500 to 20,000.

## Economy

- **Scrap** is the only currency. Harvesters carry it from a salvage field to a refinery by themselves. Fields hold 12,000 each and grow back 4 a second.
- **Paying:** buildings and units are paid for as they are made, 60 Scrap a second, and wait when Scrap runs out. So 600 Scrap takes 10 seconds.
- **No builders.** A building starts going up the moment it is placed; several can go up at once.
- **Placing:** within 6 tiles of one of your buildings; Civil defenses and walls within 12. Walls are drawn in straight lines of up to 24.
- **Power:** below 100%, building, training and vehicle repair run at 50% speed, powered defenses fire at half rate and the minimap goes dark. With no power at all, powered defenses and repair buildings stop. The Pillbox needs no power.
- **Queues:** each barracks and factory has its own queue, up to 20 of each unit it trains. All of the first kind are made before the next kind starts.
- **Repairing a building:** runs until it is whole; waits when Scrap runs out. It can be paused, carried on with, and cancelled (what was mended stays). So can a building that is going up. A full repair costs half the price, at 25% of the building speed. Civil buildings mend 50% faster.
- **Repairing vehicles:** a Motor Pool, Repair Gantry, Rewind Shop or Decon Bay mends its side's vehicles, mechs and harvesters within 9 tiles of its middle: 2.5% of full HP a second (Mechanical 3.75%), a full repair costing 25% of the vehicle's price. Two do not mend faster. Soldiers are not mended.
- **Engineers:** every faction's barracks trains them, 400 Scrap, 100 HP, no weapon. An Engineer repairs the building of its side it was sent to, or while standing still the nearest damaged one within 3.5 tiles, for 24 HP a second (Civil 36), free, also in a fight. Several Engineers add up.
- **Selling:** half the price back for a finished building, everything paid so far for one still going up. The HQ can't be sold.

## Tech buildings

- They stand on every map from the start, the same for every player, and belong to nobody. All players know where they are.
- **Occupying:** only an Engineer can go in, one for each building. It belongs to that Engineer's player as long as the Engineer is inside. Unload (tap the building) lets the Engineer out and sets it free.
- **Fighting over one:** one that nobody holds can't be attacked and mends itself by 2% a second. One an enemy holds can: at 0 HP the Engineer inside steps out unhurt, and the building is free again with 25% of its HP. It is never destroyed or sold, needs no power, and doesn't let you build near it.
- Losing your HQ in a match of four sets yours free. They don't count as buildings you have left.

| Building | Size | HP | What it does for its player |
| --- | --- | --- | --- |
| Tech Oil Derrick | 2 × 2 | 1200 | Every salvage field your harvesters work grows back 6 Scrap a second more (4 without). Several add up |
| Tech Hospital | 3 × 3 | 1500 | Soldiers within 9 tiles heal 3% of full HP a second |
| Tech Outpost | 3 × 3 | 1500 | Mends vehicles within 9 tiles as a repair building does, at the same price |

The numbers are in `data/tech.json`, the places in `data/maps/`.

## Terrain

Maps are in `data/maps/`; `src/sim/terrain.ts` turns their shapes into tiles. A map can be any rectangle.

- **Two levels:** low ground and plateaus. A plateau's edge is a cliff one tile wide, which nothing crosses. Ramps join the levels and are entered only from their two ends.
- **High ground:** a unit or defense on a plateau reaches 1 tile farther when it fires at low ground. Plateaus hide nothing: sight is a plain circle.
- **Trees** (Timber Valley): about 1,300, alone and in small groves, with room for a tank between them. They stop units and buildings, but no shots. None within 15 tiles of an HQ, on roads, ramps and fields, or at the ends of bridges.
- **Rock** (mountains and city blocks) stops movement and shots, for both sides, units and defenses. Shots pass over cliffs, water, buildings and walls. Units ordered to attack or force fire move until they have a clear line; units and defenses that choose for themselves pick targets they can hit.
- **Rough ground** stops harvesters, except the Scrap Crawler.
- **Water** stops everything on the ground, but no shots. **Bridges** cross it: 14 tiles wide, open to all units in both directions, no building on them, and they can't be destroyed unless the match option says so.
- **Building:** the whole footprint on one level, and not on a ramp, cliff, rock or water.
- **Groups** close up where the ground narrows, such as at a ramp, and spread out again behind it.
- The stress test and the tank battle keep their old flat ground.

## Combat

Damage is `damage × percentage ÷ 100`, at least 1:

| Damage type | infantry | light | heavy | structure | air |
| --- | --- | --- | --- | --- | --- |
| ballistic | 100% | 75% | 40% | 30% | 75% |
| explosive | 60% | 100% | 110% | 125% | 0% |
| electric | 80% | 125% | 125% | 60% | 100% |
| chemical | 150% | 60% | 40% | 50% | 25% |
| flak | 25% | 25% | 10% | 0% | 150% |

- Splash gives 50% damage to enemies around the hit. Your own weapons never hurt your side, except with Force fire.
- **Attack move:** units stop to fight enemies within 13 tiles, then go on. When part of a group fights, the rest joins in.
- Units hit by an enemy fire back; idle units help friends within 5 tiles.
- **Walls** are obstacles, never targets. Units go round them. Only Force fire breaks one. The computer does the same, and force fires at a wall only when walls close off every way in.
- **Force fire** hits whatever is at the spot, friend or foe, and stops when the unit or building aimed at is gone. Units without a weapon don't take part and carry on with what they were doing.
- **Routes:** when the way is blocked while units move, they take the next shortest way, or stop at the nearest spot they can reach.

## Allies

- Players on one side share sight, and with it everything routes and targets go by. Their weapons, splash, chain lightning, gas and fences never hurt each other; Force fire does.
- Idle units help an ally's units within 5 tiles as they help their own. An attack order on an ally's unit escorts it.
- Scrap, power, repair buildings, garrisons and carriers are not shared. A Scrubber Tower or Decon Bay leaves an ally's gas alone.
- Two enemies' gas on one spot hurts no more than one.
- **Health bars:** always over enemy units and buildings you can see (over enemy walls and Fence Pylons once damaged); over your own units while selected or being mended, and over your own and your ally's buildings once damaged.
- Roofs, turrets, helmets, health bar edges and minimap marks take the color chosen for each player.

## The computer opponent

- Four levels, chosen for each computer on the setup screen, an ally too: Easy, Moderate, Hard and Expert. They differ only in how well they play. All start with an HQ and the same Scrap as the player, pay the same prices, wait the same times and know only what their side sees. No level gets free Scrap, health or sight.
- **Easy** has one refinery, one site at a time and a small army. It first attacks at about minute 7, later every 4 minutes, with few units.
- **Moderate** has two refineries, scouts, attacks in waves from minute 5, uses abilities, and has all three tiers and in a long match a Capstone.
- **Hard** builds two things at a time and takes more salvage fields, up to four refineries. It trains what does best against the units it has seen, and attacks from minute 5, every 2.5 minutes, with 85% of its army.
- **Expert** decides about twice a second. It saves its army for big attacks from minute 9 on, sends vehicles below 30% health home for repair, and reaches every tier sooner.
- **Building:** a power plant, a refinery, a barracks and a factory first; then defenses, minimap tower, labs, repair building and more of each as its level allows. It keeps enough power, and enough army before it spends on more buildings. Whatever is destroyed is built again.
- **Defending:** units at home go for enemies near its buildings, with twice the attackers' worth. It builds an anti-air defense for every two enemy aircraft in sight, up to its level's limit.
- **Attacking:** the nearest enemy base it knows of. With four players, from minute 25 everything it has attacks, and new units as soon as they are trained. Matches of four computers end after 15 to 31 minutes on both maps.
- **Special units:** from Moderate on it keeps an EMP Van or a Recovery Rig, and mans its Pillboxes with four soldiers each. Hard and Expert also keep a Fume Carrier, or a Sky Crane and a Tunnel Boring Machine. An EMP Van drives in among enemy vehicles and pulses once most of them are round it; a Fume Carrier lays its trail through soldiers without masks. A Sky Crane sets Pillboxes down at refineries with fewer than two defenses. A Tunnel Boring Machine takes six soldiers or more to the far side of the enemy HQ. Demolition Crews go for buildings near them.
- **Engineers:** from minute 3 it trains one at a time for the tech buildings it wants: Easy 1, Moderate 2, Hard 3, Expert 4. It leaves those with armed enemies near them alone. Engineers left over repair its base.
- **From the side:** Hard and Expert send the quickest third of a wave of twelve units or more round the flank, to the other side each time.
- **Raids:** every 3 minutes from minute 6, Expert sends five quick units at the harvesters of the enemy refinery farthest from its HQ.
- **Danger:** units of Hard and Expert leave a square that a Capstone is about to hit, and soldiers without masks leave gas.
- The numbers are in `data/computer.json`. Matches saved before v0.22.0 keep the simple opponent they started with.

## Factions built so far

Costs and HP include the faction bonus. Civil buildings go up 25% faster.

### Civil Engineering

| Building | Tier | Size | Scrap | Power | HP | Needs | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Site Office | 1 | 4 × 4 | Start | 0 | 3900 | None | HQ. Losing it loses the match |
| Generator Yard | 1 | 2 × 2 | 480 | +100 | 975 | None |  |
| Batching Plant | 1 | 3 × 3 | 1440 | -20 | 1560 | Generator Yard | Comes with one harvester |
| Quarry Pit | 1 | 3 × 3 | 800 | -10 | 1040 | Batching Plant | +150 Scrap a minute, at most 3 |
| Worker Camp | 1 | 3 × 2 | 320 | -10 | 1040 | Generator Yard | Trains Hardhat, Demolition Crew, Engineer |
| Heavy Equipment Depot | 1 | 4 × 3 | 1440 | -25 | 1950 | Batching Plant | Trains Dump Hauler, Compactor, Rockfall Launcher, Concrete Pumper, Tunnel Boring Machine |
| Survey Tower | 1 | 2 × 2 | 640 | -40 | 1040 | Batching Plant | Turns on the minimap |
| Pillbox | 1 | 2 × 2 | 400 | 0 | 1170 | Worker Camp | Ballistic 18, range 7, every 0.7 s |
| Flak Nest | 1 | 2 × 2 | 560 | -20 | 910 | Worker Camp | Flak 30, range 9, every 1.0 s, aircraft only |
| Concrete Wall | 1 | 1 × 1 | 24 | 0 | 390 | Generator Yard |  |
| Materials Testing Lab | 2 | 3 × 3 | 1200 | -50 | 1560 | Heavy Equipment Depot, Survey Tower | Unlocks Rockfall Launcher, Concrete Pumper, Sky Crane, Bastion Cannon, Thick Wall, Helipad |
| Structural Research Center | 3 | 3 × 3 | 1600 | -100 | 1560 | Materials Testing Lab | Unlocks Tunnel Boring Machine |
| Motor Pool | 1 | 3 × 3 | 800 | -30 | 1300 | Heavy Equipment Depot | Mends vehicles near it |
| Bastion Cannon | 2 | 2 × 2 | 960 | -40 | 1690 | Materials Testing Lab | Explosive 170, range 15.6, not nearer than 3 tiles from its walls, every 3.5 s, splash 0.8 |
| Thick Wall | 2 | 1 × 1 | 48 | 0 | 780 | Materials Testing Lab | Drawn over a Concrete Wall it thickens it at once for 24 |
| Helipad | 2 | 3 × 3 | 480 | -20 | 1300 | Materials Testing Lab | Trains Sky Crane; hooks up its next Pillbox |
| Pile Driver Array | 3 | 4 × 4 | 5000 | -200 | 2600 | Structural Research Center | Capstone: Seismic Strike |

| Unit | Scrap | HP | Armor | Speed (tiles/s) | Weapon | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Dump Hauler | 1550 | 600 | heavy | 2.2 | None | Harvester, 600 Scrap a load |
| Hardhat | 130 | 125 | infantry | 1.8 | Ballistic 12, range 5, every 1.0 s |  |
| Demolition Crew | 440 | 140 | infantry | 2.1 | Explosive 600, range 1, every 6.0 s, buildings only, blows after 5 s |  |
| Engineer | 400 | 100 | infantry | 1.9 | None | Repairs buildings, 36 HP a second; occupies tech buildings |
| Compactor | 1200 | 1200 | heavy | 2.5 | Explosive 110, range 7, every 2.8 s, splash 0.5 |  |
| Rockfall Launcher | 1300 | 450 | light | 1.8 | Explosive 170, range 11, every 5.0 s, splash 1.5 | Artillery |
| Concrete Pumper | 900 | 480 | light | 2.5 | Explosive 14, range 5, every 1.3 s | Sprays a cone that halves speed for 5 s; patches buildings and walls |
| Sky Crane | 1300 | 600 | air | 3.4 | None | Lifts one vehicle or five soldiers; drops a Pillbox for 400 Scrap |
| Tunnel Boring Machine | 2200 | 1700 | heavy | 1.8 | None | Burrows to any explored spot in 15 s with 8 soldiers or 2 vehicles |

### Mechanical Engineering

| Building | Tier | Size | Scrap | Power | HP | Needs | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Assembly Hall | 1 | 4 × 4 | Start | 0 | 3000 | None | HQ. Losing it loses the match |
| Combustion Plant | 1 | 2 × 2 | 600 | +100 | 750 | None |  |
| Salvage Mill | 1 | 3 × 3 | 1800 | -20 | 1200 | Combustion Plant | Comes with one harvester |
| Fitters' Barracks | 1 | 3 × 2 | 400 | -10 | 800 | Combustion Plant | Trains Rivetman, Exo Trooper, Engineer |
| Fabrication Bay | 1 | 4 × 3 | 1800 | -30 | 1500 | Salvage Mill | Trains Scrap Crawler, Strider, Bulwark, Hammerfall Walker, Recovery Rig, Gyrocopter, Colossus Walker |
| Gyro Tower | 1 | 2 × 2 | 800 | -40 | 800 | Salvage Mill | Turns on the minimap |
| Rotary Cannon Turret | 1 | 2 × 2 | 600 | -15 | 900 | Fitters' Barracks | Ballistic 12, range 7, every 0.3 s |
| Flak Turret | 1 | 2 × 2 | 700 | -20 | 700 | Fitters' Barracks | Flak 30, range 9, every 1.0 s, aircraft only |
| Steel Plate Wall | 1 | 1 × 1 | 30 | 0 | 300 | Combustion Plant |  |
| Machine Shop | 2 | 3 × 3 | 1500 | -50 | 1200 | Fabrication Bay, Gyro Tower | Unlocks Hammerfall Walker, Recovery Rig, Gyrocopter, Twin Howitzer Turret; researches upgrades |
| Proving Grounds | 3 | 3 × 3 | 2000 | -100 | 1200 | Machine Shop | Unlocks Colossus Walker |
| Repair Gantry | 1 | 3 × 3 | 1000 | -30 | 1250 | Fabrication Bay | Mends vehicles near it |
| Twin Howitzer Turret | 2 | 2 × 2 | 1100 | -35 | 1200 | Machine Shop | Explosive 90, range 9, every 1.6 s, splash 0.6 |
| Grand Trebuchet | 3 | 4 × 4 | 5000 | -200 | 2000 | Proving Grounds | Capstone: Wrecking Slug |

| Unit | Scrap | HP | Armor | Speed (tiles/s) | Weapon | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Scrap Crawler | 1400 | 550 | heavy | 2.3 | None | Harvester, 500 Scrap a load |
| Rivetman | 120 | 115 | infantry | 1.8 | Ballistic 11, range 5, every 0.9 s |  |
| Exo Trooper | 350 | 200 | infantry | 1.3 | Explosive 40, range 5, every 2.0 s | Takes 75% of Ballistic damage |
| Engineer | 400 | 100 | infantry | 1.9 | None | Repairs buildings, 24 HP a second; occupies tech buildings |
| Strider | 600 | 500 | light | 4.0 | Ballistic 20, range 6, every 0.4 s, also aircraft at 50% |  |
| Bulwark | 1000 | 1050 | heavy | 2.3 | Explosive 95, range 7, every 2.7 s, splash 0.5 |  |
| Hammerfall Walker | 1300 | 520 | light | 2.0 | Explosive 150, range 11, every 4.1 s, splash 1.2 | Artillery; stands still 1.3 s before it fires; Overdrive |
| Recovery Rig | 800 | 900 | heavy | 2.6 | None | Mends vehicles near it; takes wrecks apart for Scrap |
| Gyrocopter | 1000 | 420 | air | 4.4 | Explosive 55, range 5.5, every 2.4 s | Against vehicles; ground targets only |
| Colossus Walker | 2400 | 2800 | heavy | 1.8 | Explosive 145, range 7.5, every 1.5 s, splash 0.8; and Flak 40, range 8, every 0.8 s, splash 1, aircraft only | Overdrive; steps on soldiers and light vehicles |

### Electrical Engineering

| Building | Tier | Size | Scrap | Power | HP | Needs | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Main Substation | 1 | 4 × 4 | Start | 0 | 3000 | None | HQ. Losing it loses the match |
| Turbine Plant | 1 | 2 × 2 | 600 | +150 | 750 | None |  |
| Smelter | 1 | 3 × 3 | 1800 | -20 | 1200 | Turbine Plant | Comes with one harvester |
| Lineworker Depot | 1 | 3 × 2 | 400 | -10 | 800 | Turbine Plant | Trains Volt Rifleman, Coilgunner, Engineer |
| Motor Works | 1 | 4 × 3 | 1800 | -30 | 1500 | Smelter | Trains Induction Hauler, Arc Rover, Stormcoil Tank, EMP Van, Static Drone, Railgun Carriage |
| Signal Mast | 1 | 2 × 2 | 800 | -40 | 800 | Smelter | Turns on the minimap |
| Fence Pylon | 1 | 1 × 1 | 100 | -5 | 300 | Turbine Plant | Live fence to the next pylon, up to 5 tiles away |
| Arc Tower | 1 | 2 × 2 | 800 | -75 | 900 | Lineworker Depot | Electric 60, range 7, every 1.5 s, jumps to 2 more |
| Spark Gap AA | 1 | 2 × 2 | 700 | -30 | 700 | Lineworker Depot | Flak 30, range 9, every 1.0 s, aircraft only |
| Power Electronics Lab | 2 | 3 × 3 | 1500 | -50 | 1200 | Motor Works, Signal Mast | Unlocks EMP Van, Static Drone, Capacitor Bank |
| High-Voltage Lab | 3 | 3 × 3 | 2000 | -100 | 1200 | Power Electronics Lab | Unlocks Railgun Carriage |
| Rewind Shop | 1 | 3 × 3 | 1000 | -30 | 1250 | Motor Works | Mends vehicles near it |
| Capacitor Bank | 2 | 2 × 2 | 1000 | 0 | 900 | Power Electronics Lab | Backup power for defenses; Surge |
| Blackout Pulse Emitter | 3 | 4 × 4 | 5000 | -250 | 2000 | High-Voltage Lab | Capstone: Blackout Pulse |

| Unit | Scrap | HP | Armor | Speed (tiles/s) | Weapon | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Induction Hauler | 1400 | 550 | heavy | 2.3 | None | Harvester, 500 Scrap a load, unloads twice as fast |
| Volt Rifleman | 150 | 115 | infantry | 1.8 | Electric 14, range 4.5, every 1.6 s, jumps to 1 more |  |
| Coilgunner | 400 | 130 | infantry | 1.5 | Electric 70, range 8, every 3.0 s |  |
| Engineer | 400 | 100 | infantry | 1.9 | None | Repairs buildings, 24 HP a second; occupies tech buildings |
| Arc Rover | 600 | 430 | light | 4.2 | Electric 22, range 5, every 0.8 s, jumps to 2 more |  |
| Stormcoil Tank | 1000 | 920 | heavy | 2.4 | Electric 70, range 6.5, every 2.7 s, jumps to 1 more |  |
| EMP Van | 900 | 430 | light | 3.5 | None | Pulse |
| Static Drone | 800 | 300 | air | 5.6 | Electric 12, range 4.5, every 0.7 s, chains 2, also aircraft at 250% | Hunts aircraft and soldiers |
| Railgun Carriage | 2200 | 1300 | heavy | 1.8 | Explosive 260, range 12, every 4.0 s, through every enemy on its line | Rock stops the beam |


### Chemical Engineering

| Building | Tier | Size | Scrap | Power | HP | Needs | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Process Control Center | 1 | 4 × 4 | Start | 0 | 2400 | None | HQ. Losing it loses the match |
| Biogas Digester | 1 | 2 × 2 | 500 | +100 | 600 | None |  |
| Leach Refinery | 1 | 3 × 3 | 1800 | -20 | 960 | Biogas Digester | Comes with one harvester |
| Muster Hall | 1 | 3 × 2 | 300 | -10 | 640 | Biogas Digester | Trains Masked Trooper, Sprayer, Acid Grenadier, Stim Runner, Catalyzed Bruiser, Apex Mutant, Engineer |
| Tanker Depot | 1 | 4 × 3 | 1600 | -30 | 1200 | Leach Refinery | Trains Slurry Tanker, Fume Carrier, Corroder, Canister Mortar Truck, Crop Duster |
| Scrubber Tower | 1 | 2 × 2 | 800 | -40 | 640 | Leach Refinery | Turns on the minimap; clears enemy gas within 6 tiles |
| Vapor Sprayer | 1 | 2 × 2 | 600 | -15 | 720 | Muster Hall | Chemical 26, range 6, every 1.0 s, sprays a cone and leaves gas |
| Flare Stack | 1 | 2 × 2 | 700 | -20 | 560 | Muster Hall | Flak 30, range 9, every 1.0 s, aircraft only |
| Chain-link Fence | 1 | 1 × 1 | 20 | 0 | 160 | Biogas Digester |  |
| Synthesis Lab | 2 | 3 × 3 | 1500 | -50 | 960 | Tanker Depot, Scrubber Tower | Unlocks Catalyzed Bruiser, Corroder, Canister Mortar Truck, Crop Duster |
| Catalyst Vats | 3 | 3 × 3 | 2000 | -100 | 960 | Synthesis Lab | Unlocks Apex Mutant; heals soldiers near it by 1% a second |
| Corrosion Plume Launcher | 3 | 4 × 4 | 5000 | -200 | 1600 | Catalyst Vats | Capstone: Corrosion Plume |
| Decon Bay | 1 | 3 × 3 | 1000 | -30 | 1000 | Tanker Depot | Mends vehicles near it; washes off Corrode and clears enemy gas |

| Unit | Scrap | HP | Armor | Speed (tiles/s) | Weapon | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Slurry Tanker | 1400 | 550 | heavy | 2.3 | None | Harvester, 500 Scrap a load |
| Masked Trooper | 100 | 92 | infantry | 1.9 | Ballistic 7, range 5, every 0.9 s, also aircraft at 50% |  |
| Sprayer | 200 | 118 | infantry | 1.9 | Chemical 9, range 3.5, every 1.3 s, leaves gas | Sprays a cone; triple damage to a soldier inside a garrison |
| Acid Grenadier | 300 | 125 | infantry | 1.7 | Chemical 74, range 6, every 2.4 s, splash 0.6 | Corrodes what it hits |
| Stim Runner | 150 | 105 | infantry | 2.9 | Ballistic 5, range 4.5, every 0.3 s | Stim |
| Engineer | 400 | 100 | infantry | 1.9 | None | Repairs buildings, 24 HP a second; occupies tech buildings |
| Fume Carrier | 700 | 520 | light | 3.8 | None | Carries 5 soldiers; gas trail |
| Catalyzed Bruiser | 600 | 345 | infantry | 2.3 | Explosive 85, range 1.5, every 1.1 s, splash 0.5 | Takes 75% of Ballistic damage; heals 1.5% a second; can't be run over |
| Corroder | 1000 | 950 | heavy | 2.4 | Chemical 130, range 6.5, every 2.7 s, splash 0.5 | Corrodes what it hits |
| Canister Mortar Truck | 1000 | 400 | light | 2.2 | Chemical 60, range 10, every 4.4 s, splash 1 | Artillery; each shell leaves gas for 8 s |
| Crop Duster | 900 | 380 | air | 4.8 | Chemical 14, range 1.5, every 0.3 s, splash 1 | Flies over its target again and again, leaving gas for 6 s |
| Apex Mutant | 1800 | 1300 | heavy | 2.4 | Explosive 100, range 1.8, every 1.2 s, splash 0.8 | Leaps 6 tiles; landing stuns vehicles for 2 s; heals 1.5% a second |

## Battle systems

Values are in `data/combat.json`; sight, crushing and abilities are on each unit and building.

- **Fog of war:** each side sees circles round its own units and buildings; nothing blocks sight. Sight in tiles: harvesters 7, soldiers 8, Compactor, Bulwark and Stormcoil Tank 9, Fume Carrier 9, Coilgunner 10, Strider, Arc Rover and Stim Runner 11; most buildings 8, HQ and defenses 11, the Bastion Cannon 17, a building going up 4, the Survey Tower, Gyro Tower, Signal Mast and Scrubber Tower 22 (8 in a power shortage). It is worked out 3 times a second. Enemy units out of sight are hidden, can't be targeted and make no sound or mark. Enemy buildings stay as last seen until someone looks again; attacking one that is already gone sends the units to look. A target that slips into the fog is searched for where it was. The computer follows the same rules, except that it always knows where your HQ is, as you do of its (both start spots are fixed).
- **Ranks:** a unit's rank comes from the price of what it destroys: Veteran at 3 times its own price (+10% damage and HP), Elite at 7 times (+20%, and 1% of HP back a second). One chevron or two.
- **Crushing:** a Compactor on the move kills enemy soldiers under it.
- **Abilities (Ability button):**
  - Hardhats dig in: damage taken is divided by 1.5, they still fire but don't move. Any order to move gets them up, and so does the button once all selected are dug in. Stop and Guard leave them dug in. 2 seconds between uses.
  - Demolition Crews go and charge the nearest known enemy building within 12 tiles (not walls).
  - Striders, Bulwarks and Hammerfall Walkers go into Overdrive: 30% faster and quicker to fire for 8 seconds, while it wears off 20% of full HP bit by bit (never below 1 HP). 30 seconds between uses. Not when they have 20% or less left.
  - Stim Runners take Stim: 50% faster for 6 seconds, at no cost. 20 seconds between uses.
  - Fume Carriers leave a trail of gas behind them for 8 seconds. 30 seconds between uses.
  - EMP Vans send out a pulse: enemy vehicles, mechs, harvesters and defenses within 4 tiles neither move nor fire for 6 seconds. Soldiers aren't affected. 30 seconds between uses.
- **Tier 2:** a unit that needs a lab can be ordered only while that lab stands. What was ordered before stays in the queue.
- **Artillery:** outranges every Tier 1 defense and sees as far as it fires. Its shells take about a second to land, so moving targets are often missed. Mountains and city blocks stop them. No minimum range.
- **Bastion Cannon:** can't fire at anything within 3 tiles of its walls (4 from its middle) and takes the nearest enemy outside that circle. An enemy that drives in under it is let go. Placing or tapping it shows both circles.
- **Brace (Hammerfall Walker):** after moving it stands still for 1.3 seconds before it fires.
- **Capstones:** one for each player, 5,000 Scrap, after the Tier 3 lab; the setup screen can leave them out (Superweapons). A finished one charges for 6 minutes, at half speed when its owner is short of power and not at all without any. Every player sees the time left. Its strike goes to any square of the map, explored or not; everybody sees the square for 4 seconds before it hits. Its damage ignores armor and hurts everyone in the square, the owner's own too. An HQ loses at most half of its full HP to one strike.
  - **Seismic Strike (Civil):** 6 × 6 tiles, 2,000 to buildings, 600 to ground units, and rubble that halves the speed of ground units for 30 seconds.
  - **Wrecking Slug (Mechanical):** 3 × 3 tiles, 4,000 to buildings and ground units.
  - **Blackout Pulse (Electrical):** 10 × 10 tiles, 200 to everything, aircraft too; vehicles, mechs, aircraft, defenses and power plants are off for 20 seconds.
  - **Corrosion Plume (Chemical):** 8 × 8 tiles for 30 seconds: each second 40 to soldiers without a mask and 15 to vehicles and buildings, and Corrode on all of them. Aircraft fly over it.
- **Tunnel Boring Machine (Civil):** Burrow, then a tap: it goes under the ground with its load and comes up there 15 seconds later, wherever its player has explored, on a plateau too. Under the ground nobody can see or hit it; its owner sees earth stir at the spot, and in the last 3 seconds everybody who sees the spot does. Its load gets out by itself. Again after 40 seconds. A vehicle takes the room of four soldiers; no aircraft and no other carriers.
- **Colossus Walker (Mechanical):** its flak finds its own targets, whatever the cannons do. On the move it destroys enemy soldiers and light vehicles it steps on, except Bruisers.
- **Railgun Carriage (Electrical):** its beam goes on to its full range through every enemy unit on the line. Rock stops it, and it doesn't hurt friends, unless told to with Force fire.
- **Apex Mutant (Chemical):** Leap, then a tap: up to 6 tiles, over walls, rock and units; again after 12 seconds. It leaps of its own accord at what it is attacking when that is 2.5 to 6 tiles away and it could also walk there. Enemy vehicles within 2 tiles of its landing are stunned for 2 seconds. Too large for carriers.
- **Aircraft** fly straight over walls, buildings, water, cliffs and rock, at their own speed, and hover when they have nothing to do. Only weapons that hit aircraft can hurt them; shots at them follow them. Rock is no cover from an aircraft, nor for one. Gas, live fences and an EMP Van's pulse do nothing to them. Repair buildings mend them. One shot down over open ground leaves a wreck.
- **Artillery** (Rockfall Launcher, Hammerfall Walker, Canister Mortar Truck) lobs its shells over rock; someone still has to see the target.
- **Sky Crane (Civil):** made at the Helipad. Takes one vehicle, or five soldiers, of its own player; they have to get under it. It sets its load down on open ground within 3 tiles, and keeps it when there is none. When it is shot down its load gets out with half its HP, or is lost with it where there is no ground. Its ability sets a finished Pillbox down right below it, anywhere a building can stand, for 400 Scrap; the next one takes 15 seconds within 4 tiles of a Helipad.
- **Crop Duster (Chemical):** never stops over its target: it flies past, turns and comes back, spraying what is within 1.5 tiles and leaving a line of gas that stays 6 seconds.
- **Computers and aircraft:** a computer that sees enemy aircraft puts up an anti-air defense for every two of them, up to its level's limit.
- **Concrete Pumper (Civil):** its spray hits every enemy in a cone of about 75 degrees and halves their speed for 5 seconds, vehicles and soldiers. With nothing to fire at, it gives the nearest damaged building or wall of its side within 3.5 tiles 25 HP a second, for free.
- **Thick Wall (Civil):** drawn over Concrete Walls, it thickens them at once for the difference in price (24 a segment), damage kept; elsewhere it goes up like any wall.
- **Wrecks:** a destroyed vehicle, mech or harvester leaves a wreck for 60 seconds. It blocks nothing.
- **Recovery Rig (Mechanical):** mends its player's vehicles and mechs within 3 tiles by 2% of full HP a second, for free, even in a fight; two rigs don't mend one faster, and a rig doesn't mend itself. It takes wrecks within 3 tiles apart, whoever's they were, for 25% of the unit's price in Scrap (60 a second). An idle rig drives to a wreck it can see within 12 tiles; one on Guard stays.
- **Research (Mechanical):** tap the Machine Shop. Plated Armor (1,000): +20% HP; Geared Transmission (800): +15% speed; Autoloader (1,200): +15% fire rate. For every vehicle, mech and harvester, there and still to come. One at a time in each Machine Shop, paid as it goes, half as fast when power is short; stopping gives the Scrap back. It stays when the Machine Shop is lost.
- **Catalyzed Bruiser:** heals 1.5% of full HP a second anywhere, even in a fight.
- **Capacitor Bank (Electrical):** while power is short, it keeps defenses at full rate for up to 30 seconds, even with no power at all; it fills up again in 2 minutes of enough power. Several banks don't add up. Surge (tap the bank, then Ability) makes all your defenses fire 50% faster for 20 seconds, once every 3 minutes.
- **Garrisons:** 12 soldiers with guns (no Demolition Crews) in a Pillbox (Civil). The other three factions have no garrison. The building is marked blue while the selected soldiers are on their way. Inside they can't be hit, selected or seen; they fire from its walls at their own range and earn ranks. Ability with the building selected lets them out; they also step out unhurt when it is sold or destroyed.
- **Field Maintenance (Mechanical):** vehicles, mechs, harvesters and turrets get 1.5% of full HP back a second, free, up to full HP, once they have neither fired nor taken damage for 10 seconds. It stops as soon as they do either. Overdrive counts as damage. It adds to the Repair Gantry.
- **Chain lightning (Electrical):** a hit jumps from the target to the nearest enemy within 2.5 tiles for half the damage, and on from there, never to the same unit twice; how many times is in the tables. It jumps from a building to units, never to a building, and not through rock. A miss doesn't jump. The Coilgunner's long shot doesn't chain.
- **Grid Surplus (Electrical):** every 50 spare power makes defenses that use power fire 5% faster, up to 25%. It follows the power at once, up or down.
- **Fence Pylons (Electrical):** finished pylons of one side in a straight line, up to 5 tiles apart with nothing built and no rock between them, link up while that side makes any power. Enemy soldiers can't pass. Enemy vehicles can, but take 50 Electric damage (before armor) every 5 updates while on a fence tile. The owner's units pass freely. Without fog, both sides' soldiers plan their routes round every fence. The other side learns of a fence, and of its going on or off, only when it sees the pylons. Units attack pylons like any building; the computer breaks one when a fence shuts its soldiers out.
- **Gas (Chemical):** sprays and gas trails leave clouds that last 5 seconds, a Canister Mortar's shells clouds of 8 seconds. Each soldier standing in enemy gas loses 10 HP a second, whatever the number of clouds; digging in doesn't help. Vehicles, mechs and buildings are safe, and so are soldiers inside something. All Chemical soldiers wear masks, so gas does nothing between two Chemical sides. A new cloud on an old one makes it last its full time again. Your own gas never hurts you. It doesn't lie on rock, and shows only where you see.
- **Sprays (Chemical):** the Sprayer and the Vapor Sprayer hit every enemy in a cone of 45 degrees out to their full range, at full damage. With Force fire, friends too.
- **Emptying a garrison (Chemical):** when a Sprayer hits a building with soldiers inside, one of them takes three times the damage, on top of what the building takes.
- **Corrode (Chemical):** a unit or building hit by an Acid Grenadier or a Corroder takes 25% more damage from everything for 10 seconds. Another hit starts the time again; it never adds up. It shows in yellow.
- **Scrubber Tower (Chemical):** with enough power, clears enemy gas within 6 tiles.
- **Decon Bay (Chemical):** besides mending vehicles, it washes Corrode off its side's units and clears enemy gas within 9 tiles, as long as the side makes any power.
- **Faster training (Chemical):** the Muster Hall trains soldiers 25% faster, for the same price.
- **Fume Carrier (Chemical):** holds 5 soldiers of any kind. Inside they can't be hit, seen or selected, and don't fire. Unload lets them out beside it. When it is destroyed they get out with half the HP they had.
- **Patrols** fight like an attack move: while any member has a target the group waits, and goes on once the enemies are gone (or after 10 seconds in which nobody fires). Enemies more than 26 tiles from the group are left alone.
- The computer uses these too; see "The computer opponent".

## Other modes

- **Routes and fog:** each side plans its routes on the map as it knows it: all the rock, and only the buildings it has seen. When it sees a new building, or sees that one is gone, its units plan again. Both sides know from the start where the HQs are, because the start spots are on the map. Without fog, both sides know everything.
- **Battle lab:** pick each side's faction and units, up to 250 a side (500 on a map for four), on flat open ground or any map, Canyon Crossing included; the enemy attacks or holds, with fog of war off or on. Never saved. Its speed test sends 500 against 500 on Canyon Crossing, and the end screen of every lab fight shows the frame rate.
- **Tank battle** (Phase 2) and **stress test** (Phase 1) stay in the menus.

## Saving

A match saves itself every minute and when you leave the app. One save, on the iPad only. The save holds the whole rules state and its checksum, which must match after loading. `SAVE_FORMAT` is 5: only matches saved by 0.10.0 or later load; the game says so when it finds an older one. The map itself is not in the save, so changing a map file means raising `SAVE_FORMAT`.

## Sound

- What you hear depends on where you look: loudest in the middle of the view, to the left or right of it on that side, quieter from high up, and gone two and a half screens away. Capstone strikes are heard everywhere. Enemies out of sight make no sound.
- Music follows the fighting you can see: calm, watchful or battle. Each faction has its own tune.
- Crews answer when selected or sent, and the site office reports news; urgent news cuts in, the rest waits its turn or is dropped after 5 seconds. The same news is not repeated for a while (base under attack: 25 seconds).
- Music, Sound effects and Voices each have a slider from Off to 100%, in steps of 5; Captions show every line as text. The game follows the iPad's silent mode and leaves other apps' music playing.

## Not built yet

Balance and tuning (Phase 7).
