import { describe, it, expect } from 'vitest';
import { bookEnd } from './book-end';

const chapters = [
  { id: '00a-how-llms-work', title: 'How LLMs Actually Work', free: true },
  { id: '01-what-agentic-means', title: 'What "Agentic" Actually Means', free: true },
  { id: '05-human-in-the-loop', title: 'Human-in-the-Loop as Architecture', free: false },
];

describe('bookEnd', () => {
  it('names the chapter a page goes with, and leads to it', () => {
    const end = bookEnd('ch-05', chapters);
    expect(end.title).toBe('Go deeper in Chapter 5 of the book');
    expect(end.text).toContain('Human-in-the-Loop as Architecture');
    expect(end.href).toBe('/book/05-human-in-the-loop/');
    expect(end.link).toBe('See what Chapter 5 covers');
  });

  it('offers the free chapter to pages that name none', () => {
    const end = bookEnd(undefined, chapters);
    expect(end.href).toBe('/book/01-what-agentic-means/');
    expect(end.link).toBe('Read Chapter 1 free');
  });

  it('says a chapter is free when it is', () => {
    const end = bookEnd('ch-01', chapters);
    expect(end.title).toBe('Go deeper in Chapter 1 of the book');
    expect(end.link).toBe('Read Chapter 1 free');
  });

  it('never leads back to the page it stands on', () => {
    const end = bookEnd(undefined, chapters, '/book/01-what-agentic-means/');
    expect(end.href).toBe('/book/');
    expect(end.link).toBe('See what the book covers');
  });

  it('calls a Foundations chapter by its own name', () => {
    const end = bookEnd('ch-00a', chapters);
    expect(end.title).toBe('Go deeper in Foundations 00A of the book');
    expect(end.link).toBe('Read Foundations 00A free');
  });

  it('refuses a chapter that does not exist', () => {
    expect(() => bookEnd('ch-44', chapters)).toThrow('ch-44');
    expect(() => bookEnd('chapter five', chapters)).toThrow('chapter five');
  });
});
