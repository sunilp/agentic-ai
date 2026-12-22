import { statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLACES } from './places';
import { PREVIEWS } from './painting-previews';

describe('the soft previews', () => {
  it('cover every painting of the walk and no other', () =>
    expect(Object.keys(PREVIEWS).sort()).toEqual(PLACES.map((p) => p.painting).sort()));
  it('are small enough to travel inside the page', () => {
    for (const [name, src] of Object.entries(PREVIEWS)) {
      expect(src, name).toMatch(/^data:image\/webp;base64,/);
      expect(src.length, name).toBeLessThan(700);
    }
  });
  it('belong to pictures that are there', () => PLACES.forEach((p) => expect(statSync(`public/assets/ruins/${p.painting}-1080.webp`).size).toBeGreaterThan(0)));
});
