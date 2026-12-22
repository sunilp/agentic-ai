/** The homepage: first as plain HTML, then as a walk. */
import { look, paleLines, readLines, settlePictures } from './look.mjs';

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
  await page.evaluate(settlePictures); // and the letters
  const lines = await page.evaluate(readLines);
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  return (await paleLines(page, lines, { total, need: 6, onPicture: 7 })).map((f) => `without pictures, ${f}`);
};

export const homePlain = {
  jobs: ({ visit, sizes, allSizes }) => [
    ...(sizes ?? allSizes).map((s) => () => visit('/', s, { noScript: true }, plain)),
    ...['1440x900', '390x844'].map((s) => () => visit('/', s, { noScript: true, noPictures: true }, withoutPictures)),
  ],
};

/* ---------- the walk ---------- */

/** Where to scroll to stand in place `i`, `q` of the way through its rest. Worked out from the page, not from the script. */
const stand = (page, i, q) => page.evaluate(([i, q]) => {
  const walk = document.querySelector('#walk');
  const holds = [...walk.querySelectorAll('[data-place]')].map((s) => +s.dataset.hold);
  const at = (n) => holds.slice(0, n).reduce((a, h) => a + h + 1, 0);
  const total = at(holds.length) - 1;
  const stage = walk.querySelector('.walk__stage').offsetHeight;
  const step = (walk.offsetHeight - stage) / total;
  const top = Math.max(0, walk.offsetTop - (parseFloat(getComputedStyle(walk.querySelector('.walk__stage')).top) || 0));
  scrollTo({ top: top + (at(i) + holds[i] * q) * step, behavior: 'instant' });
  return new Promise((r) => setTimeout(r, 120));
}, [i, q]);

/** The place whose words you can read now. */
const placeNow = (page) => page.evaluate(() => {
  const seen = [...document.querySelectorAll('[data-words]')].filter((w) => +getComputedStyle(w).opacity > 0.95)
    .filter((w) => { const r = w.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
  return seen.map((w) => w.closest('[data-place]').dataset.place).join('+');
});
const started = (page) => page.waitForSelector('#walk[data-walk="on"]', { timeout: 5000 });
const settle = (page, ms = 250) => page.waitForTimeout(ms);
const pictures = (page) => page.evaluate(async () => {
  const near = (i) => { const r = i.getBoundingClientRect(); return r.width && r.bottom > 0 && r.top < innerHeight; };
  await Promise.all([...document.images].filter(near).map((i) => { i.decoding = 'sync'; return i.decode().catch(() => {}); }));
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
});

/** At the start, middle and end of every place: words inside the screen, whole, on open sky. */
const words = async (page, { width, height }) => {
  await started(page);
  const faults = new Set();
  const buttons = await page.$$eval('.words--hero .acts a', (all) => Math.max(...all.map((b) => b.getBoundingClientRect().bottom)));
  if (!await page.$('.words--hero .btn')) faults.add('no first button');
  if (buttons > height) faults.add(`the first buttons end ${Math.round(buttons - height)}px below the first screen`);
  for (let i = 0; i < NAMES.length; i++) {
    for (const q of i === 0 ? [0, 0.62, 0.95] : i === NAMES.length - 1 ? [1] : [0.02, 0.5, 0.98]) {
      await stand(page, i, q);
      const where = await placeNow(page);
      if (where !== NAMES[i]) faults.add(`at ${NAMES[i]} (${q}) you can read "${where}"`);
      await pictures(page);
      const lines = (await page.evaluate(readLines)).filter((l) => l.ofPlace);
      const say = await page.evaluate((i) => { const p = document.querySelectorAll('[data-place]')[i]; return { heading: p.querySelector('h1, h2').textContent.trim().slice(0, 12), button: p.querySelector('.btn')?.textContent.trim().slice(0, 12), painted: p.querySelector('.painting img').naturalWidth }; }, i);
      if (i || q < 0.5) for (const want of [say.heading, say.button].filter(Boolean)) if (!lines.some((l) => l.text.startsWith(want))) faults.add(`${NAMES[i]} (${q}) does not show "${want}"`);
      if (!say.painted) faults.add(`${NAMES[i]} (${q}) has no painting`);
      const top = await page.evaluate(() => scrollY);
      const onScreen = lines.map((l) => ({ ...l, y: l.y - top })).filter((l) => l.y > -height && l.y < 2 * height);
      onScreen.filter((l) => l.cut || l.x < 0 || l.x + l.w > width + 1 || l.y < 0 || l.y + l.h > height)
        .forEach((l) => faults.add(`${NAMES[i]} (${q}) off the screen: "${l.text}"`));
      (await paleLines(page, onScreen, { need: 7, onPicture: 7 })).forEach((f) => faults.add(`${NAMES[i]} (${q}) ${f}`));
    }
  }
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (wide > 0) faults.add(`scrolls sideways by ${wide}px`);
  return [...faults];
};

/** What you walk towards must stay where it is and grow, not slide away. Checked again after the window changes size. */
const walkInto = async (page, { width, height }) => {
  await started(page);
  const faults = [];
  const measureAll = async (when) => {
    for (let i = 0; i < NAMES.length - 1; i++) {
      await stand(page, i, 1);
      const off = await page.evaluate(async (i) => {
        const place = document.querySelectorAll('[data-place]')[i], img = place.querySelector('.painting img');
        const [fx, fy] = place.dataset.through.split(' ').map(Number);
        const box = img.parentElement.parentElement.getBoundingClientRect();
        const w = Math.max(box.width, box.height * 1.5), h = w / 1.5;
        const left = Math.min(0, Math.max(box.width - w, box.width / 2 - place.dataset.centre * w));
        const want = [Math.min(box.width, left + fx * w), (box.height - h) * 0.6 + fy * h];
        const got = getComputedStyle(img).transformOrigin.split(' ').map(parseFloat);
        return Math.hypot(want[0] - got[0], want[1] - got[1]);
      }, i);
      if (off > 4) faults.push(`${when}, walking into ${NAMES[i]} drifts by ${Math.round(off)}px`);
    }
  };
  await measureAll('at first');
  await stand(page, 4, 0.5);
  await page.setViewportSize({ width: width - 60, height: height - 50 });
  await settle(page, 300);
  const now = await placeNow(page);
  if (now !== 'architecture') faults.push(`after the window changes size you stand in "${now}"`);
  await measureAll('after a change of size');
  return faults;
};

const sideways = async (page, info) => {
  await settle(page, 600);
  if (await page.$eval('#walk', (w) => w.dataset.walk)) return ['the walk runs on a screen too low for it'];
  return plain(page, info);
};

const sameFirstScreen = async (page) => {
  const shot = async () => { await pictures(page); return (await page.screenshot()).toString('base64'); };
  await started(page);
  await settle(page, 2000); // the coin has stopped turning
  const walking = await shot();
  await page.evaluate(() => { const w = document.querySelector('#walk'); w.removeAttribute('data-walk'); w.removeAttribute('style'); w.querySelectorAll('[style*="opacity"]').forEach((e) => { e.style.opacity = ''; }); });
  await settle(page);
  const stacked = await shot();
  const off = await page.evaluate(async ([a, b]) => {
    const load = async (s) => createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob());
    const data = (i) => { const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height).data; };
    const [x, y] = [data(await load(a)), data(await load(b))];
    let n = 0;
    for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 60) n += 1;
    return n / (x.length / 4);
  }, [walking, stacked]);
  return off > 0.002 ? [`the first screen changes by ${(off * 100).toFixed(1)}% when the walk starts`] : [];
};

const back = async (page) => {
  await started(page);
  await stand(page, 4, 0.5);
  await settle(page, 400);
  const before = await page.evaluate(() => scrollY);
  await page.click('[data-place="architecture"] .btn');
  await page.waitForURL('**/architecture/');
  await settle(page, 600);
  await page.goBack();
  await started(page);
  await settle(page, 500);
  const now = await placeNow(page);
  const drift = await page.evaluate((b) => { const s = document.querySelector('.walk__stage').offsetHeight; return Math.abs(scrollY - b) / s; }, before);
  const faults = now === 'architecture' && drift < 0.1 ? [] : [`Back lands in "${now}", ${drift.toFixed(2)} screens away`];
  // Forward and Back once more, from much further down.
  await stand(page, 7, 0.5);
  await settle(page, 400);
  await page.click('[data-place="course"] .btn');
  await page.waitForURL('**/course/');
  await settle(page, 600);
  await page.goBack();
  await started(page);
  await settle(page, 500);
  if (await placeNow(page) !== 'course') faults.push(`Back from the course lands in "${await placeNow(page)}"`);
  // The same after a full reload.
  await page.reload();
  await started(page);
  await settle(page, 700);
  if (await placeNow(page) !== 'course') faults.push(`a reload lands in "${await placeNow(page)}"`);
  // Forward to the course page, and Back again.
  await page.goForward();
  await page.waitForURL('**/course/').catch(() => faults.push('Forward does not go to the course'));
  await settle(page, 600);
  await page.goBack();
  await started(page);
  await settle(page, 500);
  if (await placeNow(page) !== 'course') faults.push(`Forward and Back lands in "${await placeNow(page)}"`);
  // A reload soon after scrolling.
  await stand(page, 2, 0.5);
  await settle(page, 200);
  await page.reload();
  await started(page);
  await settle(page, 700);
  if (await placeNow(page) !== 'patterns') faults.push(`a quick reload lands in "${await placeNow(page)}"`);
  // Another address on the same page, and Back.
  await page.evaluate(() => { location.hash = 'labs'; });
  await settle(page, 400);
  if (await placeNow(page) !== 'labs') faults.push(`#labs leads to "${await placeNow(page)}"`);
  await page.goBack();
  await settle(page, 400);
  if (await placeNow(page) !== 'patterns') faults.push(`Back from #labs lands in "${await placeNow(page)}"`);
  return faults;
};

/** The same where the screen is too low for the walk and the places are stacked: you come back to where you left. */
const backStacked = async (page) => {
  const faults = [];
  const top = (id) => page.$eval(id, (e) => Math.round(e.getBoundingClientRect().top));
  const readTo = async (id) => {
    await page.$eval(id, (e) => scrollTo({ top: e.getBoundingClientRect().top + scrollY + 90, behavior: 'instant' }));
    await settle(page, 500);
    return top(id);
  };
  const same = async (id, from, how) => { const now = await top(id); if (Math.abs(now - from) > 40) faults.push(`${how} moves ${id} from ${from}px to ${now}px`); };
  await settle(page, 700);
  if (await page.$eval('#walk', (w) => w.dataset.walk) === 'on') return ['the walk runs here, so this checks nothing'];
  for (const [id, path] of [['#governance', '/governance/'], ['#labs', '/labs/']]) {
    const from = await readTo(id);
    await page.$eval(`${id} .btn`, (b) => b.click());
    await page.waitForURL(`**${path}`);
    await settle(page, 600);
    await page.goBack();
    await page.waitForSelector('#walk');
    await settle(page, 900);
    await same(id, from, 'Back');
    await page.reload();
    await settle(page, 900);
    await same(id, from, 'a reload');
  }
  const latest = await readTo('.latest');
  await page.reload();
  await settle(page, 900);
  await same('.latest', latest, 'a reload below the places');
  // From another page to a place here.
  await page.goto(`${new URL(page.url()).origin}/course/`);
  await settle(page, 400);
  await page.$eval('a[href="/#avenue"]', (a) => a.click());
  await page.waitForSelector('#walk');
  await settle(page, 900);
  if (Math.abs(await top('#avenue')) > 120) faults.push(`from the course, #avenue is ${await top('#avenue')}px away`);
  return faults;
};

/** Below the walk, the window may change size or the page reload without pulling you back into it. */
const below = async (page, { width, height }) => {
  await started(page);
  const faults = [];
  const latest = () => page.evaluate(() => Math.round(document.querySelector('.latest').getBoundingClientRect().top));
  await page.evaluate(() => scrollTo({ top: document.querySelector('.latest').getBoundingClientRect().top + scrollY - 200, behavior: 'instant' }));
  await settle(page, 300);
  const from = await latest();
  for (const [w, h] of [[width - 40, height - 40], [width, height - 200], [width, height]]) {
    await page.setViewportSize({ width: w, height: h });
    await settle(page, 300);
    if (Math.abs(await latest() - from) > 60) faults.push(`a window of ${w}x${h} moves Latest from ${from}px to ${await latest()}px`);
  }
  await settle(page, 300);
  await page.reload();
  await started(page);
  await settle(page, 700);
  if (Math.abs(await latest() - from) > 60) faults.push(`a reload moves Latest from ${from}px to ${await latest()}px`);
  return faults;
};

/** Turn the phone sideways and back: the walk stops, starts again, and you are still in the same place. */
const turned = async (page, { width, height }) => {
  await started(page);
  await stand(page, 4, 0.5);
  await settle(page, 300);
  await page.setViewportSize({ width: height, height: width });
  await settle(page, 400);
  const faults = [];
  if (await page.$eval('#walk', (w) => w.dataset.walk)) faults.push('the walk runs on a screen too low for it');
  const top = await page.$eval('#architecture', (e) => Math.round(e.getBoundingClientRect().top));
  if (Math.abs(top) > 120) faults.push(`sideways, the place you were in is ${top}px away`);
  await page.setViewportSize({ width, height });
  await started(page).catch(() => faults.push('the walk does not come back'));
  await settle(page, 400);
  if (await placeNow(page) !== 'architecture') faults.push(`turned back, you stand in "${await placeNow(page)}"`);
  // Sideways, a little narrower, on to another place, and upright again.
  await page.setViewportSize({ width: height, height: width });
  await settle(page, 300);
  await page.setViewportSize({ width: height - 44, height: width });
  await settle(page, 300);
  await page.evaluate(() => document.querySelector('#course').scrollIntoView({ behavior: 'instant' }));
  await settle(page, 300);
  await page.setViewportSize({ width, height });
  await started(page).catch(() => faults.push('the walk does not come back a second time'));
  await settle(page, 400);
  if (await placeNow(page) !== 'course') faults.push(`read on sideways to the course, turned back you stand in "${await placeNow(page)}"`);
  return faults;
};

/** A low window: everything of the stage is on screen, or the page is stacked. */
const low = async (page, { width }) => {
  const faults = [];
  for (const height of [700, 600, 560, 500]) {
    await page.setViewportSize({ width, height });
    await settle(page, 300);
    const got = await page.evaluate(() => { const s = document.querySelector('.walk__stage'); return { on: document.querySelector('#walk').dataset.walk, end: (parseFloat(getComputedStyle(s).top) || 0) + s.offsetHeight }; });
    if (got.on && got.end > height + 1) faults.push(`at ${height}px high the stage ends at ${Math.round(got.end)}px`);
    if (!got.on && height >= 700) faults.push(`no walk at ${height}px high`);
  }
  return faults;
};

/** Someone who needs far larger letters gets all the words, uncut. */
const bigLetters = async (page, info) => {
  await settle(page, 400);
  // Without the script very large letters may run over the painting, but nothing may be cut or covered.
  const faults = (await look.examine(page, info)).filter((f) => !info.noScript || !/^(contrast|over a busy)/.test(f));
  if (await page.$eval('#walk', (w) => w.dataset.walk === 'on')) faults.push('the walk runs although the words do not fit');
  return faults;
};
/** The letters grow while you are walking: the words come under their paintings, and you stay where you were. */
const lettersGrow = async (page) => {
  await started(page);
  await stand(page, 4, 0.5);
  await page.addStyleTag({ content: '.words :is(h1, h2) { font-size: 62px !important } .words :is(p, a) { font-size: 34px !important }' });
  await settle(page, 400);
  const got = await page.evaluate(() => ({ mode: document.querySelector('#walk').dataset.walk, top: Math.round(document.querySelector('#architecture').getBoundingClientRect().top) }));
  return got.mode === 'below' && Math.abs(got.top) < 120 ? [] : [`letters grow in the middle: ${JSON.stringify(got)}`];
};
const BIG_LETTERS = () => document.addEventListener('DOMContentLoaded', () => {
  const s = document.createElement('style');
  s.textContent = '.words :is(h1, h2) { font-size: 62px !important } .words :is(p, a) { font-size: 34px !important }';
  document.head.append(s);
});

/** Real scrolling, by wheel and by key, from one end to the other. Nothing may hold the reader. */
const scrolling = async (page) => {
  await started(page);
  const faults = [];
  const at = () => page.evaluate(() => scrollY);
  await page.mouse.move(600, 400);
  await page.mouse.wheel(0, 900);
  await settle(page, 500);
  if (Math.abs(await at() - 900) > 30) faults.push(`a turn of the wheel by 900px goes ${await at()}px`);
  const before = await at();
  await page.keyboard.press('PageDown');
  await settle(page, 700);
  if (await at() < before + 400) faults.push('Page Down hardly moves the page');
  await page.keyboard.press('End');
  await settle(page, 1500);
  if (!await page.evaluate(() => document.querySelector('.site-footer').getBoundingClientRect().top < innerHeight)) faults.push('End does not reach the footer');
  // Walking into a place makes it larger.
  const zoom = () => page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('[data-place="patterns"] .painting img')).transform).a);
  await stand(page, 2, 0);
  const near = await zoom();
  await stand(page, 2, 1.7);
  if (await zoom() < near * 1.2) faults.push(`walking on does not bring the painting closer (${near} to ${await zoom()})`);
  return faults;
};

/** Asked for calm half way through a step: nothing of the other way of walking stays behind. */
const calmLater = async (page) => {
  await started(page);
  const faults = [];
  // At the very top nothing moves, not even the header of a phone, which stands above the walk.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await settle(page, 200);
  if (await page.evaluate(() => scrollY)) faults.push(`asking for calm at the top scrolls ${await page.evaluate(() => scrollY)}px`);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await stand(page, 2, 1.5);
  const at = await page.evaluate(() => scrollY);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await settle(page, 200);
  if (await page.$eval('#walk', (w) => w.dataset.walk) !== 'on' || Math.abs(await page.evaluate(() => scrollY) - at) > 2) faults.push('asking for calm half way stops the walk or moves the page');
  const left = await page.evaluate(() => [...document.querySelectorAll('.scene, .painting img')].filter((e) => { const c = getComputedStyle(e); return (c.maskImage ?? 'none') !== 'none' || (e.tagName === 'IMG' && new DOMMatrix(c.transform).a !== 1); }).length);
  if (left) faults.push(`${left} paintings keep their mask or zoom`);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await stand(page, 3, 0.5);
  if (await page.$eval('[data-place="governance"] .scene', (e) => getComputedStyle(e).opacity) !== '1') faults.push('a painting stays half gone');
  return faults;
};

/** Something fails long after the start: the stacked page comes back. */
const breaksLater = async (page) => {
  await started(page);
  await stand(page, 7, 0.5);
  await page.evaluate(() => Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { get() { throw new Error('broken on purpose'); } }));
  await page.setViewportSize({ width: 1200, height: 800 });
  await settle(page, 400);
  const state = await page.$eval('#walk', (w) => ({ mode: w.dataset.walk, styled: w.getAttribute('style'), hidden: [...w.querySelectorAll('[data-words]')].filter((e) => getComputedStyle(e).opacity !== '1').length }));
  const top = await page.$eval('#course', (e) => Math.round(e.getBoundingClientRect().top));
  return [...(state.mode || state.styled || state.hidden ? [`a later failure leaves ${JSON.stringify(state)}`] : []), ...(Math.abs(top) > 120 ? [`after a later failure the place you were in is ${top}px away`] : [])];
};

const keyboard = async (page) => {
  await started(page);
  const faults = [];
  const order = [];
  // Safari steps through links only with Option held, unless the reader changed a setting.
  const tab = page.context().browser().browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab';
  await page.focus('[data-place="hall"] .btn');
  for (let n = 0; n < 30; n++) {
    await page.keyboard.press(tab);
    await settle(page, 90);
    const f = await page.evaluate(() => {
      const e = document.activeElement, r = e.getBoundingClientRect();
      const over = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      let o = 1; for (let p = e; p; p = p.parentElement) o *= +getComputedStyle(p).opacity;
      return { place: e.closest('[data-place]')?.dataset.place, latest: !!e.closest('.latest'), name: e.textContent.trim().slice(0, 30) || e.className, seen: o > 0.9 && r.top >= 0 && r.bottom <= innerHeight && (e.contains(over) || over?.contains(e)) };
    });
    if (f.latest) break;
    if (f.place && !order.includes(f.place)) order.push(f.place);
    if (!f.seen) faults.push(`"${f.name}" has focus but cannot be seen`);
  }
  if (order.join() !== NAMES.join()) faults.push(`Tab goes through ${order.join(' ')}`);
  await page.keyboard.press(`Shift+${tab}`);
  await settle(page, 120);
  if (await placeNow(page) !== 'avenue') faults.push(`Shift+Tab from Latest shows "${await placeNow(page)}"`);
  return faults;
};

/** Bytes fetched before any scrolling, everything included. */
const weight = (limit) => async (page, { asked }) => {
  await started(page);
  await settle(page, 1200);
  const got = await page.evaluate(() => performance.getEntriesByType('resource').concat(performance.getEntriesByType('navigation')).map((r) => ({ name: r.name.split('/').pop() || 'page', kb: r.encodedBodySize / 1024 })));
  const total = got.reduce((s, r) => s + r.kb, 0);
  const faults = total > limit ? [`first view is ${Math.round(total)} KB, over ${limit}: ${got.sort((a, b) => b.kb - a.kb).slice(0, 6).map((r) => `${r.name} ${Math.round(r.kb)}`).join(', ')}`] : [];
  // Everything any later place or the footer could show, compared with everything asked for, finished or not.
  const later = await page.evaluate(() => [...document.querySelectorAll('[data-place]:not([data-place="hall"]) :is(img, source), footer :is(img, source)')]
    .flatMap((e) => [e.getAttribute('src'), ...(e.getAttribute('srcset') ?? '').split(',').map((s) => s.trim().split(' ')[0])]).filter(Boolean));
  const hall = await page.evaluate(() => [...document.querySelectorAll('header img, [data-place="hall"] :is(img, source)')].flatMap((e) => [e.getAttribute('src'), ...(e.getAttribute('srcset') ?? '').split(',').map((s) => s.trim().split(' ')[0])]));
  const others = [...new Set(asked.map((u) => new URL(u).pathname))].filter((p) => later.includes(p) && !hall.includes(p));
  if (later.length < 20) faults.push(`only ${later.length} later pictures to look out for`);
  if (others.length) faults.push(`fetched before any scrolling: ${others.join(', ')}`);
  return faults;
};

/** The menu marks the place you stand in, and nothing at the two ends. */
const menuFollows = async (page) => {
  await started(page);
  // Once in the row of links and once in the phone's menu.
  const marked = (how = 'location') => page.$$eval('.topnav [aria-current]', (all, how) => {
    const hrefs = all.map((a) => (a.getAttribute('aria-current') === how ? a.getAttribute('href') : `${a.getAttribute('href')} as ${a.getAttribute('aria-current')}`));
    return !hrefs.length ? '' : hrefs.length === 2 && hrefs[0] === hrefs[1] ? hrefs[0] : `${hrefs.join('+')}, ${hrefs.length} in all`;
  }, how);
  const faults = [];
  const at = async (where, want, how) => { const got = await marked(how); if (got !== want) faults.push(`${where} the menu marks "${got}", not "${want}"`); };
  await at('at the start', '');
  for (const [i, name] of NAMES.entries()) {
    await stand(page, i, 0.5);
    await at(`in ${name}`, ['hall', 'avenue'].includes(name) ? '' : `/${name}/`);
  }
  await stand(page, 3, 0.5);
  await page.click('.topnav__items a[href="/labs/"]');
  await page.waitForURL('**/labs/');
  await settle(page, 500);
  await at('gone to the labs from governance,', '/labs/', 'page');
  await page.goBack();
  await started(page);
  await settle(page, 500);
  await at('back in governance', '/governance/');
  return faults;
};

/** The next painting comes at the first movement, before any scrolling, and until it is here a soft one stands in. */
const nextPainting = (first) => async (page, { asked }) => {
  await started(page);
  await settle(page, 1000);
  const later = await page.$$eval('[data-place]:not([data-place="hall"]) .painting img', (all) => all.map((i) => i.getAttribute('src').match(/ruins\/(\w+)-/)[1]));
  if (later.length !== NAMES.length - 1) return [`${later.length} later paintings`];
  const got = () => later.filter((name) => asked.some((u) => u.includes(`/assets/ruins/${name}-`))).join();
  const before = got();
  await first(page);
  await settle(page, 700);
  const faults = [];
  if (before) faults.push(`${before} is fetched before anyone moves`);
  if (got() !== 'celsus') faults.push(`the first movement fetches "${got()}", not the library`);
  const soft = await page.$$eval('.walk .painting img', async (all) => (await Promise.all(all.map(async (i) => {
    const picture = new Image();
    picture.src = getComputedStyle(i).backgroundImage.match(/^url\("(data:.*)"\)$/)?.[1] ?? '';
    return picture.decode().then(() => picture.naturalWidth === 36, () => false);
  }))).filter(Boolean).length);
  if (soft !== NAMES.length) faults.push(`${soft} of ${NAMES.length} paintings have a soft one behind them`);
  return faults;
};

/** "What's new" at the top leads to the newest pieces, and Back returns to the start. */
const whatsNew = async (page) => {
  await started(page);
  const top = () => page.$eval('#latest', (e) => (e.offsetHeight > 50 ? Math.round(e.getBoundingClientRect().top) : NaN));
  const there = (y) => y >= -5 && y <= 200;
  const faults = [];
  await page.click('.words--hero a[href="#latest"]');
  await settle(page, 700);
  if (!there(await top())) faults.push(`What's new stands ${await top()}px from the top`);
  await page.goBack();
  await settle(page, 700);
  if (await placeNow(page) !== 'hall') faults.push(`Back lands in "${await placeNow(page)}"`);
  await page.goForward();
  await settle(page, 700);
  if (!there(await top())) faults.push(`Forward stands ${await top()}px from What's new`);
  const address = new URL('/#latest', page.url()).href;
  await page.goto('about:blank');
  await page.goto(address);
  for (const how of ['opened', 'loaded again']) {
    await started(page);
    await settle(page, 900);
    if (!there(await top())) faults.push(`${how} at #latest, it stands ${await top()}px from the top`);
    if (how === 'opened') await page.reload();
  }
  return faults;
};

/** The address of What's new also works after the window was too low for the walk, and grew. */
const whatsNewStacked = async (page) => {
  await page.setViewportSize({ width: 1440, height: 500 });
  await settle(page, 500);
  await page.click('.words--hero a[href="#latest"]');
  await settle(page, 500);
  await page.goBack();
  await settle(page, 500);
  await page.setViewportSize({ width: 1440, height: 900 });
  await started(page);
  await settle(page, 500);
  await page.goForward();
  await settle(page, 700);
  const top = await page.$eval('#latest', (e) => Math.round(e.getBoundingClientRect().top));
  return top < -5 || top > 200 ? [`Forward in a larger window stands ${top}px from What's new`] : [];
};

/** A mouse that moved while the page was still loading counts too. */
const movedEarly = async (page, { asked }) => {
  await started(page);
  await settle(page, 1500);
  return asked.some((u) => u.includes('/celsus-')) ? [] : ['a movement before the page had loaded fetches nothing'];
};
const MOVE_EARLY = () => document.addEventListener('DOMContentLoaded', () => dispatchEvent(new PointerEvent('pointermove'))); // the walk has started, the pictures have not all come

const hash = (name) => async (page) => {
  await started(page);
  await settle(page, 700);
  const now = await placeNow(page);
  return now === name ? [] : [`#${name} opens at "${now}"`];
};
const hashStacked = (name) => async (page) => {
  await settle(page, 500);
  const top = await page.$eval(`#${name}`, (e) => Math.round(e.getBoundingClientRect().top));
  return Math.abs(top) < 120 ? [] : [`#${name} is ${top}px away`];
};

const broken = async (page) => {
  await settle(page, 500);
  const state = await page.$eval('#walk', (w) => ({ mode: w.dataset.walk, styled: w.getAttribute('style'), hidden: [...w.querySelectorAll('[data-words]')].filter((e) => getComputedStyle(e).opacity !== '1').length }));
  if (state.mode || state.styled || state.hidden) return [`a failed start leaves ${JSON.stringify(state)}`];
  return plainPlaces(page);
};
const plainPlaces = (page) => page.$$eval('[data-place] .painting img', (all) => all.filter((i) => i.offsetHeight < 150).map((i) => `${i.closest('[data-place]').dataset.place} shows no painting`));

const neverComes = async (page) => {
  const early = await page.$eval('#walk', (w) => w.dataset.walk);
  await settle(page, 4300);
  const faults = await plainPlaces(page);
  if (early !== 'pending') faults.push(`before the wait it is "${early}"`);
  if (await page.$eval('#walk', (w) => w.dataset.walk)) faults.push('still waiting after 4 seconds');
  return faults;
};

const calm = async (page) => {
  await started(page);
  const faults = [];
  for (const [i, q] of [[0, 1.3], [2, 1.5], [4, 1.8]]) {
    await stand(page, i, q);
    const moving = await page.evaluate(() => [...document.querySelectorAll('.scene, .painting img, .pillar img')].filter((e) => e.checkVisibility()).flatMap((e) => {
      const c = getComputedStyle(e);
      const m = new DOMMatrix(c.transform);
      const bad = [];
      if (c.maskImage && c.maskImage !== 'none') bad.push('mask');
      if (e.closest('.painting') && Math.abs(m.a) !== 1) bad.push(`scale ${m.a}`);
      return bad;
    }));
    if (moving.length) faults.push(`reduced motion still has ${moving[0]}`);
  }
  if (await page.$eval('header .coin', (c) => c.getAnimations().length)) faults.push('the coin still turns');
  return faults;
};

const comeAndGo = async (page, { width }) => {
  const faults = [];
  await started(page);
  const listening = () => page.evaluate(() => window.__scrollListeners);
  let away;
  for (let n = 0; n < 3; n++) {
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    if (width <= 1000) await page.click('header summary');
    await page.click(width <= 1000 ? 'header details a[href="/labs/"]' : 'header a[href="/labs/"]');
    await page.waitForURL('**/labs/');
    await settle(page, 350);
    away ??= await listening();
    if (await listening() !== away) faults.push(`${await listening()} scroll listeners on another page, ${away} the first time`);
    await page.click('header a.brand');
    await page.waitForURL((u) => u.pathname === '/');
    await started(page);
    await settle(page, 250);
  }
  if (await listening() !== away + 1) faults.push(`${await listening() - away} scroll listeners from the walk after coming home three times`);
  if (await page.evaluate(() => scrollY) !== 0) faults.push('coming home does not start at the top');
  await stand(page, 3, 0.5);
  if (await placeNow(page) !== 'governance') faults.push('the walk does not work after coming home');
  return faults;
};

/** Paintings must keep moving smoothly: time every frame of a steady scroll through three places. */
const smooth = async (page) => {
  await started(page);
  await pictures(page);
  const slow = await page.evaluate(() => new Promise((done) => {
    const from = innerHeight * 1.2, to = innerHeight * 6, t0 = performance.now(), times = [];
    let last = t0;
    const go = (t) => {
      times.push(t - last); last = t;
      const q = Math.min(1, (t - t0) / 4000);
      scrollTo({ top: from + (to - from) * q, behavior: 'instant' });
      if (q < 1) requestAnimationFrame(go);
      else { times.sort((a, b) => a - b); done({ typical: times[Math.floor(times.length * 0.5)], slow: times[Math.floor(times.length * 0.9)] }); }
    };
    requestAnimationFrame(go);
  }));
  return slow.typical > 25 ? [`about ${Math.round(1000 / slow.typical)} frames a second`] : [];
};

const COUNT_LISTENERS = () => {
  window.__scrollListeners = 0;
  const { addEventListener: add, removeEventListener: remove } = window;
  window.addEventListener = function (type, fn, opts) {
    if (type === 'scroll') { window.__scrollListeners += 1; opts?.signal?.addEventListener('abort', () => { window.__scrollListeners -= 1; }); }
    return add.call(this, type, fn, opts);
  };
  window.removeEventListener = function (type, fn, opts) {
    if (type === 'scroll') window.__scrollListeners -= 1;
    return remove.call(this, type, fn, opts);
  };
};
const BREAK_START = () => { Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { get() { if (this.classList.contains('walk__stage')) throw new Error('broken on purpose'); return this.getBoundingClientRect().height; } }); };

/** A window made too small and large again gets its walk back, however often. */
const smallAndBack = async (page, { width, height }) => {
  const faults = [], state = () => page.evaluate(() => document.querySelector('#walk').dataset.walk);
  for (const time of ['first', 'second', 'third']) {
    await page.setViewportSize({ width: 180, height: 300 });
    await page.waitForTimeout(150);
    if (await state() !== 'below') faults.push(`in a tiny window the walk is "${await state()}"`);
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(150);
    if (await state() !== 'on') faults.push(`large again for the ${time} time, the walk is "${await state()}"`);
  }
  return faults;
};

export const walk = {
  jobs: ({ visit, sizes, allSizes }) => {
    const all = sizes ?? allSizes;
    return [
      ...['1440x900', '1920x1080', '820x1180', '390x844'].filter((s) => all.includes(s)).map((s) => () => visit('/', s, {}, sameFirstScreen)),
      ...['1440x900', '390x844'].flatMap((s) => [
        () => visit('/', s, {}, back),
        () => visit('/', s, {}, keyboard),
        () => visit('/', s, {}, walkInto),
        () => visit('/', s, {}, below),
        () => visit('/', s, {}, smallAndBack),
        () => visit('/', s, { init: BIG_LETTERS }, bigLetters),
        () => visit('/', s, { init: BIG_LETTERS, noScript: true }, bigLetters),
        () => visit('/', s, {}, lettersGrow),
        () => visit('/', s, {}, calmLater),
        () => visit('/', s, {}, whatsNew),
        () => visit('/#governance', s, {}, hash('governance')),
        () => visit('/#avenue', s, {}, hash('avenue')),
        () => visit('/#governance', s, { noScript: true }, hashStacked('governance')),
        () => visit('/', s, { init: BREAK_START, quiet: true }, broken),
        () => visit('/', s, { init: COUNT_LISTENERS }, comeAndGo),
      ]),
      ...['844x390', '360x560', '1366x600'].flatMap((s) => [
        () => visit('/', s, {}, backStacked),
        ...['governance', 'avenue'].map((name) => () => visit(`/#${name}`, s, {}, hashStacked(name))),
      ]),
      () => visit('/', '1440x900', {}, weight(700)),
      () => visit('/', '1440x900', { deviceScaleFactor: 2 }, weight(700)),
      () => visit('/', '390x844', { deviceScaleFactor: 3, isMobile: true, hasTouch: true }, weight(500)),
      () => visit('/', '390x844', { isMobile: true, hasTouch: true }, turned),
      () => visit('/', '1280x800', {}, low),
      () => visit('/', '1440x900', {}, menuFollows),
      () => visit('/', '1440x900', {}, whatsNewStacked),
      () => visit('/', '1440x900', { init: MOVE_EARLY }, movedEarly),
      () => visit('/', '1440x900', {}, nextPainting((page) => page.mouse.move(400, 400))),
      () => visit('/', '390x844', { isMobile: true, hasTouch: true }, nextPainting((page) => page.touchscreen.tap(20, 830))),
      () => visit('/', '1440x900', {}, scrolling),
      () => visit('/', '1440x900', { quiet: true }, breaksLater),
      () => visit('/', '844x390', { isMobile: true, hasTouch: true }, sideways),
      () => visit('/', '1440x900', { noWalk: true, quiet: true }, neverComes),
      () => visit('/', '1440x900', { reducedMotion: 'reduce' }, calm),
    ];
  },
};
/** The words of every place, at every size. */
export const walkWords = {
  jobs: ({ visit, sizes, allSizes }) => (sizes ?? [...allSizes, '390x664', '360x580']).map((s) => () => visit('/', s, {}, words)),
};
/** Timing needs the computer to itself, so it is its own check and runs alone. */
export const speed = { alone: true, jobs: ({ visit }) => ['1440x900', '390x844'].map((s) => () => visit('/', s, { quiet: true }, smooth)) };
