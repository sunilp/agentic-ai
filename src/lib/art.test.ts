import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { recoloured, small } from './art';

const ROOT = join(__dirname, '../..');
/** A page without its code samples: an address in one is an example, not a picture. */
const shown = (f: { parentPath: string; name: string }) => readFileSync(join(f.parentPath, f.name), 'utf8').replace(/^```[\s\S]*?^```/gm, '');

describe('recoloured', () => {
  it('points an engraving at its recoloured copy', () => {
    expect(recoloured('/assets/spots/gov-15.png')).toBe('/assets/recoloured/spots/gov-15.webp');
  });
  it('points a Signal banner at its recoloured copy', () => {
    expect(recoloured('/assets/banners/sg-002.png')).toBe('/assets/recoloured/banners/sg-002.webp');
  });
  it('leaves every other picture alone', () => {
    expect(recoloured('/assets/banners/fn-009.png')).toBe('/assets/banners/fn-009.png');
    expect(recoloured('/assets/video/lesson.png')).toBe('/assets/video/lesson.png');
  });

  it('has a small copy for lists, where the picture is 148 pixels wide', () => {
    expect(small('/assets/spots/lab-007.png')).toBe('/assets/recoloured/small/lab-007.webp');
    expect(small('/assets/banners/sg-002.png')).toBe('/assets/recoloured/small/sg-002.webp');
    expect(small('/assets/banners/fn-009.png')).toBe('/assets/banners/fn-009.png');
  });

  it('shows no drawing in its old colours inside an article, and none heavier than 330 KB', () => {
    const drawn = readdirSync(join(ROOT, 'src/content'), { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile() && /\.mdx?$/.test(f.name))
      .flatMap((f) => shown(f).match(/\/assets\/(?:recoloured\/)?illustrations\/[\w-]+\.\w+/g) ?? []);
    expect(drawn.length).toBeGreaterThan(3);
    for (const src of drawn) {
      expect(src, 'use the copy scripts/art/recolour.py makes').toMatch(/^\/assets\/recoloured\/illustrations\/.*\.webp$/);
      expect(statSync(join(ROOT, 'public', src)).size / 1024, src).toBeLessThan(330);
    }
  });

  // Found by folder, not by asking recoloured(), so a picture it forgets still fails here.
  const engraving = /\/assets\/(?:spots\/[\w-]+|banners\/sg-\d+)\.png/g;
  const named = ['src/content', 'src/pages', 'src/components'].flatMap((dir) =>
    readdirSync(join(ROOT, dir), { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile() && /\.(mdx?|astro)$/.test(f.name))
      .flatMap((f) => shown(f).match(engraving) ?? []));

  it('finds the engravings the site names', () => {
    expect(new Set(named).size).toBeGreaterThan(40);
  });
  it.each([...new Set(named)])('%s has its copy on disk', (src) => {
    expect(recoloured(src)).toMatch(/^\/assets\/recoloured\//);
    expect(existsSync(join(ROOT, 'public', recoloured(src))), 'a new engraving needs its copy: uv run --no-project --with numpy --with pillow python scripts/art/recolour.py pictures').toBe(true);
    expect(statSync(join(ROOT, 'public', small(src))).size / 1024).toBeLessThan(45);
  });
});
