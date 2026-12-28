// The Rush: a lunch shift on the fryer at STL Toasted, eleven to three, in two minutes, on one screen.
// The line's real steps in their real order, one stroke each: tickets print, drop, pull, salt and toss,
// sauce, shut the lid. Everything a designer would turn is here; the rules are in src/rush/sim.ts.

export type RushFlavor = 'beef' | 'cheese' | 'buffalo' | 'gooey';
export type RushSauce = 'marinara' | 'ranch' | 'mascarpone';

export interface RushFlavorDef {
  id: RushFlavor;
  /** On a ticket, and on the label-maker tape. */
  name: string;
  tape: string;
  /** Its day-dot: on the bag, on the ticket, and on the sauce it goes out with. */
  dot: string;
  /** The dough, frozen; and how much of `dot` shows in it once it's fried (buffalo has the sauce in the dough). */
  raw: string;
  blush: number;
  /** Next to a savory rav. */
  size: number;
  /** What the wall timer says (seconds, the real one), and how long that takes here. */
  wall: number;
  cook: number;
  gold: number;
  late: number;
  sauce: RushSauce;
  /** Order sizes, and what one costs in cents. */
  sizes: { n: number; cents: number }[];
  /** When it goes on the menu, on the difficulty clock. */
  from: number;
  /** Goes with this one in a half and half. */
  splits: boolean;
}

export const RUSH = {
  /** A shift in seconds, what the clock on the wall says at each end (minutes), and how long before close last call is. */
  seconds: 120,
  opens: 11 * 60,
  closes: 15 * 60,
  lastCall: 12,
  baskets: 4,
  /** Tickets on the rail at once, each with its box on the table. */
  boxes: 3,

  flavors: [
    { id: 'beef', name: 'OG BEEF', tape: 'BEEF', dot: '#d5362c', raw: '#f6e6c8', blush: 0, size: 1, wall: 285, cook: 5.2, gold: 3.4, late: 1.8, sauce: 'marinara', sizes: [{ n: 6, cents: 1250 }, { n: 10, cents: 2080 }], from: 0, splits: true },
    { id: 'cheese', name: 'CHEESE', tape: 'CHEESE', dot: '#f2b91f', raw: '#fbf2d6', blush: 0, size: 1, wall: 225, cook: 4.0, gold: 2.8, late: 1.6, sauce: 'marinara', sizes: [{ n: 6, cents: 1250 }, { n: 10, cents: 2080 }], from: 12, splits: true },
    { id: 'buffalo', name: 'BUFFALO', tape: 'BUFF', dot: '#ff7d1a', raw: '#f2bd8c', blush: 0.3, size: 1, wall: 240, cook: 4.5, gold: 3.0, late: 1.6, sauce: 'ranch', sizes: [{ n: 6, cents: 1250 }, { n: 10, cents: 2080 }], from: 30, splits: true },
    { id: 'gooey', name: 'GOOEY', tape: 'GOOEY', dot: '#8f6bbf', raw: '#f8ead0', blush: 0, size: 1.5, wall: 270, cook: 4.9, gold: 3.2, late: 1.8, sauce: 'mascarpone', sizes: [{ n: 1, cents: 365 }, { n: 3, cents: 1050 }], from: 58, splits: false },
  ] as RushFlavorDef[],
  sauces: [
    { id: 'marinara', name: 'MARINARA' },
    { id: 'ranch', name: 'RANCH' },
    { id: 'mascarpone', name: 'MASCARPONE' },
  ] as { id: RushSauce; name: string }[],

  /** A loaded basket hangs over the oil this long before it drops: tap the bag again in that time and the next ticket's ravs go in the same basket. */
  hang: 0.75,
  /** The most ravs a basket takes. */
  capacity: 16,
  /** With nobody asking, how many go down ahead. (A gooey, one.) */
  ahead: 6,
  /** How fast it cooks while you've got it up out of the oil. */
  heldCook: 0.1,
  /** A burst basket clears itself after this long. */
  burstClear: 1.0,

  /**
   * The shape of the day, on the difficulty clock: tickets up at once, how long a guest waits, how soon the next one
   * prints, and how likely it is to be a ten, a half and half, or a sauce swap. Quiet at eleven, slammed at
   * half twelve, a breath about two, one last push. Straight lines between the rows.
   */
  ramp: [
    { at: 0, up: 1, patience: 45, gap: 0.6, ten: 0, split: 0, sub: 0 },
    { at: 10, up: 2, patience: 38, gap: 1.2, ten: 0, split: 0, sub: 0 },
    { at: 26, up: 3, patience: 36, gap: 1.0, ten: 0.2, split: 0, sub: 0 },
    { at: 45, up: 3, patience: 28, gap: 0.4, ten: 0.3, split: 0.2, sub: 0.1 },
    { at: 80, up: 3, patience: 22, gap: 0.2, ten: 0.35, split: 0.25, sub: 0.15 },
    { at: 92, up: 3, patience: 24, gap: 1.6, ten: 0.3, split: 0.2, sub: 0.1 },
    { at: 104, up: 3, patience: 20, gap: 0.2, ten: 0.35, split: 0.25, sub: 0.15 },
  ],
  /** How likely a new ticket is to want what another one on the rail is still waiting on (so there's something to batch). */
  same: 0.4,
  /** Once you've worked a shift, the next ones start this far along. */
  headStart: 12,

  /** Tips, in cents: for a box that's golden all through (times the streak), and up to this much more for a quick one. */
  tip: 200,
  quick: 300,
  /** A box with some dark ones still sells, for this much of the price. */
  darkPay: 0.6,
  /** Golden boxes in a row for each step of the tip multiplier. */
  chain: [0, 2, 5, 9, 14],
  /** The neon: a golden box lights a letter, batching two tickets in a basket lights another, a burst basket or a walkout puts one out. */
  letters: 'GETTOASTED',
  dim: 1,
  /** GET TOASTED: this many seconds when the oil's this much faster, nothing bursts, nobody minds waiting, and tips are this much bigger. The only thing slowing you down is your hands. */
  frenzy: { seconds: 12, cook: 4, tips: 2 },

  /** What Matt says about your shift, by the register in dollars. */
  ranks: [
    { at: 0, name: 'FIRST DAY?', matt: 'The oil’s the hot part, bud.' },
    { at: 90, name: 'GETTING THERE', matt: 'I’ve hired worse. I’ve been worse.' },
    { at: 190, name: 'LINE COOK', matt: 'Huh. That’s an actual lunch.' },
    { at: 350, name: 'RUNS THE FRYER', matt: 'Okay. Okay okay okay.' },
    { at: 600, name: 'RUNS THE KITCHEN', matt: 'Don’t tell the others you’re my favorite.' },
    { at: 850, name: 'FULLY TOASTED', matt: 'Stay toasted, I guess. Same time tomorrow?' },
  ],

  /** Things Matt says that aren't in matt-lines.ts. */
  matt: {
    ate: ['Quality control.', 'Somebody had to.', 'Extra? For me? You shouldn’t have.'],
    walked: ['And there goes {name}.', '{name} went to Imo’s.', '{name} hates you now.'],
    batched: ['Two tickets, one basket. Look at you.', 'See? You’re learning.'],
    full: ['We own four baskets, bud.', 'No room at the inn.'],
    noone: ['Who’s that for?', 'Read the ticket, bud.'],
    opener: ['Doors are open. Try to look busy.', 'Eleven o’clock. Here we go.'],
    rush: ['Lunch is here. All of it.', 'Oh good, everybody’s hungry at once.'],
    lastCall: ['Last call. Finish strong.', 'Kitchen closes at three. Not three-oh-one.'],
    fever: ['WHAT is happening. Don’t stop.', 'I’m calling Brittany. Keep going.'],
    noSauce: ['Where is the sauce, bud?', 'They are going to call about that.'],
  } as Record<string, string[]>,
  /** He keeps quiet at least this long between lines. */
  mattGap: 4.5,

  /** Idle this long and the hand shows you the next move (seconds): on your very first boxes, and after that. */
  nudgeFirst: 0.7,
  nudge: 5,
  nudgeBoxes: 2,

  bestKey: 'get-toasted.shift2.best',
  playedKey: 'get-toasted.shift2.played',
};
