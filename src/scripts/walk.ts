/**
 * Turns the homepage's nine stacked places into one walk. Scrolling carries you: a place
 * holds still, then the next one opens through it. The page only follows the scroll and
 * never takes it over. If anything here fails, the stacked page comes back.
 */
import { placeAt, pointOn, spotFor, timeline, toLoad, wordsOpacity } from '~/lib/walk';

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (t: number) => t * t * (3 - 2 * t);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const phone = matchMedia('(max-width: 820px)');

/** Under this height the stage no longer fits on the screen and the places stay stacked. The same number is in walk.css. */
const LOWEST = 540;
const tooLow = () => innerHeight < LOWEST + (innerWidth > 1000 ? 68 : 0);

/**
 * Where a reader is: how far along the walk, and how many pixels past its end.
 * `foot` is where the walk's lower edge stands on the screen, for whoever reads what comes after it.
 */
interface Spot { progress: number; past: number; foot: number }

/** The walk that is on, if one is. */
let running: { where(): Spot; resize(): void; stop(): void; fail(): void } | undefined;

/** If anything fails, now or much later, the stacked page comes back. */
const safely = <A extends unknown[]>(run: (...args: A) => void) => (...args: A) => {
  try { run(...args); } catch (error) {
    running?.fail();
    console.error('The walk stopped', error);
  }
};

const saved = (): Spot | undefined => {
  const { walk, past = 0, foot = Infinity } = history.state ?? {};
  return typeof walk === 'number' ? { progress: walk, past, foot } : undefined;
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

  let [width, height, step, top, end, progress, past, foot] = [0, 0, 1, 0, 0, 0, 0, 0];
  let resting: ReturnType<typeof setTimeout>;
  let closing: ReturnType<typeof setTimeout>;
  let points: { x: number; y: number }[] = [];

  // The menu marks the place you are in. The link is found by the place's own button.
  const menu = places.map((p) => [...document.querySelectorAll<HTMLElement>('.topnav a')].filter((a) => a.getAttribute('href') === p.el.dataset.section));
  let marked = -1;
  const mark = (i: number) => {
    if (i === marked) return;
    menu[marked]?.forEach((a) => a.removeAttribute('aria-current'));
    menu[i]?.forEach((a) => a.setAttribute('aria-current', 'location'));
    marked = i;
  };

  // Letters can grow after the page has loaded: a font arrives late, or a reader makes them larger.
  const letters = new ResizeObserver(safely(() => { if (!fits()) resize(); }));

  const undo = () => {
    ending.abort();
    letters.disconnect();
    mark(-1);
    clearTimeout(resting);
    clearTimeout(closing);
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
    foot = end - scrollY;
    const near = toLoad(progress, stops, awake);
    mark(past > height / 2 ? -1 : placeAt(progress, stops));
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

  const where = (): Spot => ({ progress, past, foot });
  const goTo = (spot: Spot) => {
    // The start of the walk is also right a little above it, where a phone still shows the header.
    const above = !spot.progress && !spot.past && scrollY < top;
    if (!above) scrollTo({ top: spot.past && spot.foot < innerHeight / 2 ? end - spot.foot : top + spot.progress * step + spot.past, behavior: 'instant' });
    paint();
  };
  /** Gives the painting on screen the name the section page uses for its own, so the browser moves one into the other. */
  const moveCloser = (which: (p: (typeof places)[number]) => boolean = () => true) => {
    clearTimeout(closing);
    places.forEach((p) => p.scene.style.removeProperty('view-transition-name')); // never two at once
    const here = places.find((p) => which(p) && p.words.some((w) => w.dataset.seen !== undefined));
    here?.scene.style.setProperty('view-transition-name', 'place');
  };
  const placeSpot = (i: number): Spot => ({ progress: spotFor(i, stops), past: 0, foot: Infinity });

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
    end = walk.getBoundingClientRect().bottom + scrollY;
    height = places[0].scene.offsetHeight;
    points = places.map((p) => pointOn(p.through, p.centre, width, height));
    places.forEach((p, i) => { p.painting.style.transformOrigin = `${points[i].x}px ${points[i].y}px`; });
    return 'on';
  };

  // Astro keeps the scroll position of every page you leave, but puts it back before the walk
  // has its height. So the walk keeps its own place in the same history entry.
  const remember = () => {
    clearTimeout(resting);
    try { history.replaceState({ ...history.state, walk: progress, past, foot }, ''); } catch { /* the browser may refuse; Back then starts from its own guess */ }
  };

  const fromHash = () => {
    const i = places.findIndex((p) => p.el.id === location.hash.slice(1));
    return i < 0 ? undefined : placeSpot(i);
  };

  const resize = () => {
    const same = stage.offsetWidth === width && Math.abs(stage.offsetHeight * (phone.matches ? 0.8 : 0.95) - step) < 1;
    const pinned = parseFloat(getComputedStyle(stage).top) || 0;
    if (same && pinned + stage.offsetHeight <= innerHeight + 1 && fits()) return;
    const spot = where();
    const how = measure();
    if (how !== 'on') { unfold(how); return; }
    goTo(spot);
  };

  /** Back to the stacked page, and to the same place on it. */
  const unfold = (how?: 'low' | 'below') => {
    const here = places[stops.findLastIndex((s) => progress >= s.at - 0.5)]?.el;
    const was = walk.getBoundingClientRect().bottom;
    undo();
    if (how === 'below') walk.dataset.walk = 'below';
    if (past) scrollBy({ top: walk.getBoundingClientRect().bottom - was, behavior: 'instant' });
    else here?.scrollIntoView({ behavior: 'instant' });
    wait(walk);
  };

  const arrive = from ?? saved() ?? fromHash();
  const back = whereItStood();
  running = { where, resize, stop: undo, fail: undo };
  walk.dataset.walk = 'on';
  const how = measure();
  if (how !== 'on') {
    undo();
    if (how === 'below') walk.dataset.walk = 'below';
    back();
    wait(walk);
    return;
  }
  places.forEach((p) => p.words.forEach((w) => letters.observe(w)));
  // An address can also point below the walk, which has just made the page longer.
  const below = () => { const e = document.getElementById(location.hash.slice(1)); return e && !walk.contains(e) ? e : null; };
  const target = arrive ? null : below();
  const land = () => { if (arrive) goTo(arrive); else { target?.scrollIntoView({ behavior: 'instant' }); paint(); } };
  land();
  running.fail = unfold;
  if (!from && saved()) {
    // Coming back from a section, its painting moves away again.
    moveCloser();
    closing = setTimeout(() => moveCloser(() => false), 1000);
  }

  let frame = 0;
  addEventListener('scroll', () => {
    frame ||= requestAnimationFrame(safely(() => { frame = 0; if (!signal.aborted) paint(); }));
    clearTimeout(resting);
    resting = setTimeout(remember, 150);
  }, { passive: true, signal });

  // The first sign of a reader fetches the next painting, once the first view has all it needs.
  const wake = safely(() => {
    if (signal.aborted) return;
    if (document.readyState !== 'complete') { addEventListener('load', wake, { once: true, signal }); return; }
    awake = true;
    paint();
  });
  for (const type of ['pointermove', 'wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(type, wake, { once: true, passive: true, signal });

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
    if (spot) goTo(spot); else below()?.scrollIntoView({ behavior: 'instant' });
  }), { signal });

  document.addEventListener('astro:before-preparation', (e) => {
    const { navigationType, to } = e as Event & { navigationType?: string; to?: URL };
    // On Back and Forward the history entry has already changed, and this is not ours to write to.
    if (navigationType === 'traverse') clearTimeout(resting);
    else remember();
    moveCloser((p) => !!to && p.el.querySelector<HTMLAnchorElement>('.btn')?.pathname === to.pathname);
  }, { signal });

  // The browser scrolls to an address's #place once more when the page has loaded. Stand still through that.
  if ((arrive || target) && document.readyState !== 'complete') {
    addEventListener('load', () => setTimeout(safely(() => { if (!moved && !signal.aborted) land(); })), { once: true, signal });
  }
};

/** Whether anyone is here: a mouse that moves is enough. It only decides what to fetch. */
let awake = false;

/** Whether the reader has done anything on this page yet. Until then it may still settle: letters arrive, and the browser scrolls to a #place once more. */
let moved = false;
for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(type, () => { moved = true; }, { passive: true });

/** Where this page opens: at the place in the address, or where you left it. */
let opened: { place?: Element; y: number } | undefined;
const opening = () => {
  const [now, left] = [scrollY, Number(history.state?.scrollY) || 0];
  const place = document.getElementById(location.hash.slice(1));
  return place && (!left || Math.abs(place.getBoundingClientRect().top) < 120) ? { place, y: now } : { y: left || now };
};

/** Trying the walk makes the page shorter, and the browser moves it. This remembers how to put it back when the places stay stacked. */
const whereItStood = () => {
  const { place, y } = moved ? { y: scrollY } : (opened ??= opening());
  return () => {
    if (place) place.scrollIntoView({ behavior: 'instant' });
    else scrollTo({ top: y, behavior: 'instant' });
  };
};

/** Where you are on the stacked page, in terms of the walk. */
const fromStack = (walk: HTMLElement): Spot | undefined => {
  const places = [...walk.querySelectorAll<HTMLElement>('[data-place]')];
  const i = places.findLastIndex((p) => p.getBoundingClientRect().top < innerHeight * 0.4);
  if (scrollY < 40 || i < 1) return undefined;
  const { stops } = timeline(places.map((p) => Number(p.dataset.hold)));
  const foot = walk.getBoundingClientRect().bottom;
  return { progress: spotFor(i, stops), past: i === places.length - 1 ? Math.max(0, innerHeight - foot) : 0, foot };
};

/** While the places are stacked, keeps an eye on where you are, for when the walk can start again. */
let waiting: AbortController | undefined;
let left: Spot | undefined;
let stackedAt = 0;
const wait = (walk: HTMLElement) => {
  waiting?.abort();
  waiting = new AbortController();
  stackedAt = innerWidth;
  left = fromStack(walk);
  // Once the phone has turned, the old scroll position means another place. Only count what came before.
  addEventListener('scroll', () => { if (innerWidth === stackedAt) left = fromStack(walk); }, { passive: true, signal: waiting.signal });
};

const start = safely((from?: Spot) => {
  const walk = document.querySelector<HTMLElement>('#walk');
  if (!walk || walk.dataset.walk === 'on') return;
  running?.stop();
  waiting?.abort();
  if (tooLow()) { delete walk.dataset.walk; wait(walk); return; }
  begin(walk, from ?? (saved() || location.hash ? undefined : fromStack(walk)));
});

/** A phone turned back upright, or a window made taller: the walk can start again. */
let triedAt = 0;
const resized = safely(() => {
  if (running) { running.resize(); return; }
  const walk = document.querySelector<HTMLElement>('#walk');
  // Only when it may work this time. A phone also calls this whenever its address bar slides away.
  if (!walk || tooLow() || (walk.dataset.walk === 'below' && innerWidth === triedAt)) { stackedAt = innerWidth; return; }
  const y = scrollY;
  start(left ?? { progress: 0, past: 0, foot: Infinity });
  triedAt = running ? 0 : innerWidth; // the width it did not fit at
  if (!running) scrollTo({ top: y, behavior: 'instant' });
});

start();
// Safari tells of a new window size before its own measures follow, so look once it has drawn it.
let turning = 0;
addEventListener('resize', () => { cancelAnimationFrame(turning); turning = requestAnimationFrame(() => { turning = requestAnimationFrame(resized); }); });
calm.addEventListener('change', () => { const spot = running?.where(); running?.stop(); if (spot) start(spot); });
document.addEventListener('astro:after-swap', () => start());
document.addEventListener('astro:page-load', () => start());
document.addEventListener('astro:before-swap', () => { running?.stop(); waiting?.abort(); moved = awake = false; opened = undefined; });
