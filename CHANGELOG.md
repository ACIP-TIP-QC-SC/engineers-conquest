# Changelog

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
