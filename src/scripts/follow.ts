/**
 * Marks the section you are reading in every list of section links that matches `lists`:
 * the last one whose heading has passed the upper third of the screen.
 * Links carry the heading's id in data-anchor.
 */
export const follow = (lists: string, moved?: (list: Element, link: HTMLAnchorElement) => void) => {
  const mark = () => document.querySelectorAll(lists).forEach((list) => {
    const links = [...list.querySelectorAll<HTMLAnchorElement>('[data-anchor]')];
    const passed = (l: HTMLAnchorElement) => (document.getElementById(l.dataset.anchor!)?.getBoundingClientRect().top ?? Infinity) < innerHeight * 0.33;
    const link = links.findLast(passed);
    if (link?.hasAttribute('aria-current')) return;
    links.forEach((l) => l.removeAttribute('aria-current'));
    link?.setAttribute('aria-current', 'location');
    if (link) moved?.(list, link);
  });

  let frame = 0;
  addEventListener('scroll', () => { frame ||= requestAnimationFrame(() => { frame = 0; mark(); }); }, { passive: true });
  addEventListener('resize', mark);
  document.addEventListener('astro:page-load', mark);
};
