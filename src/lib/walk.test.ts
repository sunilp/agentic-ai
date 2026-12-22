import { describe, expect, it } from 'vitest';
import { placeAt, pointOn, spotFor, timeline, toLoad, wordsOpacity } from './walk';

const HOLDS = [1.55, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.5];
const { stops, total } = timeline(HOLDS);

describe('timeline', () => {
  it('gives each place its hold and one step to walk on', () => {
    expect(stops.slice(0, 3).map((s) => +s.at.toFixed(2))).toEqual([0, 2.55, 4.35]);
    expect(stops[1].hold).toBe(0.8);
    expect(total).toBeCloseTo(15.65);
  });
});

describe('wordsOpacity', () => {
  it('shows the opening words first and clears them before the meanings', () => {
    expect(wordsOpacity('hero', 0, stops[0])).toBe(1);
    expect(wordsOpacity('hero', 0.65, stops[0])).toBe(0);
    expect(wordsOpacity('key', 0.65, stops[0])).toBe(0);
    expect(wordsOpacity('key', 1.2, stops[0])).toBe(1);
    expect(wordsOpacity('key', 1.8, stops[0])).toBe(0);
  });
  it('hides a place until you arrive and after you have walked on', () => {
    expect(wordsOpacity('side', stops[1].at - 0.3, stops[1])).toBe(0);
    expect(wordsOpacity('side', stops[1].at + 0.4, stops[1])).toBe(1);
    expect(wordsOpacity('side', stops[1].at + 0.8 + 0.25, stops[1])).toBe(0);
  });
  it('leaves the last words up', () => {
    expect(wordsOpacity('end', total, stops[8])).toBe(1);
  });
  it('never shows two sets of words at once', () => {
    for (let p = 0; p <= total; p += 0.01) {
      const on = [wordsOpacity('hero', p, stops[0]), wordsOpacity('key', p, stops[0]),
        ...stops.slice(1).map((s, i) => wordsOpacity(i === 7 ? 'end' : 'side', p, s))].filter((o) => o > 0);
      expect(on.length, `at ${p.toFixed(2)}`).toBeLessThan(2);
    }
  });
});

describe('toLoad', () => {
  it('fetches only the hall while nobody has moved', () => {
    expect(toLoad(0, stops)).toEqual([0]);
  });
  it('fetches the next place at the first movement, before you walk', () => {
    expect(toLoad(0, stops, true)).toEqual([0, 1]);
    expect(toLoad(0.06, stops, true)).toEqual([0, 1, 2]);
  });
  it('fetches two ahead once you walk', () => {
    expect(toLoad(0.06, stops)).toEqual([0, 1, 2]);
  });
  it('keeps the place behind and two ahead', () => {
    expect(toLoad(stops[4].at, stops)).toEqual([3, 4, 5, 6]);
    expect(toLoad(total, stops)).toEqual([7, 8]);
  });
});

describe('placeAt', () => {
  it('names the place whose words you are reading', () => {
    expect(placeAt(0, stops)).toBe(0);
    stops.forEach((_, i) => expect(placeAt(spotFor(i, stops), stops)).toBe(i));
  });
  it('changes half way to the next place', () => {
    expect(placeAt(stops[2].at - 0.51, stops)).toBe(1);
    expect(placeAt(stops[2].at - 0.49, stops)).toBe(2);
  });
});

describe('spotFor', () => {
  it('stops a little way into each place', () => {
    expect(spotFor(0, stops)).toBe(0);
    expect(spotFor(1, stops)).toBeCloseTo(2.55 + 0.32);
    expect(spotFor(8, stops)).toBeCloseTo(stops[8].at + 0.2);
  });
});

describe('pointOn', () => {
  it('finds a point of the painting on a wide screen, where the painting is cut top and bottom', () => {
    // 1500 wide makes the painting 1000 high; a 700 high scene hides 180 above and 120 below.
    expect(pointOn([0.5, 0.735], 0.5, 1500, 700)).toEqual({ x: 750, y: 555 });
  });
  it('keeps the centre in view on a phone, where the painting is cut left and right', () => {
    // 400 high makes it 600 wide on a 390 screen: 0.25 across would leave a gap on the left, so it stops at the edge.
    expect(pointOn([0.6, 0.5], 0.25, 390, 400)).toEqual({ x: 360, y: 200 });
    expect(pointOn([0.8, 0.5], 0.78, 390, 400).x).toBeCloseTo(270);
  });
  it('never leaves the screen', () => {
    expect(pointOn([0.99, 0.99], 0.1, 390, 400).x).toBe(390);
  });
});
