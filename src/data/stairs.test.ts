import { describe, expect, it } from 'vitest';
import { climb, filmBox, LEARNERS, SURROUNDS, TREADS, waiting, WALL } from './stairs';

const flights = (n: number) => Array.from({ length: n }, (_, i) => climb(i + 1));

describe('climb', () => {
  it('turns at every landing, so the stairs go on from where the last flight ended', () => {
    expect(flights(5).map((f) => f.window)).toEqual(['right', 'left', 'right', 'left', 'right']);
  });
  it('never gives two lessons in a row the same window or the same learner, however many there are', () => {
    const all = flights(24);
    all.slice(1).forEach((f, i) => {
      expect(f.surround).not.toBe(all[i].surround);
      expect(f.learner).not.toBe(all[i].learner);
    });
  });
  it('puts every window and every learner to use', () => {
    const all = flights(9);
    expect(new Set(all.map((f) => f.surround)).size).toBe(SURROUNDS.length);
    expect(new Set(all.map((f) => f.learner)).size).toBe(LEARNERS.length);
  });
  it('sends the learner who fits the lesson: one with tools to build, one with manuscripts to search', () => {
    expect(flights(3).map((f) => f.learner.name)).toEqual(['traveller', 'maker', 'monk']);
  });
});

describe('the pieces', () => {
  it('has a window opening of 16 to 9 in every surround, for a film of 16 to 9', () => {
    for (const s of SURROUNDS) {
      const [, , w, h] = s.opening;
      expect((s.width * w) / (s.height * h)).toBeCloseTo(16 / 9, 1);
    }
  });
  it('has treads that go down one after another across the whole flight', () => {
    expect(TREADS).toHaveLength(13);
    TREADS.slice(1).forEach(([x, y], i) => {
      expect(x).toBeGreaterThan(TREADS[i][0]);
      expect(y).toBeGreaterThan(TREADS[i][1]);
    });
  });
  it('puts the film a little under the stone on every side', () => {
    const [left, top, width, height] = WALL.opening;
    const [l, t, w, h] = filmBox(WALL).match(/[\d.]+(?=%)/g)!.map(Number);
    expect(l).toBeLessThan(left);
    expect(t).toBeLessThan(top);
    expect(l + w).toBeGreaterThan(left + width);
    expect(t + h).toBeGreaterThan(top + height);
  });
});

describe('waiting', () => {
  it('says which lessons are still to come', () => {
    expect(waiting(3, 9).title).toBe('Lessons 4 to 9 are coming');
    expect(waiting(8, 9).title).toBe('Lesson 9 is coming');
  });
  it('says so when the course is complete, and does not promise more', () => {
    expect(waiting(9, 9).title).toBe('All nine lessons are here');
    expect(waiting(9, 9).line).not.toMatch(/coming|next/i);
  });
});
