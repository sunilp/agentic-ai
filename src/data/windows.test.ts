import { describe, expect, it } from 'vitest';
import { hang, WINDOWS } from './windows';

const wide = (count: number) => Array.from({ length: count }, (_, i) => hang(i + 1, count)).map((h) => h.wide);

describe('hang', () => {
  it('gives the first lesson a large window and puts the rest two to a row', () => {
    expect(wide(3)).toEqual([true, false, false]);
    expect(wide(9)).toEqual([true, ...Array(8).fill(false)]);
  });
  it('gives a lesson left alone in the last row a large window, with its words on the left', () => {
    expect(wide(4)).toEqual([true, false, false, true]);
    expect(hang(4, 4).wordsFirst).toBe(true);
    expect(hang(1, 4).wordsFirst).toBe(false);
  });
  it('never hangs two lessons in a row in the same window, and starts again after the last', () => {
    const used = Array.from({ length: 9 }, (_, i) => hang(i + 1, 9).window);
    used.slice(1).forEach((w, i) => expect(w).not.toBe(used[i]));
    expect(used[WINDOWS.length]).toBe(WINDOWS[0]);
  });
});
