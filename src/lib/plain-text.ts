/**
 * The plain text of the built pages, for readers that are programs.
 *
 * It is made from the finished page, not from the sources, so tables, figures and lists that come from
 * data are all in it. src/integrations/plain-text.ts writes it out after a build: index.md beside every
 * page, llms-full.txt, and dates in the sitemap.
 */
import rehypeParse from 'rehype-parse';
import rehypeRemark from 'rehype-remark';
import remarkGfm from 'remark-gfm';
import remarkStringify from 'remark-stringify';
import { unified } from 'unified';

export interface PlainPage { url: string; title: string; markdown: string; modified?: string; coming?: boolean }

// The parts of a tree this file needs. The full types are in @types/hast, which only comes along with others.
interface Node { type: string; tagName?: string; value?: string; properties?: Record<string, unknown>; children?: Node[] }

const words = (n: Node): string => n.value ?? (n.children ?? []).map(words).join('');
const classes = (n: Node) => (n.properties?.className as string[] | undefined) ?? [];
const find = (n: Node, is: (n: Node) => boolean): Node | undefined => {
  if (is(n)) return n;
  for (const child of n.children ?? []) { const hit = find(child, is); if (hit) return hit; }
  return undefined;
};
const seen = (n: Node, is: (n: Node) => boolean): Node[] => (dropped(n) ? [] : [...(is(n) ? [n] : []), ...(n.children ?? []).flatMap((c) => seen(c, is))]);
const all = (n: Node, is: (n: Node) => boolean): Node[] => [...(is(n) ? [n] : []), ...(n.children ?? []).flatMap((c) => all(c, is))];
const tag = (name: string) => (n: Node) => n.tagName === name;

/** Menus, the way on, and things only a hand can use. The words of a page are never in one of these. */
const AROUND = ['reading__rail', 'section-anchors', 'gov-bar', 'next-piece', 'book-end', 'progress-reader'];
const dropped = (n: Node) =>
  n.type === 'comment'
  || ['nav', 'script', 'style', 'template', 'button', 'input'].includes(n.tagName ?? '')
  || (n.properties?.hidden !== undefined && n.properties.hidden !== false)
  || String(n.properties?.ariaHidden) === 'true'
  || (n.tagName === 'img' && !n.properties?.alt)
  || classes(n).some((c) => AROUND.includes(c));

const text = (value: string): Node => ({ type: 'text', value });
const element = (tagName: string, children: Node[]): Node => ({ type: 'element', tagName, properties: {}, children });
const paragraph = (value: string): Node => element('p', [text(value)]);

/** A list of facts, one to a line: its name, then what it is. */
const facts = (dl: Node, url: string): Node => {
  const items: Node[] = [];
  for (const n of seen(dl, (x) => x.tagName === 'dt' || x.tagName === 'dd')) {
    const inside = n.children!.flatMap((c) => tidy(c, url));
    if (n.tagName === 'dt') items.push(element('li', [element('strong', [text(`${words(n).trim().replace(/:$/, '')}:`)])]));
    else (items.at(-1) ?? (items.push(element('li', [])), items[0])).children!.push(text(' '), ...inside);
  }
  return element('ul', items);
};

/** Written inside a sentence, with its own spaces around it. */
const INLINE = ['a', 'em', 'i', 'strong', 'code', 'sub', 'sup'];
/** Two parts that only the stylesheet keeps apart, which is not here. Inside a word, or before a comma, nothing is missing. */
const touching = (a: Node, b: Node): boolean => {
  const [before, after] = [words(a), words(b)];
  if (!before || !after || /[\s([]$/.test(before) || /^[\s,.;:!?)\]]/.test(after)) return false;
  return !(a.tagName && b.tagName) ? !INLINE.includes(a.tagName ?? b.tagName!) : true;
};

/** A copy of the tree with only what is worth reading, and links that work from anywhere. */
const tidy = (n: Node, url: string, inCode = false): Node[] => {
  if (dropped(n)) return [];
  if (n.tagName === 'svg') {
    const says = (n.properties?.ariaLabel as string) ?? words(find(n, tag('title')) ?? { type: 'text', value: '' });
    return says.trim() ? [paragraph(`Diagram: ${says.trim()}`)] : [];
  }
  if (n.properties?.dataPlain) return [paragraph(String(n.properties.dataPlain))]; // an interactive part, in words
  if (!n.children) return [n];
  if (n.tagName === 'dl') return [facts(n, url)];
  const properties = { ...n.properties };
  for (const name of ['href', 'src']) if (typeof properties[name] === 'string' && URL.canParse(properties[name] as string, url)) properties[name] = new URL(properties[name] as string, url).href;
  const code = inCode || n.tagName === 'pre' || n.tagName === 'code';
  let children = n.children.flatMap((c) => tidy(c, url, code));
  if (n.tagName === 'a' && !children.some((c) => words(c).trim() || find(c, tag('img')))) {
    if (!properties.ariaLabel) return [];
    children = [text(properties.ariaLabel as string)];
  }
  if (!code) children = children.flatMap((c, i) => (i && touching(children[i - 1], c) ? [text(' '), c] : [c]));
  // A cell is one line in Markdown.
  if (n.tagName === 'td' || n.tagName === 'th') children = children.map((c) => (c.tagName === 'div' || c.tagName === 'p' ? { ...c, tagName: 'span' } : c));
  // Markdown has no place for the name of a table, so it goes above it.
  const caption = n.tagName === 'table' ? children.find(tag('caption')) : undefined;
  return [...(caption ? [paragraph(words(caption).trim())] : []), { ...n, properties, children: children.filter((c) => c !== caption) }];
};

const parser = unified().use(rehypeParse);
const writer = unified()
  .use(rehypeRemark, {
    handlers: {
      // The highlighter keeps the language in data-language, and the code in one span a line.
      pre: (_state: unknown, node: Node) => ({
        type: 'code', meta: null, value: words(node).replace(/\n+$/, ''),
        lang: (node.properties?.dataLanguage as string) ?? null,
      }),
    } as never,
  })
  .use(remarkGfm)
  .use(remarkStringify, { bullet: '-', rule: '-', emphasis: '*' });

/** Nothing for a page that only sends you on, and for one we keep out of search. */
export const plainText = (html: string): PlainPage | undefined => {
  const tree = parser.parse(html) as Node;
  const meta = all(tree, tag('meta'));
  if (meta.some((m) => String(m.properties?.httpEquiv) === 'refresh' || (/^robots$/i.test(String(m.properties?.name)) && /noindex/i.test(String(m.properties?.content))))) return undefined;
  const main = find(tree, tag('main'));
  const url = all(tree, tag('link')).find((l) => String(l.properties?.rel) === 'canonical')?.properties?.href as string | undefined;
  if (!main || !url) return undefined;

  const [kept] = tidy(main, url);
  if (!kept) return undefined;
  const heading = find(kept, tag('h1'));
  const title = (heading ? words(heading) : words(find(tree, tag('title'))!)).replace(/\s+/g, ' ').trim();
  const without = (n: Node): Node => (n.children ? { ...n, children: n.children.filter((c) => c !== heading).map(without) } : n);
  const body = writer.stringify(writer.runSync({ type: 'root', children: [without(kept)] } as never) as never).trim();

  const dates = all(tree, (n) => n.tagName === 'script' && n.properties?.type === 'application/ld+json').map((s) => /"dateModified":"(\d{4}-\d\d-\d\d)/.exec(words(s))?.[1]);
  return { url, title, markdown: `# ${title}\n\nSource: ${url}\n${body ? `\n${body}\n` : ''}`, modified: dates.find(Boolean), coming: Boolean(find(main, (n) => classes(n).includes('lesson-out'))) };
};

export const sitemapWithDates = (xml: string, dates: Map<string, string>): string =>
  xml.replace(/<loc>([^<]+)<\/loc>(?!<lastmod>)/g, (loc, url: string) => (dates.has(url) ? `${loc}<lastmod>${dates.get(url)}</lastmod>` : loc));

/** One file with the text of every page in these sections. The section's own list of links is left out. */
export const fullText = (pages: PlainPage[], sections: [name: string, path: string][]): string => [
  '# Agent Engineering Lab, full text\n\nEach piece is also at its own address with index.md added. The book has its own pages, listed in llms.txt.\n',
  ...sections.map(([name, path]) => {
    const inside = pages.filter((p) => { const at = new URL(p.url).pathname; return at.startsWith(path) && at !== path && !p.coming; });
    return `\n========================================\n${name.toUpperCase()}\n========================================\n\n${inside.map((p) => p.markdown).join('\n---\n\n')}`;
  }),
].join('\n');
