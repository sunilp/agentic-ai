import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RUN, REPEATS, range, repeats, setups } from './document-run';

const report = (dir: string) => readFileSync(`${dir}/RESULTS.md`, 'utf8').split('\n');

describe('the document agent run', () => {
  it("counts the same results from the answers as the run's own report", () => {
    const rows = report(RUN).map((l) => l.split('|').map((c) => c.trim())).filter((c) => c.length > 14 && /^\d+\/30$/.test(c[2]));
    expect(rows).toHaveLength(7);
    for (const c of rows) {
      const s = setups().find((x) => x.arm === c[1])!;
      expect([`${s.right}/30`, `${s.rightAlone}/30`, `${s.toPerson}/30`, `$${s.cost.toFixed(4)}`]).toEqual([c[2], c[5], c[6], c[12]]);
      expect(s.range.map((x) => `${Math.round(x * 100)}%`).join('-')).toBe(c[4]);
      expect(Math.abs(s.ms - Number(c[13].split(' / ')[0]))).toBeLessThanOrEqual(1);
    }
  });

  it('gives every setup a plain name', () =>
    expect(setups().filter((s) => !s.name || s.name.includes('_'))).toEqual([]));

  it('counts each repeat of the workflow and the agent', () => {
    for (const arm of ['workflow', 'agent']) {
      const line = report(REPEATS).find((l) => l.startsWith(`${arm}: passes by repeat: `))!;
      expect(repeats(arm)).toEqual(line.match(/\d+/g)!.map(Number));
    }
  });

  it('gives the 95 percent range of a share', () =>
    expect(range(27, 30).map((x) => Number(x.toFixed(3)))).toEqual([0.744, 0.965]));
});
