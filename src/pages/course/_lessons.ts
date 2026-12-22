import { COURSE_REPO, lessonByN, type Lesson } from '~/lib/course';
import poster2 from './lesson-2/_poster.webp';
import poster3 from './lesson-3/_poster.webp';

export const first: Lesson = { ...lessonByN(1), videoId: '3ZSdMGGbaEU' };

export const second: Lesson = {
  n: 2,
  title: 'Build Your First AI Agent in Plain Python',
  href: '/course/lesson-2/',
  videoId: 'yEXJWx_VItA',
  minutes: 70,
  poster: poster2.src,
  summary: 'You start with an empty file and write a model call, three tools, a loop and the limits that stop it.',
  codeUrl: `${COURSE_REPO}/tree/main/lesson-02`,
};

export const third: Lesson = {
  n: 3,
  title: 'How an Agent Finds What It Needs (RAG and Beyond)',
  href: '/course/lesson-3/',
  videoId: 'cIJZxRxGhoE',
  minutes: 97,
  poster: poster3.src,
  summary: 'The help centre has six thousand pages. One sentence answers the question. How does an agent find it?',
  codeUrl: `${COURSE_REPO}/tree/main/lesson-03`,
};

export interface Question {
  question: string;
  options: [string, string, string];
  answer: 'A' | 'B' | 'C';
  explanation: string;
}
