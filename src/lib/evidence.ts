import { longDate } from './article-head';

/** Where an evidence page stands: measured, written as an example, or taken back. */
export interface Standing { status: 'measured' | 'example' | 'withdrawn'; measuredOn?: Date; corrected?: Date }

const ORDER = ['measured', 'example', 'withdrawn'];

export const standing = (d: Standing): string => {
  if (d.status === 'measured' && d.measuredOn) return `Measured ${longDate(d.measuredOn)}`;
  if (d.status === 'withdrawn') return d.corrected ? `Withdrawn ${longDate(d.corrected)}` : 'Withdrawn';
  return 'Worked example, illustrative numbers';
};

/** Where a file or a folder of this repo is on GitHub. */
export const onGitHub = (path: string): string =>
  `https://github.com/sunilp/agentic-ai/${/\.\w+$/.test(path) ? 'blob' : 'tree'}/master/${path}`;

/** Measured pages first, withdrawn ones last, each group by title. */
export const byStanding = (a: { data: Standing & { title: string } }, b: { data: Standing & { title: string } }): number =>
  ORDER.indexOf(a.data.status) - ORDER.indexOf(b.data.status) || a.data.title.localeCompare(b.data.title);
