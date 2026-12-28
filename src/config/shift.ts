// The shift: fryer station home screen plus the freezer and pass microgames.
// World units: the screen is WORLD.width (see toss.ts) units across.

export const STATION = {
  /** Empty baskets hung on each slot's back bar at the start of a shift. The 350°F wing fryer is the stash. */
  hangStart: [1, 1, 1, 1],
  /** Most empty baskets that nest on one slot's bar. */
  hangMax: 4,
  /** Baskets a slot can hold, nested. */
  stackMax: 2,
  /** Ravs a single basket can take (one basket alone in a slot cooks them all fine). */
  basketMax: 24,
  /** Past this many in the bottom basket, a basket nested on top rides high and cooks slow. */
  nestFullAt: 16,
  /** Heat the top basket gets when it's riding high on an overfull bottom basket. */
  highTopHeat: 0.6,
  /** Seconds a cooked basket should hang on the bar to drain before it goes in the salt bowl. Skip it and they're greasy. */
  // (Shorter: Wella, 2026-12-02, dragged a basket over at 2.3 s, got greasy ravs and no idea why.)
  drainSeconds: 0.8,
  /** A raw basket swiped down by at least this many px goes in the fryer under it, wherever the swipe ends. */
  swipeDropPx: 18,
  /** Long-way basket footprint in the station view. */
  basketW: 0.9,
  basketD: 2.1,
  basketWall: 0.5,
  /** How far (world units) you can slide a basket side to side in its slot by hand. */
  slideMax: 0.12,
  /** Settle gained per world unit of sideways basket travel. About three good back-and-forths settles it. */
  settlePerUnit: 1.6,
  /** A touch shorter than this (ms) with no drag counts as a tap: tap to pick or unstack, drag to move. */
  tapMs: 450,
  /** Finger travel up (px) that lifts a basket out of the oil into your hand. Less than this and it settles back. */
  pullPx: 35,
  /** How high (world units) the basket rises while you lift it. */
  liftMax: 0.9,
  /** Where a timer goes off, as a fraction through the perfect window. 0 = the real cook time (what the tape says). */
  timerAt: 0,
};

export const FREEZER = {
  /**
   * The plunger (Dan, 2026-12-02: "the ravs are the pinballs"). Tap a bin and a rav drops into the
   * shooter lane (hold and they keep coming); the lane's count goes gold on the order's number.
   * Pull the plunger back and let go: how far you pull picks the basket, left to right, and the
   * whole lane flies there. This replaces the hand toss (`sling`) while it's on.
   */
  // (Off, Dan 2026-12-02: "too literal... nothing connected to anything... moves my attention to the wrong part of the screen." One launcher, under the finger: the Arch slingshot, below.)
  plunger: false,
  /** How far the plunger pulls (px), and the least pull that counts as a launch (0..1). */
  plungerPull: 96,
  plungerMin: 0.1,
  /**
   * The toss (Dan's catapult idea, 2026-12-02, done with the hand instead of a machine): press a
   * bin and you're grabbing a handful, one more every beat-and-a-half... let go when you've got the
   * number. Drag before you let go and you're aiming: an arc shows where they'll land, and they go
   * to the basket under it (or onto the floor). A quick tap is still one rav to the basket you're loading.
   */
  sling: true,
  /**
   * The flick (Dan, 2026-12-02, after a fresh review of the slingshot: "I can't see the slingshot at all really while
   * using my finger... it's not clear what I'm meant to do"). The pull-back sent the thumb down into the bottom of the
   * screen, over the slingshot itself, while everything worth watching was 300 px above it; and the count lived in
   * notches a few pixels wide. With this on, the finger goes the way the food goes: flick up from a bin and a handful
   * (`flickHandful`) flies the way you flicked; a tap tosses one. Six is two flicks. Ten is three and a tap. The count is
   * on the basket, where they land. The Arch stands over the bin that's wanted the whole time the freezer's open, and
   * they fly out through it. Off, it's the pull-back slingshot again.
   */
  /** Drop the basket you loaded into the oil and the freezer shuts behind you. */
  autoShut: true,
  /** Show the SWIPE / SQUEEZE chip in the freezer. Off: swipe won the playtest. */
  grabChoice: false,
  flick: true,
  /**
   * The grab (2026-12-02; see `src/shift/grab.ts`). Dan disliked the flick on sight ("nothing about it is intuitive") and
   * we went back to first principles: the step turns a ticket into raw food in a basket; the real unit is a grip, about
   * six; the charm is the physics and the food itself, which has to be big on screen; there's no aiming because aiming
   * was a toll, not a decision. Two prototypes, switched by the chip in the open freezer: 'swipe' (tap a bin, they pop up
   * big and hang, swipe through them to grab) and 'squeeze' (press and hold a bin, they gather above your finger, let go
   * on the number). '' turns it off and the flick (or the slingshot) is back.
   */
// ('catch', Dan 2026-12-03: "I don't get the launching and swiping thing. It made more sense to me before, when you tapped
  // on the tub and tried to catch it with the basket." So: tap the tub, the grip comes up big and rains back down left to
  // right, one after another, and you slide the basket under them. Missed ones fall back in the tub.)
  grab: 'catch' as 'catch' | 'swipe' | 'squeeze' | '',
  /** (catch) How wide they fan (fraction of the screen), seconds between one and the next, and how much of gravity they feel coming down. */
  /** (catch) How high they go (fraction of the screen from the top: well above the baskets, so there's a fall to read), and how big they are on the way. */
  catchApex: 0.16,
  catchScale: 0.9,
  catchSpread: 0.44,
  catchStagger: 0.2,
  catchFall: 0.42,
  /**
   * (catch) One tap, one rav (Dan, 2026-12-06: "I really don't like the batch tossing of the ravs. Does not work,
   * confusing, hard to implement and be accurate. Previous idea was better"). The first freezer game, back: tap the tub
   * and one hops out; catch it in the basket. Tap as fast as you like: how many are in the air at once is yours to
   * choose. Off, a tap throws the whole grip (the batch).
   */
  catchOne: true,
  /**
   * (one tap, one rav) The hop. How high (fraction of the screen from the top), seconds from the tub to the top, and
   * seconds from the top down to a basket's mouth. It flies one arc the whole way, sideways at an even speed, from
   * the tub to its lane. The top is between the neon sign and the ticket rail, so the close-up is against the brick. (Dan, 2026-12-07 and 12-17: "they fly too fast for me to grab them with a basket"; it was
   * 0.6 s up and about 0.65 s down to the basket. The first toss was about 1.1 s up and 0.9 s down; this is that, a little kinder.)
   */
  /** A rav that misses the baskets and lands on the floor costs nothing (it already cost you the rav). */
  freeMiss: true,
  oneApex: 0.2,
  oneRise: 1.0,
  oneDrop: 1.2,
  /**
   * (one tap, one rav) It pops out at you (Dan: "on their rise they increase in size like a depth of field sort of
   * effect... popping out at the player... we also get that close up shot of the product"). Its size leaving the tub,
   * at the top of the hop, and arriving at the basket, times `catchScale`.
   */
  oneScaleStart: 0.55,
  // (Was 2.1. Dan: "they get way too big in this one.")
  oneScalePeak: 1.2,
  oneScaleEnd: 1,
  /** (one tap, one rav) How much it turns to face you at the top (0 tumbles all the way, 1 is flat to the glass), and how far it leans back from flat (radians) so it still reads as a pillow. */
  oneFaceOn: 0.85,
  oneFaceTilt: -0.35,
  /**
   * (one tap, one rav) Where each one comes down, across `catchSpread`, 0 (left) to 1 (right): the first, the second
   * and so on of what the basket's collecting. The same every time, a step apart, so a basket sliding as you tap
   * meets every one, and one that's missed comes back to the same place.
   */
  oneLanes: [0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.25, 0],
  /** (one tap, one rav) How wide the lanes run (fraction of the screen): a step between two is a little more than a basket catches standing still. */
  oneSpread: 0.6,
  /** (one tap, one rav) After the last one the order wants has gone up, taps on that tub do nothing for this long: a tap too many in a quick run isn't a seventh rav. */
  oneRest: 0.9,
  /** The most in one grip. */
  grip: 6,
  /** How many pop if nothing's wanted of that bin. */
  gripSpare: 3,
  /** How big the food is while it's up (the basket's ravs are 1). */
  heroScale: 1.15,
  /** (swipe) How high they pop (fraction of the screen, from the top), how wide they fan, how long they take to get there. */
  popApex: 0.36,
  popSpread: 0.5,
  /** (swipe) How much of gravity they feel on the way back down: they float. */
  popFloat: 0.3,
  popRise: 0.8,
  /** (swipe) How near your finger has to pass (px). */
  grabPx: 44,
  /** Seconds a grabbed one takes to get to the basket. */
  grabFly: 0.3,
  /** (squeeze) Seconds between one joining the grip and the next, and how far above your finger the handful rides (px). */
  gripEvery: 0.3,
  gripLift: 150,
  /** How far up (px) a drag has to go to be a flick rather than a tap. */
  flickPx: 16,
  /** How many a flick throws. */
  flickHandful: 3,
  /**
   * The Arch slingshot. Everything happens where your finger is: press a bin and a little Gateway Arch
   * pops up over it with a rubber band; the pouch under your finger swells as ravs pile in. Pull back
   * and the band stretches; they'll fly the opposite way, this many times as far sideways as you pulled.
   */
  slingGain: 2.4,
  /**
   * Aim is the direction you pull, mirrored: straight back is straight up the middle, and pulling off to one
   * side swings the shot across to the other, up to this many px. It moves smoothly (Dan, 2026-12-02: "I preferred
   * the catapult when the aiming was more granular/smooth instead of quantized"), and how far you pull doesn't
   * change it, so a long pull for ten aims the same as a short one for two. A basket within `slingMagnet` px of
   * where it's pointing catches it.
   */
  slingReach: 250,
  slingMagnet: 30,
  /**
   * How many you grab is how far you pull, not how long you hold (Dan, 2026-12-02: aiming it AND timing
   * it was "very stressful... adjust the amount by modulating how far back you pull, rather than the
   * timing"). The first rav is yours at the press; past `pullStart` px each `pullPerRav` px adds one,
   * and the number the order wants is a wider notch (`pullAtTarget` px) so it's easy to stop on.
   */
  // (Shorter, Dan 2026-12-02: pulling down for twelve reached the bottom edge of the phone and set off the system's own
  // gesture. There are only about 110 px under the bins. The whole range is now 75 px: twelve is anything past that.)
  pullStart: 10,
  /**
   * How much pull (px) each count takes, from the second rav to the twelfth. It tightens as it goes ("more sensitive
   * the further away you pull"), except the amounts people actually order: six and ten are wide notches, always in the
   * same place, and twelve is everything beyond. Six sits 41 to 52 px back, ten 62 to 71, twelve from 75.
   */
  pullWidths: [10, 8, 7, 6, 11, 3.5, 3.5, 3.5, 9, 3.5, 3.5] as readonly number[],
  /**
   * The pull is a curve (Dan, the same day: "first few ravs pull back further... as the amount increases the
   * pullback is more sensitive"): the second rav takes `pullFirst` px, each one after takes `pullDecay` times
   * the one before, never less than `pullMin`; the order's number is `pullTargetWide` times its width.
   */
  // (Recalibrated, Dan 2026-12-02: "the first rav requires you to pull back (x) pixels, the next is fewer, and less
  // and less on a curve up to a cap... so that it's consistent (skill mastery means muscle memory for an amount of
  // ravs)". So the notches never move: the order's number is no wider than its turn any more, and a full hand of
  // twelve is 14 + about 157 px of pull. Six is always at the same place under your thumb, and so is ten.)
  // (Six sits about 87 px back and ten about 124: a phone has only about 110 px under the bins, so ten is a pull
  // down and to one side. Which side picks the basket: see slingAim.)
  pullFirst: 20,
  pullDecay: 0.88,
  pullMin: 7,
  /** You have to pull this far past a notch's edge (px) before the count changes: it doesn't flicker on the line. */
  pullSticky: 3,
  /** Counts that get a marker along the pull while you hold (the usual order sizes, and a full hand). */
  pullMarks: [6, 10, 12] as readonly number[],
  /** How tall (and wide) the Arch stands, in world units, and how far up the bin it's planted. */
  archSize: 3.7,
  archUp: 0.7,
  /** Seconds between ravs joining the handful while you hold, and the most a hand holds. */
  gatherEvery: 0.242,
  handMax: 12,
  /** A drag shorter than this (px) isn't aiming: the handful goes to the basket you're loading. */
  aimPx: 26,
  /** A handful scatters more the bigger it is (this much more per rav)... */
  handScatter: 0.06,
  /** ...and each food flies its own way: how wide it scatters, and how hard it's thrown (1 is a regular rav). Gooeys are heavy and land in a clump; sticks tumble wide; a cutlet sails. */
  flight: {
    beef: { scatter: 1, power: 1 },
    cheese: { scatter: 1.1, power: 1 },
    buffalo: { scatter: 1.25, power: 1.03 },
    gooey: { scatter: 0.7, power: 0.94 },
    mozz: { scatter: 2.1, power: 1.06 },
    parm: { scatter: 1.5, power: 0.97 },
  } as Record<string, { scatter: number; power: number }>,
  /**
   * The freezer game is the count (Dan, 2026-12-02): can you put exactly six in the basket. So the
   * ravs still launch and fly and rattle in, but they fly to the basket you're loading: you never
   * have to chase them. This much sideways scatter is left so they don't all land on one spot.
   */
  aimAssist: true,
  /** A basket you let go of in the freezer stays where it is (it used to go back on its bar the moment your finger left it), and touching a bin with no basket out brings one down by itself. */
  parkBaskets: true,
  /** How far above the bins a basket that comes down by itself waits (world units). */
  parkAbove: 3.4,
  aimScatter: 0.14,
  /** Hold a bin and it keeps firing: after this long (seconds), one every this long (an eighth note). Let go on the number. */
  streamAfter: 0.3,
  streamEvery: 0.242,
  /** Bottom shelf the bins sit on, fraction of screen height from the top. A rav that falls back to it is dead. */
  shelfV: 0.85,
  /** Bin centers across the shelf (0..1). */
  bagU: [0.085, 0.25, 0.415, 0.585, 0.75, 0.915],
  /** A rav arcs up out of the bin this fast: high, with time to get under it. */
  hopVy: [18.6, 19.6],
  /** It drifts toward the middle of the freezer at this fraction of the distance per second... */
  hopToCenter: 0.32,
  /** ...plus this much random sideways scatter. Small, so a quick volley comes down together. */
  hopVx: 0.22,
  /** Extra catch width at the basket rims, world units. Drops should be your fault, not the rim's. */
  catchGrace: 0.32,
  /** Ravs launched within this many seconds of each other are one volley (for the ALL 6! stamp). */
  volleyGap: 0.6,
  /** Smallest volley worth a stamp. */
  volleyMin: 3,
  /** Lowest the basket goes: this far above the top of the bins, so it never covers them. */
  basketAboveBins: 1.3,
  /** Most baskets you can carry into the freezer at once (one per finger, realistically). */
  maxBaskets: 3,
  /** Where the baskets start, across the freezer, by how many you brought. */
  homeX: [[0], [-1.6, 1.6], [-2.5, 0, 2.5]],
  /** Fastest you can grab from one bag. */
  cooldown: 0.09,
  /** How big the bins of frozen ravs are drawn (and how wide a tap on one reaches, world units). */
  bagScale: 0.84,
  bagReach: 0.86,
  /** Bins grow when there are fewer of them: the biggest one gets, and the total they share (scale times count). */
  binScaleMax: 1.35,
  binScaleFit: 4.4,
  /** With two rows: the biggest a bin gets, and how far the back row stands above the front (bin heights). */
  binScaleRows: 0.98,
  binRowLift: 1.8,
  /** Seconds a bin's lid stays off after the last time you reached in. */
  binLidSeconds: 1.3,
  /** A basket whose ravs have cooked no more than this (game seconds) can come back to the freezer to be topped up. */
  topUpMax: 8,
  /**
   * The freezer has a temperature (°F). It climbs while the lid is up and comes back down while it's
   * shut, so living in the freezer catches up with you. It beeps from tempBeep; at tempDanger (41 °F,
   * the bottom of the food-safety danger zone, 41 to 135) it costs a little reputation every warmEvery.
   */
  tempCold: 0,
  tempOpenRate: 1.6,
  tempShutRate: 1.4,
  tempBeep: 32,
  tempDanger: 41,
  tempMax: 60,
  beepEvery: 1.5,
  warmEvery: 4,
  warmRep: -0.04,
  /** The chest freezer on the fryer screen: how dark the fryers go behind it, and its lid swinging open. */
  veil: 0.22,
  lidSeconds: 0.35,
  /** Baskets glide between their bar and the freezer this fast, and walking out takes this long. */
  glideRate: 11,
  glideOut: 0.6,
  /** Shut with ravs still in the air: the baskets stay out this long (seconds) to catch them. */
  lastCatch: 2.5,
  lidOpen: 2.95,
};

/**
 * The one stage: the fryers from the front, in the same view as the freezer and the bowl. Heights are
 * fractions of the screen from the top.
 */
export const STAGE = {
  /** After the first shift, the guide arrow only appears when you haven't touched anything for this long (seconds). */
  arrowIdle: 4,
  /** How far above the oil the cook ring floats over its basket (world units). */
  ringLift: 1.3,
  /** World units across the screen (wider than the classic view, so four baskets fit side by side). */
  worldWidth: 8.6,
  /** The bar the baskets hang from, the oil's surface, and the table top. */
  /** The camera looks down on the fryers from standing height (degrees). */
  tilt: 30,
  /** The fryer's front ledge and the table top. */
  oilV: 0.56,
  tableV: 0.655,
  /** A basket frying sits with its floor this far under the ledge; hanging, this much higher. */
  fryDepth: 0.55,
  hangLift: 1.3,
  /** Frozen ravs fly this far of the way from the bins to the top of the screen. */
  hopTo: 0.8,
  /** Baskets nested on one bar step this far over and up; nested in the oil, this far up. */
  nestX: 0.0,
  nestY: 0.32,
  stackY: 0.32,
  /** How much smaller a basket's floor is than its rim (they taper, which is why they nest). */
  taper: 0.7,
  /** The freezer's lid stands open behind it (radians from shut); tap it to shut the freezer. */
  lidOpen: 1.72,
  lidMax: 2.6,
  /** How fast a basket eases to where it belongs once you let go (per second). */
  settle: 13,
  /** How strongly the oil tints what's down in it. */
  oilTint: 0.5,
  /** The salt bowl on the stage: its width (world units), where it sits across the screen, and how far the fryers dim while you're at it. */
  bowlW: 2.0,
  bowlU: 0.14,
  passVeil: 0.2,
  /** Carry a cooked basket this close to the bowl and you're pouring: it's in your hand at the bowl. */
  passReach: 2.3,
  bowlScale: 0.85,
  /** The bowl sits this far above the middle of the boxes row (world units). */
  bowlLift: 0.45,
};

export const PASS = {
  /** The pass happens over the fryers: the floor ravs die on, just above the table row (fraction of screen height). */
  counterV: 0.64,
  /** Where the salt bowl and the shaker wait. */
  bowlU: 0.42,
  bowlV: 0.5,
  shakerU: 0.12,
  /** How dark the fryers go behind the bowl. */
  veil: 0.55,
  /** The basket comes in with its pour corner this far right of the bowl's rim: a short drag left and it pours. */
  // (Was 0.6: the basket arrived beside the bowl and needed a second drag to pour, which nobody could know. Wella: "I dragged the basket to the bowl but nothing happened." It arrives already over the bowl and pours.)
  spoutLead: 0.6,
  /**
   * A basket taken to the bowl empties straight into it: every rav lands in the bowl, none can be flung past it.
   * (2026-12-02: the pour-on-arrival of the build before threw cooked ravs on the floor as the basket swung in.
   * "They're flying out and they don't know why." Nothing a player hasn't chosen to risk should cost them food.)
   */
  dumpInBowl: true,
  /** How far above the last each rav starts when a basket's tipped into the bowl (so they pour out in a stream), and how long the basket takes to tip and go. */
  dumpStagger: 0.34,
  dumpSeconds: 1.1,
  /** How high above the bowl rim the basket comes in. */
  basketAbove: 0.9,
  /** A down-stroke at least this long, then back up, is one shake of salt. */
  shakeStroke: 0.2,
  /** A picked-up rav rides this far above your finger so you can see it. */
  liftRav: 0.35,
  /** How far the bowl tips toward a box when you pour, radians. */
  bowlTiltAngle: 0.75,
};

/**
 * Ticket pacing for the shift. Aim: flow, right on the edge of anxiety, not over it (Dan, 2026-11-10:
 * two tickets deep was already panic). Slower to start, a gentler ramp, more time per ticket.
 */
export const SHIFT_TICKETS = {
  /** Seconds before the first ticket prints. (Was 5: an arcade game doesn't open on a pause.) */
  firstArrival: 1.2,
  /**
   * There's always a next thing: with fewer than this many tickets up, another prints this many seconds later,
   * whatever the clock says. One printed that way gets this much longer before the guest gives up, so a
   * ticket waiting its turn is something to do next, not something already going wrong.
   */
  minUp: 2,
  /**
   * Online orders (Dan, 2026-12-02: "what if online orders are your reward for clearing the rail quickly enough... Matt
   * can take an online bonus order... rewarding such efficiency that you can make more orders than a shift demands").
   * Counter orders come at their own pace: that's what the shift demands. When you're caught up (every order on the rail
   * is already in the fryer or further along, or the rail's empty) for `minUpDelay` seconds, Matt takes one online: an
   * extra ticket, marked ONLINE, that pays this much more and waits `lifeBacklog` seconds longer. The better you work,
   * the more of them you get.
   */
  onlineBonus: 0.25,
  minUpDelay: 1.5,
  lifeBacklog: 40,
  /** The first this-many tickets are easy: one item, one flavor, the small size. */
  // (Only the very first ticket of a run is a gimme now: a shift is five or six tickets, so three easy ones was most of it.)
  warmupTickets: 1,
  // (The tempo pass: 47 and 31 were one order a minute. With a ten-second cook an order's a twenty-second job, two at once.)
  intervalStart: 18,
  intervalMin: 10,
  /** Seconds after a new level is announced before its first ticket prints. */
  afterLevelUp: 4,
  intervalDropPerMinute: 1.5,
  lifeStart: 120,
  lifeMin: 75,
  lifeDropPerMinute: 2,
  /** Tickets the rail holds side by side. Receipts are one width: a long order hangs longer. */
  railMax: 4,
  /** Chance each ticket carries another item (up to maxItems), growing with the shift. */
  extraItemChanceStart: 0,
  extraItemChanceMax: 0.45,
  extraItemRampPerMinute: 0.04,
  maxItems: 6,
  /** Each further item is this much less likely than the one before: big orders happen, rarely. */
  extraItemFalloff: 0.75,
  /** A remake (the box went to the wrong guest) jumps the pile, and that guest has already waited: seconds of patience. */
  remakeLife: 110,
  /** Tickets that can wait face-down at the left of the rail once it is full. */
  pileMax: 3,
  /** Chance a single-flavor item asks for a different sauce ("SUB RANCH"), growing with the shift. */
  subChanceStart: 0,
  subChanceMax: 0.18,
  subRampPerMinute: 0.04,
  /** Chance a savory item is split between two flavors (3/3 or 5/5), growing with the shift. */
  splitChanceStart: 0.3,
  splitChanceMax: 0.45,
  splitRampPerMinute: 0.025,
  /** Extra seconds of patience per extra item on a ticket. */
  lifePerItem: 30,
  bigOrderChanceStart: 0.35,
  bigOrderChanceMax: 0.6,
  bigOrderRampPerMinute: 0.08,
  /** Prep mode: no clock. A new ticket only when the rail has fewer than this. */
  prepRail: 2,
};

/**
 * The timer bank: a commercial 8-channel kitchen timer over the fryers, each
 * channel preset to a flavor and labeled with label-maker tape. Press a
 * channel when the basket goes in; it counts down the real time at game speed.
 * Which timer belongs to which basket is yours to remember.
 */
/** Batches each flavor can have timing at once: one on the wall timer, the rest staggered on the backup. */
export const BATCHES_PER_FLAVOR = 1;

/**
 * The bank on the wall has eight presets (like the real one). The flavors you run two baskets of
 * get two timers each, so a second ticket never has to be cooked by eye: beef, cheese and
 * buffalo twice, gooey and mozzarella sticks once. (Cutlets have no timer: you temp them.)
 */
export const TIMERS_PER_FLAVOR: [import('./flavors').FlavorId, number][] = [
  ['beef', 2],
  ['cheese', 2],
  ['buffalo', 2],
  ['gooey', 1],
  ['mozz', 1],
];
/** Seconds a running timer's button has to be held to cancel it. */
export const TIMER_HOLD = 1;

export const TIMER_CHANNELS: { flavor: import('./flavors').FlavorId }[] = TIMERS_PER_FLAVOR.flatMap(([flavor, n]) => Array.from({ length: n }, () => ({ flavor })));

/** A ringing timer beeps this often (seconds) until you press it. */
export const TIMER_BEEP_EVERY = 1.1;

/** How long the flavor tag shows over a basket after you drop it (seconds). */
export const DROP_TAG_SECONDS = 1.6;

/** Expo: the cold table where you prep styrofoam while the ravs cook. */
export const EXPO = {
  /** A box comes off the stack already named for its order (no Sharpie step). The Sharpie is still there if you tap the lid. */
  // (Off again, Dan 2026-12-02: he missed the Sharpie at once. A kid's job with a big LEGIBLE! on it is the joke.)
  autoName: false,
  /** The Sharpie: 'swipe' is one stroke across the lid and the name writes itself under the pen, as steady as your hand was; 'trace' is tracing every letter. */
  // (Dan, 2026-12-03: "the labelling/sharpie game needs some adjustment. It is just too cumbersome for the overall feeling we're going for now that I'm jamming".)
  sharpie: 'swipe' as 'swipe' | 'trace',
  /** (swipe) How far off the middle of the name your finger can ride, on average, as a fraction of its height: clean, then legible. */
  signClean: 0.4,
  signOk: 0.9,
  /** Open boxes the cutting board holds. */
  boardMax: 3,
};

/**
 * Plating, at the salt bowl and the metal table: pour the basket into the bowl, salt and toss,
 * then into the boxes one at a time (or dump the bowl and arrange). Gooey skips the salt: tongs.
 */
export const PLATE = {
  /**
   * Out of the bowl by the handful, with the slingshot's own count (Dan, 2026-12-02: "a different but similar
   * implementation of the numbering tool used when launching the catapult"): once the bowl's salted and tossed,
   * press it and pull back; the same distances give the same numbers, the box opposite the pull lights up, and
   * letting go sends that many across.
   */
  scoop: true,
  /** Basket tilt (0..1) where ravs start pouring out of the near corner. */
  pourStart: 0.68,
  /** Ravs per second pouring at full tilt. */
  pourRate: 14,
  /** How fast the basket tips toward the bowl (and back), per second. */
  tiltRate: 7,
  /** The bowl: tipped past this it pours into the box below, this many ravs a second (slow enough to stop on the count). */
  bowlPourStart: 0.55,
  bowlPourRate: 5,
  /** Hold the bowl's bottom within this far above a box to pour into it. */
  bowlPourAbove: 2.4,
  /** How fast the basket glides in from the fryer. */
  arriveRate: 7,
  /** How far the basket turns at full tilt, radians: past upright, like dumping it on the line. */
  tiltAngle: 1.65,
  /** Poured ravs land about this far left of the spout. */
  pourDrift: 0.25,
  /** The landing spot has to be at least this far inside the bowl's rim to start pouring. */
  pourMargin: 0.3,
  /** The silver bowl. */
  bowlW: 2.6,
  // (Deeper, Dan 2026-12-02: sixteen cheese ravs overflowed it. The real one holds about twenty-five.)
  bowlWall: 1.25,
  /** Shakes of salt per rav in the bowl (at least saltMin). */
  // (0: one shake salts the bowl, however many are in it. Needing a second shake for a big batch read as the game not hearing you.)
  saltPerRav: 0,
  saltMin: 1,
  /** Sideways bowl travel (world units) that counts as a good toss. */
  // (0, was 1: the tempo pass. One tap of the shaker and the bowl's ready; the toss was a second gesture with no decision in it.)
  tossNeed: 0,
  /** Grab radius for picking up one rav with your fingers (or tongs), world units. */
  pickRadius: 0.32,
  /** Pull a basket within this many seconds of its timer going off and it's ON THE BEEP. */
  onTimeWindow: 2.5,
  /** Pulled within this much of the golden window's start (0..1 of the window) is "on the gold": the bonus the wall timer's beep used to give. */
  onTimeFrac: 0.4,
  /** The bowl and boxes only shed ravs over the rim when moving faster than this (a hard toss). */
  // (Was 3. The bowl now says SHAKE THE BOWL to someone who's never done it: a keen shake mustn't cost them the batch.)
  spillSpeed: 7,
  /** How high in the (solid) salt bowl its contents are drawn, so they show over the rim (world units). */
  bowlHeap: 0.85,
  /** Boxes the metal table shows at once. */
  tableMax: 4,
  /** Pouring into a box: tipped past this (0..1) ravs start coming out, up to this many a second. */
  boxPourStart: 0.3,
  boxPourRate: 4.5,
  /** Finger travel (px) that tips the bowl or basket all the way over a box. */
  boxPourPull: 80,
};

/** Sauce cups and the ladle game. */
export const SAUCE = {
  /** Sauce is one beat: touch the pan, a ring fills over it, touch again to stop (in the gold is perfect). False brings the full sauce tables back. */
  quick: true,
  /** How long the ring takes to run from empty to overflowing (seconds: two beats), and where overflowing is (the line is `line`). */
  // (Slower, Dan 2026-12-02: "goes too fast... it can even be a little slower... efficient but exquisite". It eases in and out, so the gold comes up slowly.)
  quickSeconds: 2.0,
  /** Seconds for the ladle and cup to come in and the ladle to come up, before anything runs. */
  quickIntro: 0.42,
  quickMax: 1.12,
  /**
   * Cups already lidded at the start of a shift: none. Every order's cup is filled for that order
   * (ranch runs fast and thin, marinara medium and chunky, mascarpone is a slow scrape).
   */
  startStock: { marinara: 0, ranch: 0, mascarpone: 0 } as Record<'marinara' | 'ranch' | 'mascarpone', number>,
  /** Hot sauce: a marinara cup is hot this many game seconds, then it's cold (a complaint in the box)... */
  // (Cups made ahead sit in the hot table's well, which holds them at temperature all shift: they don't go cold.)
  hotSeconds: Infinity,
  /** ...and past this it's thrown out. */
  tossAfter: Infinity,
  /** What a tossed cup costs, cents. */
  cupCents: 30,
  /**
   * The lemon berry mascarpone cup. Amounts are cups' worth; heights are fractions of the cup.
   * The mascarpone is scraped down one side (`side` of the cup's width) and the compote fills the rest.
   */
  mascarpone: {
    side: 0.52,
    /** One pass of the spatula across the pan loads this much; it will hold scoopMax. A good scoop covers the blade. */
    scoopPerPass: 0.42,
    scoopMax: 0.8,
    goodScoop: 0.42,
    /** In 3D: seconds in the pan for a good scoop, how fast it scrapes off pulled all the way (cups a second), and how much harder the bottle squeezes than its base rate. */
    scoopSeconds: 0.3,
    /** Past a good scoop, the spatula keeps loading at this fraction of the speed (lingering heaps it up, slowly). */
    heapRate: 0.12,
    scrape: 1.3,
    squeezeBoost: 2.6,
    /** One pass across the cup's mouth scrapes this much off the blade. */
    scrapePerPass: 0.5,
    /** How high the mascarpone can stand before the rest ends up on the rim, and the heights that count. */
    pasteMax: 1.0,
    pasteOk: [0.62, 1.0] as [number, number],
    /** Mascarpone on the rim past this is a messy cup. */
    messOk: 0.04,
    /** Compote: cups' worth per second squeezed, the least that counts, and the level it should reach. */
    squeeze: 0.3,
    berryMin: 0.12,
    levelOk: [0.8, 1.02] as [number, number],
    /** Past this the compote runs over the side. */
    overflow: 1.05,
  },
  /** The fill line on the cup, and the fills that count. */
  line: 0.88,
  // (Wider, 2026-12-02: "wasn't forgiving enough to... nail the fill line".)
  // (The bullseye. Dan, 2026-12-02: "the sweet spot should have a 'fine (a little too much or too little)' and a 'nailed it' target zone like a bullseye".)
  perfect: [0.855, 0.93] as [number, number],
  /** Either side of the bullseye: a cup nobody would send back, a little under or a little over. Short of this it wants topping up; past it, it's over. */
  fine: [0.76, 1.02] as [number, number],
  /**
   * A tap doesn't stop the pour dead: it starts easing out, and runs on for this long (seconds) as it does
   * ("it should basically start easing out when you tap, so you have to tap a little before the sweet spot").
   * At full flow that's about a tenth of a cup of travel, the same every time, so the lead can be learned.
   */
  quickCoast: 0.42,
  /** Stopped short of the gold, the cup waits this long (seconds) for a tap to top it up before it's taken as it is; a top-up runs this fast (fill a second). */
  topUpGrace: 1.3,
  topUpRate: 0.2,
  okMin: 0.7,
  /** Past this it's overfilled: sauce down the side, cup tossed. */
  overflow: 1.08,
  /**
   * The ladle: a long handle held at the top, the bowl hanging below the hand. One full bowl is one
   * cup. Distances are in the sauce scene's units (about a centimeter); speeds are units per second.
   */
  ladle: {
    /** How far the ladle moves for how far your thumb does, and how quickly the bowl catches up with the hand. */
    gain: 1.2,
    follow: 16,
    /** Touch the ladle itself and it moves this far up the table (world units) so your thumb isn't on top of it. */
    thumbClear: 8,
    /** Turning from the fryers to a sauce table and back: seconds for the camera to pan across, and how far to the side (world units) the close-up's own camera starts. */
    turnSeconds: 0.34,
    turnSweep: 16,
    /** The cold table's lid: seconds to swing up when you arrive, and down as you leave. */
    lidSeconds: 0.4,
    /** Seconds down in the pan to fill the bowl: short enough to fill on the way through. */
    dipTime: 0.16,
    /** How close to the cup's far edge the bowl has to come to stop there. */
    catch: 4.6,
    /** Pull the hand this far on toward you and the bowl is swung all the way over (through this angle, radians). */
    pull: 7.5,
    swing: 1.15,
    /** Move a bowl fuller than slopAbove faster than slopSpeed and it slops, this much a second. */
    slopAbove: 0.6,
    slopSpeed: 95,
    slopRate: 0.5,
    /** Eased off for this long with the cup filled: that's the cup. */
    rest: 0.2,
    /**
     * Each sauce has its own feel. flow: cups per second swung all the way over. lag: seconds it
     * takes to get going and to stop (thick sauce keeps coming). glug: how unevenly it comes.
     */
    feel: {
      marinara: { flow: 1.0, lag: 0.16, glug: 0.3 },
      ranch: { flow: 1.7, lag: 0.04, glug: 0 },
    },
  },
  /** Spare cups of a cold sauce (ranch, mascarpone) you can have made ahead: three layers of four in its clear pan. */
  spareMax: 12,
  /** Marinara cups the hot table's front well holds (four across, two layers). */
  spareMaxHot: 8,
  /** Cents of sauce lost per spilled cup's worth: it ticks up as it hits the table. */
  spillCents: 100,
};

/** The bench under the fryers on the main screen: the salt bowl at the left, the boxes beside it, supplies below. */
export const BENCH = {
  /** Pixels from the bottom of the screen to the bottom of the boxes row (the supplies and the bar sit below). */
  bottomPx: 116,
  /** The boxes row's height, as a fraction of the screen height. */
  heightFrac: 0.17,
  /** The salt bowl's size on the bench. */
  bowlScale: 0.5,
};

/** New equipment turns up at the start of the shift that adds it: you see it arrive. */
export const ARRIVE = {
  /** The second fryer is wheeled in from the right: how long after the shift starts, and how long the roll takes (seconds). */
  fryerDelay: 0.7,
  fryerSeconds: 1.3,
  /** A new flavor's bin drops into the freezer the first time it's opened that shift: fall time, drop height (world units), and the bounce. */
  binSeconds: 0.45,
  binHeight: 12,
  binBounce: 0.5,
  /** How far open the freezer has to be before the bin drops (0 to 1). */
  binAfterOpen: 0.85,
};
