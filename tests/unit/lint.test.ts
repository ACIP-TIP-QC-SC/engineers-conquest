import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const script = new URL('../../scripts/lint-sim.mjs', import.meta.url).pathname;

function lint(dir?: string): { ok: boolean; output: string } {
  try {
    const output = execFileSync('node', dir ? [script, dir] : [script], { encoding: 'utf8', stdio: 'pipe' });
    return { ok: true, output };
  } catch (e) {
    const err = e as { stderr: string };
    return { ok: false, output: err.stderr };
  }
}

describe('rules lint', () => {
  it('passes on the real rules code', () => {
    expect(lint().ok).toBe(true);
  });

  it('catches decimal math, Math.random and the clock', () => {
    const dir = mkdtempSync(join(tmpdir(), 'lint-sim-'));
    writeFileSync(
      join(dir, 'bad.ts'),
      [
        'const a = Math.sin(1);',
        'const b = Math.random();',
        'const c = Date.now();',
        'const d = performance.now();',
        'const e = 2 ** 3;',
        '// Math.cos in a comment is fine',
        "const f = 'Math.sqrt in a string is fine';",
        'const g = Math.floor(7 / 2);',
      ].join('\n'),
    );
    const { ok, output } = lint(dir);
    expect(ok).toBe(false);
    expect(output).toContain('Math.sin');
    expect(output).toContain('Math.random');
    expect(output).toContain('Date');
    expect(output).toContain('performance');
    expect(output).toContain('**');
    expect(output).not.toContain('Math.cos');
    expect(output).not.toContain('Math.sqrt');
    expect(output).not.toContain('Math.floor');
  });
});
