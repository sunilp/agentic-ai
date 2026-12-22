/** What goes on the sky above an article, decided by how long its title and summary are. */
export const headFit = (title: string, dek?: string): { size: 'large' | 'small'; dekOnSky: boolean } => ({
  size: title.length > 60 ? 'small' : 'large',
  dekOnSky: !!dek && 2 * title.length + dek.length <= 300,
});

/** Dates in the content have no time of day, so they are read in UTC. */
export const longDate = (date: Date): string =>
  date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
