import { describe, expect, it } from 'vitest';
import { byStanding, standing } from './evidence';

const day = new Date('2026-12-22');
describe('where an evidence page stands', () => {
  it('says so in words', () => {
    expect(standing({ status: 'measured', measuredOn: day })).toBe('Measured December 22, 2026');
    expect(standing({ status: 'withdrawn', corrected: day })).toBe('Withdrawn December 22, 2026');
    expect(standing({ status: 'example', corrected: day })).toBe('Worked example, illustrative numbers');
  });
  it('puts measured pages first and withdrawn ones last', () => {
    const page = (title: string, status: 'measured' | 'example' | 'withdrawn') => ({ data: { title, status } });
    const sorted = [page('A', 'withdrawn'), page('C', 'example'), page('B', 'example'), page('D', 'measured')].sort(byStanding);
    expect(sorted.map((p) => p.data.title)).toEqual(['D', 'B', 'C', 'A']);
  });
});
