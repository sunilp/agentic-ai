/**
 * Look at built pages the way a reader does. Needs `pnpm build` and `pnpm preview` first.
 *
 *   node scripts/check/pages.mjs                      every check
 *   node scripts/check/pages.mjs --only look,header   some checks
 *   node scripts/check/pages.mjs --pages /book/,/labs/ --sizes 390x844
 *   node scripts/check/pages.mjs --only look --pages all --sizes 1440x900   every page of the site
 *   node scripts/check/pages.mjs --browser webkit
 *   node scripts/check/pages.mjs --selftest           break a page on purpose and see each fault caught
 *
 * Prints one line per fault and exits 1 if there are any. Runs on a Mac with the Playwright browsers, not in CI.
 */
import * as playwright from 'playwright-core';
import { look } from './look.mjs';
import { header } from './header.mjs';
import { homePlain, speed, walk, walkWords } from './home.mjs';
import { places } from './places.mjs';
import { articles, reading } from './reading.mjs';
import { others } from './others.mjs';
import { access } from './access.mjs';
import { load, weight } from './load.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
};
const list = (name, fallback) => arg(name)?.split(',') ?? fallback;

export const SIZES = ['1920x1080', '1440x900', '1280x720', '1190x800', '1024x768', '820x1180', '390x844', '360x740'];
const base = arg('base', 'http://localhost:4321');
const browserName = arg('browser', 'chromium');
const CHECKS = { look, header, 'home-plain': homePlain, walk, 'walk-words': walkWords, places, reading, articles, others, access, weight, speed, load };

const browser = await playwright[browserName].launch();

/** Opens a page, runs `job`, and returns what went wrong, errors in the page included. */
const visit = async (path, size, { noPictures, noScript, noWalk, noPalette, init, quiet, ...options }, job) => {
  const [width, height] = size.split('x').map(Number);
  const context = await browser.newContext({ viewport: { width, height }, ...options });
  const page = await context.newPage();
  const faults = [];
  const asked = [];
  page.on('request', (r) => asked.push(r.url()));
  if (init) await page.addInitScript(init);
  if (!quiet) page.on('pageerror', (e) => faults.push(`script error: ${e.message}`));
  if (!quiet) page.on('console', (m) => m.type() === 'error' && !/analytics|ERR_FAILED/.test(m.text() + m.location().url) && faults.push(`console: ${m.text().slice(0, 120)}`));
  page.on('response', (r) => r.status() > 399 && r.url().startsWith(base) && faults.push(`${r.status()} ${r.url().slice(base.length)}`));
  // Nothing outside this machine: no analytics, no video embeds.
  await context.route((u) => !u.href.startsWith(base) && !/^(data|blob):/.test(u.protocol), (r) => r.abort());
  // The page as someone without scripts gets it. Ours keep working, so the checks can still measure.
  if (noScript) await context.route((u) => u.href.startsWith(base), async (r) => {
    if (r.request().resourceType() !== 'document') return r.fallback();
    const answer = await r.fetch();
    return r.fulfill({ response: answer, body: (await answer.text()).replace(/<script[\s\S]*?<\/script>/g, '') });
  });
  if (noWalk) await context.route(/walk.*\.js$|Walk.*\.js$/i, (r) => r.abort());
  if (noPalette) await context.route(/CommandPalette.*\.js$/, (r) => r.abort());
  if (noPictures) await context.route(/\.(webp|png|jpe?g|avif)$/, (r) => r.abort());
  try {
    await page.goto(base + path, { waitUntil: 'load' });
    let clock;
    const late = new Promise((_, no) => { clock = setTimeout(() => no(new Error('took more than 40 seconds')), 40_000); });
    faults.push(...(await Promise.race([job(page, { width, height, path, context, asked, noScript }), late]) ?? []));
    clearTimeout(clock);
  } catch (e) {
    faults.push(`check failed: ${e.message.split('\n')[0]}`);
  }
  await context.close();
  return faults.map((f) => `${path} ${size}: ${f}`);
};

const everyPage = async () => {
  const pages = [...(await (await fetch(`${base}/sitemap-0.xml`)).text()).matchAll(/<loc>https?:\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => m[1]);
  if (!pages.length) throw new Error(`no pages in ${base}/sitemap-0.xml`);
  return pages;
};
const tools = { visit, base, browserName, sizes: list('sizes'), pages: arg('pages') === 'all' ? await everyPage() : list('pages'), allSizes: SIZES };

/** Runs jobs a few at a time, so the computer stays usable. */
const inTurn = async (jobs, lanes = 5) => {
  const out = [];
  const queue = [...jobs];
  await Promise.all(Array.from({ length: lanes }, async () => { while (queue.length) out.push(...await queue.shift()()); }));
  return out;
};

let failed = 0;
if (process.argv.includes('--selftest')) {
  const wrong = await inTurn(look.selftest(tools));
  wrong.forEach((w) => console.log(w));
  failed = wrong.length;
  if (!failed) console.log('selftest: every fault put in on purpose was caught');
} else {
  for (const name of list('only', Object.keys(CHECKS))) {
    const started = Date.now();
    const jobs = CHECKS[name].jobs(tools);
    if (!jobs.length) { console.log(`${name}: not run, there is nothing for it to look at (${browserName})`); continue; }
    const faults = await inTurn(jobs, CHECKS[name].alone ? 1 : 5);
    faults.sort().forEach((f) => console.log(`  ${f}`));
    console.log(`${name}: ${faults.length ? `${faults.length} faults` : 'clear'} (${((Date.now() - started) / 1000).toFixed(0)} s, ${browserName})`);
    failed += faults.length;
  }
}
await browser.close();
process.exit(failed ? 1 : 0);
