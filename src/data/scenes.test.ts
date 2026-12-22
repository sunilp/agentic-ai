import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { SCENES, sceneForPage } from './scenes';

const ROOT = join(__dirname, '../..');
const FOLDER: Record<string, string> = { book: 'chapters', 'field-notes': 'fieldNotes' };

/** Every address an article or page file answers to. */
const pages = [
  ...['chapters:book', 'patterns:patterns', 'governance:governance', 'fieldNotes:field-notes', 'labs:labs', 'architecture:architecture', 'signal:signal', 'recipes:recipes', 'projects:projects', 'evidence:evidence']
    .flatMap((pair) => {
      const [dir, url] = pair.split(':');
      return readdirSync(join(ROOT, 'src/content', dir)).map((f) => `/${url}/${f.replace(/\.mdx?$/, '')}/`);
    }),
  '/manifesto/', '/about/', '/', '/course/lesson-1/', '/start/',
];

describe('the scenes', () => {
  it.each(Object.values(SCENES))('$id links to a page that exists', (s) => {
    const [section, slug] = s.href.split('/').filter(Boolean);
    const found = slug
      ? existsSync(join(ROOT, 'src/content', FOLDER[section] ?? section, `${slug}.mdx`))
      : existsSync(join(ROOT, 'src/pages', `${section}.astro`));
    expect(found, s.href).toBe(true);
  });

  it.each(Object.values(SCENES))('$id knows the size of its picture', (s) => {
    const b = readFileSync(join(ROOT, `public/assets/ruins/scene-${s.id}.webp`));
    expect(b.toString('latin1', 12, 16)).toBe('VP8 ');
    expect([b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]).toEqual([s.width, s.height]);
  });

  it('open exactly six pages', () => {
    const shown = pages.flatMap((p) => { const s = sceneForPage(p); return s ? [`${p} ${s.id}`] : []; }).sort();
    expect(shown).toEqual([
      '/field-notes/009-agentic-system-design-seven-layers/ lisbon',
      '/governance/15-make-human-oversight-real/ door',
      '/labs/outcome-versus-trajectory/ gate',
      '/manifesto/ pebble',
      '/patterns/workflow-first/ arch',
      '/patterns/workflow-in-an-agent-costume/ costume',
    ]);
  });
});
