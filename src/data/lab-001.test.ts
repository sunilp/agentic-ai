import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The first Lab-001 result, 87 against 74, cannot be reproduced. A page that quotes it says so. */
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : [join(dir, f.name)]));
const quoting = files('src/content')
  .map((f) => ({ f, text: readFileSync(f, 'utf8') }))
  .filter(({ text }) => /lab-001|multi-agent-vs-router/i.test(text) && /\b(87|81|14)\b ?(%|percent)|\*\*87%\*\*/.test(text));

describe('pages that quote the first Lab-001 result', () => {
  it('are found', () => expect(quoting.length).toBeGreaterThan(7));
  it('all carry the correction', () => expect(quoting.filter(({ text }) => !text.includes('label="Correction, December 2026"')).map(({ f }) => f)).toEqual([]));
});
