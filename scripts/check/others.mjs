/** The pages without a place of their own: the hall above, one column under it, and the book at the end. */
import { look, settlePictures } from './look.mjs';

/** `has` is what the page is for, and the least there must be of it. */
export const OTHERS = [
  { path: '/start/', h1: 'Start', has: ['.path__item', 19] },
  { path: '/signal/', h1: 'Signal', has: ['.entry-list a', 4] },
  { path: '/videos/', h1: 'Videos', has: ['.card__title a', 12] },
  { path: '/topics/', h1: 'Topics', has: ['.ledger__links a', 18] },
  { path: '/glossary/', h1: 'Glossary', has: ['.ledger__what', 17] },
  { path: '/evidence/', h1: 'Evidence', has: ['.ledger__name a', 4] },
  { path: '/recipes/', h1: 'Recipes', has: ['.entry-list a', 1] },
  { path: '/bench/', h1: 'The Bench', has: ['.lab__run, .trace-replay__chip', 2] },
  { path: '/projects/', h1: 'Projects', has: ['.ledger__name a', 7], painting: 'celsus' },
  { path: '/about/', h1: 'Agent Engineering Lab', has: ['.prose p', 6] },
  { path: '/manifesto/', h1: "The Serious Engineer's Manifesto", has: ['.reading__main h2', 10], vine: true },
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
  if (want.path === '/bench/') { await page.locator('.trace-replay').scrollIntoViewIfNeeded(); await page.locator('.trace-replay__chip').first().waitFor(); await page.evaluate(() => scrollTo(0, 0)); }
  const faults = await look.examine(page, info);
  faults.push(...await page.evaluate(leftovers));
  const got = await page.evaluate((has) => {
    const el = (s) => document.querySelector(s);
    const box = (e) => { const r = e?.getBoundingClientRect(); return r?.width ? { left: r.left, right: r.right, top: r.top + scrollY, bottom: r.bottom + scrollY } : undefined; };
    const main = box(el('.reading__main'));
    return {
      there: has && [...document.querySelectorAll(has)].filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && e.offsetWidth && e.innerText.trim()).length,
      h1: [...document.querySelectorAll('main h1')].filter((h) => h.checkVisibility({ visibilityProperty: true, opacityProperty: true })).map((h) => h.textContent.trim().replace(/\s+/g, ' ')),
      src: el('.reading-head .painting img')?.currentSrc, head: box(el('.reading-head')), words: box(el('.reading-head__words')), painting: box(el('.reading-head .painting img')),
      vine: !!box(el('.vine img')), main, middle: main && (main.left + main.right) / 2,
      out: main && [...document.querySelectorAll('.reading__main *')].filter((e) => e.offsetWidth && !e.closest('svg, pre') && (e.getBoundingClientRect().right > main.right + 1 || e.getBoundingClientRect().left < main.left - 1)).slice(0, 3).map((e) => e.className || e.tagName),
      long: Math.max(0, ...[...document.querySelectorAll('.reading__main :is(p, dd)')].map((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width; })),
      book: el('.book-end .btn')?.getAttribute('href'), links: [...document.querySelectorAll('main a')].map((a) => a.getAttribute('href')),
      levels: [...document.querySelectorAll('main :is(h1, h2, h3, h4, h5, h6)')].map((h) => Number(h.tagName[1])),
    };
  }, want.has?.[0]);
  const bad = (when, say) => when && faults.push(say);
  bad(want.has && got.there < want.has[1], `${got.there} of ${want.has?.join(' x ')}`);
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

/** The Bench and the "not found" page stay out of menus, lists, search and the sitemap. Nothing listed links to the Bench. */
const hidden = async (page) => page.evaluate(async () => {
  const faults = [], text = async (path) => (await fetch(path)).text();
  const read = async (path) => new DOMParser().parseFromString(await text(path), 'text/html');
  const sitemap = await text('/sitemap-0.xml');
  for (const path of ['/bench/', '/404.html']) {
    const doc = await read(path);
    if (!/noindex/.test(doc.querySelector('meta[name="robots"]')?.content)) faults.push(`${path} asks to be found by search engines`);
    if (doc.querySelector('main')?.dataset.pagefindIgnore !== 'all') faults.push(`${path} is in the site's own search`);
  }
  if (sitemap.includes('/bench/')) faults.push('/bench/ is in the sitemap');
  if ((await text('/llms.txt')).includes('/bench/')) faults.push('/bench/ is in llms.txt');
  const paths = [...sitemap.matchAll(/<loc>https?:\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => m[1]);
  if (paths.length < 100) faults.push(`only ${paths.length} pages read`);
  const docs = await Promise.all(paths.map(async (p) => [p, await read(p)]));
  const linking = docs.filter(([, doc]) => doc.querySelector('a[href^="/bench/"]'));
  if (linking.length) faults.push(`${linking.length} pages link to the Bench, such as ${linking[0][0]}`);
  const loop = docs.filter(([, doc]) => doc.querySelector('a[href="/field-notes/004-loop-engineering-30-year-old-loop/#loop-lab"]')).map(([p]) => p);
  const missing = ['/', '/patterns/capability-gate/', '/patterns/hallucinated-done/', '/book/01-what-agentic-means/', '/book/00c-first-agent/'].filter((p) => !loop.includes(p));
  if (missing.length) faults.push(`no link to the Loop Lab on ${missing.join(' ')}`);
  if (/the bench/i.test((await read('/about/')).querySelector('main').textContent)) faults.push('/about/ still introduces the Bench');
  return faults;
});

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
  if ((await page.locator('.trace-replay__response').innerText()).trim().length < 100) faults.push('the replay shows no answer');
  await see('replay');
  return faults;
};

/** The Loop Lab in field note 4: the first press shows what goes wrong, one fence puts it right, and the link lands on it. */
const NOTE = '/field-notes/004-loop-engineering-30-year-old-loop/';
const loopLab = async (page, info) => {
  const faults = [];
  const lab = page.locator('#loop-lab .lab');
  await page.waitForTimeout(700);
  const top = (await lab.boundingBox())?.y ?? NaN;
  if (!(top > -5 && top < info.height / 2)) faults.push(`#loop-lab lands ${Math.round(top)}px from the top`);
  await page.waitForFunction(() => !document.querySelector('astro-island[ssr]:has(.lab)'));
  const run = async () => { await lab.getByRole('button', { name: 'Run the loop' }).click(); return (await lab.locator('.lab__db-state').textContent()).trim(); };
  if (await lab.getByRole('checkbox', { checked: true }).count()) faults.push('a fence is on at the start');
  if (await run() !== 'deleted') faults.push('the first run does not delete the database');
  await lab.getByRole('checkbox', { name: /Capability gate/ }).check();
  if (await run() !== 'intact') faults.push('the gate does not save the database');
  await lab.getByRole('radio', { name: /Runaway/ }).check();
  await lab.getByRole('button', { name: 'All off' }).click();
  await run(); // forty lines, the longest answer
  const outcome = (await lab.getByRole('status').innerText()).replace(/\s+/g, ' ').trim(), steps = await lab.locator('.lab__trace-row').count();
  if (!/intact Stopped: never stopped$/.test(outcome) || steps !== 41) faults.push(`a runaway without fences says "${outcome}" after ${steps} steps`);
  for (const [fence, reason] of [[/No-progress detector/, /no progress$/], [/Iteration cap/, /iteration cap$/]]) {
    await lab.getByRole('checkbox', { name: fence }).check();
    await run();
    const says = (await lab.getByRole('status').innerText()).trim();
    if (!reason.test(says)) faults.push(`${fence.source} alone stops a runaway with "${says}"`);
    await lab.getByRole('button', { name: 'All off' }).click();
  }
  await lab.getByRole('button', { name: 'All off' }).click();
  await run();
  await page.evaluate(() => scrollTo(0, 0));
  return [...faults, ...await look.examine(page, info)];
};

/** An engraving is printed on the page itself: its blank paper is never lighter than the page, and at most 5 of 255 darker, which is noise in the file. */
const paper = (which) => async (page) => {
  await page.evaluate(settlePictures);
  const picture = page.locator('.entry-row__art--spot img, .spot__img')[which]();
  await picture.scrollIntoViewIfNeeded();
  const at = await picture.boundingBox(), shot = (await page.screenshot()).toString('base64');
  return page.evaluate(async ({ at, shot }) => {
    const im = Object.assign(new Image(), { src: `data:image/png;base64,${shot}` });
    await im.decode();
    const pen = Object.assign(document.createElement('canvas'), { width: im.width, height: im.height }).getContext('2d');
    pen.drawImage(im, 0, 0);
    const colour = (x, y) => [...pen.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3);
    const [inside, outside] = [colour(at.x + 6, at.y + 6), colour(at.x - 6, at.y + 6)];
    return inside.every((v, i) => v <= outside[i] && v >= outside[i] - 5) ? [] : [`the engraving shows as a box: its paper is ${inside}, the page is ${outside}`];
  }, { at, shot });
};

export const others = {
  jobs: ({ visit, pages, sizes, allSizes }) => {
    const some = OTHERS.filter((p) => !pages || pages.includes(p.path));
    const jobs = some.flatMap((p) => (sizes ?? allSizes).map((size) => () => visit(p.path, size, plain, other(p))));
    if (!pages) jobs.push(() => visit('/', '1024x768', plain, hidden));
    for (const path of ['/labs/', '/labs/what-survives-without-the-sdk/'].filter((p) => !pages || pages.includes(p))) for (const size of ['1440x900', '390x844']) jobs.push(...['first', 'last'].map((which) => () => visit(path, size, plain, paper(which)))); // in a list the first is large, the rest are small copies
    if (some.some((p) => p.path === '/bench/')) for (const size of sizes ?? ['1440x900', '390x844', '320x640']) jobs.push(() => visit('/bench/', size, plain, bench));
    if (!pages || pages.includes(NOTE)) for (const size of sizes ?? ['1440x900', '390x844', '320x640']) jobs.push(() => visit(`${NOTE}#loop-lab`, size, plain, loopLab));
    return jobs;
  },
};
