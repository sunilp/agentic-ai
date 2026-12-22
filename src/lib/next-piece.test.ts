import { describe, it, expect } from 'vitest';
import { nextPiece } from './next-piece';

const items = [{ href: '/a/', title: 'A' }, { href: '/b/', title: 'B' }, { href: '/c/', title: 'C' }];

describe('nextPiece', () => {
  it('is the one after the page you are on', () => {
    expect(nextPiece(items, '/a/')).toEqual({ href: '/b/', title: 'B' });
  });

  it('is nothing at the end of the list', () => {
    expect(nextPiece(items, '/c/')).toBeUndefined();
  });

  it('refuses a page that is not in the list', () => {
    expect(() => nextPiece(items, '/nowhere/')).toThrow('/nowhere/');
  });
});
