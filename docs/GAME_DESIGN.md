# Game design (working draft)

## Pitch

Two engineering corps race to claim a ruined industrial frontier. Every
structure is raised by field engineers called Surveyors, every army runs on
scrap hauled out of salvage fields, and the side that out-builds the other wins.

## Pillars

1. **Built for thumbs.** Every action works with taps, drags, and pinches.
   Big buttons, forgiving touch targets, no tiny hotkeys.
2. **Short matches.** Skirmishes last 10 to 20 minutes, so a game fits a commute.
3. **Fully offline.** Campaign, skirmish vs AI, and saves all live on the device.
4. **Engineering first.** Building, repairing, and capturing salvage matter as
   much as fighting.

## Factions (draft)

| Faction | Style |
| --- | --- |
| **Foundry Compact** | Heavy, slow, armored. Rivets, steam, and steel plate. Amber colors. |
| **Tideline Syndicate** | Fast, fragile, clever. Hover craft and drones built from coastal salvage. Teal colors. |

## Units in the prototype (Foundry Compact)

| Unit | Role | Notes |
| --- | --- | --- |
| Surveyor | Builder | Unarmed. Places and repairs structures. |
| Rivetman | Infantry | Cheap, best in groups. |
| Bulwark | Vehicle | Tracked walker with a slug cannon. |
| Mule Hauler | Harvester | Collects scrap and returns it to a Refinery. |

Stats live in `data/units/*.tres`.

## Economy (planned)

- **Scrap** is the only currency. Mule Haulers gather it from salvage fields.
- **Power** comes from Boiler Stacks. Low power slows production.

## Roadmap

1. ~~Prototype: units, pathfinding, combat, skirmish AI, win/lose~~
2. Base building: Surveyors place a Command Yard, Boiler Stack, Refinery, Barracks, Works
3. Economy: salvage fields, Mule Haulers, Scrap counter, build queue UI
4. Fog of war and minimap
5. Box select (long-press and drag) and control groups
6. Second faction (Tideline Syndicate)
7. Original art pass (sprites, terrain tiles, effects) and audio
8. Campaign missions and difficulty levels for the AI
9. Store builds: App Store and Google Play (free, no ads, no in-app purchases)
