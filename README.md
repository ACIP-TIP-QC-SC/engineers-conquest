# Engineer's Conquest

An original, free, fully offline real-time strategy game for **iPad (10th generation)**.
It is a web app: open the link once in Safari, add it to the Home Screen, and it
plays in Airplane Mode from then on. No App Store, no Mac, no account, no payments.

**Status:** Phase 0 (setup). The app installs, works offline, and shows placeholder
units driven by the game rules in a background worker, with an fps readout.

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

Add `?units=500` to the link to change how many units are on the map.

## Develop

Needs Node.js 22 or later.

```sh
npm install
npm run dev          # local server with hot reload
npm test             # rules tests (Vitest)
npm run build        # type check and production build into dist/
npm run test:e2e     # browser tests against the build (run `npx playwright install` once)
```

## Layout

```
index.html           Page shell, iPad Home Screen settings
vite.config.ts       Build, offline caching (service worker) and web app manifest
src/
  main.ts            Starts the rules worker, draw loop and offline support
  sim/               Game rules: fixed-point math, seeded random, world, worker
  render/            Three.js scene
  ui/                HUD and offline registration
public/icons/        App icons (made by scripts/make_icons.py)
tests/unit/          Rules tests
e2e/                 Browser tests, including an offline reload
.github/workflows/   Tests on every push; publishes main to GitHub Pages
```

## Originality

Engineer's Conquest is its own game, with its own factions, units, art, sound and
names. Do not copy code, assets or names from other games.
