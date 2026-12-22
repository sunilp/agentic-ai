/**
 * The arithmetic of the walk. No page access here, so all of it can be tested.
 * Progress `p` counts places: a place holds still for `hold`, then the next one
 * takes one whole step to open.
 */
export interface Stop { at: number; hold: number }

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export const timeline = (holds: number[]): { stops: Stop[]; total: number } => {
  let at = 0;
  const stops = holds.map((hold) => {
    const stop = { at, hold };
    at += hold + 1;
    return stop;
  });
  return { stops, total: at - 1 };
};

/** How visible a set of words is. Only one set is ever visible at a time. */
export const wordsOpacity = (kind: 'hero' | 'key' | 'side' | 'end', p: number, s: Stop): number => {
  if (kind === 'hero') return 1 - clamp((p - 0.42) / 0.2);
  if (kind === 'key') return clamp((p - 0.66) / 0.18) * (1 - clamp((p - s.hold - 0.02) / 0.2));
  const arriving = clamp((clamp(p - (s.at - 1)) - 0.8) / 0.18);
  return kind === 'end' ? arriving : arriving * (1 - clamp((p - s.at - s.hold) / 0.2));
};

/** The place you are in: the next one takes over half way there. */
export const placeAt = (p: number, stops: Stop[]): number => stops.reduce((n, s, i) => (p >= s.at - 0.5 ? i : n), 0);

/**
 * Which paintings to fetch. At the very start only the hall, so the first view stays light.
 * The next one follows at the reader's first movement, before they walk.
 */
export const toLoad = (p: number, stops: Stop[], moved = false): number[] => {
  const here = stops.reduce((n, s, i) => (p >= s.at - 0.35 ? i : n), 0);
  const want = p > 0.05 ? [here - 1, here, here + 1, here + 2] : moved ? [here, here + 1] : [here];
  return want.filter((i) => i >= 0 && i < stops.length);
};

/** Where to stand to read a place. */
export const spotFor = (i: number, stops: Stop[]): number => (i === 0 ? 0 : stops[i].at + stops[i].hold * 0.4);

const SHAPE = 3 / 2; // every painting is 3 wide to 2 high

/** Where a point of the painting falls on screen. The same rule as `.painting img` in walk.css. */
export const pointOn = ([fx, fy]: number[], centre: number, width: number, height: number): { x: number; y: number } => {
  const w = Math.max(width, height * SHAPE);
  const h = w / SHAPE;
  const left = clamp(width / 2 - centre * w, width - w, 0);
  return { x: clamp(left + fx * w, 0, width), y: clamp((height - h) * 0.6 + fy * h, 0, height) };
};
