/**
 * Seven small scenes, each drawn from something Sunil wrote. A section page shows
 * the scene of its place. Six articles and pages open with one instead of an engraving.
 */
export type SceneId = 'candle' | 'costume' | 'door' | 'arch' | 'lisbon' | 'gate' | 'pebble';

export interface Scene {
  id: SceneId;
  title: string;
  words: string;
  href: string;
  link: string;
  alt: string;
  width: number;
  height: number;
}

export const SCENES: Record<SceneId, Scene> = {
  candle: {
    id: 'candle', width: 1100, height: 787,
    title: 'The candle and its shadow',
    words: '“Every capability we built lit a candle and cast a shadow.” That is from the book’s epilogue. A tool that can act for you can also be turned against you. Chapter 11 is about that shadow.',
    href: '/book/11-security/', link: 'Read about security',
    alt: 'One small candle on a broken column. The shadow behind it is far bigger than the candle.',
  },
  costume: {
    id: 'costume', width: 1100, height: 783,
    title: 'A cart dressed as a chariot',
    words: 'Most agents are workflows in costume. If the steps never change, lift the cloth and build the cart.',
    href: '/patterns/workflow-in-an-agent-costume/', link: 'Read the pattern',
    alt: 'A plain bullock cart with a royal chariot front strapped on. The traveller lifts the cloth to look underneath.',
  },
  door: {
    id: 'door', width: 1100, height: 765,
    title: 'The door with one handle',
    words: 'Yes takes a click. No takes longer to write up. Picture a reviewer who has passed 60 letters by mid-afternoon, and nobody can name one that was stopped for being wrong.',
    href: '/governance/15-make-human-oversight-real/', link: 'Read step 15',
    alt: 'A carved double door. Only the left side has a handle, and only the step in front of it is worn.',
  },
  arch: {
    id: 'arch', width: 1100, height: 805,
    title: 'Raise the arch before you plant the vine',
    words: 'Build the plain workflow first. Then let the model climb where the iron can hold it, and have a person tie in what is worth keeping.',
    href: '/patterns/workflow-first/', link: 'Read Workflow First',
    alt: 'The traveller ties a vine to an iron trellis inside a stone arch. One tendril past the iron hangs in the air.',
  },
  lisbon: {
    id: 'lisbon', width: 1100, height: 869,
    title: 'The house that was never there',
    words: 'My agent said it had booked Casa do Rio in Lisbon. Then it paid a 500 deposit to Venue Lisboa Central, which does not exist. It was test data, where a payment is a line in a log. Nothing had checked the name.',
    href: '/field-notes/009-agentic-system-design-seven-layers/', link: 'Read field note 009',
    alt: 'Three tiled houses in Lisbon. The middle one is painted scenery propped up from behind, with a purse of coins at its door.',
  },
  gate: {
    id: 'gate', width: 1100, height: 710,
    title: 'The right place, over a broken wall',
    words: 'In 30 runs, one system got six answers right. When we checked the path it took, all six had got there the wrong way.',
    href: '/labs/outcome-versus-trajectory/', link: 'Read the lab',
    alt: 'A garden with an open gate nobody used, and a trail of footprints through a broken wall and a crushed flower bed.',
  },
  pebble: {
    id: 'pebble', width: 1100, height: 993,
    title: 'A pebble in the right light',
    words: 'In the mirror it is a diamond. On the table it is a pebble. A demo is not a system, and the course is about getting from one to the other.',
    href: '/manifesto/', link: 'Read the ten principles',
    alt: 'A grey pebble on a marble table. In the gilt mirror behind it, its reflection is a diamond.',
  },
};

/** The candle stays on the book page: its link goes to a chapter preview, which keeps its own opening. */
const OPENS_A_PAGE: SceneId[] = ['costume', 'door', 'arch', 'lisbon', 'gate', 'pebble'];

export const sceneForPage = (pathname: string): Scene | undefined =>
  OPENS_A_PAGE.map((id) => SCENES[id]).find((s) => s.href === pathname);
