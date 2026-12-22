/**
 * The staircase of the course page: one long wall at Nalanda, with a flight of stairs, a window
 * and a learner for each lesson. A new lesson is one more flight. Nothing here has to change for it.
 * The numbers are printed by scripts/art/sizes.py.
 */

/** Something a film hangs in. `opening` is where the film goes, in percent: left, top, width, height. */
export interface Stone {
  name: string;
  width: number;
  height: number;
  opening: [number, number, number, number];
}

/** Carved windows from three buildings: /assets/ruins/surround-NAME-440.webp and -680.webp. */
export const SURROUNDS: Stone[] = [
  { name: 'niche', width: 680, height: 453, opening: [12.5, 19.87, 75, 63.36] },
  { name: 'balcony', width: 680, height: 544, opening: [12.65, 29.96, 74.71, 52.57] },
  { name: 'temple', width: 680, height: 502, opening: [14.71, 21.91, 71.18, 54.38] },
];

/** The wall with the seated traveller, on each lesson's own page: /assets/ruins/window-wall-760.webp and -1000.webp. */
export const WALL: Stone = { name: 'wall', width: 1000, height: 644, opening: [21.9, 25.93, 56.6, 45.81] };

export interface Learner { name: string; width: number; height: number }

/** The people who came to Nalanda to learn, all to one scale: /assets/ruins/learner-NAME.webp. Painted looking left. */
export const LEARNERS: Learner[] = [
  { name: 'traveller', width: 105, height: 358 },
  { name: 'maker', width: 101, height: 338 },
  { name: 'monk', width: 133, height: 347 },
  { name: 'pilgrim', width: 138, height: 359 },
  { name: 'student', width: 109, height: 361 },
];

export const TALLEST = Math.max(...LEARNERS.map((l) => l.height));

/** The middle of each tread from the top down, in percent of the flight's picture: across, down. */
export const TREADS: [number, number][] = [
  [4.68, 0.6], [12.23, 6.97], [19.77, 14.74], [27.32, 20.52], [34.87, 28.09], [42.42, 35.06], [49.96, 41.04],
  [57.51, 48.8], [65.06, 54.58], [72.6, 62.43], [80.15, 68.37], [87.7, 77.29], [95.25, 85.06],
];

export interface Flight { window: 'left' | 'right'; surround: Stone; learner: Learner }

/** Odd lessons go down to the right, even ones back to the left. The window is over the low end, where there is room. */
export function climb(lesson: number): Flight {
  return {
    window: lesson % 2 ? 'right' : 'left',
    surround: SURROUNDS[(lesson - 1) % SURROUNDS.length],
    learner: LEARNERS[(lesson - 1) % LEARNERS.length],
  };
}

/** The film goes a little under the stone on every side, so no gap shows. `under` is how much, in percent. */
export function filmBox({ opening: [left, top, width, height] }: Stone, under = 0.7): string {
  return `left: ${(left - under).toFixed(2)}%; top: ${(top - under).toFixed(2)}%; width: ${(width + 2 * under).toFixed(2)}%; height: ${(height + 2 * under).toFixed(2)}%`;
}

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const word = (n: number) => WORDS[n] ?? String(n);

/** What the queue at the foot of the stairs is waiting for. */
export function waiting(lessons: number, planned: number): { title: string; line: string } {
  if (lessons >= planned) return { title: `That is all ${word(lessons)} lessons`, line: 'Start with the first, or go on from where you stopped.' };
  const total = `${word(planned)[0].toUpperCase()}${word(planned).slice(1)} lessons in all.`;
  return {
    title: lessons + 1 === planned ? `Lesson ${planned} is coming` : `Lessons ${lessons + 1} to ${planned} are coming`,
    line: `${total} Each one gets its own flight of stairs here when it comes out.`,
  };
}
