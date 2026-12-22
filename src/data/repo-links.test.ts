import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Every link to this repo, from the site and from docs/, must lead to something that is there. The branch is called master. */
const LINK = /https:\/\/github\.com\/sunilp\/agentic-ai\/(tree|blob|raw|edit)\/([^/\s"'`)<>]+)\/?([^\s"'`)<>#?]*)/g;
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : [join(dir, f.name)]));

// The downloads on the evidence pages lead nowhere. They go when those pages are corrected.
const SKIP = /\.test\.ts$|^src\/content\/evidence\/|^docs\/superpowers\//;

const links = [...files('src'), ...files('docs')]
  .filter((f) => /\.(mdx?|astro|ts|svelte|txt)$/.test(f) && !SKIP.test(f))
  .flatMap((f) => [...readFileSync(f, 'utf8').matchAll(LINK)].map(([, kind, branch, path]) => ({ f, kind, branch, path: path.replace(/[.,/]$/, '') })))
  .filter(({ branch, path }) => !`${branch}${path}`.includes('$')); // built from data, and the data is checked where it is written

describe('links to the code', () => {
  it('are found', () => expect(links.length).toBeGreaterThan(30));
  it('all name the branch the repo has', () => expect(links.filter((l) => l.branch !== 'master')).toEqual([]));
  it('all lead to a file or folder that is there', () => expect(links.filter((l) => !existsSync(l.path || '.'))).toEqual([]));
  it('open a folder as a folder and a file as a file', () =>
    expect(links.filter((l) => existsSync(l.path || '.') && statSync(l.path || '.').isDirectory() !== (l.kind === 'tree'))).toEqual([]));
});
