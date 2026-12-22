import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { recoloured } from './art';

const ROOT = join(__dirname, '../..');
const CONTENT = join(ROOT, 'src/content');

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

  const named = readdirSync(CONTENT, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && /\.mdx?$/.test(f.name))
    .flatMap((f) => [...readFileSync(join(f.parentPath, f.name), 'utf8').matchAll(/^(?:spot|banner):\s*["']?(\S+?)["']?$/gm)].map((m) => m[1]))
    .filter((src) => recoloured(src) !== src);

  it('finds the pictures named in the articles', () => {
    expect(named.length).toBeGreaterThan(40);
  });
  it.each(named)('%s has its copy on disk', (src) => {
    expect(existsSync(join(ROOT, 'public', recoloured(src)))).toBe(true);
  });
});
