/** The article page: its painting, the text, the list on the left, the vine on the right, and the end. */
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from 'yaml';
import { look } from './look.mjs';

const STEP = '/governance/15-make-human-oversight-real/';
const NOTE = '/field-notes/009-agentic-system-design-seven-layers/';

/** The list on the left: what it holds, and what stands in for it where there is no room. */
const STEPS = { items: 'ol > li', count: 22, here: '.is-current', narrow: '.gov-bar' };
const CHAPTERS = { items: '.chapter-map__chips a', count: 19, here: '[aria-current]', narrow: '.chapter-map--below' };

/** What every page must have. `next` is where the page leads on to, `book` is the link in the book block. */
export const PAGES = [
  { path: STEP, scene: 'door', where: ['Governance', '/governance/'], rail: STEPS, slab: true, next: '/governance/16-bound-reliability-safety-privacy/', book: '/book/05-human-in-the-loop/', sources: true, back: '/governance/14-explain-disclose-allow-appeal/' },
  { path: '/governance/17-govern-models-vendors-prompts-retrieval/', where: ['Governance', '/governance/'], rail: STEPS, slab: true, next: '/governance/18-agents-identity-and-bounded-authority/', book: '/book/01-what-agentic-means/', sources: true, back: '/governance/16-bound-reliability-safety-privacy/' },
  { path: '/governance/22-walk-one-system-through-it-all/', where: ['Governance', '/governance/'], rail: STEPS, slab: true, next: '/governance/#the-path', book: '/book/01-what-agentic-means/', sources: true, back: '/governance/21-reuse-controls-and-evidence/' },
  { path: NOTE, scene: 'lisbon', where: ['Field notes', '/field-notes/'], next: '/field-notes/008-build-an-ai-agent-with-jamjet/', book: '/book/05-human-in-the-loop/', sources: true, back: null },
  { path: '/field-notes/010-how-hackers-break-ai-agents/', where: ['Field notes', '/field-notes/'], next: NOTE, book: '/book/11-security/', sources: true, back: null },
  { path: '/field-notes/001-multi-agent-papers-nobody-cites/', where: ['Field notes', '/field-notes/'], next: '/field-notes/', book: '/book/04-multi-agent-without-theater/', sources: true, back: null },
];

const at = (section, href) => ({ where: [section, href], book: '/book/01-what-agentic-means/' });
const LAB = at('Labs', '/labs/'), PATTERN = at('Patterns', '/patterns/'), CHAPTER = { ...at('Book', '/book/'), rail: CHAPTERS };

/** The longest page of each other kind, and the ones that differ in some way. */
export const ARTICLES = [
  { path: '/book/01-what-agentic-means/', ...CHAPTER, next: '/book/02-tools-context-agent-loop/', book: '/book/', buy: ['chapter-end'], back: '/book/00f-the-production-boundary/' },
  { path: '/book/05-human-in-the-loop/', ...CHAPTER, next: '/book/06-evaluating-and-hardening/', facts: 2, buy: ['chapter-preview'], back: '/book/04-multi-agent-without-theater/', words: 100 },
  { path: '/book/13-agent-protocols-in-production/', ...CHAPTER, next: '/book/', facts: 2, buy: ['chapter-preview'], back: '/book/12-memory-management/', words: 100 },
  { path: '/patterns/workflow-in-an-agent-costume/', ...PATTERN, scene: 'costume', sources: true },
  { path: '/patterns/verdict-composition/', ...PATTERN, sources: true },
  { path: '/architecture/003-measuring-detectors/', ...at('Architecture', '/architecture/'), next: '/architecture/004-the-decision-layer/', anchors: true, spot: true, back: '/architecture/002-detector-architecture/' },
  { path: '/architecture/008-production-execution/', ...at('Architecture', '/architecture/'), next: '/architecture/', anchors: true, sources: true, back: '/architecture/007-telemetry-audit-and-review/' },
  { path: '/labs/three-tests-for-your-own-agent/', ...LAB, next: '/labs/what-a-corpus-has-to-be/', anchors: true, slab: true, spot: true },
  { path: '/labs/outcome-versus-trajectory/', ...LAB, anchors: true, slab: true, scene: 'gate', words: 300 },
  { path: '/signal/003-multi-agent-decision-variable/', ...at('Signal', '/signal/'), next: '/signal/002-when-long-context-replaces-rag/', sources: true },
  { path: '/recipes/001-strands-on-agentcore-runtime/', ...at('Recipes', '/recipes/'), next: '/recipes/', book: '/book/09-deployment/', spot: true },
  { path: '/evidence/failure-cases/', ...at('Evidence', '/evidence/') },
  { path: '/projects/memory-agent/', ...at('Projects', '/projects/'), next: '/projects/research-agent/', facts: 1, words: 150 },
  { path: '/projects/framework-comparison/', ...at('Projects', '/projects/'), facts: 1, words: 150 },
  { path: '/course/lesson-1/', ...at('Course', '/course/'), next: /^\/course\/(lesson-2\/)?$/, book: '/book/01-what-agentic-means/', facts: 4, buy: ['course-lesson'] },
  { path: '/course/lesson-3/', ...at('Course', '/course/'), next: /^\/course\/(lesson-4\/)?$/, book: '/book/01-what-agentic-means/', facts: 4, buy: ['course-lesson'], words: 200 },
  { path: '/manifesto/', where: null, next: null, book: '/book/01-what-agentic-means/', facts: 2, scene: 'pebble', words: 300 },
];

const VINE_FROM = 1380, RAIL_FROM = 1061;
const plain = { reducedMotion: 'reduce' };

const parts = (want) => async (page, info) => {
  const faults = await look.examine(page, info);
  const got = await page.evaluate((rail) => {
    const el = (s) => document.querySelector(s);
    const box = (e) => { const r = e?.getBoundingClientRect(); return r && r.width ? { left: r.left, right: r.right, top: r.top + scrollY, bottom: r.bottom + scrollY, width: r.width, height: r.height } : undefined; };
    const shown = (s) => [...document.querySelectorAll(s)].filter((e) => e.offsetWidth);
    const words = (s) => el(s)?.textContent.trim().replace(/\s+/g, ' ');
    const text = shown('.reading__main p, .reading__main li, .reading__main h2, .reading__main h3').filter((e) => !e.closest('figure, .gov-figure, table, svg, .section-anchors'));
    return {
      h1: document.querySelectorAll('main h1').length,
      where: [words('.reading-head__where a'), el('.reading-head__where a')?.getAttribute('href')],
      facts: [...document.querySelectorAll('.reading-head__facts li')].map((l) => l.textContent.trim()),
      chrome: ['.reading-head', '.next-piece', '.book-end'].map((s) => el(s)?.innerText ?? '').join('\n'),
      head: box(el('.reading-head')), headWords: box(el('.reading-head__words')), painting: box(el('.reading-head .painting img')),
      name: el('.reading-head__painting') && getComputedStyle(el('.reading-head__painting')).viewTransitionName,
      main: box(el('.reading__main')), textWide: Math.max(0, ...text.map((e) => e.getBoundingClientRect().width)),
      textFrom: Math.min(...text.map((e) => e.getBoundingClientRect().left)), textTo: Math.max(...text.map((e) => e.getBoundingClientRect().right)),
      words: ((el('.reading__main article') ?? el('.reading__main'))?.innerText ?? '').split(/\s+/).length, back: el('.next-piece__back a')?.getAttribute('href'),
      wide: shown('.reading__main figure, .reading__main .gov-figure, .reading__main table, .reading__main pre, .reading__main :is(.gov-table-wrap, .scroll-table)').filter((e) => !e.parentElement.closest('.gov-table-wrap, .scroll-table')).map((e) => ({ ...box(e), what: e.className || e.tagName })),
      vine: box(el('.vine img')), rail: box(el('.reading__rail')), railItems: rail && shown(`.reading__rail :is(${rail.items})`).length, railHere: rail && box(el(`.reading__rail ${rail.here}`)),
      narrow: rail && box(el(rail.narrow)), readingBar: box(el('.progress-reader')),
      scene: el('.scene')?.dataset.scene, spot: !!el('.spot'), buy: [...document.querySelectorAll('[data-buy]')].map((a) => a.dataset.buy),
      deadAnchors: [...document.querySelectorAll('.section-anchors a')].filter((a) => !document.getElementById(a.hash.slice(1))).map((a) => a.hash), anchors: box(el('.section-anchors')),
      slab: el('.slab') && { box: box(el('.slab')), stone: getComputedStyle(el('.slab')).backgroundImage, inks: [...new Set([el('.slab'), ...el('.slab').querySelectorAll('*')].map((e) => getComputedStyle(e).color))] },
      old: shown('.article-header, .gov-progress, .gov-next, .gov-deeper a[href*="amazon"]').map((e) => e.className),
      next: el('.next-piece .btn')?.getAttribute('href'), book: el('.book-end .btn')?.getAttribute('href'),
      order: ['.sources', '.next-piece', '.book-end', '.site-footer'].map((s) => box(el(s))?.top),
      tight: shown('.reading__main h2').flatMap((h) => {
        const before = [...document.querySelectorAll('.reading__main :is(p, li, figure, table, pre, dl)')].filter((e) => e.offsetWidth && !e.contains(h) && e.compareDocumentPosition(h) & 4).at(-1);
        const gap = before && h.getBoundingClientRect().top - before.getBoundingClientRect().bottom;
        return gap < 36 ? [`${h.textContent.trim()} (${Math.round(gap)}px)`] : [];
      }),
      moving: document.getAnimations().length, screen: [innerWidth, innerHeight],
    };
  }, want.rail);
  const [w] = got.screen;
  const bad = (when, say) => when && faults.push(say);
  bad(got.h1 !== 1, `${got.h1} main headings`);
  bad((got.where[0] ? got.where.join() : null) !== (want.where?.join() ?? null), `above the title: ${got.where}`);
  bad(got.facts.length < (want.facts ?? 3) || got.facts[0] !== 'Sunil Prakash', `facts: ${got.facts.join(' | ')}`);
  bad(/ · |→/.test(got.chrome) || got.facts.some((f) => f.length > 6 && f === f.toUpperCase()), `old style label in: ${got.chrome.match(/.*( · |→).*/)?.[0] ?? got.facts}`);
  bad(got.name !== 'place', `the painting is called "${got.name}" for the page change`);
  bad(!got.painting, 'no painting');
  if (got.painting && got.headWords && got.main) {
    if (w > 820) bad(got.headWords.bottom > got.head.bottom, 'the title runs out of the painting');
    else bad(got.headWords.top < got.painting.bottom - 1, 'the title is on the painting');
    bad(got.textWide > 701, `text is ${Math.round(got.textWide)}px wide`);
    got.wide.filter((f) => f.width > 881 || f.right > got.main.right + 1 || f.left < got.main.left - 1).forEach((f) => faults.push(`${f.what} is ${Math.round(f.width)}px wide or leaves the text column`));
  } else faults.push('no reading page');
  if (w >= VINE_FROM) {
    bad(!got.vine, 'no vine');
    const near = Math.max(got.textTo, ...got.wide.map((f) => f.right));
    if (got.vine) bad(got.vine.left < near + 16, `the vine is ${Math.round(got.vine.left - near)}px from the page's widest piece`);
    if (got.vine) bad(got.vine.right > w, 'the vine is cut by the window');
  } else bad(got.vine, 'the vine shows where it does not fit');
  if (want.rail) {
    if (w >= RAIL_FROM) {
      bad(got.railItems !== want.rail.count, `${got.railItems} entries in the list on the left`);
      bad(got.narrow, 'the list shows twice');
      bad(got.rail && got.rail.right > Math.min(got.textFrom, ...got.wide.map((f) => f.left)), 'the list on the left covers the text');
      bad(!got.rail || !got.railHere || got.railHere.top < got.rail.top || got.railHere.bottom > got.rail.bottom, 'the current entry is out of view in the list');
    } else bad(!got.narrow || got.rail, 'no list where there is no room beside the text');
  } else bad(got.rail, 'an empty column on the left');
  if (want.slab) {
    bad(!got.slab?.stone.includes('slab.webp'), 'no stone behind "Done when"');
    bad(got.slab?.inks.join() !== 'rgb(23, 48, 31)', `on the stone: ${got.slab?.inks}`);
  }
  bad(got.tight.length, `a heading sits on what comes before it: ${got.tight.join(', ')}`);
  bad(got.old.length, `still here: ${got.old.join(' ')}`);
  if (want.next instanceof RegExp) bad(!want.next.test(got.next), `walks on to ${got.next}`); // the next lesson may not be out yet
  else if (want.next !== undefined) bad((got.next ?? null) !== want.next, `walks on to ${got.next}`);
  else bad(!got.next || got.next === want.where[1] || got.next === want.path, `walks on to ${got.next}`);
  bad(want.back !== undefined && (got.back ?? null) !== want.back, `leads back to ${got.back}`);
  bad(got.words < (want.words ?? 400), `${got.words} words of text`);
  bad(!!want.sources !== (got.order[0] !== undefined), want.sources ? 'the sources are gone' : 'sources, where none are expected');
  bad(got.scene !== want.scene, `opens with the scene "${got.scene}"`);
  bad(got.spot && got.scene, 'a scene and an engraving');
  bad(want.spot && !got.spot, 'the engraving is gone');
  bad(!!want.buy && got.buy.join() !== want.buy.join(), `ways to buy the book: ${got.buy}`);
  bad(!!want.anchors !== !!got.anchors || got.deadAnchors.length, `section links: ${got.anchors ? `dead ${got.deadAnchors}` : 'none'}`);
  bad(want.rail === CHAPTERS && !!got.readingBar !== (w < VINE_FROM), 'the thin reading bar and the vine should take turns');
  bad(got.book !== want.book, `the book block leads to ${got.book}`);
  bad(got.order.slice(want.next === null ? 2 : want.sources ? 0 : 1).some((t, i, a) => t === undefined || (i && t <= a[i - 1])), `end of the page, from top to bottom: ${got.order.map((t) => t && Math.round(t)).join(' ')}`);
  return faults;
};

/** The longest title and summary allowed on the sky, in the page's own painting. */
const longest = ({ title, dek, small }) => async (page, info) => {
  await page.evaluate(({ title, dek, small }) => {
    const words = 'What a team learns when an agent keeps its promises and the numbers behind them are checked by someone else every single week of the year, twice '.repeat(4);
    const cut = (n) => words.slice(0, n - 1) + 'e';
    document.querySelector('main h1').textContent = cut(title);
    const head = document.querySelector('.reading-head');
    head.classList.toggle('reading-head--small', small);
    let p = head.querySelector('.reading-head__dek');
    if (dek && !p) { p = document.createElement('p'); p.className = 'reading-head__dek'; head.querySelector('h1').after(p); }
    if (p) dek ? (p.textContent = cut(dek)) : p.remove();
  }, { title, dek, small });
  const faults = (await look.examine(page, info)).map((f) => `title of ${title}, summary of ${dek}: ${f}`);
  const m = await page.evaluate(() => { const b = (s) => document.querySelector(s).getBoundingClientRect(); return { h: b('.reading-head').height, screen: innerHeight, words: b('.reading-head__words').bottom, head: b('.reading-head').bottom, w: innerWidth }; });
  if (m.w > 820 && m.words > m.head) faults.push(`title of ${title}: runs out of the painting`);
  return faults;
};

const vineAt = (page) => page.evaluate(() => {
  const img = document.querySelector('.vine img');
  return { g: Number(document.querySelector('.vine').style.getPropertyValue('--g') || NaN), mask: getComputedStyle(img).maskImage, listening: window.__scrolls };
});
const countScrolls = () => {
  window.__scrolls = 0;
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    if (type === 'scroll' && this === window) { window.__scrolls += 1; opts?.signal?.addEventListener('abort', () => { window.__scrolls -= 1; }); }
    return add.call(this, type, fn, opts);
  };
};

/** The vine starts small, grows as you read, flowers at the end, and lets go of the page when you leave. */
const vineGrows = async (page) => {
  const faults = [];
  const to = async (where) => { await page.evaluate((where) => { const m = document.querySelector('.reading__main').getBoundingClientRect(); scrollTo(0, where * (m.bottom + scrollY - innerHeight * 0.9)); }, where); await page.waitForTimeout(80); return (await vineAt(page)).g; };
  const seen = [await to(0), await to(0.3), await to(0.6), await to(1)];
  if (!(seen[0] < 0.2 && seen[1] > seen[0] && seen[2] > seen[1] && seen[3] > 0.99)) faults.push(`the vine grew ${seen.join(', ')}`);
  const before = (await vineAt(page)).listening;
  await page.evaluate(() => { window.__samePage = true; });
  for (let n = 0; n < 2; n++) {
    const going = await page.locator('.next-piece .btn').getAttribute('href');
    await page.locator('.next-piece .btn').click();
    await page.waitForFunction((to) => location.pathname === to && scrollY < 50, going);
    await page.waitForTimeout(900);
    if (!await page.evaluate(() => window.__samePage)) faults.push(`${going} loads as a new document`);
    const grew = [await to(0), await to(1)];
    if (!(grew[0] < 0.2 && grew[1] > 0.99)) faults.push(`on ${going} the vine grew ${grew.join(', ')}`);
    await to(0);
  }
  const after = await vineAt(page);
  if (after.listening !== before) faults.push(`${before} scroll listeners became ${after.listening}`);
  if (!(after.g < 0.2)) faults.push(`on the next page the vine starts at ${after.g}`);
  return faults;
};

const vineCalm = async (page) => {
  const { mask, g } = await vineAt(page);
  const faults = mask === 'none' ? [] : [`with reduced motion the vine is not complete (${g}, ${mask.slice(0, 60)})`];
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForFunction(() => document.querySelector('.vine').style.getPropertyValue('--g'), null, { timeout: 3000 }).catch(() => {}); // a busy computer takes a moment
  const after = await vineAt(page);
  if (!(after.g < 0.2)) faults.push(`when reduced motion is switched off the vine stays at ${after.g}`);
  return faults;
};

/** The list on the left follows the section you are in. On a phone it folds out and folds back. */
const list = async (page, { width }) => {
  const faults = [];
  await page.evaluate(() => { const h = document.querySelector('#deep-dive'); scrollTo(0, h.getBoundingClientRect().top + scrollY - Math.min(120, innerHeight * 0.3)); });
  await page.waitForTimeout(150);
  const nav = width >= RAIL_FROM ? '.reading__rail' : '.gov-bar';
  const here = await page.evaluate((nav) => [...document.querySelectorAll(`${nav} [aria-current="location"]`)].map((a) => a.getAttribute('href')), nav);
  if (here.join() !== '#deep-dive') faults.push(`reading the deep dive, the list marks ${here.join() || 'nothing'}`);
  if (width < RAIL_FROM) {
    await page.locator('.gov-bar summary').click();
    await page.waitForTimeout(100);
    const open = await page.evaluate(() => ({ here: (() => { const l = document.querySelector('.gov-bar .is-current > a').getBoundingClientRect(), n = document.querySelector('.gov-bar .gov-nav').getBoundingClientRect(); return l.top >= n.top && l.bottom <= Math.min(n.bottom, innerHeight); })(), below: document.querySelector('.gov-bar').getBoundingClientRect().bottom - innerHeight, steps: [...document.querySelectorAll('.gov-bar ol > li')].filter((l) => l.offsetWidth).length, top: document.querySelector('.gov-bar').getBoundingClientRect().top, bar: getComputedStyle(document.documentElement).getPropertyValue('--stuck') }));
    if (!open.here) faults.push('the foldout opens away from the step you are on');
    if (open.below > 0) faults.push(`the foldout runs ${Math.round(open.below)}px out of the window`);
    if (open.steps !== 22) faults.push(`the foldout shows ${open.steps} steps`);
    if (Math.abs(open.top - parseFloat(open.bar)) > 1) faults.push(`the foldout sits ${open.top}px from the top`);
    await page.locator('.gov-bar summary').click();
  }
  // Each section link lands in view, clear of what stays on screen.
  const links = await page.locator(`${nav} .gov-nav__sections a`).count();
  if (!links) faults.push('no section links');
  for (let n = 0; n < links; n++) {
    if (width < RAIL_FROM) await page.locator('.gov-bar summary').click();
    await page.locator(`${nav} .gov-nav__sections a`).nth(n).click();
    await page.waitForTimeout(250);
    const at = await page.evaluate(() => {
      const h = document.getElementById(location.hash.slice(1)).getBoundingClientRect();
      const bars = [...document.querySelectorAll('.topnav, .gov-bar')].filter((b) => b.offsetWidth && getComputedStyle(b).position === 'sticky').map((b) => b.getBoundingClientRect()).filter((b) => b.top >= -1 && b.bottom > 0);
      return { where: location.hash, open: document.querySelector('.gov-bar').open, under: Math.max(0, ...bars.map((b) => b.bottom)) - h.top, low: h.top - innerHeight * 0.8 };
    });
    if (at.open) faults.push('the foldout stays open after a choice');
    if (at.under > 0) faults.push(`${at.where} lands ${Math.round(at.under)}px under the bar`);
    if (at.low > 0) faults.push(`${at.where} does not come into view`);
  }
  return faults;
};

/** In a low window the list of chapters opens at the one you are on. */
const chapterInView = async (page) => page.evaluate(() => {
  const r = document.querySelector('.reading__rail').getBoundingClientRect(), a = document.querySelector('.reading__rail [aria-current]').getBoundingClientRect();
  return a.top >= r.top && a.bottom <= r.bottom ? [] : [`the current chapter is ${Math.round(a.bottom - r.bottom)}px below the list`];
});

/** On paper: the words, without the paintings, the lists and the vine. */
const paper = async (page) => {
  await page.emulateMedia({ media: 'print' });
  return page.evaluate(() => {
    const seen = ['.topnav', '.site-footer', '.reading-head__painting', '.reading__rail', '.gov-bar', '.vine', '.next-piece', '.book-end', '.chapter-map', '.section-anchors'].filter((s) => [...document.querySelectorAll(s)].some((e) => e.offsetWidth));
    const words = document.querySelector('.reading__main article')?.innerText.split(/\s+/).length ?? 0;
    return [...(seen.length ? [`on paper: ${seen.join(' ')}`] : []), ...(words < 60 || !document.querySelector('main h1').offsetWidth ? [`on paper: ${words} words`] : [])];
  });
};

export const reading = {
  jobs: ({ visit, pages, sizes, allSizes }) => {
    const some = PAGES.filter((p) => !pages || pages.includes(p.path));
    const at = sizes ?? [...allSizes, '1380x1300', '1600x1000'];
    const has = (p) => some.some((s) => s.path === p);
    const jobs = some.flatMap((p) => at.map((size) => () => visit(p.path, size, plain, parts(p))));
    for (const path of [STEP, NOTE].filter(has)) {
      for (const size of at) {
        jobs.push(() => visit(path, size, plain, longest({ title: 60, dek: 180, small: false })));
        jobs.push(() => visit(path, size, plain, longest({ title: 129, dek: 0, small: true })));
      }
    }
    if (has(STEP)) {
      jobs.push(() => visit(STEP, '1440x900', { init: countScrolls }, vineGrows));
      jobs.push(() => visit(STEP, '1440x900', plain, vineCalm));
      for (const size of ['1440x900', '1040x800', '390x844', '320x256']) jobs.push(() => visit(STEP, size, plain, list), () => visit('/governance/21-reuse-controls-and-evidence/', size, plain, list));
      jobs.push(() => visit(STEP, '1024x768', plain, paper));
    }
    return jobs;
  },
};

/** Exactly six pages open with a scene, and those have no engraving. Reads the page source of the whole site. */
const scenes = async (page) => {
  const faults = [];
  const got = await page.evaluate(async () => {
    const urls = [...(await (await fetch('/sitemap-0.xml')).text()).matchAll(/<loc>https?:\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => m[1]);
    const found = [];
    for (const u of urls) {
      const html = await (await fetch(u)).text();
      const scene = html.match(/data-scene="(\w+)"/)?.[1];
      if (scene) found.push([u, scene, /class="spot[ "]/.test(html)]);
    }
    return { n: urls.length, found };
  });
  if (got.n < 100) faults.push(`only ${got.n} pages read`);
  if (got.found.length !== 6) faults.push(`${got.found.length} pages open with a scene: ${got.found.map((f) => f[0]).join(' ')}`);
  got.found.filter((f) => f[2]).forEach((f) => faults.push(`${f[0]} has a scene and an engraving`));
  return faults;
};

/** Every page that another one cites in its frontmatter says so at its foot, with a link back. */
const FOLDERS = { chapters: '/book', fieldNotes: '/field-notes', recipes: '/recipes', labs: '/labs', evidence: '/evidence', projects: '/projects', signal: '/signal' };
const citedBy = async (page) => {
  const entries = Object.entries(FOLDERS).flatMap(([folder, base]) => readdirSync(`src/content/${folder}`).filter((f) => /\.mdx?$/.test(f)).map((f) => {
    const data = parse(readFileSync(`src/content/${folder}/${f}`, 'utf8').split(/^---$/m)[1]);
    const file = f.replace(/\.mdx?$/, '');
    return { name: data.id ?? data.slug ?? file, path: `${base}/${file}/`, cites: [...data.references ?? [], ...data.cites ?? []] };
  }));
  const wanted = entries.map((e) => ({ path: e.path, by: entries.filter((o) => o.cites.includes(e.name)).map((o) => o.path) })).filter((w) => w.by.length);
  if (wanted.length < 10) return [`only ${wanted.length} pages are cited by another`];
  return page.evaluate(async (wanted) => (await Promise.all(wanted.map(async ({ path, by }) => {
    const doc = new DOMParser().parseFromString(await (await fetch(path)).text(), 'text/html');
    const there = [...doc.querySelectorAll('.linked a')].map((a) => a.getAttribute('href'));
    return by.filter((b) => !there.includes(b)).map((b) => `${path} does not say that ${b} cites it`);
  }))).flat(), wanted);
};

/** Walking on from each piece follows the list the reader came from, and never leads to a lesson that is not out. */
const order = async (page) => page.evaluate(async () => {
  const faults = [];
  const read = async (path) => new DOMParser().parseFromString(await (await fetch(path)).text(), 'text/html');
  const next = (doc) => doc.querySelector('.next-piece .btn')?.getAttribute('href');
  for (const [index, links] of [['/field-notes/', '.entry-list a'], ['/labs/', '.entry-list a'], ['/signal/', '.entry-list a'], ['/recipes/', '.entry-list a'], ['/evidence/', '.ledger__name a[href^="/evidence/"]'], ['/projects/', '.ledger__name a']]) {
    const list = [...new Set([...(await read(index)).querySelectorAll(links)].map((a) => a.getAttribute('href')))];
    if (!list.length) faults.push(`${index} lists nothing`);
    for (const [i, path] of list.entries()) {
      const to = next(await read(path));
      if (to !== (list[i + 1] ?? index)) faults.push(`${path} walks on to ${to}, the list on ${index} goes on to ${list[i + 1] ?? 'its end'}`);
    }
  }
  const lessons = (await read('/course/')).querySelectorAll('.flight').length;
  if (lessons < 3) faults.push(`${lessons} lessons on /course/`);
  for (let n = 1; n <= lessons; n++) {
    for (const a of (await read(`/course/lesson-${n}/`)).querySelectorAll('.next-piece a[href^="/course/lesson"]')) {
      if (/This lesson is out/.test((await read(a.getAttribute('href'))).body.textContent)) faults.push(`lesson ${n} links to ${a.getAttribute('href')}, which is not out`);
    }
  }
  return faults;
});

export const articles = {
  jobs: ({ visit, pages, sizes }) => {
    const at = sizes ?? ['1920x1080', '1440x900', '1190x800', '820x1180', '390x844', '360x740'];
    const some = ARTICLES.filter((p) => !pages || pages.includes(p.path));
    const jobs = some.flatMap((p) => at.map((size) => () => visit(p.path, size, plain, parts(p))));
    for (const p of some.filter((p) => p.anchors || p.rail)) jobs.push(() => visit(p.path, '1024x768', plain, paper));
    if (some.some((p) => p.rail)) jobs.push(() => visit('/book/13-agent-protocols-in-production/', '1190x400', plain, chapterInView));
    if (!pages) jobs.push(() => visit('/', '1024x768', plain, scenes), () => visit('/', '1024x768', plain, order), () => visit('/', '1024x768', plain, citedBy));
    return jobs;
  },
};
