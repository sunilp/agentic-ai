/**
 * The nine places of the walk, in order. Stone is what you build, the vine is the
 * model, and the traveller in red is the person who answers for it.
 *
 * Numbers are fractions of the painting, from its top left corner:
 *   through  the point you walk through to reach the next place
 *   close    the part a section page moves close to, and how close
 *   centre   what a phone keeps in the middle
 *   sky      where the open sky meets the monument, and how far down an article's head looks
 * `hold` is how long the walk stays, counted in steps.
 */
import { sectionOf } from '~/lib/nav';
import type { SceneId } from './scenes';

export type PlaceId = 'hall' | 'book' | 'patterns' | 'governance' | 'architecture' | 'field-notes' | 'labs' | 'course' | 'avenue';

export interface Place {
  id: PlaceId;
  painting: string;
  nav?: string;
  href?: string;
  side?: 'l' | 'r';            // where the words go
  column?: 'west' | 'east';    // the near pillar on a wide screen
  hold: number;
  through: [number, number];
  close?: [number, number, number];
  centre: number;
  sky: [number, number];
  line?: string;
  words?: string;
  go?: (n: number) => string;  // the button, with how many there are today
  also?: { href: string; label: string };
  monument?: string;
  scene?: SceneId;
}

export const PLACES: Place[] = [
  { id: 'hall', painting: 'hall', hold: 1.55, through: [0.5, 0.735], centre: 0.5, sky: [0.27, 0.58] },
  {
    id: 'book', painting: 'celsus', nav: 'Book', href: '/book/', side: 'l', column: 'west',
    hold: 0.8, through: [0.746, 0.7], close: [0.745, 0.52, 1.32], centre: 0.745, sky: [0.49, 0.45], scene: 'candle',
    line: 'Start in the library',
    words: 'The Library of Celsus at Ephesus was built to hold about 12,000 scrolls. Four statues stand at its doors, for wisdom, knowledge, thought and virtue. A model gives you the knowledge. The book is about the other three.',
    go: () => 'Open the book',
    monument: 'The real place is in today’s Türkiye. It dates from the second century, and archaeologists put its front back up from the fallen stones.',
  },
  {
    id: 'patterns', painting: 'konark', nav: 'Patterns', href: '/patterns/', side: 'r', column: 'east',
    hold: 0.8, through: [0.6, 0.755], close: [0.245, 0.6, 1.5], centre: 0.25, sky: [0.54, 0.7], scene: 'costume',
    line: 'Work out the wheel once',
    words: 'The Sun Temple at Konark is a chariot in stone, with 24 great wheels carved around its base. One good design, worked out once and used again and again. That is what a pattern gives your system.',
    go: (n) => `See the ${n} patterns`,
    monument: 'The real temple is in Odisha, on India’s east coast. It dates from the thirteenth century.',
  },
  {
    id: 'governance', painting: 'ashoka', nav: 'Governance', href: '/governance/', side: 'l', column: 'east',
    hold: 0.8, through: [0.44, 0.77], close: [0.71, 0.42, 1.12], centre: 0.7, sky: [0.64, 0.42], scene: 'door',
    line: 'Put the rules where everyone can read them',
    words: 'Ashoka had his rules cut into stone pillars and set up in the open. This one still stands in Bihar with six of them on it. Rules for AI should be as easy to find, and as hard to change quietly.',
    go: (n) => `Read the ${n} steps`,
    monument: 'The real pillar is at Lauriya Nandangarh, cut from one block of sandstone in the third century BC. At Kandahar, Ashoka’s words were carved in Greek and Aramaic, for the people who lived there.',
  },
  {
    id: 'architecture', painting: 'pont', nav: 'Architecture', href: '/architecture/', side: 'l', column: 'west',
    hold: 0.8, through: [0.8, 0.735], close: [0.8, 0.6, 1.3], centre: 0.78, sky: [0.52, 0.5], scene: 'arch',
    line: 'Decide where the weight goes',
    words: 'The Pont du Gard has stood for about 2,000 years because every stone passes its load to the next. In an agent, that is your code. It settles what the model may do, who has to say yes, and what happens when something fails.',
    go: (n) => `Open the ${n} blueprints`,
    monument: 'The real bridge carried water across the Gardon river to the Roman town of Nîmes.',
  },
  {
    id: 'field-notes', painting: 'obelisk', nav: 'Field notes', href: '/field-notes/', side: 'r',
    hold: 0.8, through: [0.5, 0.645], close: [0.27, 0.74, 1.3], centre: 0.3, sky: [0.5, 0.58], scene: 'lisbon',
    line: 'Keep the one that cracked',
    words: 'This would have been the largest obelisk Egypt ever raised. The granite cracked, so it was left in the quarry, where it still shows how the work was done. Our field notes keep the cracks in too.',
    go: () => 'Read the field notes',
    monument: 'The real obelisk is at Aswan. It is about 42 metres long and about 3,500 years old.',
  },
  {
    id: 'labs', painting: 'barabar', nav: 'Labs', href: '/labs/', side: 'l', column: 'east',
    hold: 0.8, through: [0.82, 0.68], close: [0.8, 0.56, 1.3], centre: 0.77, sky: [0.52, 0.58], scene: 'gate',
    line: 'Never trust an echo',
    words: 'Ashoka gave the caves at Barabar to wandering ascetics. The granite inside is polished like a mirror, and your own voice comes back to you. An agent that checks its own work hears the same thing. Our labs go and test it from outside.',
    go: (n) => `See the ${n} labs`,
    also: { href: '/field-notes/004-loop-engineering-30-year-old-loop/#loop-lab', label: 'Try the Loop Lab' },
    monument: 'The real caves are in Bihar, cut in the third century BC. The doorway is painted after the Lomas Rishi cave, which may be a little later.',
  },
  {
    id: 'course', painting: 'nalanda', nav: 'Course', href: '/course/', side: 'r', column: 'west',
    hold: 0.8, through: [0.52, 0.74], close: [0.36, 0.62, 1.3], centre: 0.3, sky: [0.58, 0.44], scene: 'pebble',
    line: 'Answer the hard questions first',
    words: 'Nalanda was a great university for centuries. A scholar stood at its gate and questioned everyone who came, and most were turned away. Our course is free and open to all. The hard questions are for your agent.',
    go: () => 'Start the course',
    monument: 'The real ruins are in Bihar. The Chinese scholar Xuanzang studied there in the seventh century and wrote about the gate.',
  },
  { id: 'avenue', painting: 'avenue', hold: 0.5, through: [0.5, 0.5], centre: 0.5, sky: [0.4, 0.5] },
];

const HALL = PLACES[0];

/** The place a page belongs to. Pages without a place of their own stand in the hall. */
export const placeFor = (pathname: string): Place => {
  const section = sectionOf(pathname);
  return PLACES.find((p) => p.href && p.href === section) ?? HALL;
};

export interface Stop { href: string; title: string }

/** The places before and after a section, for the way on at the end of its page. */
export const neighbours = (id: PlaceId): { back: Stop; next: Stop } => {
  const i = PLACES.findIndex((p) => p.id === id);
  const stop = (p: Place): Stop =>
    p.href ? { href: p.href, title: p.nav! } : p === HALL ? { href: '/', title: 'the entrance' } : { href: `/#${p.id}`, title: 'the avenue' };
  return { back: stop(PLACES[i - 1]), next: stop(PLACES[i + 1]) };
};
