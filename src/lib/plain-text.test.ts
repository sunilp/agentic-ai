import { describe, expect, it } from 'vitest';
import { fullText, plainText, sitemapWithDates } from './plain-text';

const URL_ = 'https://agenticlab.sunilprakash.com/recipes/one/';
const page = (main: string, head = '') => `<!doctype html><html><head><title>One</title><link rel="canonical" href="${URL_}">${head}</head><body><header>Menu</header><main>${main}</main><footer>Foot</footer></body></html>`;
const text = (main: string) => plainText(page(main))!.markdown;

describe('the plain text of a page', () => {
  it('starts with the title and says where it comes from', () => {
    expect(text('<h1>One</h1><p>Words.</p>')).toBe(`# One\n\nSource: ${URL_}\n\nWords.\n`);
  });
  it('leaves out what is around the page and what only decorates it', () => {
    const got = text('<h1>One</h1><nav>Steps</nav><div class="vine" aria-hidden="true">leaf</div><script>x()</script><button>Copy</button><aside class="reading__rail">All 22</aside><p>Words.</p><section class="next-piece">Walk on</section><aside class="book-end">Buy</aside>');
    expect(got).toBe(`# One\n\nSource: ${URL_}\n\nWords.\n`);
  });
  it('keeps tables', () => {
    expect(text('<h1>One</h1><table><thead><tr><th>Setup</th><th>Passed</th></tr></thead><tbody><tr><td>Workflow</td><td>23</td></tr></tbody></table>')).toMatch(/\| Setup\s+\| Passed \|\n\| -+ \| -+ \|\n\| Workflow \| 23\s+\|/);
  });
  it('keeps code as it was, with its language, also when it holds angle brackets', () => {
    const got = text('<h1>One</h1><pre class="astro-code" data-language="python"><code><span class="line"><span>def f(x: list</span><span>&lt;int&gt;):</span></span>\n<span class="line">    return x</span></code></pre>');
    expect(got).toContain('```python\ndef f(x: list<int>):\n    return x\n```');
  });
  it('makes every link and picture work from anywhere', () => {
    const got = text('<h1>One</h1><p><a href="/patterns/">Patterns</a>, <a href="#two">below</a> and <a href="https://example.com/">out</a>.</p><img src="/a.png" alt="A gate"><img src="/b.png" alt="">');
    expect(got).toContain('[Patterns](https://agenticlab.sunilprakash.com/patterns/)');
    expect(got).toContain(`[below](${URL_}#two)`);
    expect(got).toContain('[out](https://example.com/)');
    expect(got).toContain('![A gate](https://agenticlab.sunilprakash.com/a.png)');
    expect(got).not.toContain('b.png');
  });
  it('says what a drawing shows', () => {
    expect(text('<h1>One</h1><figure><svg role="img" aria-label="Two agents and a gate"><text>x</text></svg><figcaption>The gate</figcaption></figure><svg><text>y</text></svg>')).toContain('Diagram: Two agents and a gate\n\nThe gate');
  });
  it('keeps what is folded away', () => {
    expect(text('<h1>One</h1><details><summary>Answer</summary><p>B, because.</p></details>')).toMatch(/Answer[\s\S]*B, because\./);
  });
  it('keeps each fact with its name', () => {
    expect(text('<h1>One</h1><dl><div><dt>Kind</dt><dd>Pattern</dd></div><div><dt>Layer</dt><dd><a href="/x/">Control</a></dd></div></dl>'))
      .toContain('- **Kind:** Pattern\n- **Layer:** [Control](https://agenticlab.sunilprakash.com/x/)');
    expect(text('<h1>One</h1><dl><dt>Kind</dt><dd>Pattern</dd><dt>Layer</dt><dd>Control</dd></dl>')).toContain('- **Kind:** Pattern\n- **Layer:** Control');
  });
  it('sets links apart that only a style keeps apart, and names one that holds only a picture', () => {
    const got = text('<h1>One</h1><p><a href="/a/">A</a><a href="/b/">B</a></p><p><a href="/c/" aria-label="Play the lesson"><img src="/p.png" alt=""></a><a href="/d/"><img src="/p.png" alt=""></a></p>');
    expect(got).toContain('/a/) [B](');
    expect(got).toContain('[Play the lesson](');
    expect(got).not.toContain('[](');
  });
  it('keeps the name of a table', () =>
    expect(text('<h1>One</h1><table><caption>Runs that were right, of 50</caption><tr><th>A</th></tr><tr><td>1</td></tr></table>')).toMatch(/Runs that were right, of 50\n\n\| A/));
  it('is not confused by the marks a component leaves', () =>
    expect(text('<h1>One</h1><p>See <a href="/a/"><!--[-->Step 3<!--]--></a>.</p>')).toContain('See [Step 3](https://agenticlab.sunilprakash.com/a/).'));
  it('does not run two things together that only a style keeps apart', () => {
    expect(text('<h1>One</h1><table><tr><th>A</th></tr><tr><td><a href="/a/">search</a><span>GenAI</span></td></tr><tr><td><div>rationale.</div><div>The rule</div></td></tr></table>')).toMatch(/\) GenAI[\s\S]*rationale\. The rule/);
    expect(text('<h1>One</h1><p><code><span>a</span><span>b</span></code></p>')).toContain('`ab`');
  });
  it('adds a space only where two words would touch', () => {
    expect(text('<h1>One</h1><p>1. <a href="/a/">Works</a><span> (free)</span><span>, </span><a href="/b/">Next</a></p>')).toMatch(/Works\]\([^)]*\) \(free\), \[Next/);
    expect(text('<h1>One</h1><p>With a recorded rationale.<span>The committee raised it.</span></p>')).toContain('rationale. The committee');
    expect(text('<h1>One</h1><p>un<em>believ</em>able</p>')).toContain('un*believ*able');
    expect(text('<h1>One</h1><h3><span>Start here</span>Foundations</h3><p>platform<span>Steps 3</span></p><p><b>THE WAIST</b>register</p>')).toMatch(/Start here Foundations[\s\S]*platform Steps 3[\s\S]*WAIST\*\* register/);
    expect(text('<h1>One</h1><p>two <code>def</code>s</p>')).toContain('`def`s');
  });
  it('says what an interactive part shows, in place of its labels', () => {
    const got = text('<h1>One</h1><div data-plain="A demo. With the gate on, the rows stay."><label><input type="radio"> Runaway</label></div>');
    expect(got).toContain('A demo. With the gate on, the rows stay.');
    expect(got).not.toContain('Runaway');
  });
  it('leaves out hidden facts, and a page that is hidden whole', () => {
    const got = text('<h1>One</h1><dl><dt>Cost</dt><dd>5</dd><dt hidden>Answer</dt><dd hidden>B</dd><div hidden><dt>Answer</dt><dd>B</dd></div></dl>');
    expect(got).toContain('**Cost:** 5');
    expect(got).not.toMatch(/Answer|B$/m);
    expect(plainText(page('<h1>One</h1>').replace('<main', '<main hidden'))).toBeUndefined();
  });
  it('leaves out what is hidden, and survives an address that is none', () => {
    const got = text('<h1>One</h1><div hidden>The answer is B</div><p><a href="https://[broken">Words</a></p>');
    expect(got).not.toContain('The answer');
    expect(got).toContain('Words');
  });
  it('knows when the page last changed, if the page says so', () => {
    expect(plainText(page('<h1>One</h1>', '<script type="application/ld+json">{"@type":"Article","dateModified":"2026-11-10T00:00:00.000Z"}</script>'))!.modified).toBe('2026-11-10');
    expect(plainText(page('<h1>One</h1>'))!.modified).toBeUndefined();
  });
  it('skips hidden pages and pages that only send you on', () => {
    expect(plainText(page('<h1>One</h1>', '<meta name="robots" content="noindex">'))).toBeUndefined();
    expect(plainText(page('<h1>One</h1>', '<meta name="ROBOTS" content="NOINDEX, follow">'))).toBeUndefined();
    expect(plainText('<!doctype html><title>Go</title><meta http-equiv="refresh" content="0;url=/x/">')).toBeUndefined();
  });
});

describe('the sitemap', () => {
  const entry = (path: string) => `<url><loc>https://agenticlab.sunilprakash.com${path}</loc></url>`;
  it('gets a date where a page has one', () => {
    expect(sitemapWithDates(entry('/a/') + entry('/b/'), new Map([['https://agenticlab.sunilprakash.com/a/', '2026-11-10']])))
      .toBe('<url><loc>https://agenticlab.sunilprakash.com/a/</loc><lastmod>2026-11-10</lastmod></url>' + entry('/b/'));
  });
});

describe('the full text', () => {
  it('puts the pages under their sections, in the order given', () => {
    const p = (path: string) => ({ url: `https://agenticlab.sunilprakash.com${path}`, title: path, markdown: `# ${path}\n` });
    const got = fullText([p('/labs/b/'), p('/labs/'), p('/course/lesson-1/'), p('/book/01/'), p('/labs/a/')], [['Labs', '/labs/'], ['Course', '/course/']]);
    expect(got.match(/^#+ .*$/gm)).toEqual(['# Agent Engineering Lab, full text', '# /labs/b/', '# /labs/a/', '# /course/lesson-1/']);
    expect(got).toContain('LABS');
  });
  it('waits with a lesson until it is out', () => {
    const lesson = plainText(page('<h1>Lesson 3</h1><p class="lesson-out">Coming soon.</p>'))!;
    expect(lesson.coming).toBe(true);
    expect(fullText([{ ...lesson, url: 'https://agenticlab.sunilprakash.com/course/lesson-3/' }], [['Course', '/course/']])).not.toContain('Lesson 3');
  });
});
