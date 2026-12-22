import { describe, expect, it } from 'vitest';
import { newestFirst } from './newest-first';

const at = (id: string, day: string) => ({ id, day: new Date(day) });

describe('newestFirst', () => {
  it('puts the newest first, and the higher number first on the same day', () => {
    const items = [at('001', '2026-03-01'), at('003', '2026-05-01'), at('002', '2026-05-01'), at('004', '2026-01-01')];
    expect(items.sort(newestFirst((i) => i.day)).map((i) => i.id)).toEqual(['003', '002', '001', '004']);
  });
});
