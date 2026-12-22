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

/** Under this height the stage no longer fits on the screen and the places stay stacked. The same number is in walk.css. */
const LOWEST = 540;

/** Where a reader is: how far along the walk, and how many pixels below its end. */
interface Spot { progress: number; past: number }

/** The walk that is on, if one is. */
let running: { where(): Spot; resize(): void; stop(): void } | undefined;

/** If anything fails, now or much later, the stacked page comes back. */
const safely = <A extends unknown[]>(run: (...args: A) => void) => (...args: A) => {
  try { run(...args); } catch (error) {
    running?.stop();
    console.error('The walk stopped', error);
  }
};

const saved = (): Spot | undefined => {
  const { walk, past = 0 } = history.state ?? {};
  return typeof walk === 'number' ? { progress: walk, past } : undefined;
};

const begin = (walk: HTMLElement, from?: Spot) => {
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

  let [width, height, step, top, progress, past] = [0, 0, 1, 0, 0, 0];
  let resting: ReturnType<typeof setTimeout>;
  let points: { x: number; y: number }[] = [];

  // Letters can grow after the page has loaded: a font arrives late, or a reader makes them larger.
  const letters = new ResizeObserver(safely(() => { if (!fits()) resize(); }));

  const undo = () => {
    ending.abort();
    letters.disconnect();
    clearTimeout(resting);
    delete walk.dataset.walk;
    walk.removeAttribute('style');
    places.forEach(({ el, scene, painting, pillars, words }) => {
      delete el.dataset.near;
      [scene, ...pillars, ...words].forEach((e) => e.removeAttribute('style'));
      words.forEach((w) => delete w.dataset.seen);
      ['--zoom', 'transform-origin'].forEach((name) => painting.style.removeProperty(name));
    });
    running = undefined;
  };

  const paint = () => {
    progress = clamp((scrollY - top) / step, 0, total);
    past = Math.max(0, scrollY - top - total * step);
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

  const goTo = (spot: Spot) => {
    scrollTo({ top: top + spot.progress * step + spot.past, behavior: 'instant' });
    paint();
  };
  /** Gives the painting on screen the name the section page uses for its own, so the browser moves one into the other. */
  const moveCloser = (which: (p: (typeof places)[number]) => boolean = () => true) => {
    const here = places.find((p) => which(p) && p.words.some((w) => w.dataset.seen !== undefined));
    here?.scene.style.setProperty('view-transition-name', 'place');
    return here;
  };
  const placeSpot = (i: number): Spot => ({ progress: spotFor(i, stops), past: 0 });

  const fits = () => places.every((p) => p.words.every((e) => e.offsetTop >= 0 && e.offsetTop + e.offsetHeight <= stage.offsetHeight + 1));

  /** Lays the walk out. Says no when the stage or some of its words would not fit on this screen. */
  const measure = (): 'on' | 'low' | 'below' => {
    const [w, h] = [stage.offsetWidth, stage.offsetHeight];
    const pinned = parseFloat(getComputedStyle(stage).top) || 0;
    // A scene that is not near has no height, and the last card none of its pictures.
    [places[0], places[last]].forEach((p) => p.el.toggleAttribute('data-near', true));
    if (!fits()) return 'below';
    if (pinned + h > innerHeight + 1) return 'low';
    width = w;
    step = h * (phone.matches ? 0.8 : 0.95);
    walk.style.height = `${total * step + h}px`;
    top = Math.max(0, walk.getBoundingClientRect().top + scrollY - pinned);
    height = places[0].scene.offsetHeight;
    points = places.map((p) => pointOn(p.through, p.centre, width, height));
    places.forEach((p, i) => { p.painting.style.transformOrigin = `${points[i].x}px ${points[i].y}px`; });
    return 'on';
  };

  // Astro keeps the scroll position of every page you leave, but puts it back before the walk
  // has its height. So the walk keeps its own place in the same history entry.
  const remember = () => {
    clearTimeout(resting);
    try { history.replaceState({ ...history.state, walk: progress, past }, ''); } catch { /* the browser may refuse; Back then starts from its own guess */ }
  };

  const fromHash = () => {
    const i = places.findIndex((p) => p.el.id === location.hash.slice(1));
    return i < 0 ? undefined : placeSpot(i);
  };

  const resize = () => {
    const same = stage.offsetWidth === width && Math.abs(stage.offsetHeight * (phone.matches ? 0.8 : 0.95) - step) < 1;
    const pinned = parseFloat(getComputedStyle(stage).top) || 0;
    if (same && pinned + stage.offsetHeight <= innerHeight + 1 && fits()) return;
    const spot = { progress, past };
    const how = measure();
    if (how === 'on') { goTo(spot); return; }
    // Stay in the same place on the stacked page.
    const here = places[stops.findLastIndex((s) => progress >= s.at - 0.5)]?.el;
    const end = walk.getBoundingClientRect().bottom;
    undo();
    if (how === 'below') walk.dataset.walk = 'below';
    if (spot.past) scrollBy({ top: walk.getBoundingClientRect().bottom - end, behavior: 'instant' });
    else here?.scrollIntoView({ behavior: 'instant' });
    wait(walk);
  };

  const arrive = from ?? saved() ?? fromHash();
  running = { where: () => ({ progress, past }), resize, stop: undo };
  walk.dataset.walk = 'on';
  const how = measure();
  if (how !== 'on') {
    undo();
    if (how === 'below') walk.dataset.walk = 'below';
    wait(walk);
    return;
  }
  places.forEach((p) => p.words.forEach((w) => letters.observe(w)));
  if (arrive) goTo(arrive); else paint();
  if (!from && saved()) {
    // Coming back from a section, its painting moves away again.
    const here = moveCloser();
    setTimeout(() => here?.scene.style.removeProperty('view-transition-name'), 1000);
  }

  let frame = 0;
  addEventListener('scroll', () => {
    frame ||= requestAnimationFrame(safely(() => { frame = 0; if (!signal.aborted) paint(); }));
    clearTimeout(resting);
    resting = setTimeout(remember, 150);
  }, { passive: true, signal });

  // Keyboards reach every place, also the ones not on screen: focus walks you there.
  walk.addEventListener('focusin', safely((e: FocusEvent) => {
    const target = e.target as HTMLElement;
    const words = target.closest<HTMLElement>('[data-words]');
    if (!words || !target.matches(':focus-visible') || Number(words.style.opacity) > 0.98) return;
    goTo(placeSpot(places.findIndex((p) => p.words.includes(words))));
  }), { signal });

  // A new #place walks you there. Back to an address you have been at takes you to where you stood.
  addEventListener('hashchange', safely(() => {
    const spot = saved() ?? fromHash();
    if (spot) goTo(spot);
  }), { signal });

  document.addEventListener('astro:before-preparation', (e) => {
    const { navigationType, to } = e as Event & { navigationType?: string; to?: URL };
    // On Back and Forward the history entry has already changed, and this is not ours to write to.
    if (navigationType === 'traverse') clearTimeout(resting);
    else remember();
    moveCloser((p) => !!to && p.el.querySelector<HTMLAnchorElement>('.btn')?.pathname === to.pathname);
  }, { signal });

  // The browser scrolls to an address's #place once more when the page has loaded. Stand still through that.
  if (arrive && document.readyState !== 'complete') {
    let moved = false;
    for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(type, () => { moved = true; }, { once: true, passive: true, signal });
    addEventListener('load', () => setTimeout(safely(() => { if (!moved && !signal.aborted) goTo(arrive); })), { once: true, signal });
  }
};

/** Where you are on the stacked page, in terms of the walk. */
const fromStack = (walk: HTMLElement): Spot | undefined => {
  const places = [...walk.querySelectorAll<HTMLElement>('[data-place]')];
  const i = places.findLastIndex((p) => p.getBoundingClientRect().top < innerHeight * 0.4);
  if (scrollY < 40 || i < 1) return undefined;
  const { stops } = timeline(places.map((p) => Number(p.dataset.hold)));
  const past = i === places.length - 1 ? Math.max(0, innerHeight - walk.getBoundingClientRect().bottom) : 0;
  return { progress: spotFor(i, stops), past };
};

/** While the places are stacked, keeps an eye on where you are, for when the walk can start again. */
let waiting: AbortController | undefined;
let left: Spot | undefined;
const wait = (walk: HTMLElement) => {
  waiting?.abort();
  waiting = new AbortController();
  const width = innerWidth;
  left = fromStack(walk);
  // Once the phone has turned, the old scroll position means another place. Only count what came before.
  addEventListener('scroll', () => { if (innerWidth === width) left = fromStack(walk); }, { passive: true, signal: waiting.signal });
};

const start = safely((from?: Spot) => {
  const walk = document.querySelector<HTMLElement>('#walk');
  if (!walk || walk.dataset.walk === 'on') return;
  running?.stop();
  waiting?.abort();
  begin(walk, from ?? (saved() || location.hash ? undefined : fromStack(walk)));
});

/** A phone turned back upright, or a window made taller: the walk can start again. */
let triedAt = 0;
const resized = safely(() => {
  if (running) { running.resize(); return; }
  const walk = document.querySelector<HTMLElement>('#walk');
  const stuck = innerWidth > 1000 ? 68 : 0;
  // Only when it may work this time. A phone also calls this whenever its address bar slides away.
  if (!walk || innerHeight < LOWEST + stuck || (walk.dataset.walk === 'below' && innerWidth === triedAt)) return;
  triedAt = innerWidth;
  const y = scrollY;
  start(left ?? { progress: 0, past: 0 });
  if (!running) scrollTo({ top: y, behavior: 'instant' });
});

start();
addEventListener('resize', resized);
calm.addEventListener('change', () => { const spot = running?.where(); running?.stop(); if (spot) start(spot); });
document.addEventListener('astro:after-swap', () => start());
document.addEventListener('astro:page-load', () => start());
document.addEventListener('astro:before-swap', () => { running?.stop(); waiting?.abort(); });
