/** What a page says about itself to machines: what it is, who wrote it, when, and where it sits. */
const SITE_NAME = 'Agent Engineering Lab';
const HOME = 'https://agenticlab.sunilprakash.com/';

export const AUTHOR = {
  '@type': 'Person',
  '@id': 'https://sunilprakash.com/#person',
  name: 'Sunil Prakash',
  url: 'https://sunilprakash.com/',
  sameAs: [
    'https://www.linkedin.com/in/sunilprakash',
    'https://github.com/sunilp',
    'https://x.com/_sunilp',
    'https://scholar.google.com/citations?user=RdrGjZQAAAAJ',
    'https://orcid.org/0000-0002-6670-1155',
    'https://arxiv.org/a/prakash_s_3',
    'https://www.amazon.com/stores/author/B0GV62HBNS',
    'https://www.oreilly.com/people/sunil-prakash/',
    'https://datatracker.ietf.org/person/Sunil%20Prakash',
    'https://www.wikidata.org/wiki/Q142257652',
  ],
};

export const PUBLISHER = {
  '@type': 'Organization',
  '@id': `${HOME}#lab`,
  name: SITE_NAME,
  url: HOME,
  logo: { '@type': 'ImageObject', url: `${HOME}assets/logo.png`, width: 512, height: 512 },
};

const SECTIONS: Record<string, string> = {
  architecture: 'Architecture', book: 'The Book', course: 'Course', evidence: 'Evidence', 'field-notes': 'Field Notes', governance: 'Governance',
  labs: 'Labs', patterns: 'Patterns', projects: 'Projects', recipes: 'Recipes', signal: 'Signal', videos: 'Videos',
};

export interface ArticleData {
  section: string;          // e.g. "Field Notes", "Signal", "Recipes"
  headline?: string;        // when the page title says more than the headline
  publishedTime?: string;   // ISO 8601. Leave it out rather than guess
  modifiedTime?: string;    // ISO 8601; falls back to publishedTime
  partOf?: object;
  isWithdrawn?: boolean;
}

export interface PageFacts {
  url: string;
  title: string;
  description?: string;
  image?: string;
  article?: ArticleData;
  own?: { '@type': string; [name: string]: unknown };   // for a page that is something else: a course, a lesson, code
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Schema = { '@type': string; [name: string]: any };

export const structuredData = ({ url, title, description, image, article, own }: PageFacts): Schema[] => {
  const [first, ...rest] = new URL(url).pathname.split('/').filter(Boolean);
  if (!first) return [{ '@context': 'https://schema.org', '@type': 'WebSite', '@id': `${HOME}#site`, name: SITE_NAME, url: HOME, description, publisher: { ...PUBLISHER, founder: AUTHOR } }];

  const section = SECTIONS[first];
  const name = article?.headline ?? (own?.name as string | undefined) ?? title.replace(/( —|:) Agent Engineering Lab$/, '');
  const common = { '@context': 'https://schema.org', url, description, image, inLanguage: 'en' };

  const page: Schema = article
    ? {
      ...common, '@type': 'Article', headline: name, articleSection: article.section,
      datePublished: article.publishedTime, dateModified: article.modifiedTime ?? article.publishedTime,
      creativeWorkStatus: article.isWithdrawn ? 'Withdrawn' : undefined,
      isPartOf: article.partOf, author: AUTHOR, publisher: PUBLISHER,
      mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    }
    : own ? { ...common, ...own } : { ...common, '@type': section && !rest.length ? 'CollectionPage' : 'WebPage', name, publisher: PUBLISHER };

  const way = [
    { name: 'Home', item: HOME },
    ...(section ? [{ name: section, item: `${HOME}${first}/` }] : []),
    ...(rest.length || !section ? [{ name, item: url }] : []),
  ];
  return [page, {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: way.map((c, i) => ({ '@type': 'ListItem', position: i + 1, ...c })),
  }];
};
