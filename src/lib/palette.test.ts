import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '../..');
const SELF = 'src/lib/palette.test.ts';
const TEXT = /\.(astro|css|svelte|ts|mdx?|py|svg)$/;

const files = (dir: string): string[] =>
  readdirSync(join(ROOT, dir), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && TEXT.test(f.name))
    .map((f) => join(f.parentPath, f.name).slice(ROOT.length + 1))
    .filter((f) => f !== SELF)
    .sort();
const read = (f: string) => readFileSync(join(ROOT, f), 'utf8');

/** The words and code of an article are its own: it may speak of brick, or show a stylesheet. */
const OWN_WORDS = /^src\/(content\/|pages\/course\/_)/;

/** 'file: word' for every old value still in a folder. */
const filesContaining = (dir: string, words: string[]) =>
  files(dir).filter((f) => !OWN_WORDS.test(f)).flatMap((f) => {
    const text = read(f).toLowerCase();
    return words.filter((w) => text.includes(w.toLowerCase())).map((w) => `${f}: ${w}`);
  });

/** Marcellus comes in one weight and has no italic. Anything else is faked by the browser. */
const displayRulesMarcellusLacks = (dir: string) =>
  files(dir)
    .filter((f) => /\.(astro|css|svelte)$/.test(f))
    .flatMap((f) =>
      read(f).split('}').flatMap((chunk) => {
        const open = chunk.lastIndexOf('{');
        const body = chunk.slice(open + 1);
        const faked = /font-weight:\s*(?!400\b)[\w-]+/.test(body) || /font-style:\s*italic/.test(body) || /font-variation-settings/.test(body);
        return /var\(--font-display\b/.test(body) && (faked || /font:\s*(?!400\b)(?:italic|bold|\d{3})\b/.test(body)) ? [`${f}: ${chunk.slice(0, open).trim().split('\n').pop()?.trim()}`] : [];
      })
    );

/** Page text under 14px. Drawings are left out: their text is in the drawing's own units and grows with it. */
const DRAWN = /gov-svg|machine__|arch-figure|wheel__|\btext\b/;
const tinyText = (dir: string) =>
  files(dir)
    .filter((f) => /\.(astro|css|svelte)$/.test(f))
    .flatMap((f) =>
      read(f).split('}').flatMap((chunk) => {
        const open = chunk.lastIndexOf('{');
        const selector = chunk.slice(0, open).trim().split('\n').pop()?.trim() ?? '';
        const sizes = [...chunk.slice(open + 1).matchAll(/font(?:-size)?:[^;]*?\b(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
        return sizes.some((n) => n < 14) && !DRAWN.test(selector) ? [`${f}: ${selector}`] : [];
      })
    );

const channel = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const token = (name: string) => read('src/styles/tokens/colors.css').match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`))?.[1] ?? `no --${name}`;

const OLD = [
  '#9b4a3f', '#fafaf8', '#efece4', '#f5ece9', '#f4f3ef', '#ddd8ce', '#e6e2d6', '#205599',
  '#1a1a1a', '#6b6b6b', '#4a4a48', '#3c3c3a', '#e8e8e8', '#f5f5f3',
  '--brick', '--border-brick', '--fg', '--paper', 'Fraunces', 'EB Garamond',
];

describe('the palette', () => {
  it('sets no page text under 14px', () => expect(tinyText('src')).toEqual([]));
  it('has no size token under 14px', () => {
    const sizes = [...read('src/styles/tokens/typography.css').matchAll(/--(?:meta|body|display|dek)[\w-]*:\s*(?:clamp\()?(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(8);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(14);
  });

  it('leaves no brick in the diagrams or the script that draws them', () => {
    expect(filesContaining('public/assets/diagrams', ['#9b4a3f'])).toEqual([]);
    expect(filesContaining('scripts/diagrams', ['#9b4a3f', '#1a1a1a', '#6b6b6b', '#fafaf8', '#e8e8e8', '#f5ece9'])).toEqual([]);
  });

  // Not in the pages and articles: those may speak of real bricks.
  it('has no component or drawing that still calls the colour brick', () => {
    const says = (dir: string) => files(dir).filter((f) => /\bbricks?\b(?!-stamp)/i.test(read(f)));
    expect([...says('src/layouts'), ...says('src/components'), ...says('public/assets/diagrams')]).toEqual([]);
  });

  it('leaves no old colour, token or font in src', () => {
    expect(filesContaining('src', OLD)).toEqual([]);
  });

  it('sets headings in the one weight and style Marcellus has', () => {
    expect(displayRulesMarcellusLacks('src')).toEqual([]);
  });

  it('has no uppercase labels', () => {
    expect(filesContaining('src', ['text-transform: uppercase', 'text-transform:uppercase'])).toEqual([]);
  });

  it.each([
    ['ink', '#17301f'], ['accent', '#a30f58'], ['accent-hover', '#860a47'], ['sky', '#d3defb'], ['page', '#eef3fd'],
    ['soft', '#3f5246'], ['line', '#c9d5ea'], ['tint', '#f8e4ee'], ['inset', '#e3ebfb'], ['blue', '#1a57c0'], ['gold', '#b08d20'],
  ])('--%s is %s', (name, hex) => {
    expect(token(name)).toBe(hex);
  });

  it.each([
    ['ink', 'page', 7], ['ink', 'sky', 7], ['ink', 'inset', 7], ['ink', 'tint', 7], ['soft', 'page', 7], ['soft', 'inset', 4.5],
    ['accent', 'page', 4.5], ['accent', 'sky', 4.5], ['accent', 'tint', 4.5], ['white', 'accent', 4.5], ['white', 'accent-hover', 4.5],
    ['white', 'blue', 4.5], ['blue', 'page', 4.5], ['ink', 'gold', 4.5],
  ])('--%s on --%s reads at %d or more', (a, b, min) => {
    expect(contrast(token(a), token(b))).toBeGreaterThanOrEqual(min);
  });
});
