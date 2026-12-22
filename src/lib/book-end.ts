import { BOOK_TITLE, chapterName, chapterNumber } from './book';

export interface BookEnd { title: string; text: string; href: string; link: string }
interface Chapter { id: string; title: string; free: boolean }

/** The book block at the end of the page at `here`. `ref` is the chapter the piece goes with, such as 'ch-05'. */
export const bookEnd = (ref: string | undefined, chapters: Chapter[], here?: string): BookEnd => {
  const wanted = ref === undefined ? '01' : ref.match(/^ch-(\d+[a-z]?)$/)?.[1];
  const chapter = chapters.find((c) => chapterNumber(c.id) === wanted);
  if (!chapter) throw new Error(`There is no chapter for "${ref ?? 'ch-01'}"`);
  const name = chapterName(chapter.id);
  const href = `/book/${chapter.id}/`;
  if (ref === undefined) {
    const way = href === here ? { href: '/book/', link: 'See what the book covers' } : { href, link: 'Read Chapter 1 free' };
    return { title: BOOK_TITLE, text: 'The book teaches you when to build an agent, when not to, and how to make the ones you build hold up in production.', ...way };
  }
  return {
    title: `Go deeper in ${name} of the book`,
    text: chapter.free ? `${chapter.title} is free to read here, in full.` : `The full chapter, ${chapter.title}, is in ${BOOK_TITLE}.`,
    href,
    link: chapter.free ? `Read ${name} free` : `See what ${name} covers`,
  };
};
