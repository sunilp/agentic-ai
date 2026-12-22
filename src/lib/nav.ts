/** The menu. The four sections the Lab leads with come first. */
export const SECTIONS: { href: string; label: string; note: string }[] = [
  { href: '/book/', label: 'Book', note: 'Agentic AI for Serious Engineers' },
  { href: '/patterns/', label: 'Patterns', note: 'Named patterns for shipping agents' },
  { href: '/governance/', label: 'Governance', note: 'AI governance from scratch, in 22 steps' },
  { href: '/architecture/', label: 'Architecture', note: 'Blueprints for AI systems' },
  { href: '/field-notes/', label: 'Field notes', note: 'Notes from inside the work' },
  { href: '/labs/', label: 'Labs', note: 'Experiments you can reproduce' },
  { href: '/course/', label: 'Course', note: 'Agentic AI from Scratch, free on video' },
];

/** The book's projects have their own address but belong to the book. */
const PART_OF: Record<string, string> = { '/projects/': '/book/' };

/** The section a page belongs to, by its address. */
export const sectionOf = (pathname: string): string | undefined => {
  const first = `/${pathname.split('/')[1] ?? ''}/`;
  const href = PART_OF[first] ?? first;
  return SECTIONS.find((s) => s.href === href)?.href;
};
