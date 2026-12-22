/** The seven section pages: the painting beside the words, the scene, then everything the page held before. */
import { look, settlePictures } from './look.mjs';

const PLACES = [
  { path: '/book/', h1: 'Agentic AI for Serious Engineers', line: 'Start in the library', scene: 'candle', back: '/', next: '/patterns/', buy: ['book-hero', 'book-cover', 'book-row', 'book-end'], keeps: ['.book-contents', '.book-why', '.book-author'] },
  { path: '/patterns/', h1: 'Patterns', line: 'Work out the wheel once', scene: 'costume', back: '/book/', next: '/governance/', keeps: ['.pat-statuses', '.pat-catalogue', '.pat-referenced', 'astro-island svg'] },
  { path: '/governance/', h1: 'AI Governance, from Scratch', line: 'Put the rules where everyone can read them', scene: 'door', back: '/patterns/', next: '/architecture/', keeps: ['.gov-howto', '.gov-agents', '.gov-path', '.gov-sheet', '.gov-tiers', '.gov-fits', '.gov-track-row', '[data-print]'] },
  { path: '/architecture/', h1: 'Architecture', line: 'Decide where the weight goes', scene: 'arch', back: '/governance/', next: '/field-notes/', keeps: ['.arch-figure', '.arch-ledger', '.arch-related'] },
  { path: '/field-notes/', h1: 'Field Notes', line: 'Keep the one that cracked', scene: 'lisbon', back: '/architecture/', next: '/labs/', keeps: ['.entry-list'] },
  { path: '/labs/', h1: 'Labs', line: 'Never trust an echo', scene: 'gate', back: '/field-notes/', next: '/course/', keeps: ['.entry-list'] },
  { path: '/course/', h1: 'Agentic AI from Scratch', line: 'Answer the hard questions first', scene: 'pebble', back: '/labs/', next: '/#avenue', buy: ['course-index'], keeps: ['.stairs', '.queue', '.lesson-jump', '.book-map', 'main a[href="/videos/"]'] },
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
  // Choose one with the keyboard and walk on to the panel: it still leads to the one that was chosen.
  const marks = page.locator('.wheel__mark'), chosen = marks.nth(await marks.count() - 2);
  const tab = page.context().browser().browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab'; // Safari's way to reach a link
  await chosen.focus();
  await page.keyboard.press('Space');
  const wanted = await page.locator('.wheel__detail-link').getAttribute('href');
  for (let n = 0; n < 3 && !(await page.evaluate(() => document.activeElement.matches('.wheel__detail-link'))); n++) await page.keyboard.press(tab);
  const link = await page.evaluate(() => document.activeElement.getAttribute('href'));
  if (link !== wanted) faults.push(`the keyboard chose ${wanted}, and the panel leads to ${link}`);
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

/** The film fills the opening of its stone on every side, and does not show behind it. Used in the page. */
const FILL = `window.fill = (film, stone, under = 0.015) => {
  const at = stone.getBoundingClientRect(), f = film.getBoundingClientRect(), k = at.width / 1000;
  const c = Object.assign(document.createElement('canvas'), { width: 1000, height: Math.round(1000 * stone.naturalHeight / stone.naturalWidth) }), pen = c.getContext('2d');
  pen.drawImage(stone, 0, 0, c.width, c.height);
  const clear = (x, y) => pen.getImageData(x, y, 1, 1).data[3] < 250;
  // From the middle of the film to the first solid stone, each way.
  const mx = Math.round((f.left + f.width / 2 - at.left) / k), my = Math.round((f.top + f.height / 2 - at.top) / k);
  const reach = (dx, dy) => { let n = 0; while (clear(mx + dx * n, my + dy * n) && n < c.width) n++; return n; };
  const gaps = { left: f.left - (at.left + (mx - reach(-1, 0)) * k), right: at.left + (mx + reach(1, 0)) * k - f.right, top: f.top - (at.top + (my - reach(0, -1)) * k), bottom: at.top + (my + reach(0, 1)) * k - f.bottom };
  return Object.entries(gaps).flatMap(([side, gap]) => gap > 0.5 ? [gap.toFixed(1) + 'px of nothing ' + side + ' of the film'] : gap < -at.width * under ? ['the film shows ' + (-gap).toFixed(1) + 'px behind the stone, ' + side] : []);
}`;

/** The course is one wall: a flight of stairs, a window and a learner for each lesson, then the queue for the lessons to come. */
const staircase = async (page) => {
  await page.evaluate(settlePictures);
  await page.evaluate(FILL);
  return page.evaluate(() => {
    const flights = [...document.querySelectorAll('.stairs > .flight')], faults = [];
    const listed = document.querySelectorAll('.book-map li').length;
    if (flights.length < 3 || flights.length !== listed) return [`${flights.length} lessons on the stairs, ${listed} in the reading list`];
    const box = (e) => e.getBoundingClientRect(), mirrored = (e) => new DOMMatrix(getComputedStyle(e).transform).a < 0;
    const meet = (a, b, slack = 1) => a.left < b.right - slack && b.left < a.right - slack && a.top < b.bottom - slack && b.top < a.bottom - slack;
    /** Is there stone at this point of the screen? */
    const stoneAt = (img) => {
      const at = box(img), c = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight }), pen = c.getContext('2d');
      pen.drawImage(img, 0, 0);
      const data = pen.getImageData(0, 0, c.width, c.height).data;
      return (x, y) => {
        const k = getComputedStyle(img).objectFit === 'cover' ? Math.max(at.width / c.width, at.height / c.height) : 0, pos = getComputedStyle(img).objectPosition.split(' ').map((p) => parseFloat(p) / 100);
        const u = mirrored(img) ? at.right - x : x - at.left, v = y - at.top;
        const px = Math.floor(k ? (u - (at.width - c.width * k) * pos[0]) / k : u / at.width * c.width), py = Math.floor(k ? (v - (at.height - c.height * k) * pos[1]) / k : v / at.height * c.height);
        return px >= 0 && py >= 0 && px < c.width && py < c.height && data[(py * c.width + px) * 4 + 3] > 128;
      };
    };
    let before;
    flights.forEach((li, i) => {
      const say = (fault) => faults.push(`lesson ${i + 1}: ${fault}`), $ = (s) => li.querySelector(s);
      const [wall, film, stone, stairs, learner, words] = ['.flight__wall', '.flight__film', '.flight__surround', '.flight__stairs', '.flight__learner', '.flight__words'].map($);
      if (![film?.querySelector('img') ?? film, stone, stairs, learner, wall?.querySelector('.flight__bricks')].every((e) => e?.naturalWidth)) return say('a piece is missing');
      if (li.id !== `lesson-${i + 1}` || !document.querySelector(`.lesson-jump a[href="#lesson-${i + 1}"]`)) say('nothing jumps to it');
      if (!words.innerText.trim().startsWith(`Lesson ${i + 1}: `)) say('it does not say which lesson it is');
      const coming = /Out \d/.test(words.innerText), links = [...li.querySelectorAll('a')].map((a) => a.getAttribute('href'));
      if (coming ? links.length : links.length !== 2 || links.some((h) => h !== `/course/lesson-${i + 1}/`)) say(`${coming ? 'not out yet, but ' : ''}leads to ${links.join(' and ') || 'nothing'}`);
      for (const f of fill(film, stone)) say(f);

      const w = box(wall), f = box(film), l = box(learner), t = box(words), solid = stoneAt(stairs);
      const right = !mirrored(stairs);
      if (before && before.right === right) say('the stairs do not turn');
      if (before && before.src === stone.currentSrc.replace(/-\d+\.webp/, '')) say('the same window as the lesson before');
      if (before && Math.abs(before.foot - w.top) > w.height * 0.12) say(`the stairs above end ${Math.round(w.top - before.foot)}px from its landing`);
      if (innerWidth >= 600 && (f.left + f.width / 2 > w.left + w.width / 2) !== right) say('the window is over the high end of the stairs');
      if (mirrored(learner) !== right) say('the learner looks away from the window');
      const brick = stoneAt($('.flight__bricks'));
      for (const down of [0.3, 0.6, 0.99]) for (const across of [0.1, 0.5, 0.9]) if (!brick(Math.min(innerWidth - 1, w.left + w.width * across), w.top + w.height * down)) say(`no wall behind the stairs, ${Math.round(across * 100)}% across and ${Math.round(down * 100)}% down`);
      const x = l.left + l.width / 2, sole = l.bottom - w.height * 0.008;
      if (!solid(x, l.bottom + w.height * 0.006) || solid(x, sole - w.height * 0.02)) say('the learner does not stand on a step');
      if (l.top < w.top) say('the learner has no room for the head');
      if (meet(l, f)) say('the learner stands before the film');
      // The film is in front of nothing and behind nothing: no step crosses it.
      for (let n = 0; n <= 20; n++) if (solid(f.left + f.width * n / 20, f.bottom - 2)) { say('the stairs cross the film'); break; }
      if (words.scrollWidth > words.clientWidth + 1 || words.scrollHeight > words.clientHeight + 1) say('the words do not fit');
      if (innerWidth < 1100) {
        if (meet(t, f) || meet(t, l)) say('the slab covers the film or the learner');
        if (t.left < Math.max(w.left, 0) || t.right > Math.min(w.right, innerWidth) || t.bottom > w.bottom) say('the slab hangs over the edge');
        const inner = right ? t.right : t.left;
        let step = w.top; while (step < w.bottom && !solid(inner, step)) step++;
        if (t.top < step + w.height * 0.02) say('the slab covers a step');
      } else if (t.left < w.right) say('the words run into the wall');
      let foot = w.bottom + w.height * 0.2; const end = right ? w.right - w.width * 0.05 : w.left + w.width * 0.05; while (foot > w.top && !solid(end, foot)) foot--; while (foot > w.top && solid(end, foot)) foot--;
      before = { right, src: stone.currentSrc.replace(/-\d+\.webp/, ''), foot };
    });
    const queue = document.querySelector('.queue'), floor = queue?.querySelector('.queue__landing');
    if (!floor || !/Lessons? \d.* coming|That is all/.test(queue.innerText)) faults.push('nobody waits for the next lesson');
    else {
      const people = [...queue.querySelectorAll('.queue__people img')].filter((p) => p.offsetWidth), at = people.map(box), top = box(floor).top;
      if (people.length < 4) faults.push(`${people.length} people in the queue`);
      at.forEach((p, i) => { if (Math.abs(p.bottom - top) > box(floor).height * 0.5) faults.push(`person ${i + 1} in the queue floats ${Math.round(p.bottom - top)}px`); if (at[i + 1] && meet(p, at[i + 1])) faults.push(`people ${i + 1} and ${i + 2} in the queue overlap`); });
    }
    return faults;
  });
};

/** A lesson's own page: its film hangs in the wall at Nalanda. Pressed, it comes forward and fills the width. */
const filmWall = async (page, info) => {
  await page.evaluate(settlePictures);
  await page.evaluate(FILL);
  const read = () => page.evaluate(() => {
    const film = document.querySelector('.film-wall__film').getBoundingClientRect(), wall = document.querySelector('.film-wall').getBoundingClientRect();
    return { film: film.width, ratio: film.width / film.height, wall: wall.width, text: document.querySelector('.reading__main .prose p').getBoundingClientRect().width, stone: document.querySelector('.film-wall__stone').checkVisibility({ visibilityProperty: true }), player: document.querySelector('.film-wall iframe')?.getBoundingClientRect().width ?? 0, link: !!document.querySelector('.film-wall a'), coming: /This lesson is out/.test(document.querySelector('.reading__main').innerText) };
  });
  const faults = await page.evaluate(() => fill(document.querySelector('.film-wall__film'), document.querySelector('.film-wall__stone'), 0.005));
  const { link, coming } = await read();
  if (link === coming) faults.push(coming ? 'not out yet, but it plays' : 'nothing to press');
  if (!link) return faults;
  await page.click('.film-wall a');
  const on = await read();
  if (!on.player) faults.push('the film does not start');
  else if (on.player < on.film - 1) faults.push(`the player is ${Math.round(on.player)}px wide in a frame of ${Math.round(on.film)}px`);
  if (on.stone) faults.push('the wall stays in front of the playing film');
  if (on.film < Math.min(on.text, info?.width ?? Infinity) - 1) faults.push(`the playing film is ${Math.round(on.film)}px wide, and the text ${Math.round(on.text)}px`);
  if (Math.abs(on.ratio - 16 / 9) > 0.02) faults.push(`the playing film is ${on.ratio.toFixed(2)} to 1`);
  return faults;
};

export const places = {
  jobs: ({ visit, sizes, allSizes, pages }) => {
    const wanted = PLACES.filter((p) => !pages || pages.includes(p.path));
    return [
      ...wanted.flatMap((p) => ['1440x900', '390x844'].map((s) => () => visit(p.path, s, {}, parts(p)))),
      ...wanted.flatMap((p) => (sizes ?? allSizes).map((s) => () => visit(p.path, s, { reducedMotion: 'reduce' }, beside))),
      ...['1440x900', '390x844'].map((s) => () => visit('/patterns/', s, {}, wheel)),
      () => visit('/patterns/', '390x844', { init: MOVED }, wheelLeftAlone),
      ...(wanted.some((p) => p.path === '/course/') ? sizes ?? allSizes : []).map((s) => () => visit('/course/', s, { reducedMotion: 'reduce' }, staircase)),
      ...(!pages || pages.some((p) => p.startsWith('/course/')) ? ['1920x1080', '1440x900', '1024x768', '390x844'] : []).flatMap((s) => [1, 2, 3].map((n) => `/course/lesson-${n}/`).filter((path) => !pages || pages.includes('/course/') || pages.includes(path)).map((path) => () => visit(path, s, { reducedMotion: 'reduce' }, filmWall))),
      () => visit('/labs/', '320x640', { reducedMotion: 'reduce' }, small),
      () => visit('/governance/', '390x844', {}, track),
      () => visit('/', '1440x900', {}, goingIn),
      () => visit('/governance/', '1000x700', {}, printed),
    ];
  },
};
