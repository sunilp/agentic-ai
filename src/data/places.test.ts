import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { PLACES, neighbours, placeFor } from './places';
import { SCENES } from './scenes';
import { spotFor, timeline, wordsOpacity } from '~/lib/walk';

const sides = PLACES.filter((p) => p.href);

describe('the places', () => {
  it('come in walking order', () => {
    expect(PLACES.map((p) => p.id)).toEqual(['hall', 'book', 'patterns', 'governance', 'architecture', 'field-notes', 'labs', 'course', 'avenue']);
  });
  it('each have a painting on disk', () => {
    for (const p of PLACES) expect(existsSync(join(__dirname, `../../public/assets/ruins/${p.painting}-1080.webp`)), p.painting).toBe(true);
  });
  it('say what they are for, between the hall and the avenue', () => {
    expect(sides).toHaveLength(7);
    for (const p of sides) {
      expect(p.line, p.id).toBeTruthy();
      expect(p.words, p.id).toBeTruthy();
      expect(p.monument, p.id).toBeTruthy();
      expect(p.side, p.id).toMatch(/^[lr]$/);
      expect(p.close, p.id).toHaveLength(3);
      expect(SCENES[p.scene!], p.id).toBeDefined();
    }
  });
  it('count what is there today', () => {
    const go = (id: string, n: number) => PLACES.find((p) => p.id === id)!.go!(n);
    expect(go('patterns', 26)).toBe('See all 26 patterns');
    expect(go('architecture', 9)).toBe('Open the 9 blueprints');
    expect(go('labs', 10)).toBe('See the 10 labs');
    expect(go('governance', 22)).toBe('Read the 22 steps');
  });
  it('show their words fully where the walk stops', () => {
    const { stops } = timeline(PLACES.map((p) => p.hold));
    PLACES.forEach((p, i) => {
      const kind = p.id === 'hall' ? 'hero' : p.id === 'avenue' ? 'end' : 'side';
      expect(wordsOpacity(kind, spotFor(i, stops), stops[i]), p.id).toBe(1);
    });
  });
  it('use no em dash and no middle dot', () => {
    const copy = JSON.stringify([PLACES, SCENES]) + sides.map((p) => p.go!(3)).join();
    expect(copy).not.toMatch(/[—·]/);
  });
});

describe('neighbours', () => {
  it('leads through the sections in walking order, and out at both ends', () => {
    expect(neighbours('book')).toEqual({ back: { href: '/', title: 'the entrance' }, next: { href: '/patterns/', title: 'Patterns' } });
    expect(neighbours('labs')).toEqual({ back: { href: '/field-notes/', title: 'Field notes' }, next: { href: '/course/', title: 'Course' } });
    expect(neighbours('course')).toEqual({ back: { href: '/labs/', title: 'Labs' }, next: { href: '/#avenue', title: 'the avenue' } });
  });
});

describe('placeFor', () => {
  it.each([
    ['/', 'hall'], ['/book/', 'book'], ['/book/05-human-in-the-loop/', 'book'], ['/projects/memory-agent/', 'book'],
    ['/patterns/workflow-first/', 'patterns'], ['/governance/15-make-human-oversight-real/', 'governance'],
    ['/architecture/001-the-control-plane/', 'architecture'], ['/field-notes/', 'field-notes'], ['/labs/', 'labs'],
    ['/course/lesson-1/', 'course'], ['/signal/', 'hall'], ['/about/', 'hall'], ['/nowhere/', 'hall'],
  ])('%s is in the %s', (path, id) => expect(placeFor(path).id).toBe(id));
});
