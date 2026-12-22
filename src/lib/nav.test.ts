import { describe, expect, it } from 'vitest';
import { SECTIONS, sectionOf } from './nav';

describe('the menu', () => {
  it('lists the seven sections, the four main ones first', () => {
    expect(SECTIONS.map((s) => s.label)).toEqual(['Book', 'Patterns', 'Governance', 'Architecture', 'Field notes', 'Labs', 'Course']);
  });
  it.each([
    ['/governance/15-make-human-oversight-real/', '/governance/'], ['/book/', '/book/'], ['/projects/memory-agent/', '/book/'],
    ['/course/lesson-1/', '/course/'], ['/field-notes/009-x/', '/field-notes/'],
  ])('%s belongs to %s', (path, section) => expect(sectionOf(path)).toBe(section));
  it.each(['/', '/bench/', '/signal/', '/booking/'])('%s belongs to none', (path) => expect(sectionOf(path)).toBeUndefined());
});
