import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { ICONS } from '../../src/ui/icons';

it('every command has its picture', () => {
  const html = readFileSync('index.html', 'utf8');
  const names = [...html.matchAll(/data-cmd="(\w+)"/g)].map((m) => m[1]!);
  expect(names.length).toBeGreaterThan(10);
  for (const name of names) expect(ICONS, name).toContain(name);
});
