/** The pages without a place of their own: the hall above, one column under it, and the book at the end. */
import { look } from './look.mjs';

export const OTHERS = [
  { path: '/start/', h1: 'Start' },
  { path: '/signal/', h1: 'Signal' },
  { path: '/videos/', h1: 'Videos' },
  { path: '/topics/', h1: 'Topics' },
  { path: '/glossary/', h1: 'Glossary' },
  { path: '/evidence/', h1: 'Evidence' },
  { path: '/recipes/', h1: 'Recipes' },
  { path: '/bench/', h1: 'The Bench' },
  { path: '/projects/', h1: 'Projects', painting: 'celsus' },
  { path: '/about/', h1: 'Agent Engineering Lab' },
  { path: '/manifesto/', h1: "The Serious Engineer's Manifesto", vine: true },
  { path: '/404.html', h1: 'This page never survived contact with reality.', book: false, links: ['/', '/field-notes/'] },
];

const plain = { reducedMotion: 'reduce' };

/** What would give the old look away, wherever it hides. */
const leftovers = () => {
  const out = new Set();
  for (const e of document.querySelectorAll('main *')) {
    if (e.closest('svg') || !e.offsetWidth) continue;
    const css = getComputedStyle(e), name = `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]}`;
    const round = parseFloat(css.borderTopLeftRadius);
    if (round > 0 && css.borderTopLeftRadius !== '50%' && e.tagName !== 'INPUT') out.add(`round corners on ${name}`);
    if (parseFloat(css.borderLeftWidth) > 1 && !parseFloat(css.borderRightWidth)) out.add(`a bar on the left of ${name}`);
    if (css.textTransform === 'uppercase') out.add(`capitals on ${name}`);
  }
  const middot = document.querySelector('main').innerText.match(/.{0,30}( · |→).{0,30}/);
  if (middot) out.add(`old style label: ${middot[0].trim()}`);
  return [...out];
};

const other = (want) => async (page, info) => {
  const faults = await look.examine(page, info);
  faults.push(...await page.evaluate(leftovers));
  const got = await page.evaluate(() => {
    const el = (s) => document.querySelector(s);
    const box = (e) => { const r = e?.getBoundingClientRect(); return r?.width ? { left: r.left, right: r.right, top: r.top + scrollY, bottom: r.bottom + scrollY } : undefined; };
    const main = box(el('.reading__main'));
    return {
      h1: [...document.querySelectorAll('main h1')].map((h) => h.textContent.trim().replace(/\s+/g, ' ')),
      src: el('.reading-head .painting img')?.currentSrc, head: box(el('.reading-head')), words: box(el('.reading-head__words')), painting: box(el('.reading-head .painting img')),
      vine: !!box(el('.vine img')), main, middle: main && (main.left + main.right) / 2,
      out: main && [...document.querySelectorAll('.reading__main *')].filter((e) => e.offsetWidth && !e.closest('svg, pre') && (e.getBoundingClientRect().right > main.right + 1 || e.getBoundingClientRect().left < main.left - 1)).slice(0, 3).map((e) => e.className || e.tagName),
      long: Math.max(0, ...[...document.querySelectorAll('.reading__main :is(p, dd)')].map((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width; })),
      book: el('.book-end .btn')?.getAttribute('href'), links: [...document.querySelectorAll('main a')].map((a) => a.getAttribute('href')),
      levels: [...document.querySelectorAll('main :is(h1, h2, h3, h4)')].map((h) => Number(h.tagName[1])),
    };
  });
  const bad = (when, say) => when && faults.push(say);
  bad(got.h1.join() !== want.h1, `main heading: ${got.h1.join(' | ')}`);
  bad(!got.src?.includes(want.painting ?? 'hall'), `the painting is ${got.src?.split('/').at(-1) ?? 'missing'}`);
  if (!got.main || !got.words || !got.painting) return [...faults, 'not on the reading page'];
  if (info.width > 820) bad(got.words.bottom > got.head.bottom, 'the title runs out of the painting');
  else bad(got.words.top < got.painting.bottom - 1, 'the title is on the painting');
  bad(got.vine !== (!!want.vine && info.width >= 1380), got.vine ? 'a vine on a page that has none' : 'no vine');
  if (!want.vine) bad(Math.abs(got.middle - info.width / 2) > 1, `the column is ${Math.round(got.middle - info.width / 2)}px off the middle`);
  bad(got.out.length, `leaves the column: ${got.out.join(', ')}`);
  bad(got.long > 721, `a line of text is ${Math.round(got.long)}px long`);
  bad(got.levels.some((l, i, a) => i && l > a[i - 1] + 1), `heading levels: ${got.levels.join('')}`);
  bad((got.book ?? false) !== (want.book ?? '/book/01-what-agentic-means/'), `the book block leads to ${got.book}`);
  (want.links ?? []).forEach((l) => bad(!got.links.includes(l), `no link to ${l}`));
  return faults;
};

/** Both experiments on the Bench do what they say, and still look right while they do it. */
const bench = async (page, info) => {
  const faults = [];
  const see = async (when) => {
    await page.evaluate(() => scrollTo(0, 0)); // the menu stays on screen, so measure with it at the top
    faults.push(...[...await look.examine(page, info), ...await page.evaluate(leftovers)].map((f) => `${when}: ${f}`));
  };
  const lab = page.locator('.lab');
  await lab.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => !document.querySelector('astro-island[ssr]:has(.lab)'));
  for (const [preset, state] of [['All off', 'deleted'], ['All on', 'intact']]) {
    await lab.getByRole('button', { name: preset }).click();
    await lab.getByRole('button', { name: 'Run the loop' }).click();
    const text = (await page.locator('.lab__db-state').textContent()).trim().toLowerCase();
    if (text !== state) faults.push(`${preset}: the database is ${text}`);
    await see(preset);
  }
  await page.locator('.trace-replay').scrollIntoViewIfNeeded();
  await page.locator('.trace-replay__chip').first().click();
  await page.locator('.trace-replay__cost').waitFor({ timeout: 25_000 });
  await see('replay');
  return faults;
};

export const others = {
  jobs: ({ visit, pages, sizes, allSizes }) => {
    const some = OTHERS.filter((p) => !pages || pages.includes(p.path));
    const jobs = some.flatMap((p) => (sizes ?? allSizes).map((size) => () => visit(p.path, size, plain, other(p))));
    if (some.some((p) => p.path === '/bench/')) for (const size of ['1440x900', '390x844']) jobs.push(() => visit('/bench/', size, plain, bench));
    return jobs;
  },
};
