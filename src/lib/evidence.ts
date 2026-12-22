import { longDate } from './article-head';

/** Where an evidence page stands: measured, written as an example, or taken back. */
export interface Standing { status: 'measured' | 'example' | 'withdrawn'; measuredOn?: Date; corrected?: Date }

const ORDER = ['measured', 'example', 'withdrawn'];

export const standing = (d: Standing): string => {
  if (d.status === 'measured' && d.measuredOn) return `Measured ${longDate(d.measuredOn)}`;
  if (d.status === 'withdrawn') return d.corrected ? `Withdrawn ${longDate(d.corrected)}` : 'Withdrawn';
  return 'Worked example, illustrative numbers';
};

/** Measured pages first, withdrawn ones last, each group by title. */
export const byStanding = (a: { data: Standing & { title: string } }, b: { data: Standing & { title: string } }): number =>
  ORDER.indexOf(a.data.status) - ORDER.indexOf(b.data.status) || a.data.title.localeCompare(b.data.title);
