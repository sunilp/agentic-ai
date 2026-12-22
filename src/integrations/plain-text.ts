/** After a build: index.md beside every page, llms-full.txt, and dates in the sitemap. See src/lib/plain-text.ts. */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { fullText, plainText, sitemapWithDates, type PlainPage } from '../lib/plain-text';

/** What llms-full.txt holds, in this order. The book is left out: most of it is for sale, and its free chapters have their own pages. */
export const SECTIONS: [string, string][] = [
  ['AI governance, from scratch', '/governance/'],
  ['Architecture blueprints', '/architecture/'],
  ['Patterns', '/patterns/'],
  ['Field Notes', '/field-notes/'],
  ['Signals', '/signal/'],
  ['Recipes', '/recipes/'],
  ['Lab Notes', '/labs/'],
  ['Evidence', '/evidence/'],
  ['Course', '/course/'],
];

export const plainTextFiles = (): AstroIntegration => ({
  name: 'plain-text',
  hooks: {
    'astro:build:done': ({ dir, logger }) => {
      const dist = fileURLToPath(dir);
      const pages: PlainPage[] = [];
      for (const file of (readdirSync(dist, { recursive: true }) as string[]).filter((f) => f.endsWith('index.html')).sort()) {
        const page = plainText(readFileSync(join(dist, file), 'utf8'));
        if (!page) continue;
        writeFileSync(join(dist, file.replace(/html$/, 'md')), page.markdown);
        pages.push(page);
      }
      writeFileSync(join(dist, 'llms-full.txt'), fullText(pages, SECTIONS));
      const dates = new Map(pages.flatMap((p) => (p.modified ? [[p.url, p.modified] as const] : [])));
      const map = join(dist, 'sitemap-0.xml');
      if (existsSync(map)) writeFileSync(map, sitemapWithDates(readFileSync(map, 'utf8'), dates));
      logger.info(`${pages.length} pages as plain text, ${dates.size} with a date`);
    },
  },
});
