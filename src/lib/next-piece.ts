export interface Piece { href: string; title: string }

/** The piece after the one you are reading, in the order given. Nothing at the end of the list. */
export const nextPiece = <T extends Piece>(items: T[], currentHref: string): T | undefined => {
  const at = items.findIndex((i) => i.href === currentHref);
  if (at < 0) throw new Error(`${currentHref} is not in the list it belongs to`);
  return items[at + 1];
};
