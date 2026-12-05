/**
 * Videos: the YouTube videos listed on /videos/ and in the home rail.
 *
 * The list itself lives in src/data/videos.json. To add a video, add one object to
 * `videos` (and a series to `series` if it starts a new one), with a local poster PNG
 * and its .webp sibling under public/assets/video/. Posters are local on purpose: the
 * site makes no request to YouTube until a reader chooses to watch.
 *
 * Rules:
 * - Videos are newest first, by `publishedAt` (UTC).
 * - Series are ordered by their newest video; a series with no video is left out.
 */
import data from '~/data/videos.json';

export interface Series {
  key: string;
  title: string;
  about?: string;
  playlist?: string;
}

export interface Video {
  id: string;
  title: string;
  series: string;
  part?: string;
  publishedAt: string;
  duration: string;
  learn: string;
  poster: string;
  fieldNote?: string;
}

export interface VideoData {
  channel: { name: string; url: string };
  series: Series[];
  videos: Video[];
}

export interface SeriesGroup {
  series: Series;
  videos: Video[];
}

export const VIDEOS: VideoData = data as VideoData;

const newestFirst = (a: Video, b: Video) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt);

/** Series ordered by their newest video, each with its videos newest first. */
export function groupBySeries(d: VideoData = VIDEOS): SeriesGroup[] {
  return d.series
    .map((series) => ({ series, videos: d.videos.filter((v) => v.series === series.key).sort(newestFirst) }))
    .filter((g) => g.videos.length > 0)
    .sort((a, b) => newestFirst(a.videos[0], b.videos[0]));
}

export function latestVideo(d: VideoData = VIDEOS): Video | undefined {
  return [...d.videos].sort(newestFirst)[0];
}

export const watchUrl = (id: string) => `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
export const playlistUrl = (id: string) => `https://www.youtube.com/playlist?list=${encodeURIComponent(id)}`;
export const fieldNoteHref = (slug: string) => `/field-notes/${slug}/`;
/** 'FN-011' from '011-claude-code-vs-codex-vs-antigravity'. */
export const fieldNoteLabel = (slug: string) => `FN-${slug.slice(0, 3)}`;

/** 'Dec 5, 2026', always in UTC so the day never shifts with the build machine's zone. */
export function formatVideoDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/** '9 minutes 30 seconds' from '9:30', for screen readers. */
export function spokenDuration(duration: string): string {
  const [m, s] = duration.split(':').map(Number);
  const min = `${m} minute${m === 1 ? '' : 's'}`;
  return s ? `${min} ${s} second${s === 1 ? '' : 's'}` : min;
}
