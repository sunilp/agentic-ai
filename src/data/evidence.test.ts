import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : [join(dir, f.name)]));
const pages = files('src/content/evidence').filter((f) => f.endsWith('.mdx')).map((f) => {
  const [, front, ...body] = readFileSync(f, 'utf8').split(/^---$/m);
  return { f, data: parse(front), body: body.join('---') };
});

/** The document agent's March 2026 figures cannot be reproduced from the test set in this repo. These are the ones to look for. */
const TAKEN_DOWN = /63\.3 ?(%|percent)|76\.7 ?(%|percent)|56\.7 ?(%|percent)|83\.3 ?(%|percent)|66\.7 ?(%|percent)|13\.4 ?(pp|percentage)|baseline-v1|5,120 ?ms|\$0\.288/;

describe('evidence pages', () => {
  it('say whether they were measured, written as an example, or withdrawn', () =>
    expect(pages.filter((p) => !['measured', 'example', 'withdrawn'].includes(p.data.status)).map((p) => p.f)).toEqual([]));
  it('give results only when they were measured, with files that are in the repo', () => {
    for (const { f, data } of pages) {
      if (data.status !== 'measured') expect([f, data.heroStats, data.downloads, data.measuredOn, data.model]).toEqual([f, undefined, undefined, undefined, undefined]);
      else expect(data.downloads.length > 0 && data.downloads.every((d: { file: string }) => existsSync(d.file)), f).toBe(true);
    }
  });
  it('open with the correction when they were not', () =>
    expect(pages.filter((p) => p.data.status !== 'measured' && !p.body.slice(0, 400).includes('Correction, December 2026')).map((p) => p.f)).toEqual([]));
});

describe('the figures that were taken down', () => {
  it('are on no page of the site', () => expect(files('src/content').filter((f) => TAKEN_DOWN.test(readFileSync(f, 'utf8')))).toEqual([]));
  // Not the November run's own reports: a rate there can equal an old one by chance.
  it('are in none of the documents of the repo', () => expect([...files('docs'), 'README.md'].filter((f) => f.endsWith('.md') && !f.includes('superpowers') && !f.startsWith('docs/proof/runs/')).filter((f) => TAKEN_DOWN.test(readFileSync(f, 'utf8')))).toEqual([]));
});
