# Engineer's Conquest: game rules as built (v0.12.0)

What the game does today, taken from `data/` and `src/sim/`. The full design, including everything not built yet, is in `docs/02-DEVELOPMENT-PLAN.md` (Appendix A). When the two differ on something already built, this file and the data files win. Numbers live in `data/`; if you change one there, change it here too.

## The match

- One player against one computer opponent, on a map chosen in the main menu. Every map is the same turned half a turn: Snowline City (192 × 192 tiles, 12 salvage fields), Desert Lake (224 × 144, 10 fields) and Island City (180 × 180, 12 fields). The player picks a faction for each side: Civil, Mechanical or Electrical. Both may play the same one.
- Each side starts with an HQ and 5,000 Scrap. The opponent's base starts built up.
- **Winning:** destroy the enemy HQ. Losing your HQ loses, even with units left. (In four-player matches, a later step: a player is out when their HQ falls, and the last team standing wins.)
- The match holds 512 units, at most 250 a side, harvesters included. There is no selection limit.
- The rules run 15 updates a second. Distances are sub-tiles, 1,024 to a tile.

## Economy

- **Scrap** is the only currency. Harvesters carry it from a salvage field to a refinery by themselves. Fields hold 12,000 each and grow back 4 a second.
- **Paying:** buildings and units are paid for as they are made, 60 Scrap a second, and wait when Scrap runs out. So 600 Scrap takes 10 seconds.
- **No builders.** A building starts going up the moment it is placed; several can go up at once.
- **Placing:** within 6 tiles of one of your buildings; Civil defenses and walls within 12. Walls are drawn in straight lines of up to 24.
- **Power:** below 100%, building, training and vehicle repair run at 50% speed, powered defenses fire at half rate and the minimap goes dark. With no power at all, powered defenses and repair buildings stop. The Pillbox needs no power.
- **Queues:** each barracks and factory has its own queue, up to 20 of each unit it trains. All of the first kind are made before the next kind starts.
- **Repairing a building:** runs until it is whole; waits when Scrap runs out. It can be paused, carried on with, and cancelled (what was mended stays). So can a building that is going up. A full repair costs half the price, at 25% of the building speed. Civil buildings mend 50% faster.
- **Repairing vehicles:** a Motor Pool, Repair Gantry or Rewind Shop mends its side's vehicles, mechs and harvesters within 9 tiles of its middle: 2.5% of full HP a second (Mechanical 3.75%), a full repair costing 25% of the vehicle's price. Two do not mend faster. Soldiers are not mended.
- **Selling:** half the price back for a finished building, everything paid so far for one still going up. The HQ can't be sold.

## Terrain

Maps are in `data/maps/`; `src/sim/terrain.ts` turns their shapes into tiles. A map can be any rectangle.

- **Two levels:** low ground and plateaus. A plateau's edge is a cliff one tile wide, which nothing crosses. Ramps join the levels and are entered only from their two ends.
- **High ground:** a unit or defense on a plateau reaches 1 tile farther when it fires at low ground. Plateaus hide nothing: sight is a plain circle.
- **Rock** (mountains and city blocks) stops movement and shots, for both sides, units and defenses. Shots pass over cliffs, water, buildings and walls. Units ordered to attack or force fire move until they have a clear line; units and defenses that choose for themselves pick targets they can hit.
- **Rough ground** stops harvesters, except the Scrap Crawler.
- **Water** stops everything on the ground, but no shots. **Bridges** cross it: 14 tiles wide, open to all units in both directions, no building on them, and they can't be destroyed.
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
- **Force fire** hits whatever is at the spot, friend or foe, and stops when the unit or building aimed at is gone.
- **Routes:** when the way is blocked while units move, they take the next shortest way, or stop at the nearest spot they can reach.

## The opponent (a scripted stand-in until Phase 5)

- Trains fighting units without stopping. The first wave comes after 4 minutes, then one every 3 minutes: 4 units first, 4 more each time.
- Repairs its damaged buildings and pays for it.
- Does not rebuild lost buildings, replace lost harvesters or build a repair building.

## Factions built so far

Costs and HP include the faction bonus. Civil buildings go up 25% faster.

### Civil Engineering

| Building | Tier | Size | Scrap | Power | HP | Needs | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Site Office | 1 | 4 × 4 | Start | 0 | 3900 | None | HQ. Losing it loses the match |
| Generator Yard | 1 | 2 × 2 | 480 | +100 | 975 | None |  |
| Batching Plant | 1 | 3 × 3 | 1440 | -20 | 1560 | Generator Yard | Comes with one harvester |
| Quarry Pit | 1 | 3 × 3 | 800 | -10 | 1040 | Batching Plant | +150 Scrap a minute, at most 3 |
| Worker Camp | 1 | 3 × 2 | 320 | -10 | 1040 | Generator Yard | Trains Hardhat, Demolition Crew |
| Heavy Equipment Depot | 1 | 4 × 3 | 1440 | -25 | 1950 | Batching Plant | Trains Dump Hauler, Compactor |
| Survey Tower | 1 | 2 × 2 | 640 | -40 | 1040 | Batching Plant | Turns on the minimap |
| Pillbox | 1 | 2 × 2 | 400 | 0 | 1170 | Worker Camp | Ballistic 18, range 7, every 0.7 s |
| Flak Nest | 1 | 2 × 2 | 560 | -20 | 910 | Worker Camp | Flak 30, range 9, every 1.0 s, aircraft only |
| Concrete Wall | 1 | 1 × 1 | 24 | 0 | 390 | Generator Yard |  |
| Materials Testing Lab | 2 | 3 × 3 | 1200 | -50 | 1560 | Heavy Equipment Depot, Survey Tower | Unlocks nothing yet (Tier 2 units come in 4C, Tier 3 in 4D) |
| Structural Research Center | 3 | 3 × 3 | 1600 | -100 | 1560 | Materials Testing Lab | Unlocks nothing yet (Tier 2 units come in 4C, Tier 3 in 4D) |
| Motor Pool | 1 | 3 × 3 | 800 | -30 | 1300 | Heavy Equipment Depot | Mends vehicles near it |

| Unit | Scrap | HP | Armor | Speed (tiles/s) | Weapon | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Dump Hauler | 1550 | 600 | heavy | 2.2 | None | Harvester, 600 Scrap a load |
| Hardhat | 130 | 125 | infantry | 1.8 | Ballistic 12, range 5, every 1.0 s |  |
| Demolition Crew | 440 | 140 | infantry | 2.1 | Explosive 600, range 1, every 6.0 s, buildings only, blows after 5 s |  |
| Compactor | 1200 | 1200 | heavy | 2.5 | Explosive 110, range 7, every 2.8 s, splash 0.5 |  |

### Mechanical Engineering

| Building | Tier | Size | Scrap | Power | HP | Needs | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Assembly Hall | 1 | 4 × 4 | Start | 0 | 3000 | None | HQ. Losing it loses the match |
| Combustion Plant | 1 | 2 × 2 | 600 | +100 | 750 | None |  |
| Salvage Mill | 1 | 3 × 3 | 1800 | -20 | 1200 | Combustion Plant | Comes with one harvester |
| Fitters' Barracks | 1 | 3 × 2 | 400 | -10 | 800 | Combustion Plant | Trains Rivetman, Exo Trooper |
| Fabrication Bay | 1 | 4 × 3 | 1800 | -30 | 1500 | Salvage Mill | Trains Scrap Crawler, Strider, Bulwark |
| Gyro Tower | 1 | 2 × 2 | 800 | -40 | 800 | Salvage Mill | Turns on the minimap |
| Rotary Cannon Turret | 1 | 2 × 2 | 600 | -15 | 900 | Fitters' Barracks | Ballistic 12, range 7, every 0.3 s |
| Flak Turret | 1 | 2 × 2 | 700 | -20 | 700 | Fitters' Barracks | Flak 30, range 9, every 1.0 s, aircraft only |
| Steel Plate Wall | 1 | 1 × 1 | 30 | 0 | 300 | Combustion Plant |  |
| Machine Shop | 2 | 3 × 3 | 1500 | -50 | 1200 | Fabrication Bay, Gyro Tower | Unlocks nothing yet (Tier 2 units come in 4C, Tier 3 in 4D) |
| Proving Grounds | 3 | 3 × 3 | 2000 | -100 | 1200 | Machine Shop | Unlocks nothing yet (Tier 2 units come in 4C, Tier 3 in 4D) |
| Repair Gantry | 1 | 3 × 3 | 1000 | -30 | 1250 | Fabrication Bay | Mends vehicles near it |

| Unit | Scrap | HP | Armor | Speed (tiles/s) | Weapon | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Scrap Crawler | 1400 | 550 | heavy | 2.3 | None | Harvester, 500 Scrap a load |
| Rivetman | 120 | 115 | infantry | 1.8 | Ballistic 11, range 5, every 0.9 s |  |
| Exo Trooper | 350 | 200 | infantry | 1.3 | Explosive 40, range 5, every 2.0 s | Takes 75% of Ballistic damage |
| Strider | 600 | 500 | light | 4.0 | Ballistic 20, range 6, every 0.4 s, also aircraft at 50% |  |
| Bulwark | 1000 | 1050 | heavy | 2.3 | Explosive 95, range 7, every 2.7 s, splash 0.5 |  |

### Electrical Engineering

| Building | Tier | Size | Scrap | Power | HP | Needs | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Main Substation | 1 | 4 × 4 | Start | 0 | 3000 | None | HQ. Losing it loses the match |
| Turbine Plant | 1 | 2 × 2 | 600 | +150 | 750 | None |  |
| Smelter | 1 | 3 × 3 | 1800 | -20 | 1200 | Turbine Plant | Comes with one harvester |
| Lineworker Depot | 1 | 3 × 2 | 400 | -10 | 800 | Turbine Plant | Trains Volt Rifleman, Coilgunner |
| Motor Works | 1 | 4 × 3 | 1800 | -30 | 1500 | Smelter | Trains Induction Hauler, Arc Rover, Stormcoil Tank |
| Signal Mast | 1 | 2 × 2 | 800 | -40 | 800 | Smelter | Turns on the minimap |
| Fence Pylon | 1 | 1 × 1 | 100 | -5 | 300 | Turbine Plant | Live fence to the next pylon, up to 5 tiles away |
| Arc Tower | 1 | 2 × 2 | 800 | -75 | 900 | Lineworker Depot | Electric 60, range 7, every 1.5 s, jumps to 2 more |
| Spark Gap AA | 1 | 2 × 2 | 700 | -30 | 700 | Lineworker Depot | Flak 30, range 9, every 1.0 s, aircraft only |
| Power Electronics Lab | 2 | 3 × 3 | 1500 | -50 | 1200 | Motor Works, Signal Mast | Unlocks nothing yet (Tier 2 units come in 4C, Tier 3 in 4D) |
| High-Voltage Lab | 3 | 3 × 3 | 2000 | -100 | 1200 | Power Electronics Lab | Unlocks nothing yet (Tier 2 units come in 4C, Tier 3 in 4D) |
| Rewind Shop | 1 | 3 × 3 | 1000 | -30 | 1250 | Motor Works | Mends vehicles near it |

| Unit | Scrap | HP | Armor | Speed (tiles/s) | Weapon | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Induction Hauler | 1400 | 550 | heavy | 2.3 | None | Harvester, 500 Scrap a load, unloads twice as fast |
| Volt Rifleman | 150 | 115 | infantry | 1.8 | Electric 14, range 4.5, every 1.6 s, jumps to 1 more |  |
| Coilgunner | 400 | 130 | infantry | 1.5 | Electric 70, range 8, every 3.0 s |  |
| Arc Rover | 600 | 430 | light | 4.2 | Electric 22, range 5, every 0.8 s, jumps to 2 more |  |
| Stormcoil Tank | 1000 | 920 | heavy | 2.4 | Electric 70, range 6.5, every 2.7 s, jumps to 1 more |  |

## Battle systems

Values are in `data/combat.json`; sight, crushing and abilities are on each unit and building.

- **Fog of war:** each side sees circles round its own units and buildings; nothing blocks sight. Sight in tiles: harvesters 7, soldiers 8, Compactor, Bulwark and Stormcoil Tank 9, Coilgunner 10, Strider and Arc Rover 11; most buildings 8, HQ and defenses 11, a building going up 4, the Survey Tower, Gyro Tower and Signal Mast 22 (8 in a power shortage). It is worked out 3 times a second. Enemy units out of sight are hidden, can't be targeted and make no sound or mark. Enemy buildings stay as last seen until someone looks again; attacking one that is already gone sends the units to look. A target that slips into the fog is searched for where it was. The computer follows the same rules, except that it always knows where your HQ is, as you do of its (both start spots are fixed).
- **Ranks:** a unit's rank comes from the price of what it destroys: Veteran at 3 times its own price (+10% damage and HP), Elite at 7 times (+20%, and 1% of HP back a second). One chevron or two.
- **Crushing:** a Compactor on the move kills enemy soldiers under it.
- **Abilities (Ability button):**
  - Hardhats dig in: damage taken is divided by 1.5, they still fire but don't move. Any order to move gets them up, and so does the button once all selected are dug in. Stop and Guard leave them dug in. 2 seconds between uses.
  - Demolition Crews go and charge the nearest known enemy building within 12 tiles (not walls).
  - Striders and Bulwarks go into Overdrive: 30% faster and quicker to fire for 8 seconds, while it wears off 20% of full HP bit by bit (never below 1 HP). 30 seconds between uses. Not when they have 20% or less left.
- **Garrisons:** 12 soldiers with guns (no Demolition Crews) in a Pillbox (Civil). Mechanical and Electrical have no garrison. The building is marked blue while the selected soldiers are on their way. Inside they can't be hit, selected or seen; they fire from its walls at their own range and earn ranks. Ability with the building selected lets them out; they also step out unhurt when it is sold or destroyed.
- **Field Maintenance (Mechanical):** vehicles, mechs, harvesters and turrets get 1.5% of full HP back a second, free, up to full HP, once they have neither fired nor taken damage for 10 seconds. It stops as soon as they do either. Overdrive counts as damage. It adds to the Repair Gantry.
- **Chain lightning (Electrical):** a hit jumps from the target to the nearest enemy within 2.5 tiles for half the damage, and on from there, never to the same unit twice; how many times is in the tables. It jumps from a building to units, never to a building, and not through rock. A miss doesn't jump. The Coilgunner's long shot doesn't chain.
- **Grid Surplus (Electrical):** every 50 spare power makes defenses that use power fire 5% faster, up to 25%. It follows the power at once, up or down.
- **Fence Pylons (Electrical):** finished pylons of one side in a straight line, up to 5 tiles apart with nothing built and no rock between them, link up while that side makes any power. Enemy soldiers can't pass. Enemy vehicles can, but take 50 Electric damage (before armor) every 5 updates while on a fence tile. The owner's units pass freely. Without fog, both sides' soldiers plan their routes round every fence. The other side learns of a fence, and of its going on or off, only when it sees the pylons. Units attack pylons like any building; the computer breaks one when a fence shuts its soldiers out.
- **Patrols** fight like an attack move: while any member has a target the group waits, and goes on once the enemies are gone (or after 10 seconds in which nobody fires). Enemies more than 26 tiles from the group are left alone.
- The computer doesn't use abilities or garrisons yet (Phase 5).

## Other modes

- **Routes and fog:** each side plans its routes on the map as it knows it: all the rock, and only the buildings it has seen. When it sees a new building, or sees that one is gone, its units plan again. Both sides know from the start where the HQs are, because the start spots are on the map. Without fog, both sides know everything.
- **Battle lab:** pick each side's faction and units, up to 250 a side, on flat open ground or any map; the enemy attacks or holds, with fog of war off or on. Never saved.
- **Tank battle** (Phase 2) and **stress test** (Phase 1) stay in the menus.

## Saving

A match saves itself every minute and when you leave the app. One save, on the iPad only. The save holds the whole rules state and its checksum, which must match after loading. `SAVE_FORMAT` is 5: only matches saved by 0.10.0 or later load; the game says so when it finds an older one. The map itself is not in the save, so changing a map file means raising `SAVE_FORMAT`.

## Not built yet

Chemical (4B2); four-player matches on Maps 4 and 5; Tier 2 and aircraft (4C); Tier 3 and Capstones (4D); the real opponent with four difficulty levels (Phase 5); finished art, music and voices (Phase 6).
