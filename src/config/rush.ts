// The Rush: a lunch shift on the fryer at STL Toasted, eleven to three, in two and a half minutes, on one screen.
// The line's real steps in their real order, done by hand: count, drop, pull, drain, salt and toss, pour,
// sauce, dress, shut the lid. Any corner can be cut; the box shows it, and so does the tip. Everything a designer would turn is here; the rules are in src/rush/sim.ts.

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
  seconds: 150,
  opens: 11 * 60,
  closes: 15 * 60,
  lastCall: 12,
  baskets: 4,
  /** Tickets on the rail at once, each with its box on the table. */
  boxes: 3,

  flavors: [
    { id: 'beef', name: 'OG BEEF', tape: 'BEEF', dot: '#d5362c', raw: '#f6e6c8', blush: 0, size: 1, wall: 285, cook: 6.6, gold: 4.2, late: 2.2, sauce: 'marinara', sizes: [{ n: 6, cents: 1250 }, { n: 10, cents: 2080 }], from: 0, splits: true },
    { id: 'cheese', name: 'CHEESE', tape: 'CHEESE', dot: '#f2b91f', raw: '#fbf2d6', blush: 0, size: 1, wall: 225, cook: 5.2, gold: 3.5, late: 2.0, sauce: 'marinara', sizes: [{ n: 6, cents: 1250 }, { n: 10, cents: 2080 }], from: 18, splits: true },
    { id: 'buffalo', name: 'BUFFALO', tape: 'BUFF', dot: '#ff7d1a', raw: '#f2bd8c', blush: 0.3, size: 1, wall: 240, cook: 5.6, gold: 3.7, late: 2.0, sauce: 'ranch', sizes: [{ n: 6, cents: 1250 }, { n: 10, cents: 2080 }], from: 42, splits: true },
    { id: 'gooey', name: 'GOOEY', tape: 'GOOEY', dot: '#8f6bbf', raw: '#f8ead0', blush: 0, size: 1.5, wall: 270, cook: 6.2, gold: 4.0, late: 2.2, sauce: 'mascarpone', sizes: [{ n: 1, cents: 365 }, { n: 3, cents: 1050 }], from: 74, splits: false },
  ] as RushFlavorDef[],
  sauces: [
    { id: 'marinara', name: 'MARINARA' },
    { id: 'ranch', name: 'RANCH' },
    { id: 'mascarpone', name: 'MASCARPONE' },
  ] as { id: RushSauce; name: string }[],

  /**
   * Counting them out. A tap is one, always. Hold the bag and after `hold` seconds they keep coming, `every` seconds apart. It catches
   * for `stick` on the number a ticket wants, so letting go on six is something a thumb can learn.
   */
  grab: { every: 0.12, hold: 0.3, stick: 0.42 },
  /** The most ravs a basket takes. */
  capacity: 16,
  /** Pulled, a basket hangs on its bar and drips this long. Bowl it sooner and they're greasy. */
  drain: 1.3,
  /** Tosses in the bowl, each with a pinch of salt: fewer than `min` is bland, more than `max` is too much. (Sugar, for a gooey.) */
  salt: { min: 3, max: 6, sweetMin: 2 },
  /** Seconds between ravs as the bowl tips into a box. */
  pour: 0.075,
  /** ...once it has been over that box this long (carried past one, it doesn’t dribble). */
  pourDelay: 0.17,
  /**
   * Ladling: seconds to the line for each sauce (ranch is thin, marinara's chunky, mascarpone's a scrape), and
   * where letting go lands you: under `short` it isn't a cup yet (hold again), up to `shy` it's a little shy,
   * from there to `much` you nailed it, then a little much, and past `over` it's down the side and you start again.
   */
  ladle: { marinara: 1.15, ranch: 0.95, mascarpone: 1.35, short: 0.68, shy: 0.88, much: 1.06, over: 1.24 },
  /** How far a finger rubs over the box (in box widths) to dress it. */
  dress: 1.5,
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
    { at: 0, up: 1, patience: 70, gap: 0.6, ten: 0, split: 0, sub: 0 },
    { at: 16, up: 2, patience: 60, gap: 1.5, ten: 0, split: 0, sub: 0 },
    { at: 38, up: 3, patience: 54, gap: 1.5, ten: 0.15, split: 0, sub: 0 },
    { at: 60, up: 3, patience: 40, gap: 0.6, ten: 0.25, split: 0.2, sub: 0.1 },
    { at: 104, up: 3, patience: 32, gap: 0.3, ten: 0.3, split: 0.25, sub: 0.15 },
    { at: 118, up: 3, patience: 38, gap: 2.0, ten: 0.25, split: 0.2, sub: 0.1 },
    { at: 132, up: 3, patience: 30, gap: 0.3, ten: 0.3, split: 0.25, sub: 0.15 },
  ],
  /** How likely a new ticket is to want what another one on the rail is still waiting on (so there's something to batch). */
  same: 0.4,
  /** Once you've worked a shift, the next ones start this far along. */
  headStart: 18,

  /** Tips, in cents: for each thing you did right by a box (golden, drained, salted, sauced to the line, dressed), times the streak; up to `quick` more for a fast one; and for all five. */
  tip: 60,
  quick: 300,
  perfect: 250,
  /** A box with some dark ones still sells, for this much of the price. */
  darkPay: 0.6,
  /** Good boxes in a row (golden, and no more than one thing wrong) for each step of the tip multiplier. */
  chain: [0, 2, 4, 7, 11],
  /** The neon: a good box lights a letter, a perfect one lights two, batching two tickets in a basket lights one, a burst basket or a walkout puts one out. */
  letters: 'GETTOASTED',
  dim: 1,
  /** GET TOASTED: this many seconds when the oil's this much faster, nothing bursts, nobody minds waiting, and tips are this much bigger. The only thing slowing you down is your hands. */
  frenzy: { seconds: 15, cook: 3, tips: 2 },

  /** What Matt says about your shift, by the register in dollars. */
  ranks: [
    { at: 0, name: 'FIRST DAY?', matt: 'The oil’s the hot part, bud.' },
    { at: 110, name: 'GETTING THERE', matt: 'I’ve hired worse. I’ve been worse.' },
    { at: 240, name: 'LINE COOK', matt: 'Huh. That’s an actual lunch.' },
    { at: 400, name: 'RUNS THE FRYER', matt: 'Okay. Okay okay okay.' },
    { at: 600, name: 'RUNS THE KITCHEN', matt: 'Don’t tell the others you’re my favorite.' },
    { at: 800, name: 'FULLY TOASTED', matt: 'Stay toasted, I guess. Same time tomorrow?' },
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
    greasy: ['You gonna let those drain?', 'That’s not au jus, bud.'],
    bland: ['Salt. It’s right there.', 'Did you forget the salt or hate them?'],
    salty: ['That’s a salt lick.', 'Easy on the salt, bud.'],
    plain: ['Naked. You sent it out naked.', 'Parsley’s free. Use it.'],
    spill: ['That’s my marinara on the table.', 'The cup, bud. IN the cup.'],
    perfect: ['Now THAT’S a box.', 'Take a picture of that one.', 'Brittany would cry.'],
    noSauce: ['Where is the sauce, bud?', 'They are going to call about that.'],
  } as Record<string, string[]>,
  /** He keeps quiet at least this long between lines. */
  mattGap: 4.5,

  /** Idle this long and the hand shows you the next move (seconds): on your very first boxes, and after that. */
  nudgeFirst: 0.7,
  nudge: 5,
  nudgeBoxes: 2,

  bestKey: 'get-toasted.shift3.best',
  playedKey: 'get-toasted.shift3.played',
};
