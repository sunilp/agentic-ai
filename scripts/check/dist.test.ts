import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { forMachines, inspect, oldLabels } from './dist.mjs';

const made: string[] = [];
/** A small built site: a home page and one more page, with `extra` files on top. */
const site = (body: string, extra: Record<string, string> = {}, head = '') => {
  const dir = mkdtempSync(join(tmpdir(), 'dist-'));
  made.push(dir);
  const files = { 'index.html': `<!doctype html><html><head>${head}</head><body><main>${body}</main></body></html>`, 'book/index.html': '<!doctype html><h1>Book</h1><h2 id="part-1">Build</h2>', 'a.png': 'x', ...extra };
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
};
afterEach(() => made.splice(0).forEach((d) => rmSync(d, { recursive: true })));

const SITE = 'https://agenticlab.sunilprakash.com';
const good = '<h1>Home</h1><a href="/book/#part-1">Book</a><img src="/a.png" alt="">';

describe('the built-site check', () => {
  it('passes a sound site', () => {
    expect(inspect(site(good, {}, `<meta property="og:image" content="${SITE}/a.png">`))).toEqual([]);
  });

  it.each([
    ['a missing share picture', good, `<meta property="og:image" content="${SITE}/b.png">`, 'share picture /b.png is missing'],
    ['a missing picture', `${good}<img src="/b.png" alt="">`, '', 'picture /b.png is missing'],
    ['a missing picture in a set', `${good}<picture><source srcset="/a.png 1x, /b.webp 2x"></picture>`, '', 'picture /b.webp is missing'],
    ['a missing picture in a set without spaces', `${good}<picture><source srcset="/a.png 1x,/b.webp 2x"></picture>`, '', 'picture /b.webp is missing'],
    ['a missing picture in a style on the page', good, '<style>.a{background:url(/b.webp)}</style>', 'picture /b.webp is missing'],
    ['a link to nowhere', `${good}<a href="/gone/">x</a>`, '', 'link to /gone/ leads nowhere'],
    ['a full link to nowhere', `${good}<a href="${SITE}/gone/">x</a>`, '', 'link to /gone/ leads nowhere'],
    ['a link to a missing place on a page', `${good}<a href="/book/#part-9">x</a>`, '', 'link to /book/#part-9: no such place on the page'],
    ['a link to a missing place on this page', `${good}<a href="#top-9">x</a>`, '', 'link to /#top-9: no such place on the page'],
    ['two main headings', `${good}<h1>Again</h1>`, '', '2 main headings'],
    ['no main heading', '<p>x</p>', '', '0 main headings'],
    ['a picture without alt', `<h1>x</h1><img src="/a.png">`, '', 'picture /a.png has no alt text'],
    ['the old brick colour', `${good}<p style="color:#9B4A3F">x</p>`, '', 'the old brick colour'],
    ['capital labels', good, '<style>.a{text-transform:uppercase}</style>', 'capitals by stylesheet'],
  ])('finds %s', (_, body, head, fault) => {
    expect(inspect(site(body, {}, head))).toEqual([`/: ${fault}`]);
  });

  it.each([
    ['a middle dot in a label', `${good}<p>Book · Free</p>`, 'Book · Free'],
    ['an arrow on a link', `${good}<a href="/book/">Next →</a>`, 'Next →'],
  ])('notes %s', (_, body, label) => {
    expect(oldLabels(site(body))).toEqual([`/: old style label: "${label}"`]);
  });

  it('never stops a publish because of the words in a title', () => {
    expect(inspect(site('<h1>From demo → production</h1><a href="/book/#part-1">Book · Free</a>'))).toEqual([]);
  });

  it.each([
    ['a title or a sentence that names a style', '<h1>Why text-transform: uppercase fails</h1><p>It was #9b4a3f.</p>'],
    ['a link to the top of the page', '<h1>x</h1><a href="#top">Up</a>'],
    ['a link to a page of a PDF', '<h1>x</h1><a href="/sheet.pdf#page=3">Page 3</a>'],
  ])('never stops a publish because of %s', (_, body) => {
    expect(inspect(site(body, { 'sheet.pdf': 'x' }))).toEqual([]);
  });

  it.each([
    ['that is a page', '<img src="/book/" alt="">', 'picture /book/ is missing'],
    ['without an address', '<img src="" alt="">', 'a picture has no address'],
  ])('finds a picture %s', (_, body, fault) => {
    expect(inspect(site(`<h1>x</h1>${body}`))).toEqual([`/: ${fault}`]);
  });

  it('finds an old colour inside a drawing on the page', () => {
    expect(inspect(site(`${good}<svg><path fill="#9b4a3f"/></svg>`))).toEqual(['/: the old brick colour']);
  });

  it('reads the stylesheets too', () => {
    expect(inspect(site(good, { '_astro/x.css': '.a{text-transform:uppercase;color:#9b4a3f}' }))).toEqual(['/_astro/x.css: capitals by stylesheet', '/_astro/x.css: the old brick colour']);
  });

  it('misses no picture a stylesheet asks for', () => {
    expect(inspect(site(good, { '_astro/x.css': '.a{background:url("/b.webp")}.b{background:url(/a.png),url(data:image/png;base64,xx)}' }))).toEqual(['/_astro/x.css: picture /b.webp is missing']);
  });

  it('does not take a code sample for the style of the site', () => {
    expect(inspect(site(`${good}<pre><code>.a { text-transform: uppercase; color: #9b4a3f }</code></pre>`))).toEqual([]);
  });

  it('leaves the words of an article, code and drawings alone', () => {
    expect(oldLabels(site(`${good}<div class="prose"><p>a → b</p></div><pre>a · b</pre><svg><text>a → b</text></svg>`))).toEqual([]);
  });

  it('leaves a drawing alone, but reads what is written under it', () => {
    expect(oldLabels(site(`${good}<figure><ol><li>a · b</li></ol><figcaption>Fig 1 · Flow</figcaption></figure>`))).toEqual(['/: old style label: "Fig 1 · Flow"']);
  });

  it('leaves the search tool’s own files alone', () => {
    expect(inspect(site(good, { 'pagefind/ui.css': '.a{text-transform:uppercase}' }))).toEqual([]);
  });

  it('does not ask a redirect page for a heading', () => {
    expect(inspect(site(good, { 'old/index.html': '<meta http-equiv="refresh" content="0;url=/book/"><a href="/book/">x</a>' }))).toEqual([]);
  });

  it('says so when there is nothing to check', () => {
    expect(() => inspect(mkdtempSync(join(tmpdir(), 'empty-')))).toThrow(/no pages/);
  });
});

describe('what programs read', () => {
  const canonical = `<link rel="canonical" href="${SITE}/">`;
  const schema = '<script type="application/ld+json">{"@type":"WebSite"}</script>';
  const long = 'word '.repeat(120);
  const table = '<table><tr><th>A</th></tr><tr><td>1</td></tr></table>';
  const pages = (home: string, head: string, extra: Record<string, string> = {}) => site(`<h1>Home</h1><p>${home}</p>`, { 'book/index.html': '<!doctype html><meta http-equiv="refresh" content="0;url=/">', 'index.md': `# Home\n\n${home.replace(table, '\n| A |\n| - |\n| 1 |\n')}`, 'llms.txt': `- [Home](${SITE}/)`, ...extra }, head);

  it('passes a page with its facts, its plain text and a place in llms.txt', () =>
    expect(forMachines(pages(long, canonical + schema))).toEqual([]));
  it.each([
    ['no structured data', pages.bind(null, long, canonical), 'no structured data'],
    ['broken structured data', pages.bind(null, long, `${canonical}<script type="application/ld+json">{"@type"</script>`), 'structured data that does not parse'],
    ['no plain text', pages.bind(null, long, canonical + schema, { 'index.md': '' }), 'its plain text holds 0 of 121 words'],
    ['plain text with half missing', pages.bind(null, long, canonical + schema, { 'index.md': 'word '.repeat(60) }), 'its plain text holds 60 of 121 words'],
    ['a page llms.txt forgot', pages.bind(null, long, canonical + schema, { 'llms.txt': 'nothing' }), 'not in llms.txt'],
    ['a page llms.txt only mentions', pages.bind(null, long, canonical + schema, { 'llms.txt': `- Something else. Replaced by [Home](${SITE}/).` }), 'not in llms.txt'],
    ['only the way to a page, not what it is', pages.bind(null, long, `${canonical}<script type="application/ld+json">{"@type":"BreadcrumbList"}</script>`), 'no structured data'],
    ['an article that does not say it is one', pages.bind(null, long, `${canonical}${schema}<meta property="og:type" content="article">`), 'no structured data'],
    ['a table that got lost', pages.bind(null, long + table, canonical + schema, { 'index.md': long + 'more words' }), 'its plain text has 0 of 1 tables'],
  ])('finds %s', (_, make, fault) => expect(forMachines(make())).toEqual([`/: ${fault}`]));
  it('finds code that changed on the way, and accepts code that only moved in', () => {
    const code = '<pre><code><span>if</span> (a) {\n  <span>b</span>();\n}</code></pre>';
    const made = (md: string) => forMachines(pages(long + code, canonical + schema, { 'index.md': `${long}\n${md}` }));
    expect(made('```js\nif (a) {\n  b();\n}\n```')).toEqual([]);
    expect(made('- One\n\n  ```js\n  if (a) {\n    b();\n  }\n  ```')).toEqual([]);
    expect(made('```js\nif (a) {\nb();\n}\n```')).toEqual(['/: its plain text changes a code sample: if (a) {']);
    expect(made('```js\nif (a) {\n  b ();\n}\n```')).toEqual(['/: its plain text changes a code sample: if (a) {']);
  });
  it('finds the labels of a form without the words that explain it', () => {
    const form = (more: string) => forMachines(pages(`${long}<div${more}><fieldset>Pick one</fieldset></div>`, canonical + schema));
    expect(form('')).toEqual(['/: has controls, and no data-plain that says in words what they show']);
    expect(form(' data-plain="It shows one."')).toEqual([]);
  });
  it('passes a table that is there', () => expect(forMachines(pages(long + table, canonical + schema))).toEqual([]));
  it('lets a lesson wait until it is out', () => expect(forMachines(pages(`${long}<b class="lesson-out">Soon</b>`, canonical + schema, { 'llms.txt': '' }))).toEqual([]));
  it('knows a hidden page however it is written', () => expect(forMachines(pages(long, `${canonical}<meta name="ROBOTS" content="NOINDEX">`, { 'index.md': '', 'llms.txt': '' }))).toEqual([]));
  it('does not miss words that are hidden', () => {
    expect(forMachines(pages(`${long}<div hidden>${long}</div>`, canonical + schema, { 'index.md': long }))).toEqual([]);
    const dist = pages(long, canonical + schema, { 'index.md': '', 'llms.txt': '' });
    writeFileSync(join(dist, 'index.html'), readFileSync(join(dist, 'index.html'), 'utf8').replace('<main', '<main hidden'));
    expect(forMachines(dist)).toEqual([]);
  });
  it('accepts code that opens a list, and finds a missing sentence about a demo', () => {
    expect(forMachines(pages(`${long}<ul><li><pre>x\n  y</pre></li></ul>`, canonical + schema, { 'index.md': `${long}\n- \`\`\`\n  x\n    y\n  \`\`\`` }))).toEqual([]);
    expect(forMachines(pages(`${long}<div data-plain="It shows one.">x</div>`, canonical + schema, { 'index.md': long }))).toEqual(['/: its plain text does not say "It shows one."']);
  });
  it('leaves hidden pages alone', () => expect(forMachines(pages(long, '<meta name="robots" content="noindex">', { 'llms.txt': '' }))).toEqual([]));
  it('finds an address in llms.txt that leads nowhere', () =>
    expect(forMachines(pages(long, canonical + schema, { 'llms.txt': `[a](${SITE}/) [b](${SITE}/gone/)` }))).toEqual(['llms.txt: /gone/ leads nowhere']));
});
