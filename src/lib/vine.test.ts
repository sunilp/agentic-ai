import { describe, it, expect } from 'vitest';
import { growth } from './vine';

describe('growth', () => {
  const screen = 900, height = 6000;

  it('starts as a shoot at the bottom of the rod', () => {
    expect(growth(700, height, screen)).toBeCloseTo(0.1);
  });

  it('only ever grows as you read on', () => {
    const steps = Array.from({ length: 30 }, (_, i) => growth(700 - i * 200, height, screen));
    steps.forEach((g, i) => i && expect(g).toBeGreaterThanOrEqual(steps[i - 1]));
  });

  it('is in flower when the end of the text is on screen', () => {
    expect(growth(screen * 0.9 - height, height, screen)).toBeCloseTo(1);
    expect(growth(-height, height, screen)).toBe(1);
  });

  it('is complete on a page that fits one screen', () => {
    expect(growth(200, 250, screen)).toBe(1);
  });
});
