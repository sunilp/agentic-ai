/**
 * The video course "Agentic AI from Scratch": the facts /course/ and its lesson
 * pages share. To add a lesson, add one object to LESSONS and a page under
 * src/pages/course/. Lessons without an entry here are not listed by title.
 */
import { BOOK_TITLE } from '~/lib/book';

export const COURSE_TITLE = 'Agentic AI from Scratch';
export const COURSE_BOOK = BOOK_TITLE;
export const COURSE_CHANNEL = { name: 'Building AI Systems', url: 'https://www.youtube.com/@BuildingAISys' };
export const COURSE_REPO = 'https://github.com/buildingaisystems/agentic-ai-from-scratch';

export interface Chapter { at: string; title: string }

export interface Lesson {
  n: number;
  title: string;
  href: string;
  videoId: string;
  minutes: number;
  poster: string;
  summary: string;
  codeUrl: string;
}

export const LESSONS: Lesson[] = [
  {
    n: 1,
    title: 'What is an AI agent?',
    href: '/course/lesson-1/',
    videoId: 'ntF5yHd3x7c',
    minutes: 57,
    poster: '/assets/video/agentic-ai-from-scratch-lesson-1-poster.png',
    summary: 'One sentence to test whether something is an agent. Then a small real agent runs on a Mac, again and again.',
    codeUrl: `${COURSE_REPO}/tree/main/lesson-01`,
  },
];

export const lessonByN = (n: number): Lesson => {
  const lesson = LESSONS.find((l) => l.n === n);
  if (!lesson) throw new Error(`no lesson ${n}`);
  return lesson;
};

/** '14:11' -> 851. Chapter times are minutes and seconds. */
export function chapterSeconds(at: string): number {
  const [m, s] = at.split(':').map(Number);
  return m * 60 + s;
}

export const watchUrl = (videoId: string, at?: string): string =>
  `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}${at ? `&t=${chapterSeconds(at)}s` : ''}`;
