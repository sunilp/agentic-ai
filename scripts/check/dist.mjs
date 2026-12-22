#!/usr/bin/env node
/**
 * Reads the built site and finds what would be broken for a reader, before it goes live.
 *
 *   node scripts/check/dist.mjs          after `pnpm build`
 *
 * Pictures and share pictures that are missing, links that lead nowhere, pages without one main heading,
 * pictures without alt text, and leftovers of the old look. Prints one line per fault and exits 1 if there are any.
 * Labels in the old style are only noted: a title or a summary may well hold an arrow, and that must not stop a publish.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'parse5';

const SITE = 'https://agenticlab.sunilprakash.com';
const SILENT = ['script', 'style', 'template', 'noscript', 'pre', 'code', 'svg', 'title', 'head'];

const attr = (node, name) => node.attrs?.find((a) => a.name === name)?.value;
function* walk(node) {
  yield node;
  for (const child of node.childNodes ?? []) yield* walk(child);
}

/** The words of the page around the articles: menus, titles, labels, buttons. */
function* labels(node) {
  if (node.nodeName === '#text') yield node.value.replace(/\s+/g, ' ').trim();
  if (SILENT.includes(node.tagName) || attr(node, 'class')?.split(/\s+/).includes('prose')) return;
  const inside = node.childNodes ?? [];
  // A drawing keeps its own way of writing. What is written under it is ours.
  for (const child of node.tagName === 'figure' ? [...walk(node)].filter((n) => n.tagName === 'figcaption') : inside) yield* labels(child);
}

const styleFaults = (css) => [
  ...(/text-transform:\s*uppercase/i.test(css) ? ['capitals by stylesheet'] : []),
  ...(/#9b4a3f/i.test(css) ? ['the old brick colour'] : []),
];

/** Every address a stylesheet asks for, fonts and pictures. Not the ones written into it. */
const asked = (css) => [...css.matchAll(/url\(\s*(['"]?)(?!data:|#)([^'")]+)\1\s*\)/g)].map((m) => m[2].trim());

const filesIn = (dist) => readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `/${relative(dist, join(f.parentPath, f.name))}`).sort();
const isRedirect = (nodes) => nodes.some((n) => n.tagName === 'meta' && attr(n, 'http-equiv') === 'refresh');

/** Middle dots and arrows around the articles. */
export const oldLabels = (dist) => filesIn(dist).filter((f) => f.endsWith('.html')).flatMap((file) => {
  const nodes = [...walk(parse(readFileSync(join(dist, file), 'utf8')))];
  if (isRedirect(nodes)) return [];
  const old = [...labels(nodes.find((n) => n.tagName === 'body'))].filter((text) => / · |^·|·$|[→←]/.test(text));
  return [...new Set(old)].map((text) => `${file.replace(/index\.html$/, '')}: old style label: "${text.slice(0, 60)}"`);
});

export const inspect = (dist) => {
  const files = filesIn(dist);
  const there = new Set(files);
  const pages = new Map();
  for (const file of files.filter((f) => f.endsWith('.html'))) {
    const nodes = [...walk(parse(readFileSync(join(dist, file), 'utf8')))];
    pages.set(file, { path: file.replace(/index\.html$/, ''), nodes, ids: new Set(nodes.flatMap((n) => [attr(n, 'id'), n.tagName === 'a' ? attr(n, 'name') : undefined]).filter(Boolean)) });
  }

  /** The file behind an address on this site, or undefined for somewhere else. */
  const local = (address, from) => {
    const url = new URL(address, SITE + from);
    if (url.origin !== SITE || !/^https?:$/.test(url.protocol)) return undefined;
    const path = decodeURIComponent(url.pathname);
    const file = [path, `${path.replace(/\/$/, '')}/index.html`, `${path}.html`].find((f) => there.has(f));
    return { path, file, place: decodeURIComponent(url.hash.slice(1)) };
  };

  const faults = [];
  for (const { path, nodes } of pages.values()) {
    const found = new Set();
    const picture = (address, what) => {
      const at = local(address, path);
      if (at && (!at.file || at.file.endsWith('.html'))) found.add(`${what} ${at.path} is missing`);
    };
    for (const n of nodes) {
      if (n.tagName === 'meta' && ['og:image', 'twitter:image'].includes(attr(n, 'property') ?? attr(n, 'name'))) picture(attr(n, 'content'), 'share picture');
      if (n.tagName === 'img') {
        if (attr(n, 'src')) picture(attr(n, 'src'), 'picture');
        else if (!attr(n, 'srcset')) found.add('a picture has no address');
        if (attr(n, 'alt') === undefined) found.add(`picture ${attr(n, 'src')} has no alt text`);
      }
      if (['img', 'source'].includes(n.tagName)) (attr(n, 'srcset') ?? '').split(/,\s+|,(?=\/)/).filter(Boolean).forEach((s) => picture(s.trim().split(/\s+/)[0], 'picture'));
      if (n.tagName === 'a' && attr(n, 'href')) {
        const to = local(attr(n, 'href'), path);
        if (!to) continue;
        if (!to.file) found.add(`link to ${to.path} leads nowhere`);
        else if (to.place && to.place !== 'top' && pages.has(to.file) && !pages.get(to.file).ids.has(to.place)) found.add(`link to ${to.path}#${to.place}: no such place on the page`);
      }
    }
    if (!isRedirect(nodes)) {
      const headings = nodes.filter((n) => n.tagName === 'h1').length;
      if (headings !== 1) found.add(`${headings} main headings`);
      // What the page is drawn with, not what it says: an article may well name a style or a colour.
      styleFaults(nodes.flatMap((n) => [...n.tagName === 'style' ? n.childNodes.map((c) => c.value ?? '') : [], ...['style', 'fill', 'stroke'].map((name) => attr(n, name) ?? '')]).join('\n')).forEach((f) => found.add(f));
      for (const n of nodes) if (n.tagName === 'style') asked(n.childNodes.map((c) => c.value ?? '').join('')).forEach((address) => picture(address, 'picture'));
    }
    faults.push(...[...found].map((f) => `${path}: ${f}`));
  }
  for (const file of files.filter((f) => f.endsWith('.css') && !f.startsWith('/pagefind/'))) {
    const css = readFileSync(join(dist, file), 'utf8');
    const missing = asked(css).map((address) => local(address, file)).filter((at) => at && !at.file).map((at) => `picture ${at.path} is missing`);
    faults.push(...[...new Set([...styleFaults(css), ...missing])].map((f) => `${file}: ${f}`));
  }
  if (!pages.size) throw new Error(`no pages in ${dist}`);
  return faults;
};

/** The words a reader gets from a page: not menus, drawings, or what is only for a hand. Kept apart from src/lib/plain-text.ts, which it checks. */
const AROUND = ['reading__rail', 'section-anchors', 'gov-bar', 'next-piece', 'book-end', 'progress-reader'];
const spoken = (text) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
const isHidden = (node) => attr(node, 'hidden') !== undefined;
function* wordsOf(node) {
  if (node.nodeName === '#text') yield* spoken(node.value);
  if (['nav', 'script', 'style', 'template', 'button', 'svg'].includes(node.tagName) || attr(node, 'aria-hidden') === 'true' || isHidden(node)) return;
  if (attr(node, 'data-plain') || attr(node, 'class')?.split(/\s+/).some((c) => AROUND.includes(c))) return;
  for (const child of node.childNodes ?? []) yield* wordsOf(child);
}

/** What programs read: facts about every page, its text as Markdown without losing any, and an index that knows it. */
export const forMachines = (dist) => {
  const read = (file) => (existsSync(join(dist, file)) ? readFileSync(join(dist, file), 'utf8') : '');
  const index = read('llms.txt');
  // A page is listed by the link its line starts with. Being mentioned further on is not enough.
  const listed = new Set([...index.matchAll(/^(?:- )?\[[^\]]*\]\(https:\/\/agenticlab\.sunilprakash\.com(\/[^)]*)\)/gm)].map((m) => m[1]));
  const faults = [];
  for (const file of filesIn(dist).filter((f) => f.endsWith('index.html'))) {
    const nodes = [...walk(parse(read(file)))];
    if (isRedirect(nodes) || nodes.some((n) => /^robots$/i.test(attr(n, 'name')) && /noindex/i.test(attr(n, 'content')))) continue;
    const path = file.replace(/index\.html$/, '');
    const say = (what) => faults.push(`${path}: ${what}`);
    const facts = nodes.filter((n) => attr(n, 'type') === 'application/ld+json').map((n) => n.childNodes[0]?.value ?? '');
    const article = nodes.some((n) => attr(n, 'property') === 'og:type' && attr(n, 'content') === 'article');
    try {
      const types = facts.map((f) => JSON.parse(f)['@type']).filter((t) => t !== 'BreadcrumbList');
      if (article ? !types.includes('Article') : !types.length) say('no structured data');
    } catch { say('structured data that does not parse'); }
    const main = nodes.find((n) => n.tagName === 'main');
    if (main && isHidden(main)) continue;
    const words = main ? [...wordsOf(main)].length : 0;
    const text = read(file.replace(/html$/, 'md'));
    const plain = spoken(text).length;
    if (plain < words * 0.9) say(`its plain text holds ${plain} of ${words} words`);
    const tables = [main ? [...walk(main)].filter((n) => n.tagName === 'table').length : 0, (text.match(/^\s*\|(?: :?-+:? \|)+$/gm) ?? []).length];
    if (tables[1] < tables[0]) say(`its plain text has ${tables[1]} of ${tables[0]} tables`);
    // A sample in a list is moved in as a whole. Apart from that it is the same to the space.
    const samples = new Set([...text.matchAll(/^((?:[ >]|[-*] |\d+\. )*)(`{3,}|~{3,}).*\n([\s\S]*?)\n?^[ >]*\2$/gm)].map(([, start, , code]) => code.split('\n').map((l) => (/^[ >]*$/.test(l.slice(0, start.length)) ? l.slice(start.length) : l)).join('\n')));
    const all = (n) => (n.nodeName === '#text' ? n.value : (n.childNodes ?? []).map(all).join(''));
    for (const pre of main ? [...walk(main)].filter((n) => n.tagName === 'pre') : []) {
      const code = all(pre).replace(/\n+$/, '');
      if (!samples.has(code)) say(`its plain text changes a code sample: ${code.trim().split('\n')[0].slice(0, 60)}`);
    }
    const flat = (s) => s.replace(/[\\\s]+/g, ' ').trim();
    for (const said of nodes.map((n) => attr(n, 'data-plain')).filter(Boolean)) if (!flat(text).includes(flat(said))) say(`its plain text does not say "${said.slice(0, 60)}"`);
    const inWords = (n) => n && (attr(n, 'data-plain') || inWords(n.parentNode));
    if (nodes.some((n) => n.tagName === 'fieldset' && !inWords(n))) say('has controls, and no data-plain that says in words what they show');
    const waits = nodes.some((n) => attr(n, 'class')?.split(/\s+/).includes('lesson-out'));
    if (!waits && !listed.has(path)) say('not in llms.txt');
  }
  const there = new Set(filesIn(dist));
  for (const [, path] of index.matchAll(/\(https:\/\/agenticlab\.sunilprakash\.com(\/[^)]*)\)/g)) if (!there.has(path.endsWith('/') ? `${path}index.html` : path)) faults.push(`llms.txt: ${path} leads nowhere`);
  return faults;
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dist = process.argv[2] ?? 'dist';
  if (!existsSync(dist) || !statSync(dist).isDirectory()) throw new Error(`${dist} is not there. Run pnpm build first.`);
  const faults = [...inspect(dist), ...forMachines(dist)];
  oldLabels(dist).forEach((l) => console.log(`${l} (fine in a title or a summary)`));
  faults.forEach((f) => console.log(f));
  console.log(faults.length ? `${faults.length} faults` : 'the built site is sound');
  process.exit(faults.length ? 1 : 0);
}
