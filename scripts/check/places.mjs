/** The seven section pages: the painting beside the words, the scene, then everything the page held before. */
import { look, settlePictures } from './look.mjs';

const PLACES = [
  { path: '/book/', h1: 'Agentic AI for Serious Engineers', line: 'Start in the library', scene: 'candle', back: '/', next: '/patterns/', buy: ['book-hero', 'book-cover', 'book-row', 'book-end'], keeps: ['.book-contents', '.book-why', '.book-author'] },
  { path: '/patterns/', h1: 'Patterns', line: 'Work out the wheel once', scene: 'costume', back: '/book/', next: '/governance/', keeps: ['.pat-statuses', '.pat-catalogue', '.pat-referenced', 'astro-island svg'] },
  { path: '/governance/', h1: 'AI Governance, from Scratch', line: 'Put the rules where everyone can read them', scene: 'door', back: '/patterns/', next: '/architecture/', keeps: ['.gov-howto', '.gov-agents', '.gov-path', '.gov-sheet', '.gov-tiers', '.gov-fits', '.gov-track-row', '[data-print]'] },
  { path: '/architecture/', h1: 'Architecture', line: 'Decide where the weight goes', scene: 'arch', back: '/governance/', next: '/field-notes/', keeps: ['.arch-figure', '.arch-ledger', '.arch-related'] },
  { path: '/field-notes/', h1: 'Field Notes', line: 'Keep the one that cracked', scene: 'lisbon', back: '/architecture/', next: '/labs/', keeps: ['.entry-list'] },
  { path: '/labs/', h1: 'Labs', line: 'Never trust an echo', scene: 'gate', back: '/field-notes/', next: '/course/', keeps: ['.entry-list'] },
  { path: '/course/', h1: 'Agentic AI from Scratch', line: 'Answer the hard questions first', scene: 'pebble', back: '/labs/', next: '/#avenue', buy: ['course-index'], keeps: ['.lessons', '.lessons__note', '.book-map', 'main a[href="/videos/"]'] },
];

const parts = (want) => async (page) => {
  const got = await page.evaluate((want) => {
    const text = (s) => document.querySelector(s)?.textContent.trim().replace(/\s+/g, ' ');
    const top = (e) => (typeof e === 'string' ? document.querySelector(e) : e)?.getBoundingClientRect().top;
    const link = (rel) => document.querySelector(`.walk-on a[rel="${rel}"]`)?.getAttribute('href');
    return {
      h1: [...document.querySelectorAll('main h1')].map((h) => h.textContent.trim()),
      line: text('.place-head__line'), monument: (text('.place-head__real') ?? '').length,
      scene: document.querySelector('.scene-figure img')?.getAttribute('src'), sceneLink: document.querySelector('.scene-figure a')?.getAttribute('href'),
      order: [top('main h1'), top('.place-head__line'), top('.scene-figure'), top('.scene-figure') === undefined ? undefined : Math.min(...want.keeps.filter((k) => document.querySelector(k)).map(top)), top('.walk-on')],
      next: link('next'), back: link('prev'),
      buy: [...new Set([...document.querySelectorAll('[data-buy]')].map((a) => a.dataset.buy))],
      gone: want.keeps.filter((k) => !document.querySelector(k)),
      painting: document.querySelector('.place-head .painting img')?.getBoundingClientRect().toJSON(),
      name: [...document.querySelectorAll('body *')].filter((e) => getComputedStyle(e).viewTransitionName === 'place').map((e) => e.className).join(),
      head: document.querySelector('.place-head')?.getBoundingClientRect().height, screen: innerHeight,
    };
  }, want);
  const faults = [];
  if (got.h1.join('|') !== want.h1) faults.push(`main heading is "${got.h1.join('|')}"`);
  if (got.line !== want.line) faults.push(`the walk's line is "${got.line}"`);
  if (got.monument < 40) faults.push('no line about the real place');
  if (!got.scene?.includes(`scene-${want.scene}`) || !got.sceneLink) faults.push(`scene is ${got.scene}`);
  if (got.order.some((t, i) => t === undefined || (i && t <= got.order[i - 1]))) faults.push(`order from top to bottom: ${got.order.map((t) => t && Math.round(t)).join(' ')}`);
  if (got.next !== want.next || got.back !== want.back) faults.push(`walks on to ${got.next} and back to ${got.back}`);
  if ((want.buy ?? []).some((b) => !got.buy.includes(b))) faults.push(`buy links: ${got.buy.join(' ')}`);
  if (got.gone.length) faults.push(`missing: ${got.gone.join(' ')}`);
  if (!got.painting?.width) faults.push('no painting');
  if (got.name !== 'place-head__painting') faults.push(`for the page change, "place" is ${got.name || 'nothing'}`);
  return faults;
};

/** Words beside the painting: on plain ground, and the monument itself not covered. */
const beside = async (page, info) => {
  const faults = await look.examine(page, info);
  const m = await page.evaluate(() => {
    const words = document.querySelector('.place-head__words').getBoundingClientRect();
    const painting = document.querySelector('.place-head__painting').getBoundingClientRect();
    const button = document.querySelector('.place-head .btn, .place-head__line').getBoundingClientRect();
    return { words: words.width, wordsLeft: words.left, painting: painting.toJSON(), button: button.bottom + scrollY, h: innerHeight, w: innerWidth };
  });
  const free = m.w <= 820 ? m.painting.width : m.w - m.words;
  if (free < m.w * 0.4) faults.push(`only ${Math.round((free / m.w) * 100)}% of the width is left for the painting`);
  if (m.w > 820 && m.painting.height < Math.min(560, m.h * 0.7)) faults.push(`the painting is only ${Math.round(m.painting.height)}px high`);
  if (m.w <= 820 && m.button > m.h * 1.25) faults.push(`the first button is ${Math.round(m.button)}px down`);
  return faults;
};

/** Going in: the walk names the place on screen just before the page changes, so the painting can move closer. */
const goingIn = async (page) => {
  await page.waitForSelector('#walk[data-walk="on"]');
  await page.evaluate(() => document.addEventListener('astro:before-swap', () => {
    window.__named = [...document.querySelectorAll('.scene')].filter((s) => getComputedStyle(s).viewTransitionName === 'place').map((s) => s.closest('[data-place]').id);
  }, { capture: true }));
  await page.focus('[data-place="patterns"] .btn');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await page.waitForTimeout(300);
  await page.click('[data-place="patterns"] .btn');
  await page.waitForURL('**/patterns/');
  const named = await page.evaluate(() => window.__named);
  const faults = named?.join() === 'patterns' ? [] : [`paintings that move closer on leaving: ${named}`];
  // Back, and at once on to the next place: only that one may move closer.
  await page.goBack();
  await page.waitForSelector('#walk[data-walk="on"]');
  await page.evaluate(() => {
    const walk = document.querySelector('#walk'), holds = [...walk.querySelectorAll('[data-place]')].map((s) => +s.dataset.hold);
    const at = (n) => holds.slice(0, n).reduce((a, h) => a + h + 1, 0);
    const step = (walk.offsetHeight - walk.querySelector('.walk__stage').offsetHeight) / (at(holds.length) - 1);
    // Governance can just be read while its painting is still opening over the one before.
    scrollTo({ top: (at(3) - 0.08) * step, behavior: 'instant' });
    return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => { document.querySelector('[data-place="governance"] .btn').click(); r(); })));
  });
  await page.waitForURL('**/governance/');
  const then = await page.evaluate(() => window.__named);
  if (then?.join() !== 'governance') faults.push(`straight after Back, paintings that move closer: ${then}`);
  return faults;
};

/** The printed checklist: 22 numbered lines, no paintings. */
export const printed = async (page) => {
  await page.emulateMedia({ media: 'print' });
  const seen = await page.evaluate(() => ({
    pictures: [...document.querySelectorAll('img, picture, svg, canvas')].filter((e) => e.checkVisibility() && e.getBoundingClientRect().width > 12).map((e) => e.currentSrc?.split('/').pop() ?? e.tagName),
    lines: [...document.querySelectorAll('.gov-step')].filter((e) => e.checkVisibility()).map((e) => e.querySelector('.gov-step__n').textContent.trim()),
    gap: parseFloat(getComputedStyle(document.querySelector('.gov-hub > .gov-path')).marginTop),
    extra: ['.topnav', '.site-footer', '.walk-on', '.scene-figure', '.place-head__real'].filter((s) => document.querySelector(s)?.checkVisibility()),
  }));
  const faults = [];
  if (seen.lines.join() !== Array.from({ length: 22 }, (_, i) => i + 1).join()) faults.push(`prints ${seen.lines.length} steps`);
  if (seen.pictures.length) faults.push(`prints pictures: ${seen.pictures.slice(0, 4).join(', ')}`);
  if (Math.abs(seen.gap - 14 * 96 / 72) > 1) faults.push(`prints ${seen.gap}px between its parts`);
  if (seen.extra.length) faults.push(`prints ${seen.extra.join(', ')}`);
  if (page.context().browser().browserType().name() === 'chromium') {
    const pages = ((await page.pdf()).toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length;
    if (pages > 5) faults.push(`prints on ${pages} pages`);
  }
  return faults;
};

/** The wheel: its middle is on screen, the legend shows the three layer colours, and a chosen anti-pattern says so. */
const wheel = async (page) => {
  await page.locator('.wheel').scrollIntoViewIfNeeded();
  await page.waitForSelector('astro-island:not([ssr]) .wheel');
  await page.waitForTimeout(200);
  const faults = [];
  const start = await page.evaluate(() => {
    const frame = document.querySelector('.wheel__figure-wrap').getBoundingClientRect();
    const svg = document.querySelector('.wheel__svg').getBoundingClientRect();
    const fill = (s) => getComputedStyle(document.querySelector(s));
    return {
      off: Math.abs(svg.left + svg.width / 2 - (frame.left + frame.width / 2)),
      legend: ['capability', 'control', 'evidence'].map((l) => [fill(`.wheel__detail-legend .wheel__legend-swatch--${l}`).backgroundColor, fill(`.wheel__mark--${l} .wheel__mark-shape`).fill].join('|')),
      diamonds: document.querySelectorAll('.wheel__mark--anti path.wheel__mark-shape').length,
    };
  });
  if (start.off > 4) faults.push(`the wheel is ${Math.round(start.off)}px off the middle`);
  if (start.legend.join() !== ['rgb(26, 87, 192)', 'rgb(163, 15, 88)', 'rgb(176, 141, 32)'].map((c) => `${c}|${c}`).join()) faults.push(`legend and marks: ${start.legend}`);
  if (start.diamonds !== 5) faults.push(`${start.diamonds} diamonds`);
  await page.locator('.wheel__mark--anti').first().click();
  const panel = (await page.locator('.wheel__detail').innerText()).replace(/\s+/g, ' ');
  if (!/anti-pattern/.test(panel) || !/Replaced by/.test(panel)) faults.push(`the panel says "${panel}"`);
  if (/→/.test(panel)) faults.push('an arrow on a link');
  if (!(await page.locator('.wheel__mark--selected .wheel__mark-halo--selected').count())) faults.push('nothing marks the chosen one');
  return faults;
};

/** Someone moved the wheel before its script arrived. It stays where they put it. */
const wheelLeftAlone = async (page) => {
  await page.locator('.wheel').scrollIntoViewIfNeeded();
  await page.waitForSelector('astro-island:not([ssr]) .wheel');
  await page.waitForTimeout(200);
  const x = await page.$eval('.wheel__figure-wrap', (e) => e.scrollLeft);
  return Math.abs(x - 30) < 2 ? [] : [`the wheel was at 30px and jumps to ${x}px`];
};
const MOVED = () => document.addEventListener('DOMContentLoaded', () => { document.querySelector('.wheel__figure-wrap').scrollLeft = 30; });

/** A very long name in the head, the order of the links at the end, and the printed facts of the book. */
const small = async (page, info) => {
  const faults = [];
  const order = await page.evaluate(() => [...document.querySelectorAll('.walk-on a')].map((a) => a.getBoundingClientRect().top));
  if (order.some((y, i) => i && y < order[i - 1] - 1)) faults.push('at the end, the keyboard goes down and then up again');
  await page.evaluate(() => { document.querySelector('.place-head__note').textContent = 'The newest: what_survives_without_the_sdk_when_nobody_is_looking_at_it'; });
  faults.push(...await look.examine(page, info));
  await page.emulateMedia({ media: 'print' });
  if (!await page.$eval('.place-head__note', (e) => e.checkVisibility())) faults.push('the note in the head is not printed');
  return faults;
};

/** Small team and enterprise: the switch changes every line that has two versions. */
const track = async (page) => {
  const lines = () => page.evaluate(() => [...document.querySelectorAll('.gov-step')].map((e) => [...e.querySelectorAll('.gov-step__done')].filter((d) => d.checkVisibility()).map((d) => d.textContent.trim())));
  const big = await lines();
  await page.locator('label[for="track-small"]').click();
  const small = await lines();
  await page.waitForLoadState('networkidle');
  await page.reload({ waitUntil: 'load' });
  const again = await lines();
  const changed = small.filter((l, i) => l[0] !== big[i][0]).length;
  const faults = [];
  if ([...big, ...small].some((l) => l.length !== 1)) faults.push('a step shows two lines, or none');
  if (changed !== 12) faults.push(`${changed} lines change, not 12`);
  if (again.join() !== small.join()) faults.push('the choice is forgotten after a reload');
  return faults;
};

/** Every lesson hangs in an old window: its picture fills the opening on every side and does not show behind the stone. Only a lesson that is out can be opened. */
const windows = async (page) => {
  await page.evaluate(settlePictures);
  return page.evaluate(() => {
    const rows = [...document.querySelectorAll('.lessons > li')], faults = [];
    const wall = (i) => rows[i].querySelector('.window__stone').getBoundingClientRect();
    if (innerWidth >= 760 && (wall(0).width < wall(1).width * 1.2 || Math.abs(rows[1].getBoundingClientRect().top - rows[2].getBoundingClientRect().top) > 1)) faults.push('lesson 1 is not the large one, with 2 and 3 side by side below');
    if (rows.length < 3) faults.push(`${rows.length} lessons in windows`);
    rows.forEach((li, i) => {
      const say = (fault) => faults.push(`lesson ${i + 1}: ${fault}`);
      const picture = li.querySelector('.window__film')?.getBoundingClientRect(), stone = li.querySelector('.window__stone');
      if (!picture || !stone?.naturalWidth) return say('no window');
      if (stone.currentSrc === rows[i - 1]?.querySelector('.window__stone')?.currentSrc) say('the same window as the lesson before');
      if (!li.innerText.trim().startsWith(`Lesson ${i + 1}: `)) say('it does not say which lesson it is');
      const coming = /Out \d/.test(li.innerText), href = li.querySelector('a')?.getAttribute('href');
      if (coming ? href : href !== `/course/lesson-${i + 1}/`) say(coming ? `not out yet, but leads to ${href}` : `leads to ${href}`);
      const at = stone.getBoundingClientRect(), c = Object.assign(document.createElement('canvas'), { width: 1000, height: Math.round(1000 * stone.naturalHeight / stone.naturalWidth) }), pen = c.getContext('2d');
      pen.drawImage(stone, 0, 0, c.width, c.height);
      const clear = (x, y) => pen.getImageData(x, y, 1, 1).data[3] < 250;
      // From the middle of the opening to the first solid stone, each way.
      const [mx, my] = [c.width >> 1, c.height >> 1], reach = (dx, dy) => { let n = 0; while (clear(mx + dx * n, my + dy * n) && n < c.width) n++; return n; };
      const k = at.width / c.width;
      const gaps = {
        left: picture.left - (at.left + (mx - reach(-1, 0)) * k), right: (at.left + (mx + reach(1, 0)) * k) - picture.right,
        top: picture.top - (at.top + (my - reach(0, -1)) * k), bottom: (at.top + (my + reach(0, 1)) * k) - picture.bottom,
      };
      for (const [side, gap] of Object.entries(gaps)) if (gap > 0.5) say(`${gap.toFixed(1)}px of nothing ${side} of the film`); else if (gap < -at.width * 0.015) say(`the film shows ${(-gap).toFixed(1)}px behind the stone, ${side}`);
    });
    return faults;
  });
};

export const places = {
  jobs: ({ visit, sizes, allSizes, pages }) => {
    const wanted = PLACES.filter((p) => !pages || pages.includes(p.path));
    return [
      ...wanted.flatMap((p) => ['1440x900', '390x844'].map((s) => () => visit(p.path, s, {}, parts(p)))),
      ...wanted.flatMap((p) => (sizes ?? allSizes).map((s) => () => visit(p.path, s, { reducedMotion: 'reduce' }, beside))),
      ...['1440x900', '390x844'].map((s) => () => visit('/patterns/', s, {}, wheel)),
      () => visit('/patterns/', '390x844', { init: MOVED }, wheelLeftAlone),
      ...(wanted.some((p) => p.path === '/course/') ? sizes ?? allSizes : []).map((s) => () => visit('/course/', s, { reducedMotion: 'reduce' }, windows)),
      () => visit('/labs/', '320x640', { reducedMotion: 'reduce' }, small),
      () => visit('/governance/', '390x844', {}, track),
      () => visit('/', '1440x900', {}, goingIn),
      () => visit('/governance/', '1000x700', {}, printed),
    ];
  },
};
