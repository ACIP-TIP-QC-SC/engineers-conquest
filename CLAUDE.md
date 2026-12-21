# Engineer's Conquest: notes for AI assistants

- Installable offline web app (PWA) for iPad 10th gen (A14, 1180x820 pt, 60 Hz, iPadOS Safari/WebKit).
- TypeScript + Vite + Three.js. Rules in a Web Worker (`src/sim/`) at 15 ticks/s; drawing at 60 fps.
- Rules must be deterministic: fixed-point math (`src/sim/fixed.ts`), seeded `Rng`, no `Math.random`,
  no floats or `Date`/`performance` in rules state. The golden checksum test in `tests/unit/world.test.ts`
  changes only when rules change on purpose.
- Original game: never add code, names, art, audio or content from other games.
- Fully offline: no network calls, analytics or ads. Everything must be precached by the service worker.
- No paid services, subscriptions or payments anywhere.
- Commands: `npm test`, `npm run build`, `npm run test:e2e` (needs the build first).
  Where browser downloads are blocked, set `CHROMIUM_PATH` to an installed Chromium and use `--project=chromium`.
