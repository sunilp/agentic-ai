/** Grows the vine beside an article as you read. With reduced motion the stylesheet shows it complete, and this does nothing. */
import { growth } from '~/lib/vine';

let stop = () => {};

const start = () => {
  stop();
  const vine = document.querySelector<HTMLElement>('.vine');
  const text = document.querySelector<HTMLElement>('.reading__main');
  if (!vine || !text || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const page = new AbortController();
  let frame = 0;
  const grow = () => {
    frame = 0;
    const { top, height } = text.getBoundingClientRect();
    vine.style.setProperty('--g', growth(top, height, innerHeight).toFixed(4));
  };
  const soon = () => { frame ||= requestAnimationFrame(grow); };
  addEventListener('scroll', soon, { passive: true, signal: page.signal });
  addEventListener('resize', soon, { signal: page.signal });
  stop = () => { page.abort(); cancelAnimationFrame(frame); };
  grow();
};

document.addEventListener('astro:page-load', start);
document.addEventListener('astro:before-swap', () => stop());
