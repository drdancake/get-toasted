// The Rush: ninety seconds, one screen, two gestures. Tap a tub and it fries; flick the basket up
// when it's golden and the ravs fly into whoever ordered them. Every number a designer would want
// to turn is here; the rules are in src/rush/sim.ts and never need touching for a new flavor.

export type RushFlavor = 'beef' | 'cheese' | 'buffalo';

export const RUSH = {
  /** A run, in seconds, and when last call is called. */
  seconds: 90,
  lastCall: 12,
  vats: 3,
  seats: 3,
  /** Ravs in a basket. (What flies.) */
  ravs: 6,

  /**
   * The flavors. `cook` is seconds to golden, `gold` how long it stays golden, `late` how long after
   * that it can still be served (dark, half price), and then it burns. `from` is when it joins the menu
   * (seconds on the difficulty clock). Colors are far apart on purpose: they're how you read an order.
   */
  flavors: [
    { id: 'beef', name: 'BEEF', icon: '🐮', color: '#e0322f', cook: 4.2, gold: 2.4, late: 1.6, from: 0 },
    { id: 'cheese', name: 'CHEESE', icon: '🧀', color: '#f5b81f', cook: 2.8, gold: 1.8, late: 1.3, from: 9 },
    { id: 'buffalo', name: 'BUFFALO', icon: '🌶️', color: '#2f86e0', cook: 5.4, gold: 2.1, late: 1.5, from: 30 },
  ] as { id: RushFlavor; name: string; icon: string; color: string; cook: number; gold: number; late: number; from: number }[],
  /** A burnt basket smokes this long before it empties itself. (No chore: the lost time is the price.) */
  burnClear: 1.1,
  /** How fast it cooks while you're holding it up out of the oil (0 stops, 1 is the oil). */
  heldCook: 0.12,

  /**
   * How busy it gets, on the difficulty clock: seats in use, how long a guest waits, how soon the next one
   * sits down, and how likely an order is to be for two baskets, or three. Straight lines between the rows.
   */
  ramp: [
    { at: 0, seats: 1, patience: 34, gap: 0.8, two: 0, three: 0 },
    { at: 7, seats: 2, patience: 22, gap: 1.0, two: 0, three: 0 },
    { at: 18, seats: 3, patience: 17, gap: 0.9, two: 0.15, three: 0 },
    { at: 45, seats: 3, patience: 13, gap: 0.6, two: 0.4, three: 0.05 },
    { at: 90, seats: 3, patience: 9.5, gap: 0.35, two: 0.5, three: 0.15 },
  ],
  /** Extra patience for each basket after the first in an order. */
  patiencePerExtra: 3.5,
  /** Once you've finished a run, the next ones skip the slow start by this many seconds of the ramp. */
  headStart: 10,
  /** Matt comes by for lunch once a run, about here (seconds in). He wants this many baskets and he tips for once. */
  mattAt: 52,
  mattBaskets: 3,
  mattBonus: 5000,

  /** Money, in cents: a golden basket, a not-quite-golden one, filling a whole order, and the most a fast one tips. */
  golden: 1250,
  okay: 600,
  filled: 500,
  tip: 500,
  /** Golden baskets in a row for each step of the multiplier (x1, x2, x3...). */
  chain: [0, 3, 7, 12, 18],
  /** Letters on the neon sign: a golden basket lights one, a burnt one or a walkout puts this many out. All lit is the frenzy. */
  letters: 'GETTOASTED',
  dim: 1,

  /** GET TOASTED: for this many seconds the fryers fill themselves, cook this much faster and never burn, everyone eats anything, and it all pays this much more. */
  frenzy: { seconds: 8, cook: 5, pay: 2 },

  /** Stars and what they call you, by the run's take in dollars. */
  ranks: [
    { at: 0, name: 'STILL FROZEN', matt: 'You know the oil is hot, right? That’s the whole idea.' },
    { at: 400, name: 'LIGHTLY BREADED', matt: 'I’ve seen worse. I hired worse.' },
    { at: 1200, name: 'GOLDEN', matt: 'Huh. That’s actually money.' },
    { at: 3000, name: 'EXTRA CRISPY', matt: 'Okay. Okay okay okay.' },
    { at: 6000, name: 'KING OF THE HILL', matt: 'Don’t tell the other guys, but you can stay.' },
    { at: 10000, name: 'FULLY TOASTED', matt: 'I’m putting your name on the wall. In grease.' },
  ],

  /** The finger: how far up (fraction of the screen) or how fast (screen heights a second) a basket has to go to be thrown. */
  throwUp: 0.09,
  flick: 0.55,
  /** How far off a seat (in seats) a throw can be and still reach whoever ordered it. */
  magnet: 0.85,

  bestKey: 'get-toasted.rush.best',
  playedKey: 'get-toasted.rush.played',
};
