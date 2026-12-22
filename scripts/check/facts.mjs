#!/usr/bin/env node
/**
 * facts.mjs: records what search engines, feeds and other people's links depend on,
 * so a redesign can prove it changed nothing else.
 *
 *   node scripts/check/facts.mjs dist before.json
 *   node scripts/check/facts.mjs --diff before.json after.json
 *
 * The diff prints one line per difference and exits 1 if there are any.
 */
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const FILES = ['rss.xml', 'llms.txt', 'llms-full.txt', 'sitemap-0.xml', 'robots.txt'];

const decode = (s) =>
  s?.replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const attr = (tag, name) => decode(tag?.match(new RegExp(`\\s${name}=(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`))?.slice(1).find((v) => v !== undefined));

function pagesIn(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name.endsWith('.html'))
    .map((f) => join(f.parentPath, f.name))
    .sort();
}

export function record(dist) {
  const pages = {};
  const redirects = {};
  for (const file of pagesIn(dist)) {
    const path = `/${relative(dist, file).replace(/index\.html$/, '')}`;
    const html = readFileSync(file, 'utf8');
    const refresh = html.match(/<meta[^>]+http-equiv="refresh"[^>]*>/i)?.[0];
    if (refresh) {
      redirects[path] = attr(refresh, 'content')?.replace(/^\d+;\s*url=/i, '');
      continue;
    }
    const meta = (key, value) => attr(html.match(new RegExp(`<meta[^>]+${key}="${value}"[^>]*>`))?.[0], 'content');
    pages[path] = {
      title: decode(html.match(/<title>([\s\S]*?)<\/title>/)?.[1]),
      description: meta('name', 'description'),
      canonical: attr(html.match(/<link[^>]+rel="canonical"[^>]*>/)?.[0], 'href'),
      ogTitle: meta('property', 'og:title'),
      ogDescription: meta('property', 'og:description'),
      ogImage: meta('property', 'og:image'),
      jsonld: [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])),
      buy: (html.match(/<a\b[^>]*\sdata-buy="[^"]*"[^>]*>/g) ?? []).map((a) => `${attr(a, 'data-buy')} > ${attr(a, 'href')}`).sort(),
      analytics: /js\/analytics\.js/.test(html) ? [...new Set(html.match(/\bG-[A-Z0-9]{8,}\b/g))].join(' ') || 'no measurement id' : 'no script',
    };
  }
  const files = {};
  for (const f of FILES) {
    if (existsSync(join(dist, f))) files[f] = readFileSync(join(dist, f), 'utf8').replace(/<lastBuildDate>.*?<\/lastBuildDate>/g, '');
  }
  return { pages, redirects, files };
}

const short = (v) => (v === undefined ? '(none)' : JSON.stringify(v).slice(0, 160));

/** Leaf by leaf, so one changed field gives one line. */
function* compare(a, b, path) {
  if (path.startsWith('files ') && typeof a === 'string' && typeof b === 'string') {
    // Pieces of the same day may change places from one build to the next, so only lines that came or went count.
    const lines = (text) => text.split(/\n|(?=<item>|<url>)/);
    const left = new Map();
    lines(b).forEach((l) => left.set(l, (left.get(l) ?? 0) + 1));
    const gone = lines(a).filter((l) => { const n = left.get(l) ?? 0; if (n) left.set(l, n - 1); return !n; });
    const added = [...left].flatMap(([l, n]) => Array(n).fill(l));
    for (let i = 0; i < Math.max(gone.length, added.length); i++) yield `${path}: ${short(gone[i])} -> ${short(added[i])}`;
  } else if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) yield* compare(a[k], b[k], path ? `${path} ${k}` : k);
  } else if (a !== b) {
    yield `${path}: ${short(a)} -> ${short(b)}`;
  }
}

const args = process.argv.slice(2);
if (args[0] === '--diff') {
  const [before, after] = args.slice(1).map((f) => JSON.parse(readFileSync(f, 'utf8')));
  const lines = [...compare(before, after, '')];
  lines.forEach((l) => console.log(l));
  console.log(lines.length ? `${lines.length} differences` : 'no differences');
  process.exit(lines.length ? 1 : 0);
} else {
  const facts = record(args[0]);
  writeFileSync(args[1], JSON.stringify(facts, null, 1));
  console.log(`${Object.keys(facts.pages).length} pages, ${Object.keys(facts.redirects).length} redirects, ${Object.keys(facts.files).length} files`);
}
