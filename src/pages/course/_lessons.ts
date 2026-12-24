import { COURSE_REPO, lessonByN, type Lesson as BaseLesson } from '~/lib/course';
import poster2 from './lesson-2/_poster.webp';
import poster3 from './lesson-3/_poster.webp';
import poster4 from './lesson-4/_poster.webp';
import poster5 from './lesson-5/_poster.webp';

/** releaseAt: 'soon' is for a lesson that is not out and has no date yet. */
export type Lesson = BaseLesson & { releaseAt?: string };

export function isOut(lesson: Lesson) {
  if (lesson.releaseAt === 'soon') return false;
  return !lesson.releaseAt || new Date(lesson.releaseAt) <= new Date();
}

const releaseFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

export function upcoming(lesson: Lesson) {
  if (!lesson.releaseAt || isOut(lesson)) return null;
  if (lesson.releaseAt === 'soon') return 'Coming soon';
  return `Out ${releaseFormat.format(new Date(lesson.releaseAt))} IST`;
}

export const first: Lesson = { ...lessonByN(1), videoId: '3ZSdMGGbaEU' };

export const second: Lesson = {
  n: 2,
  releaseAt: '2026-12-23T01:00:00Z',
  title: 'Build Your First AI Agent in Plain Python',
  href: '/course/lesson-2/',
  videoId: 'dpG2SWeBci0',
  minutes: 66,
  poster: poster2.src,
  summary: 'You start with an empty file and write a model call, three tools, a loop and the limits that stop it.',
  codeUrl: `${COURSE_REPO}/tree/main/lesson-02`,
};

export const third: Lesson = {
  n: 3,
  releaseAt: '2026-12-23T16:00:00Z',
  title: 'Why Your AI Agent Needs RAG: Build It from Scratch in Python',
  href: '/course/lesson-3/',
  videoId: 'YepIChSa2gQ',
  minutes: 102,
  poster: poster3.src,
  summary: 'The help centre has six thousand pages. One sentence answers the question. How does an agent find it?',
  codeUrl: `${COURSE_REPO}/tree/main/lesson-03`,
};

export const fourth: Lesson = {
  n: 4,
  releaseAt: '2026-12-25T16:00:00Z',
  title: 'Why Your AI Agent Forgets You, and How to Give It Memory',
  href: '/course/lesson-4/',
  videoId: 'tz4-GSUjYEU',
  minutes: 50,
  poster: poster4.src,
  summary: 'What should an agent keep for tomorrow? And how does it know that a note is still true?',
  codeUrl: `${COURSE_REPO}/tree/main/lesson-04`,
};

export const fifth: Lesson = {
  n: 5,
  releaseAt: '2026-12-27T16:00:00Z',
  title: 'How to Test an AI Agent Before You Ship It: Evals from Scratch',
  href: '/course/lesson-5/',
  videoId: 'XpAR3zFNynE',
  minutes: 44,
  poster: poster5.src,
  summary: 'Your assistant scored twelve out of twelve. Then you read the twelve replies. Do you still ship it?',
  codeUrl: `${COURSE_REPO}/tree/main/lesson-05`,
};

/** Every lesson with a page, in order. A new one is added here, and the staircase grows by a flight. */
export const lessons: Lesson[] = [first, second, third, fourth, fifth];

export interface Question {
  question: string;
  options: [string, string, string];
  answer: 'A' | 'B' | 'C';
  explanation: string;
}
