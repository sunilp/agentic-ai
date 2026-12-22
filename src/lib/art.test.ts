import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { recoloured, small } from './art';

const ROOT = join(__dirname, '../..');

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

  // Found by folder, not by asking recoloured(), so a picture it forgets still fails here.
  const engraving = /\/assets\/(?:spots\/[\w-]+|banners\/sg-\d+)\.png/g;
  const named = ['src/content', 'src/pages', 'src/components'].flatMap((dir) =>
    readdirSync(join(ROOT, dir), { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile() && /\.(mdx?|astro)$/.test(f.name))
      .flatMap((f) => readFileSync(join(f.parentPath, f.name), 'utf8').match(engraving) ?? []));

  it('finds the engravings the site names', () => {
    expect(new Set(named).size).toBeGreaterThan(40);
  });
  it.each([...new Set(named)])('%s has its copy on disk', (src) => {
    expect(recoloured(src)).toMatch(/^\/assets\/recoloured\//);
    expect(existsSync(join(ROOT, 'public', recoloured(src)))).toBe(true);
    expect(statSync(join(ROOT, 'public', small(src))).size / 1024).toBeLessThan(45);
  });
});
