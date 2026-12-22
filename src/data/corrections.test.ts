import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const files = (readdirSync('src/content', { recursive: true }) as string[]).filter((f) => f.endsWith('.mdx') && !f.startsWith('projects/'))
  .map((f) => ({ f, text: readFileSync(`src/content/${f}`, 'utf8') }));

describe('a page with a correction', () => {
  const corrected = files.filter(({ text }) => /label="Correction,|resultLabel: Corrected/.test(text));
  it('is found', () => expect(corrected.length).toBeGreaterThan(9));
  it('carries its date, so search engines and programs learn that it changed', () =>
    expect(corrected.filter(({ text }) => !/^corrected: 2026-\d\d-\d\d$/m.test(text.split('\n---')[0])).map(({ f }) => f)).toEqual([]));
});
