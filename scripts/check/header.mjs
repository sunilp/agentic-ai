/** The header, the phone menu and the bar that stays on screen. */
const SECTIONS = ['Book', 'Patterns', 'Governance', 'Architecture', 'Field notes', 'Labs', 'Course'];
const ALSO = ['Start', 'Signal', 'Videos', 'Topics', 'Glossary', 'Evidence', 'Recipes', 'Bench', 'About'];
const missing = (want, got) => want.filter((w) => !got.includes(w));

const current = (want) => async (page) => {
  const got = await page.$$eval('header nav[aria-label="Primary"] [aria-current="page"]', (a) => a.map((x) => x.textContent.trim()));
  return got.join() === want ? [] : [`current section is "${got.join()}", not "${want}"`];
};

const wideMenu = async (page) => {
  const seen = await page.evaluate(() => [...document.querySelectorAll('header a, header button')]
    .filter((e) => e.checkVisibility()).map((e) => ({ name: e.getAttribute('aria-label') ?? e.textContent.trim(), ...e.getBoundingClientRect().toJSON() })));
  const names = seen.map((s) => s.name);
  const faults = missing([...SECTIONS, 'Search the Lab', 'Subscribe'], names).map((m) => `menu has no ${m}`);
  const header = await page.$eval('header', (h) => h.getBoundingClientRect().height);
  if (Math.abs(header - 68) > 1) faults.push(`header is ${header}px high, not 68`);
  seen.filter((s) => s.bottom > header || s.height > 60).forEach((s) => faults.push(`${s.name} wraps or spills`));
  const row = seen.sort((a, b) => a.left - b.left);
  row.forEach((s, i) => { if (row[i + 1] && s.right > row[i + 1].left + 0.5) faults.push(`${s.name} runs into ${row[i + 1].name}`); });
  const room = page.viewportSize().width - row.at(-1).right;
  if (room < 18) faults.push(`menu ends ${Math.round(room)}px from the edge`);
  return faults;
};

const phoneMenu = async (page) => {
  await page.click('header summary');
  const names = await page.$$eval('header details a', (a) => a.filter((x) => x.checkVisibility()).map((x) => (x.querySelector('[data-label]') ?? x).textContent.trim()));
  const faults = missing([...SECTIONS, ...ALSO, 'Subscribe'], names).map((m) => `phone menu has no ${m}`);
  await page.keyboard.press('Escape');
  if (await page.$eval('header details', (d) => d.open)) faults.push('Escape does not close the menu');
  return faults;
};

/** A link inside the page must leave its heading clear of everything that stays on screen. */
const anchor = async (page) => {
  const id = await page.evaluate(() => {
    const links = [...document.querySelectorAll('.section-anchors a, .gov-rail .gov-nav__sections a, .chapter-sidebar a')]
      .filter((a) => a.checkVisibility() && a.hash && document.getElementById(a.hash.slice(1)));
    links[Math.min(2, links.length - 1)]?.click();
    return links[Math.min(2, links.length - 1)]?.hash.slice(1);
  });
  if (!id) return ['no link to a heading on this page'];
  await page.waitForTimeout(700);
  return page.evaluate((id) => {
    const top = document.getElementById(id).getBoundingClientRect().top;
    const stuck = [...document.querySelectorAll('header, .section-anchors')].filter((e) => getComputedStyle(e).position === 'sticky' && e.getBoundingClientRect().top < 200)
      .reduce((b, e) => Math.max(b, e.getBoundingClientRect().bottom), 0);
    return top >= stuck && top < innerHeight / 2 ? [] : [`#${id} lands at ${Math.round(top)}px, under a bar that ends at ${Math.round(stuck)}px`];
  }, id);
};

const search = async (page) => {
  await page.click('[data-open-search]');
  const opened = await page.waitForSelector('#cmdk-input', { timeout: 4000 }).then(() => true, () => false);
  return opened ? [] : ['Search opens nothing'];
};

const coin = async (page) => {
  const faults = [];
  const img = await page.$('header .coin img');
  if (!img) return ['no coin in the header'];
  const side = (where) => page.$$eval(`${where} .coin img`, (all) => all.map((i) => +getComputedStyle(i).opacity).join());
  await page.waitForTimeout(1900);
  if (await side('header') !== '1,0') faults.push(`the coin rests on the wrong side: ${await side('header')}`);
  await page.hover('header a.brand');
  await page.waitForTimeout(1000);
  if (await side('header') !== '0,1') faults.push('the header coin does not turn when touched');
  await page.click('footer .coin-turn').catch(() => faults.push('no coin to turn in the footer'));
  await page.waitForTimeout(1000);
  if (await side('footer') !== '0,1') faults.push(`a turned coin shows ${await side('footer')}`);
  if (!await page.$('footer .coin-turn.is-turned')) faults.push('the footer coin does not turn');
  // Go to another page and turn it again: the listener must survive the page change.
  await page.evaluate(() => scrollTo(0, 0));
  await page.click('header a[href="/labs/"]');
  await page.waitForURL('**/labs/');
  await page.waitForTimeout(500);
  await page.click('footer .coin-turn');
  if (!await page.$('footer .coin-turn.is-turned')) faults.push('the coin stops turning after a page change');
  return faults;
};

export const header = {
  jobs: ({ visit }) => [
    () => visit('/governance/15-make-human-oversight-real/', '1440x900', {}, current('Governance')),
    () => visit('/course/', '1440x900', {}, current('Course')),
    () => visit('/projects/memory-agent/', '1440x900', {}, current('Book')),
    () => visit('/bench/', '1440x900', {}, current('')),
    ...['1001x700', '1024x768', '1190x800', '1440x900', '1920x1080'].map((s) => () => visit('/patterns/', s, {}, wideMenu)),
    ...['1000x700', '390x844', '360x740'].map((s) => () => visit('/patterns/', s, {}, phoneMenu)),
    ...['/labs/three-tests-for-your-own-agent/', '/architecture/001-the-control-plane/'].flatMap((p) => ['1440x900', '390x844'].map((s) => () => visit(p, s, {}, anchor))),
    () => visit('/governance/15-make-human-oversight-real/', '1440x900', {}, anchor),
    ...['1440x900', '390x844'].map((s) => () => visit('/about/', s, {}, search)),
    () => visit('/about/', '1440x900', {}, coin),
  ],
};
