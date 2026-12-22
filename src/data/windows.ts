/**
 * The old windows that lessons hang in, one after another and then round again:
 * a wall at Nalanda, a palace balcony, a ruined front. `opening` is where the picture
 * goes, in percent: left, top, width, height. scripts/art/sizes.py prints it.
 */
export interface Window {
  /** The file name, without its width: /assets/ruins/window-NAME-760.webp and -1000.webp. */
  name: string;
  width: number;
  height: number;
  opening: [number, number, number, number];
}

export const WINDOWS: Window[] = [
  { name: 'wall', width: 1000, height: 644, opening: [21.9, 25.93, 56.6, 45.81] },
  { name: 'balcony', width: 1000, height: 682, opening: [23.6, 31.52, 52.8, 39] },
  { name: 'facade', width: 1000, height: 660, opening: [25.1, 23.64, 49.8, 42.27] },
];

/** Lesson 1 is large, because that is where people start. The rest go two to a row, and one left alone at the end is large too. */
export function hang(lesson: number, lessons: number): { window: Window; wide: boolean; wordsFirst: boolean } {
  const alone = lesson > 1 && lesson === lessons && lesson % 2 === 0;
  return { window: WINDOWS[(lesson - 1) % WINDOWS.length], wide: lesson === 1 || alone, wordsFirst: alone };
}

/** The picture goes a little under the stone on every side, so no gap shows. */
export function filmBox({ opening: [left, top, width, height] }: Window): string {
  const under = 0.7;
  return `left: ${(left - under).toFixed(2)}%; top: ${(top - under).toFixed(2)}%; width: ${(width + 2 * under).toFixed(2)}%; height: ${(height + 2 * under).toFixed(2)}%`;
}
