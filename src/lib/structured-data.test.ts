import { describe, expect, it } from 'vitest';
import { AUTHOR, structuredData } from './structured-data';

const at = (path: string, more = {}) => structuredData({ url: `https://agenticlab.sunilprakash.com${path}`, title: 'One — Labs', description: 'What it is.', ...more });
const types = (all: { '@type': string }[]) => all.map((x) => x['@type']);

describe('structured data', () => {
  it('is on every page, with the way to it', () => {
    const [page, crumbs] = at('/topics/', { title: 'Topics — Agent Engineering Lab' });
    expect(page).toMatchObject({ '@type': 'WebPage', name: 'Topics', description: 'What it is.', url: 'https://agenticlab.sunilprakash.com/topics/' });
    expect(crumbs.itemListElement).toMatchObject([{ name: 'Home' }, { name: 'Topics' }]);
  });
  it('calls a section a collection, once in the way to it', () => {
    const [page, crumbs] = at('/labs/', { title: 'Labs — Agent Engineering Lab' });
    expect(page['@type']).toBe('CollectionPage');
    expect(crumbs.itemListElement).toHaveLength(2);
  });
  it('names the author, the section and the dates of an article', () => {
    const [article, crumbs] = at('/labs/one/', { article: { section: 'Lab Notes', headline: 'One', publishedTime: '2026-09-21T00:00:00.000Z' } });
    expect(article).toMatchObject({ '@type': 'Article', headline: 'One', author: AUTHOR, articleSection: 'Lab Notes', datePublished: '2026-09-21T00:00:00.000Z', dateModified: '2026-09-21T00:00:00.000Z' });
    expect(crumbs.itemListElement.map((c: { name: string }) => c.name)).toEqual(['Home', 'Labs', 'One']);
  });
  it('gives no date when there is none', () => {
    const [article] = at('/evidence/one/', { article: { section: 'Evidence', headline: 'One' } });
    expect(JSON.stringify(article)).not.toMatch(/date(Published|Modified)/);
  });
  it('gives a corrected page only the date it changed', () => {
    const [article] = at('/evidence/one/', { article: { section: 'Evidence', headline: 'One', modifiedTime: '2026-12-23T00:00:00.000Z', isWithdrawn: true } });
    expect(article).toMatchObject({ dateModified: '2026-12-23T00:00:00.000Z', creativeWorkStatus: 'Withdrawn' });
    expect(article.datePublished).toBeUndefined();
  });
  it('says which book a chapter is from', () => {
    const [article] = at('/book/one/', { article: { section: 'The Book', headline: 'One', partOf: { '@type': 'Book', name: 'Agentic AI for Serious Engineers' } } });
    expect(article.isPartOf.name).toBe('Agentic AI for Serious Engineers');
  });
  it('lets a page say something better about itself', () => {
    expect(types(at('/course/', { own: { '@type': 'Course', name: 'Agentic AI from Scratch' } }))).toEqual(['Course', 'BreadcrumbList']);
  });
  it('describes the site on the homepage, which needs no way to it', () => {
    expect(types(at('/'))).toEqual(['WebSite']);
  });
  it('gives a page that is revised its last change, not a day it was published', () => {
    const [article] = at('/patterns/one/', { article: { section: 'Patterns', modifiedTime: '2026-08-22T00:00:00.000Z' } });
    expect(article.dateModified).toBe('2026-08-22T00:00:00.000Z');
    expect(article.datePublished).toBeUndefined();
  });
  it('says who writes the site', () => expect(at('/')[0].author).toEqual(AUTHOR));
  it('never names an employer', () => expect(JSON.stringify(AUTHOR)).not.toMatch(/worksFor|bank/i));
});
