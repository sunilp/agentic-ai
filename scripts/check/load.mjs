/**
 * How heavy the first view is, when its largest piece shows, and whether anything moves while it loads.
 * The phone is a mid-range one on 4G: 9 Mbit/s, 170 ms there and back, a processor four times slower than this one.
 */
import { KINDS as EVERY_KIND } from './access.mjs';

const PAGES = ['/', '/book/', '/governance/15-make-human-oversight-real/', '/book/01-what-agentic-means/'];
const KINDS = [
  { name: 'laptop', size: '1440x900', scale: 1, limit: 700 },
  { name: 'laptop, sharp screen', size: '1440x900', scale: 2, limit: 700 },
  { name: 'phone on 4G', size: '390x844', scale: 3, limit: 500, phone: true, slow: { latency: 170, mbit: 9 } },
];

const watch = () => {
  window.__load = { largest: 0, what: '', moved: 0 };
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { window.__load.largest = e.startTime; window.__load.what = (e.url.split('/').pop() || e.element?.tagName) ?? ''; })).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) window.__load.moved += e.value; })).observe({ type: 'layout-shift', buffered: true });
};

const measure = (kind) => async (page, { path, context }) => {
  // The first load warms the server up. The second, with nothing kept, is the one that counts.
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  if (kind.slow) {
    const speed = (kind.slow.mbit * 1e6) / 8;
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: kind.slow.latency, downloadThroughput: speed, uploadThroughput: speed });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  }
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1500);
  const got = await page.evaluate(() => ({
    ...window.__load,
    kb: performance.getEntriesByType('resource').concat(performance.getEntriesByType('navigation')).reduce((s, r) => s + r.encodedBodySize, 0) / 1024,
  }));
  if (!kind.untimed) console.log(`    ${path.padEnd(46)} ${kind.name.padEnd(21)} ${String(Math.round(got.kb)).padStart(4)} KB  largest ${(got.largest / 1000).toFixed(2)} s (${got.what})  moved ${got.moved.toFixed(3)}`);
  const faults = [];
  if (got.kb > kind.limit) faults.push(`${kind.name}: ${Math.round(got.kb)} KB before any scrolling, over ${kind.limit}`);
  if (!kind.untimed && (!got.largest || got.largest > 2500)) faults.push(`${kind.name}: the largest piece shows after ${(got.largest / 1000).toFixed(1)} s`);
  if (got.moved > 0.01) faults.push(`${kind.name}: the page moves by ${got.moved.toFixed(3)} while it loads`);
  return faults;
};

/** One page of every other kind: weight and movement only, so several can run at once. They have more pictures, and more room. The course page has the most: the staircase, below the first screen. Lessons share its pieces, so a new one adds little more than its own picture. */
const roomier = { laptop: 1000, phone: 700 }, course = { laptop: 1500, phone: 1050 };
export const weight = {
  jobs: ({ visit, pages, browserName }) => browserName !== 'chromium' ? [] : (pages ?? EVERY_KIND.filter((p) => !PAGES.includes(p))).flatMap((path) => KINDS.map((k) => () =>
    visit(path, k.size, { deviceScaleFactor: k.scale, init: watch, quiet: true, ...(k.phone && { isMobile: true, hasTouch: true }) }, measure({ ...k, slow: undefined, untimed: true, limit: (path === '/course/' ? course : roomier)[k.phone ? 'phone' : 'laptop'] })))),
};

export const load = {
  alone: true,
  jobs: ({ visit, pages, browserName }) => browserName !== 'chromium' ? [] : (pages ?? PAGES).flatMap((path) => KINDS.map((k) => () =>
    visit(path, k.size, { deviceScaleFactor: k.scale, init: watch, quiet: true, ...(k.phone && { isMobile: true, hasTouch: true }) }, measure(k)))),
};
