/**
 * What a reader would notice on any page: sideways scroll, words on top of each other,
 * words cut off, words too pale for what is really painted behind them, and words over a busy part of a picture.
 */

/** Every line of visible text, with its colour and where it sits. Drawings are left out. */
/** Loads and paints every visible picture, so nothing is measured against a blank. Returns the ones that failed. */
export const settlePictures = async () => {
  const shown = [...document.images].filter((i) => i.offsetWidth);
  shown.forEach((i) => { i.decoding = 'sync'; i.loading = 'eager'; });
  // Ask for the two typefaces by name: `ready` alone can come before a busy browser has begun to fetch them.
  await Promise.all(['Marcellus', 'Albert Sans Variable'].map((f) => document.fonts.load(`20px "${f}"`)));
  await document.fonts.ready;
  await Promise.all(shown.map((i) => i.decode().catch(() => {})));
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return shown.filter((i) => !i.naturalWidth).map((i) => i.currentSrc || i.src);
};

export const readLines = () => {
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const skip = 'script,style,noscript,svg,canvas,iframe,.skip-nav,.visually-hidden,[data-check="skip"]';
  let id = 0;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const el = node.parentElement;
    if (!node.data.trim() || el.closest(skip)) continue;
    const css = getComputedStyle(el);
    if (css.visibility !== 'visible' || !el.checkVisibility({ opacityProperty: true })) continue;
    id += 1;
    // Half-transparent words are as pale as they look.
    let strength = Number(css.color.match(/[\d.]+/g)[3] ?? 1);
    for (let p = el; p; p = p.parentElement) strength *= getComputedStyle(p).opacity;
    const range = document.createRange();
    range.selectNodeContents(node);
    let clip = null;
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p);
      if (/auto|scroll/.test(o.overflowX + o.overflowY)) { clip = { how: 'scrolls', r: p.getBoundingClientRect() }; break; }
      if (/hidden|clip/.test(o.overflowX + o.overflowY)) { clip = { how: 'cuts', r: p.getBoundingClientRect() }; break; }
    }
    for (const r of range.getClientRects()) {
      if (r.width < 4 || r.height < 4) continue;
      if (clip?.how === 'scrolls' && (r.right > clip.r.right || r.left < clip.r.left || r.bottom > clip.r.bottom || r.top < clip.r.top)) continue;
      out.push({
        id, x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height, size: parseFloat(css.fontSize),
        color: css.color.match(/[\d.]+/g).map(Number).slice(0, 3),
        strength,
        cut: clip?.how === 'cuts' && (r.right > clip.r.right + 2 || r.bottom > clip.r.bottom + 4 || r.left < clip.r.left - 2 || r.top < clip.r.top - 4),
        onPicture: !!el.closest('[data-on-picture]'),
        ofPlace: !!el.closest('[data-words]'),
        text: node.data.trim().replace(/\s+/g, ' ').slice(0, 40),
      });
    }
  }
  return out;
};

/** Runs in an empty page: measures the lines against a picture of the page with its words made invisible. */
const measure = async ({ png, top, lines }) => {
  const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
  const canvas = new OffscreenCanvas(image.width, image.height);
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(image, 0, 0);
  const f = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = (r, gr, b) => 0.2126 * f(r) + 0.7152 * f(gr) + 0.0722 * f(b);
  return lines.map((l) => {
    const x = Math.max(0, Math.floor(l.x)), y = Math.floor(l.y - top) + 1;
    const w = Math.min(image.width - x, Math.ceil(l.w)), h = Math.min(image.height - y, Math.floor(l.h) - 2);
    if (w < 2 || h < 2 || y < 0) return null;
    const d = g.getImageData(x, y, w, h).data;
    const all = [];
    for (let i = 0; i < d.length; i += 4 * 3) all.push(lum(d[i], d[i + 1], d[i + 2]));
    all.sort((a, b) => a - b);
    const at = (q) => all[Math.min(all.length - 1, Math.floor(q * all.length))];
    const seen = (behind) => l.strength * lum(...l.color) + (1 - l.strength) * behind;
    const worst = lum(...l.color) < at(0.5) ? at(0.03) : at(0.97);
    const text = seen(worst);
    return { ratio: (Math.max(worst, text) + 0.05) / (Math.min(worst, text) + 0.05), spread: at(0.97) - at(0.03) };
  });
};

/** Lines too pale for what is really painted behind them, or lying over a busy part of a picture. */
export const paleLines = async (page, lines, { total, need = 4.5, onPicture = 6 } = {}) => {
  const style = await page.addStyleTag({ content: '*,*::before,*::after,*::marker{color:transparent!important;text-decoration-color:transparent!important;text-shadow:none!important;caret-color:transparent!important;transition:none!important}' });
  const { width, height } = page.viewportSize();
  const lab = await page.context().newPage();
  const pale = new Map();
  const strip = total ? 6000 : height;
  for (let top = 0; top < (total ?? height); top += strip) {
    const here = lines.filter((l) => l.y >= top && l.y + l.h < top + strip);
    if (!here.length) continue;
    // Taking a picture of a whole page shrinks the window for an instant, and the walk folds up and opens again.
    if (total) await page.waitForFunction((t) => document.documentElement.scrollHeight === t, total);
    const png = await page.screenshot(total ? { fullPage: true, clip: { x: 0, y: top, width, height: Math.min(strip, total - top) } } : {});
    const results = await lab.evaluate(measure, { png: png.toString('base64'), top, lines: here });
    results.forEach((r, i) => {
      if (!r) return;
      const l = here[i];
      const least = l.onPicture ? onPicture : need;
      if (r.ratio < least - 0.05) pale.set(l.text, `contrast ${r.ratio.toFixed(1)}: "${l.text}"`);
      if (l.onPicture && r.spread > 0.42) pale.set(`${l.text} busy`, `over a busy part of the picture: "${l.text}"`);
    });
  }
  await lab.close();
  await style.evaluate((e) => e.remove());
  return [...pale.values()].slice(0, 8);
};

const examine = async (page) => {
  const blank = await page.evaluate(settlePictures);
  await page.evaluate(() => document.fonts.ready);
  const faults = blank.map((b) => `picture did not load: ${b}`);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (wide > 0) faults.push(`scrolls sideways by ${wide}px`);

  const lines = await page.evaluate(readLines);
  [...new Set(lines.filter((l) => l.size < 13.99).map((l) => `${l.size.toFixed(1)}px text: "${l.text}"`))].slice(0, 5).forEach((f) => faults.push(f));
  lines.filter((l) => l.cut).slice(0, 5).forEach((l) => faults.push(`cut off: "${l.text}"`));
  const sorted = [...lines].sort((a, b) => a.y - b.y);
  const hit = new Set();
  sorted.forEach((a, i) => {
    for (let j = i + 1; j < sorted.length && sorted[j].y < a.y + a.h; j++) {
      const b = sorted[j];
      if (a.id === b.id) continue;
      const across = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const down = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      // Line boxes are taller than letters, so a small overlap between lines is normal.
      if (across > 3 && down > 0.45 * Math.min(a.h, b.h)) hit.add(`overlaps: "${a.text}" and "${b.text}"`);
    }
  });
  faults.push(...[...hit].slice(0, 5));

  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  faults.push(...await paleLines(page, lines, { total }));
  return faults;
};

export const look = {
  examine,
  jobs: ({ visit, pages, sizes, allSizes }) =>
    (pages ?? look.pages).flatMap((path) =>
      (sizes ?? allSizes).map((size) => () => visit(path, size, { reducedMotion: 'reduce' }, examine))),

  pages: ['/book/', '/governance/15-make-human-oversight-real/', '/field-notes/009-agentic-system-design-seven-layers/', '/labs/three-tests-for-your-own-agent/', '/glossary/'],

  /** Each fault is put in by hand. If the check stays quiet, the check is broken. */
  selftest: ({ visit }) => {
    const BREAK = {
      'scrolls sideways': 'main h1{width:3000px}',
      'overlaps': 'main h1+*{margin-top:-60px!important}',
      'cut off': 'main p{height:14px;overflow:hidden}',
      'px text': 'main p{font-size:12px!important}',
      'contrast': 'main p{color:#b9c6d8!important}',
      'over a busy part': 'main h1{background:url(/assets/ruins/konark-1536.webp) 0 65%/900px}',
    };
    return Object.entries(BREAK).map(([word, css]) => async () => {
      const faults = await visit('/glossary/', '1440x900', { reducedMotion: 'reduce' }, async (page, info) => {
        await page.evaluate(() => document.querySelector('main h1').setAttribute('data-on-picture', ''));
        await page.addStyleTag({ content: css });
        return examine(page, info);
      });
      return faults.some((f) => f.includes(word)) ? [] : [`selftest: "${word}" was not caught. Got: ${faults.slice(0, 3).join(' | ') || 'nothing'}`];
    });
  },
};
