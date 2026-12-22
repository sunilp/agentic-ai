/**
 * How far the vine has grown, from a shoot at 0.1 to full flower at 1.
 * `top` and `height` are the text's box on screen, `screen` is the height of the window.
 */
export const growth = (top: number, height: number, screen: number): number => {
  const way = height - screen * 0.35;
  const read = way <= 0 ? 1 : (screen * 0.55 - top) / way;
  return 0.1 + 0.9 * Math.min(1, Math.max(0, read));
};
