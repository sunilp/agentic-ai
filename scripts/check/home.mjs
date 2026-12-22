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
  const button = await page.$eval('.words--hero .btn', (b) => b.getBoundingClientRect().bottom);
  if (button > height) faults.add(`the first button is ${Math.round(button - height)}px below the first screen`);
  for (let i = 0; i < NAMES.length; i++) {
    for (const q of i === 0 ? [0, 0.62, 0.95] : i === NAMES.length - 1 ? [1] : [0.02, 0.5, 0.98]) {
      await stand(page, i, q);
      const where = await placeNow(page);
      if (where !== NAMES[i]) faults.add(`at ${NAMES[i]} (${q}) you can read "${where}"`);
      await pictures(page);
      const lines = (await page.evaluate(readLines)).filter((l) => l.ofPlace);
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
  return faults;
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
const weight = (limit) => async (page) => {
  await started(page);
  await settle(page, 1200);
  const got = await page.evaluate(() => performance.getEntriesByType('resource').concat(performance.getEntriesByType('navigation')).map((r) => ({ name: r.name.split('/').pop() || 'page', kb: r.encodedBodySize / 1024 })));
  const total = got.reduce((s, r) => s + r.kb, 0);
  const others = got.filter((r) => /celsus|konark|ashoka|pont|obelisk|barabar|nalanda|avenue|book\.webp|coin-.*400/.test(r.name)).map((r) => r.name);
  const faults = total > limit ? [`first view is ${Math.round(total)} KB, over ${limit}: ${got.sort((a, b) => b.kb - a.kb).slice(0, 6).map((r) => `${r.name} ${Math.round(r.kb)}`).join(', ')}`] : [];
  if (others.length) faults.push(`fetched before any scrolling: ${others.join(', ')}`);
  return faults;
};

const hash = (name) => async (page) => {
  await started(page);
  await settle(page, 700);
  const now = await placeNow(page);
  return now === name ? [] : [`#${name} opens at "${now}"`];
};
const hashStacked = (name) => async (page) => {
  await settle(page, 500);
  const top = await page.$eval(`#${name}`, (e) => Math.round(e.getBoundingClientRect().top));
  return Math.abs(top) < 120 ? [] : [`#${name} without the script is ${top}px away`];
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

const comeAndGo = async (page) => {
  const faults = [];
  await started(page);
  for (let n = 0; n < 3; n++) {
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await page.click('header a[href="/labs/"]');
    await page.waitForURL('**/labs/');
    await settle(page, 350);
    await page.click('header a.brand');
    await page.waitForURL((u) => u.pathname === '/');
    await started(page);
    await settle(page, 250);
  }
  const n = await page.evaluate(() => window.__scrollListeners);
  if (n !== 1) faults.push(`${n} scroll listeners from the walk after coming home three times`);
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
  const add = window.addEventListener;
  window.addEventListener = function (type, fn, opts) {
    if (type === 'scroll' && opts?.signal) { window.__scrollListeners += 1; opts.signal.addEventListener('abort', () => { window.__scrollListeners -= 1; }); }
    return add.call(this, type, fn, opts);
  };
};
const BREAK_START = () => { Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { get() { if (this.classList.contains('walk__stage')) throw new Error('broken on purpose'); return this.getBoundingClientRect().height; } }); };

export const walk = {
  jobs: ({ visit, sizes, allSizes }) => {
    const all = sizes ?? allSizes;
    return [
      ...['1440x900', '1920x1080', '820x1180', '390x844'].filter((s) => all.includes(s)).map((s) => () => visit('/', s, {}, sameFirstScreen)),
      ...['1440x900', '390x844'].flatMap((s) => [
        () => visit('/', s, {}, back),
        () => visit('/', s, {}, keyboard),
        () => visit('/', s, {}, walkInto),
        () => visit('/#governance', s, {}, hash('governance')),
        () => visit('/#avenue', s, {}, hash('avenue')),
        () => visit('/#governance', s, { noScript: true }, hashStacked('governance')),
        () => visit('/', s, { init: BREAK_START, quiet: true }, broken),
        () => visit('/', s, { init: COUNT_LISTENERS }, s === '1440x900' ? comeAndGo : async () => []),
      ]),
      () => visit('/', '1440x900', {}, weight(700)),
      () => visit('/', '1440x900', { deviceScaleFactor: 2 }, weight(700)),
      () => visit('/', '390x844', { deviceScaleFactor: 3, isMobile: true, hasTouch: true }, weight(500)),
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
