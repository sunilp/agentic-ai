import { describe, it, expect } from 'vitest';
import { headFit, longDate } from './article-head';

const long = (n: number) => 'x'.repeat(n);

describe('headFit', () => {
  it('sets a short title large and a long one smaller', () => {
    expect(headFit(long(60)).size).toBe('large');
    expect(headFit(long(61)).size).toBe('small');
  });

  it('puts the summary on the sky only while title and summary both fit there', () => {
    expect(headFit(long(50), long(200)).dekOnSky).toBe(true);
    expect(headFit(long(50), long(201)).dekOnSky).toBe(false);
    expect(headFit(long(129), long(384)).dekOnSky).toBe(false);
  });

  it('has nothing to place when there is no summary', () => {
    expect(headFit(long(20)).dekOnSky).toBe(false);
  });
});

describe('longDate', () => {
  it('writes the date as published, wherever the site is built', () => {
    expect(longDate(new Date('2026-12-16T00:00:00Z'))).toBe('December 16, 2026');
    expect(longDate(new Date('2026-12-16T23:30:00Z'))).toBe('December 16, 2026');
  });
});
