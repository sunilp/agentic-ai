import { describe, expect, it } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(__dirname, '../../public/assets/ruins');
const PAINTINGS = ['hall', 'celsus', 'konark', 'ashoka', 'pont', 'obelisk', 'barabar', 'nalanda'];
const SCENES = ['candle', 'costume', 'door', 'arch', 'lisbon', 'gate', 'pebble'];

/** Every picture of the walk, with the most it may weigh in KB. Phones load these on mobile data. */
const LIMITS: [string, number][] = [
  ...PAINTINGS.flatMap((p): [string, number][] => [[`${p}-1080`, 120], [`${p}-1536`, 310], [`${p}-2304`, 430]]),
  // Thousands of small flowers, and the last place on the walk, so it never weighs on the first view.
  ['avenue-1080', 210], ['avenue-1536', 350], ['avenue-2304', 580],
  ...['west', 'east'].flatMap((c): [string, number][] => [[`col-${c}-360`, 60], [`col-${c}-900`, 230]]),
  ...SCENES.map((s): [string, number] => [`scene-${s}`, 215]),
  ...['front', 'back'].flatMap((c): [string, number][] => [[`coin-${c}-132`, 12], [`coin-${c}-400`, 70]]),
  ['vine', 215], ['slab', 80], ['book', 215], ['book-small', 60], ...['wall', 'balcony', 'facade'].flatMap((w): [string, number][] => [[`window-${w}-760`, 80], [`window-${w}-1000`, 130]]),
];

describe('the pictures of the walk', () => {
  it.each(LIMITS)('%s.webp is there and weighs at most %i KB', (name, kb) => {
    const file = join(DIR, `${name}.webp`);
    expect(existsSync(file), `${name}.webp is missing`).toBe(true);
    expect(statSync(file).size / 1024).toBeLessThanOrEqual(kb);
  });
});
