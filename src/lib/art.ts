/**
 * The engravings and Signal banners as pages show them, in the site's colours.
 * The originals stay where they are, because share pictures point at them.
 * scripts/art/recolour.py makes the copies.
 */
export const recoloured = (src: string): string =>
  src.replace(/^\/assets\/(spots\/[^/]+|banners\/sg-\d+)\.png$/, '/assets/recoloured/$1.webp');
