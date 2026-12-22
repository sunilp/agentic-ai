/** The homepage: first as plain HTML, then as a walk. */
import { look, paleLines, readLines } from './look.mjs';

const NAMES = ['hall', 'book', 'patterns', 'governance', 'architecture', 'field-notes', 'labs', 'course', 'avenue'];

/** The page as a reader without the script gets it: everything there, in order, readable. */
const plain = async (page, info) => {
  const faults = [];
  const got = await page.evaluate(() => ({
    h1: document.querySelectorAll('h1').length,
    places: [...document.querySelectorAll('[data-place]')].map((s) => ({ id: s.dataset.place, headings: s.querySelectorAll('h1,h2').length, links: [...s.querySelectorAll('a')].map((a) => a.getAttribute('href')), painting: s.querySelector('.painting img')?.offsetHeight ?? 0 })),
    order: [...document.querySelectorAll('[data-place], .latest, footer')].map((e) => ({ name: e.dataset.place ?? e.className.split(' ')[0], top: e.getBoundingClientRect().top + scrollY })),
    latest: document.querySelectorAll('.latest a').length,
  }));
  if (got.h1 !== 1) faults.push(`${got.h1} main headings`);
  const wantOrder = [...NAMES, 'latest', 'site-footer'];
  if (got.order.map((o) => o.name).join() !== wantOrder.join()) faults.push(`order is ${got.order.map((o) => o.name).join(' ')}`);
  got.order.forEach((o, i) => { if (i && o.top <= got.order[i - 1].top) faults.push(`${o.name} is not below ${got.order[i - 1].name}`); });
  got.places.forEach((p) => {
    if (!p.headings) faults.push(`${p.id} has no heading`);
    if (!p.links.length) faults.push(`${p.id} has no link`);
    if (p.painting < 150) faults.push(`${p.id} shows no painting`);
  });
  if (got.latest !== 3) faults.push(`${got.latest} latest pieces, not 3`);
  for (const href of new Set(got.places.flatMap((p) => p.links).filter((h) => h.startsWith('/')))) {
    const r = await page.request.get(new URL(href, page.url()).href);
    if (!r.ok()) faults.push(`${href} answers ${r.status()}`);
  }
  return [...faults, ...await look.examine(page, info)];
};

const withoutPictures = async (page) => {
  const lines = await page.evaluate(readLines);
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  return paleLines(page, lines, { total, need: 6, onPicture: 7 });
};

export const homePlain = {
  jobs: ({ visit, sizes, allSizes }) => [
    ...(sizes ?? allSizes).map((s) => () => visit('/', s, { noScript: true }, plain)),
    ...['1440x900', '390x844'].map((s) => () => visit('/', s, { noScript: true, noPictures: true }, withoutPictures)),
  ],
};
