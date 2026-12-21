// Lint rule for the game rules (src/sim/): blocks anything that could make
// two devices disagree. Run with `npm run lint`; CI runs it on every push.
//
// Blocked: Math.random, Date, performance, and decimal math functions such as
// Math.sin, Math.sqrt or Math.pow. Allowed Math functions are whole-number safe.
// The worker files only drive the clock and messages, never the rules state,
// so they are checked for Math.random and decimal math but may read the clock.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
// An optional folder argument is used by the lint's own test.
const simDir = process.argv[2] ?? join(root, 'src', 'sim');

const ALLOWED_MATH = new Set(['floor', 'ceil', 'trunc', 'round', 'abs', 'min', 'max', 'sign', 'imul', 'clz32']);
const CLOCK_FILES = new Set(['sim.worker.ts', 'verify.worker.ts']);
const BANNED_ALWAYS = [
  { re: /\bMath\.random\b/, why: 'use the seeded Rng from rng.ts' },
  { re: /\bcrypto\.getRandomValues\b/, why: 'use the seeded Rng from rng.ts' },
  { re: /\*\*/, why: 'the ** operator works in decimals; multiply whole numbers instead' },
  { re: /\bparseFloat\b|\btoFixed\b|\bFloat(32|64)Array\b/, why: 'decimal numbers are not allowed in rules state' },
];
const BANNED_CLOCK = [
  { re: /\bDate\b/, why: 'rules time is the update count, never the clock' },
  { re: /\bperformance\b/, why: 'rules time is the update count, never the clock' },
];

/** Removes comments and string contents so they cannot trip the checks. */
function strip(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/.*$/gm, '')
    .replace(/(['"`])(?:\\.|(?!\1)[^\\\n])*\1/g, (m) => m[0] + ' '.repeat(m.length - 2) + m[0]);
}

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : [],
  );
}

const problems = [];
for (const file of files(simDir)) {
  const name = file.split('/').pop();
  const lines = strip(readFileSync(file, 'utf8')).split('\n');
  lines.forEach((line, n) => {
    const where = `${relative(root, file)}:${n + 1}`;
    for (const m of line.matchAll(/\bMath\.([A-Za-z0-9_]+)/g)) {
      if (!ALLOWED_MATH.has(m[1])) problems.push(`${where}  Math.${m[1]} is decimal math; use fixed.ts or angle.ts`);
    }
    const rules = CLOCK_FILES.has(name) ? BANNED_ALWAYS : [...BANNED_ALWAYS, ...BANNED_CLOCK];
    for (const { re, why } of rules) {
      if (re.test(line)) problems.push(`${where}  ${line.trim()}  (${why})`);
    }
  });
}

if (problems.length) {
  console.error(`Rules lint found ${problems.length} problem(s) in src/sim/:\n` + [...new Set(problems)].join('\n'));
  process.exit(1);
}
console.log('Rules lint: src/sim/ uses whole-number math only.');
