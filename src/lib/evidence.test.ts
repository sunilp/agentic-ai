import { describe, expect, it } from 'vitest';
import { byStanding, onGitHub, standing } from './evidence';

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

describe('links to the repo', () => {
  it('open a file as a file and a folder as a folder', () => {
    expect(onGitHub('docs/proof/runs/check_scores.py')).toBe('https://github.com/sunilp/agentic-ai/blob/master/docs/proof/runs/check_scores.py');
    expect(onGitHub('docs/proof/runs/ref-sonnet55-2026-11-v22')).toBe('https://github.com/sunilp/agentic-ai/tree/master/docs/proof/runs/ref-sonnet55-2026-11-v22');
  });
});
