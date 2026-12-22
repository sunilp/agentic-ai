/** Sorts by date, newest first. On the same day the higher id comes first, so a list and the pages in it always agree. */
export const newestFirst = <T extends { id: string }>(date: (item: T) => Date) => (a: T, b: T): number =>
  date(b).getTime() - date(a).getTime() || b.id.localeCompare(a.id);
