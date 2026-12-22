/**
 * Turns the homepage's nine stacked places into one walk. Scrolling carries you: a place
 * holds still, then the next one opens through it. The page only follows the scroll and
 * never takes it over. If anything here fails, the stacked page comes back.
 */
import { pointOn, spotFor, timeline, toLoad, wordsOpacity } from '~/lib/walk';

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (t: number) => t * t * (3 - 2 * t);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const phone = matchMedia('(max-width: 820px)');

/** Undoes everything a start did. Set while a walk is on. */
let stop: (() => void) | undefined;

const begin = (walk: HTMLElement) => {
  const stage = walk.querySelector<HTMLElement>('.walk__stage')!;
  const places = [...walk.querySelectorAll<HTMLElement>('[data-place]')].map((el) => ({
    el,
    scene: el.querySelector<HTMLElement>('.scene')!,
    painting: el.querySelector<HTMLElement>('.painting img')!,
    pillars: [...el.querySelectorAll<HTMLElement>('.pillar img')],
    words: [...el.querySelectorAll<HTMLElement>('[data-words]')],
    through: el.dataset.through!.split(' ').map(Number),
    centre: Number(el.dataset.centre),
  }));
  const { stops, total } = timeline(places.map((p) => Number(p.el.dataset.hold)));
  const last = places.length - 1;
  const ending = new AbortController();
  const { signal } = ending;

  let [width, height, step, top, progress] = [0, 0, 1, 0, 0];
  let points: { x: number; y: number }[] = [];

  const undo = () => {
    ending.abort();
    clearTimeout(resting);
    delete walk.dataset.walk;
    walk.removeAttribute('style');
    places.forEach(({ el, scene, painting, pillars, words }) => {
      delete el.dataset.near;
      [scene, ...pillars, ...words].forEach((e) => e.removeAttribute('style'));
      words.forEach((w) => delete w.dataset.seen);
      ['--zoom', 'transform-origin'].forEach((name) => painting.style.removeProperty(name));
    });
    stop = undefined;
  };

  const paint = () => {
    progress = clamp((scrollY - top) / step, 0, total);
    const near = toLoad(progress, stops);
    places.forEach(({ el, scene, painting, pillars, words }, i) => {
      const s = stops[i];
      const open = i ? clamp(progress - (s.at - 1)) : 1;
      const leave = clamp(progress - (s.at + s.hold));
      const seen = open > 0 && (leave < 1 || i === last);
      el.toggleAttribute('data-near', near.includes(i));
      scene.style.visibility = seen ? 'visible' : 'hidden';

      if (seen && calm.matches) {
        scene.style.opacity = `${clamp((open - 0.3) / 0.4)}`;
      } else if (seen) {
        const drift = 1 + (i ? 0.05 * open : 0) + 0.04 * clamp(progress - s.at, 0, s.hold);
        painting.style.setProperty('--zoom', (drift * (1 + leave * leave * 2.7)).toFixed(4));
        if (open < 1) {
          // The next place opens from the point you are walking to in this one.
          const { x, y } = points[i - 1];
          const q = ease(open) ** 1.5;
          const reach = Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) * 1.45 * q;
          const hole = `radial-gradient(ellipse ${(reach * (0.6 + 0.4 * q)).toFixed(1)}px ${reach.toFixed(1)}px at ${x.toFixed(1)}px ${y.toFixed(1)}px, #000 66%, transparent 100%)`;
          scene.style.setProperty('-webkit-mask-image', hole);
          scene.style.setProperty('mask-image', hole);
        } else {
          scene.style.removeProperty('-webkit-mask-image');
          scene.style.removeProperty('mask-image');
        }
        // The near pillar is closest to you, so it goes past fastest.
        const slip = (1 - ease(open)) * 0.1 + leave * 0.75;
        pillars.forEach((pillar) => {
          pillar.style.setProperty('--slip', `${(slip * width).toFixed(1)}px`);
          pillar.style.setProperty('--near', (1 + leave * 1.5).toFixed(3));
        });
      }

      words.forEach((w) => {
        const opacity = wordsOpacity(w.dataset.words as Parameters<typeof wordsOpacity>[0], progress, s);
        w.style.opacity = opacity.toFixed(3);
        w.toggleAttribute('data-seen', opacity > 0.5);
      });
    });
  };

  const goTo = (p: number) => {
    scrollTo({ top: top + p * step, behavior: 'instant' });
    paint();
  };

  const measure = () => {
    const [w, h] = [stage.offsetWidth, stage.offsetHeight];
    // On a small phone held sideways the stage is taller than the screen. Stay stacked there.
    if (h > innerHeight) return false;
    const pinned = parseFloat(getComputedStyle(stage).top) || 0;
    width = w;
    step = h * (phone.matches ? 0.8 : 0.95);
    walk.style.height = `${total * step + h}px`;
    top = Math.max(0, walk.getBoundingClientRect().top + scrollY - pinned);
    places[0].el.toggleAttribute('data-near', true); // a scene that is not near has no height
    height = places[0].scene.offsetHeight;
    points = places.map((p) => pointOn(p.through, p.centre, width, height));
    places.forEach((p, i) => { p.painting.style.transformOrigin = `${points[i].x}px ${points[i].y}px`; });
    return true;
  };

  // Astro keeps the scroll position of every page you leave, but puts it back before the walk
  // has its height. So the walk keeps its own place in the same history entry.
  let resting: ReturnType<typeof setTimeout>;
  const remember = () => {
    try { history.replaceState({ ...history.state, walk: progress }, ''); } catch { /* the browser may refuse; Back then starts from its own guess */ }
  };

  /** Gives the painting on screen the name the section page uses for its own, so the browser moves one into the other. */
  const moveCloser = (which: (p: (typeof places)[number]) => boolean = () => true) => {
    const here = places.find((p) => which(p) && p.words.some((w) => w.dataset.seen !== undefined));
    here?.scene.style.setProperty('view-transition-name', 'place');
    return here;
  };

  const fromHash = () => places.findIndex((p) => p.el.id === location.hash.slice(1));
  /** Where you already are on the stacked page, if you scrolled before the walk was ready. */
  const fromScroll = () => places.reduce((n, p, i) => (p.el.getBoundingClientRect().top < innerHeight * 0.4 ? i : n), 0);

  let arrive: number | undefined = history.state?.walk;
  if (typeof arrive !== 'number') {
    const place = fromHash() >= 0 ? fromHash() : scrollY > 40 ? fromScroll() : 0;
    arrive = place > 0 ? spotFor(place, stops) : undefined;
  }

  walk.dataset.walk = 'on';
  if (!measure()) { undo(); return; }
  if (arrive === undefined) paint(); else goTo(arrive);
  if (history.state?.walk !== undefined) {
    // Coming back from a section, its painting moves away again.
    const here = moveCloser();
    setTimeout(() => here?.scene.style.removeProperty('view-transition-name'), 1000);
  }

  let frame = 0;
  addEventListener('scroll', () => {
    frame ||= requestAnimationFrame(() => { frame = 0; if (!signal.aborted) paint(); });
    clearTimeout(resting);
    resting = setTimeout(remember, 150);
  }, { passive: true, signal });

  addEventListener('resize', () => {
    if (stage.offsetWidth === width && Math.abs(stage.offsetHeight * (phone.matches ? 0.8 : 0.95) - step) < 1) return;
    const p = progress;
    if (measure()) goTo(p); else undo();
  }, { signal });

  // Keyboards reach every place, also the ones not on screen: focus walks you there.
  walk.addEventListener('focusin', (e) => {
    const target = e.target as HTMLElement;
    const words = target.closest<HTMLElement>('[data-words]');
    if (!words || !target.matches(':focus-visible') || Number(words.style.opacity) > 0.98) return;
    goTo(spotFor(places.findIndex((p) => p.words.includes(words)), stops));
  }, { signal });

  addEventListener('hashchange', () => { if (fromHash() >= 0) goTo(spotFor(fromHash(), stops)); }, { signal });
  document.addEventListener('astro:before-preparation', (e) => {
    const { navigationType, to } = e as Event & { navigationType?: string; to?: URL };
    // On Back and Forward the history entry has already changed, and this is not ours to write to.
    if (navigationType !== 'traverse') remember();
    moveCloser((p) => !!to && p.el.querySelector<HTMLAnchorElement>('.btn')?.pathname === to.pathname);
  }, { signal });

  // The browser scrolls to an address's #place once more when the page has loaded. Stand still through that.
  if (arrive !== undefined && document.readyState !== 'complete') {
    const spot = arrive;
    let moved = false;
    for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(type, () => { moved = true; }, { once: true, passive: true, signal });
    addEventListener('load', () => setTimeout(() => { if (!moved && !signal.aborted) goTo(spot); }), { once: true, signal });
  }
  return undo;
};

const start = () => {
  const walk = document.querySelector<HTMLElement>('#walk');
  if (!walk || walk.dataset.walk === 'on') return;
  stop?.();
  try {
    stop = begin(walk);
  } catch (error) {
    // Put the stacked page back exactly as it was.
    delete walk.dataset.walk;
    walk.removeAttribute('style');
    walk.querySelectorAll<HTMLElement>('.scene, .pillar img, [data-words]').forEach((e) => { e.removeAttribute('style'); delete e.dataset.seen; });
    walk.querySelectorAll<HTMLElement>('.painting img').forEach((e) => { e.style.removeProperty('--zoom'); e.style.removeProperty('transform-origin'); });
    console.error('The walk could not start', error);
  }
};

start();
document.addEventListener('astro:after-swap', start);
document.addEventListener('astro:page-load', start);
document.addEventListener('astro:before-swap', () => stop?.());
