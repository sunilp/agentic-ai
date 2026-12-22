/** Tables, code and wide drawings that scroll sideways can also be scrolled from the keyboard. Those that fit are left out of the Tab order. */
const CAN_SCROLL = 'main :is(pre, table, .architecture, .gov-table-wrap, .gov-figure)';

const mark = () => document.querySelectorAll<HTMLElement>(CAN_SCROLL).forEach((e) => {
  const scrolls = e.scrollWidth > e.clientWidth + 1 && ['auto', 'scroll'].includes(getComputedStyle(e).overflowX);
  if (scrolls && !e.hasAttribute('tabindex')) { e.tabIndex = 0; e.dataset.scroller = ''; }
  else if (!scrolls && 'scroller' in e.dataset) { e.removeAttribute('tabindex'); delete e.dataset.scroller; }
});

document.addEventListener('astro:page-load', mark);
addEventListener('resize', mark);
