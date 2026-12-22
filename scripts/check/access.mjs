/** Can everyone use it: what axe finds on one page of each kind, and a walk through each with the Tab key. */
import { createRequire } from 'node:module';
import { settlePictures } from './look.mjs';

const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

export const KINDS = [
  '/', '/book/', '/book/01-what-agentic-means/', '/book/05-human-in-the-loop/', '/patterns/', '/patterns/workflow-in-an-agent-costume/',
  '/governance/', '/governance/15-make-human-oversight-real/', '/architecture/', '/architecture/003-measuring-detectors/',
  '/field-notes/', '/field-notes/009-agentic-system-design-seven-layers/', '/labs/', '/labs/three-tests-for-your-own-agent/',
  '/course/', '/course/lesson-1/', '/signal/', '/signal/003-multi-agent-decision-variable/', '/recipes/', '/recipes/001-strands-on-agentcore-runtime/',
  '/evidence/', '/evidence/failure-cases/', '/projects/', '/projects/memory-agent/',
  '/start/', '/videos/', '/topics/', '/glossary/', '/bench/', '/about/', '/manifesto/', '/404.html',
];

const axe = async (page) => {
  await page.evaluate(settlePictures);
  await page.addScriptTag({ path: AXE });
  const found = await page.evaluate(() => globalThis.axe.run(document, { resultTypes: ['violations'] }));
  return found.violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.impact}, ${v.id}: ${v.nodes.length} × ${v.nodes[0].target.join(' ').slice(0, 90)}`);
};

/** Tab from the top to the end. Whatever has the focus must be on screen, not under the menu, and visibly marked. */
const keys = (key) => async (page) => {
  const faults = new Set();
  const total = await page.evaluate(() => [...document.querySelectorAll('a[href], button, input, summary, [tabindex="0"]')].filter((e) => e.checkVisibility({ visibilityProperty: true }) && !e.closest('[inert]') && e.tabIndex >= 0).length);
  let seen = 0, last = 'the top';
  for (; seen < total + 5; seen++) {
    await page.keyboard.press(key);
    const at = await page.evaluate(async () => {
      // The page may still be moving the element into view, or changing around it.
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const e = document.activeElement;
      if (!e || e === document.body) return null;
      const stuck = window.__at === e;
      window.__at = e;
      const r = e.getBoundingClientRect(), css = getComputedStyle(e);
      const bars = e.closest('.skip-nav, .topnav, .section-anchors, .gov-bar') ? [] : [...document.querySelectorAll('.topnav, .section-anchors, .gov-bar')].filter((b) => b.offsetWidth && getComputedStyle(b).position === 'sticky').map((b) => b.getBoundingClientRect()).filter((b) => b.bottom > 0 && b.top < 120);
      return {
        stuck,
        name: (e.textContent.trim() || e.getAttribute('aria-label') || e.tagName).replace(/\s+/g, ' ').slice(0, 40),
        off: r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth || !r.width,
        under: bars.some((b) => r.bottom <= b.bottom + 1),
        marked: (css.outlineStyle !== 'none' && parseFloat(css.outlineWidth) >= 1 && !/^transparent|, 0\)$/.test(css.outlineColor)) || css.boxShadow !== 'none',
      };
    });
    if (!at) {
      if (seen < total * 0.8) faults.add(`Tab loses its place after "${last}"`);
      break;
    }
    if (at.stuck) { faults.add(`Tab does not leave "${at.name}"`); break; }
    last = at.name;
    if (at.off) faults.add(`Tab goes off screen at "${at.name}"`);
    else if (at.under) faults.add(`Tab goes under the menu at "${at.name}"`);
    if (!at.marked) faults.add(`no focus ring on "${at.name}"`);
  }
  if (seen < total * 0.8) faults.add(`Tab reached ${seen} of ${total} links and buttons`);
  return [...faults].slice(0, 8);
};

export const access = {
  jobs: ({ visit, pages, sizes, browserName }) => (pages ?? KINDS).flatMap((path) => (sizes ?? ['1440x900', '390x844']).flatMap((size) => [
    () => visit(path, size, { reducedMotion: 'reduce' }, axe),
    () => visit(path, size, { reducedMotion: 'reduce' }, keys(browserName === 'webkit' ? 'Alt+Tab' : 'Tab')),
  ])),
};
