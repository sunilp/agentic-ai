import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LESSONS, lessonByN, chapterSeconds, watchUrl } from './course';

const root = (p: string) => fileURLToPath(new URL(`../../${p}`, import.meta.url));

describe('course lessons', () => {
  it('numbers lessons from 1 with no gaps', () => {
    expect(LESSONS.map((l) => l.n)).toEqual(LESSONS.map((_, i) => i + 1));
  });

  it('gives every lesson a page and a poster with a WebP sibling', () => {
    for (const l of LESSONS) {
      expect(l.href).toBe(`/course/lesson-${l.n}/`);
      expect(existsSync(root(`src/pages/course/lesson-${l.n}/index.astro`)), l.href).toBe(true);
      expect(existsSync(root(`public${l.poster}`)), l.poster).toBe(true);
      expect(existsSync(root(`public${l.poster.replace(/\.png$/, '.webp')}`)), l.poster).toBe(true);
    }
  });

  it('throws for a lesson that is not listed', () => {
    expect(() => lessonByN(LESSONS.length + 1)).toThrow();
  });
});

describe('chapter links', () => {
  it('turns minutes and seconds into seconds', () => {
    expect(chapterSeconds('0:00')).toBe(0);
    expect(chapterSeconds('2:25')).toBe(145);
    expect(chapterSeconds('54:29')).toBe(3269);
  });

  it('adds the time to the watch link only when one is given', () => {
    expect(watchUrl('abc')).toBe('https://www.youtube.com/watch?v=abc');
    expect(watchUrl('abc', '14:11')).toBe('https://www.youtube.com/watch?v=abc&t=851s');
  });
});
