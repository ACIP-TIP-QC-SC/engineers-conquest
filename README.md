# Engineer's Conquest

An original, free, fully offline real-time strategy game for **iPad (10th generation)**.
It is a web app: open the link once in Safari, add it to the Home Screen, and it
plays in Airplane Mode from then on. No App Store, no Mac, no account, no payments.

**Status (v0.33.0):** all four factions (Civil, Mechanical, Electrical, Chemical) play from Tier 1 to Tier 3, with aircraft and a Capstone superweapon each,
on five maps with plateaus, bridges and fog of war, two of them for four players, in any teams. The skirmish setup screen sets sides, colors, starting spots, teams and match options. The
computer opponent has four levels, from Easy to Expert; see `docs/01-HANDOFF.md`.

**How it got here:** Phase 4 (combat) is being built in steps. Step 4A1 (v0.7.0, with fixes from the first iPad test in v0.8.0) is out: Civil
and Mechanical infantry and vehicles fight, defenses fire, buildings are destroyed, an
opponent attacks in waves, and you win by destroying the enemy HQ. The Battle
lab sets up fights between two armies. Phase 3 (base and economy) was tested on the
iPad with it. Phase 1 (stress test, 500 tanks at 60 fps) and Phase 2 (camera and touch
controls) passed on the iPad; the tank battle and the stress test are in the menus.

## Tech stack

| Need | Choice |
| --- | --- |
| Language and build | TypeScript, Vite |
| 3D drawing | Three.js (WebGL 2), one instanced draw call per unit type |
| Game rules | Runs in a Web Worker at 15 updates a second; whole-number (fixed-point) math and a seeded random generator, so the same commands always give the same result |
| Offline play | Service worker (vite-plugin-pwa / Workbox) caches every file |
| Tests | Vitest for rules, Playwright for the app in iPad WebKit and Chromium |
| Hosting | GitHub Pages (free, needs a public repository) |

Every tool is free and open source. The project uses no paid services.

## Play on the iPad

1. Open the published link in **Safari**.
2. Tap **Share**, then **Add to Home Screen**.
3. Open it from the Home Screen once while online; a "Ready to play offline" note appears.
4. From then on it opens in Airplane Mode.

### Controls

Tap a tank to select it, drag one finger to box a group, tap the ground to move and
an enemy to attack. Hold one finger still to deselect or cancel; hold one finger and
tap a tank with a second to take it out of the selection. Two or three fingers move
the map; pinch zooms (only after the gap changes by 10%, so scrolls never zoom).
**Help** lists every control. A mouse works too: left selects and orders, right
cancels, the wheel zooms.

### Running the 15-minute stress test

1. Set **Settings > Display & Brightness > Auto-Lock** to **Never** for the test.
2. Leave your usual apps open in the background.
3. Open the app, tap **Menu**, choose **300** tanks, resolution **2** and shadows **On**.
4. Tap **Start 15-minute test** and leave the iPad alone. The computer plays both
   sides. Switching apps or locking the screen ends the run.
5. When it finishes, tap **Copy results** and paste them into a message.

If a run is cut short (crash, reload or leaving the app), its results appear the next
time the app opens. In the Menu, **Last results** shows the most recent run again; **Repeat check**
plays the same seed twice and compares the checksums.

Link options: `?units=500` sets the tank count (up to 2,000); `?testMinutes=1` shortens
the test for a quick check.

## Develop

Needs Node.js 22 or later.

```sh
npm install
npm run dev          # local server with hot reload
npm test             # rules tests (Vitest)
npm run lint         # blocks decimal math, Math.random and the clock in src/sim/
npm run build        # type check and production build into dist/
npm run test:e2e     # browser tests against the build (run `npx playwright install` once)
```

## Layout

```
index.html           Page shell, iPad Home Screen settings
vite.config.ts       Build, offline caching (service worker) and web app manifest
src/
  main.ts            Starts the rules worker, draw loop and offline support
  sim/               Game rules: fixed-point math, angle tables, flow fields, world, workers
  render/            Three.js scene (instanced tanks, effects, selection) and camera rig
  audio/             Sound effects and music made by code, voice lines, mixing
  ui/                Gestures, controls, panel, 15-minute test run, offline registration
data/                Rules values (stress-test.json); whole numbers only
docs/                Hand-off (01-HANDOFF.md) and development plan (02-DEVELOPMENT-PLAN.md)
scripts/             Icon and angle-table generators, rules lint
public/icons/        App icons (made by scripts/make_icons.py)
tests/unit/          Rules, gesture, camera and controls tests
e2e/                 Browser tests: touch controls, stress test, offline reload
.github/workflows/   Tests on every push; publishes main to GitHub Pages
```

## Originality

Credits for the placeholder voices and libraries are in `CREDITS.md`.

Engineer's Conquest is its own game, with its own factions, units, art, sound and
names. Do not copy code, assets or names from other games.
