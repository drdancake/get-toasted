import { INITIALS, NAMES } from '../config/names';
import { RUSH, type RushFlavor, type RushSauce } from '../config/rush';

// The rules of the Rush, with no screen and no sound, so a script can work ten thousand shifts of it.
// The hands are in here too: what's being held (a bag, a ladle, the bowl over a box) runs on the shift's clock.

export type Doneness = 'raw' | 'golden' | 'late' | 'burst';
export type Pour = 'shy' | 'nailed' | 'much';
/** What can go right with a box. */
export type Mark = 'golden' | 'drained' | 'salted' | 'sauced' | 'dressed';
export interface Line {
  flavor: RushFlavor;
  n: number;
  cents: number;
  /** In the box so far. */
  got: number;
  /** Its ravs are down (the Sharpie dot on the ticket). */
  dropped: boolean;
  golden: boolean;
  greasy: boolean;
  salt: 'ok' | 'bland' | 'salty';
}
export interface Cup {
  sauce: RushSauce;
  /** The guest swapped it: the only time the ticket says which sauce. */
  sub: boolean;
  in: Pour | null;
}
export interface Ticket {
  id: number;
  name: string;
  lines: Line[];
  cups: Cup[];
  /** Parsley and parm, 0 to 1. */
  dress: number;
  patience: number;
  max: number;
}
export interface Basket {
  flavor: RushFlavor | null;
  count: number;
  oil: boolean;
  cooked: number;
  /** Seconds of dripping left. */
  drip: number;
  held: boolean;
  rang: boolean;
  gone: number;
}
export interface Bowl {
  flavor: RushFlavor;
  count: number;
  golden: boolean;
  greasy: boolean;
  tosses: number;
}
export type RushEvent =
  | { type: 'grab'; basket: number; flavor: RushFlavor; count: number; hit: boolean }
  | { type: 'full' }
  | { type: 'drop'; basket: number }
  | { type: 'pull'; basket: number; done: Doneness }
  | { type: 'drained'; basket: number }
  | { type: 'golden'; basket: number }
  | { type: 'burst'; basket: number }
  | { type: 'cleared'; basket: number }
  | { type: 'dump'; basket: number; flavor: RushFlavor; n: number; golden: boolean; greasy: boolean }
  | { type: 'notyet'; basket: number }
  | { type: 'bowlfull' }
  | { type: 'ate'; n: number }
  | { type: 'toss'; n: number; sweet: boolean }
  | { type: 'pour'; box: number; slot: number; line: Line; left: number; full: boolean }
  | { type: 'batched' }
  | { type: 'cup'; box: number; sauce: RushSauce; how: Pour }
  | { type: 'spill'; sauce: RushSauce }
  | { type: 'noone'; sauce: RushSauce }
  | { type: 'dressed'; box: number }
  | { type: 'missing'; box: number; what: 'ravs' | 'sauce' }
  | { type: 'ready'; box: number }
  | { type: 'sent'; box: number; ticket: Ticket; cents: number; tip: number; marks: Mark[]; good: boolean; perfect: boolean }
  | { type: 'print'; box: number; ticket: Ticket }
  | { type: 'walked'; box: number; ticket: Ticket }
  | { type: 'mult'; mult: number }
  | { type: 'frenzy'; on: boolean }
  | { type: 'menu'; flavor: RushFlavor }
  | { type: 'lastCall' }
  | { type: 'over' };

export const flavorOf = (id: RushFlavor) => RUSH.flavors.find((f) => f.id === id) ?? RUSH.flavors[0]!;
const empty = (): Basket => ({ flavor: null, count: 0, oil: false, cooked: 0, drip: 0, held: false, rang: false, gone: 0 });
export const boxed = (l: Line) => l.got >= l.n;
export const packed = (t: Ticket) => t.lines.every(boxed);
export const ready = (t: Ticket) => packed(t) && t.cups.every((c) => c.in);
export function marksOf(t: Ticket): Mark[] {
  const m: Mark[] = [];
  if (t.lines.every((l) => l.golden)) m.push('golden');
  if (t.lines.every((l) => !l.greasy)) m.push('drained');
  if (t.lines.every((l) => l.salt === 'ok')) m.push('salted');
  if (t.cups.every((c) => c.in === 'nailed')) m.push('sauced');
  if (t.dress >= 1) m.push('dressed');
  return m;
}

export class RushSim {
  time = 0;
  cents = 0;
  tips = 0;
  chain = 0;
  bestChain = 0;
  letters = 0;
  frenzy = 0;
  over = false;
  boxes = 0;
  ravs = 0;
  perfects = 0;
  batches = 0;
  burst = 0;
  walked = 0;
  frenzies = 0;
  baskets: Basket[] = Array.from({ length: RUSH.baskets }, empty);
  bowl: Bowl | null = null;
  tickets: (Ticket | null)[] = Array.from({ length: RUSH.boxes }, () => null);
  menu: RushFlavor[] = [];
  events: RushEvent[] = [];
  /** The bag being held open, and the seconds to the next rav out of it. */
  bag: { flavor: RushFlavor; next: number; basket: number } | null = null;
  /** The ladle that's pouring, and how full the cup under each sauce is. */
  ladle: RushSauce | null = null;
  fill: Record<RushSauce, number> = { marinara: 0, ranch: 0, mascarpone: 0 };
  /** The box the bowl's tipped over. */
  tipped: number | null = null;
  private pourNext = 0;
  /** The boxes this bowlful has gone to. */
  private went = new Set<number>();
  private wait: number[] = [0, 0.8, 1.6];
  private id = 1;
  private called = false;
  private last = '';

  constructor(private headStart = 0, private rnd: () => number = Math.random) {}

  get left() {
    return Math.max(0, RUSH.seconds - this.time);
  }
  get clock() {
    return this.time + this.headStart;
  }
  get mult() {
    let m = 1;
    RUSH.chain.forEach((c, i) => {
      if (this.chain >= c) m = i + 1;
    });
    return m;
  }
  ramp() {
    const R = RUSH.ramp;
    const t = this.clock;
    for (let i = 1; i < R.length; i++) {
      const a = R[i - 1]!;
      const b = R[i]!;
      if (t >= b.at) continue;
      const f = (t - a.at) / (b.at - a.at);
      const l = (x: number, y: number) => x + (y - x) * f;
      return { up: a.up, patience: l(a.patience, b.patience), gap: l(a.gap, b.gap), ten: l(a.ten, b.ten), split: l(a.split, b.split), sub: l(a.sub, b.sub) };
    }
    return R[R.length - 1]!;
  }
  doneness(b: Basket): Doneness {
    if (!b.flavor) return 'raw';
    const f = flavorOf(b.flavor);
    if (b.cooked < f.cook) return 'raw';
    if (b.cooked < f.cook + f.gold) return 'golden';
    if (this.frenzy > 0) return 'golden';
    return b.cooked < f.cook + f.gold + f.late ? 'late' : 'burst';
  }
  /** Tickets up, the most impatient first. */
  up() {
    return this.tickets.filter((t): t is Ticket => !!t).sort((a, b) => a.patience - b.patience);
  }
  /** What a flavor's still owed, line by line, that isn't down yet. */
  due(flavor: RushFlavor) {
    return this.up().flatMap((t) => t.lines.filter((l) => l.flavor === flavor && !l.dropped && !boxed(l)));
  }
  /** The numbers worth stopping on: the first ticket's, the first two's... */
  targets(flavor: RushFlavor) {
    let sum = 0;
    return this.due(flavor).map((l) => (sum += l.n - l.got));
  }

  // ---- The hands ----

  /** Hold a bag open (or let it go). */
  openBag(flavor: RushFlavor | null) {
    if (!flavor || this.over || !this.menu.includes(flavor)) {
      this.bag = null;
      return;
    }
    let i = this.baskets.findIndex((b) => b.flavor === flavor && !b.oil && b.cooked === 0 && b.count < RUSH.capacity);
    if (i < 0) i = this.baskets.findIndex((b) => !b.flavor);
    if (i < 0) {
      this.events.push({ type: 'full' });
      return;
    }
    this.bag = { flavor, next: 0, basket: i };
    this.stepBag(0);
    if (this.bag) this.bag.next = Math.max(this.bag.next, RUSH.grab.hold);
  }
  private stepBag(dt: number) {
    const g = this.bag;
    if (!g) return;
    g.next -= dt;
    while (g.next <= 0 && this.bag) {
      const b = this.baskets[g.basket]!;
      if ((b.flavor && b.flavor !== g.flavor) || b.oil || b.count >= RUSH.capacity) {
        this.bag = null;
        return;
      }
      b.flavor = g.flavor;
      b.count++;
      const hit = this.targets(g.flavor).includes(b.count);
      this.events.push({ type: 'grab', basket: g.basket, flavor: g.flavor, count: b.count, hit });
      g.next += RUSH.grab.every + (hit ? RUSH.grab.stick : 0);
    }
  }
  hold(i: number, on: boolean) {
    const b = this.baskets[i];
    if (b?.flavor) b.held = on;
  }
  /** Tap a basket: down into the oil, or up onto its bar. */
  dunk(i: number) {
    const b = this.baskets[i];
    if (!b?.flavor || this.over || this.doneness(b) === 'burst') return;
    b.held = false;
    if (b.oil) {
      b.oil = false;
      b.drip = RUSH.drain;
      this.events.push({ type: 'pull', basket: i, done: this.doneness(b) });
      return;
    }
    if (this.bag?.basket === i) this.bag = null;
    b.oil = true;
    // The Sharpie dots: whoever this is enough for.
    if (b.cooked === 0) {
      let left = b.count;
      for (const l of this.due(b.flavor)) {
        if (l.n - l.got > left) continue;
        left -= l.n - l.got;
        l.dropped = true;
      }
    }
    this.events.push({ type: 'drop', basket: i });
  }
  /** Bring a basket down to the bowl. */
  dump(i: number) {
    const b = this.baskets[i];
    if (!b?.flavor || this.over) return;
    b.held = false;
    const d = this.doneness(b);
    if (d === 'burst') return;
    if (d === 'raw') {
      this.events.push({ type: 'notyet', basket: i });
      return;
    }
    const w = this.bowl;
    if (w && w.flavor !== b.flavor) {
      if (this.up().some((t) => t.lines.some((l) => l.flavor === w.flavor && !boxed(l)))) {
        this.events.push({ type: 'bowlfull' });
        return;
      }
      this.events.push({ type: 'ate', n: w.count });
      this.bowl = null;
    }
    const golden = d === 'golden';
    const greasy = b.oil || b.drip > 0;
    const n = b.count;
    if (this.bowl) this.bowl = { flavor: b.flavor, count: this.bowl.count + n, golden: this.bowl.golden && golden, greasy: this.bowl.greasy || greasy, tosses: Math.min(this.bowl.tosses, 1) };
    else {
      this.bowl = { flavor: b.flavor, count: n, golden, greasy, tosses: 0 };
      this.went.clear();
    }
    this.events.push({ type: 'dump', basket: i, flavor: b.flavor, n, golden, greasy });
    this.baskets[i] = empty();
  }
  /** A pinch and a toss. */
  toss() {
    const w = this.bowl;
    if (!w || this.over) return;
    w.tosses++;
    this.events.push({ type: 'toss', n: w.tosses, sweet: w.flavor === 'gooey' });
  }
  /** How a bowlful's seasoned as it stands. */
  seasoned(w: Bowl): Line['salt'] {
    if (w.tosses < (w.flavor === 'gooey' ? RUSH.salt.sweetMin : RUSH.salt.min)) return 'bland';
    return w.tosses > RUSH.salt.max ? 'salty' : 'ok';
  }
  /** Tip the bowl over a box (or take it away). */
  tip(box: number | null) {
    if (box !== this.tipped) this.pourNext = RUSH.pourDelay;
    this.tipped = box;
  }
  private stepPour(dt: number) {
    if (this.tipped === null || !this.bowl) return;
    this.pourNext -= dt;
    while (this.pourNext <= 0 && this.bowl) {
      const w: Bowl = this.bowl;
      const box = this.tipped;
      const t = this.tickets[box];
      const l = t?.lines.find((x) => x.flavor === w.flavor && !boxed(x));
      if (!t || !l) return;
      this.pourNext += RUSH.pour;
      const slot = t.lines.slice(0, t.lines.indexOf(l)).reduce((s, x) => s + x.n, 0) + l.got;
      const salt = this.seasoned(w);
      if (l.got === 0) {
        l.golden = w.golden;
        l.greasy = w.greasy;
        l.salt = salt;
      } else {
        l.golden = l.golden && w.golden;
        l.greasy = l.greasy || w.greasy;
        if (salt !== 'ok') l.salt = salt;
      }
      l.got++;
      w.count--;
      this.ravs++;
      const full = boxed(l);
      this.events.push({ type: 'pour', box, slot, line: l, left: w.count, full });
      if (full) {
        l.dropped = true;
        this.went.add(box);
        if (this.went.size === 2) {
          this.batches++;
          this.events.push({ type: 'batched' });
          if (w.golden) this.light(1);
        }
        if (ready(t)) this.events.push({ type: 'ready', box });
      }
      if (w.count <= 0) {
        this.bowl = null;
        // (Came up short: what's missing wants dropping again.)
        if (!full) l.dropped = false;
      }
    }
  }
  /** Hold the ladle over the cup (or stop). */
  pourSauce(sauce: RushSauce | null) {
    const was = this.ladle;
    if (sauce) {
      if (this.over) return;
      if (!this.wants(sauce)) {
        this.events.push({ type: 'noone', sauce });
        return;
      }
      this.ladle = sauce;
      return;
    }
    this.ladle = null;
    if (!was) return;
    const f = this.fill[was];
    const L = RUSH.ladle;
    if (f < L.short) return;
    const t = this.wants(was);
    this.fill[was] = 0;
    if (!t) return;
    const how: Pour = f < L.shy ? 'shy' : f <= L.much ? 'nailed' : 'much';
    t.cups.find((c) => c.sauce === was && !c.in)!.in = how;
    const box = this.tickets.indexOf(t);
    this.events.push({ type: 'cup', box, sauce: was, how });
    if (ready(t)) this.events.push({ type: 'ready', box });
  }
  /** Whose cup this is: a box that's only waiting on it, else the most impatient. */
  wants(sauce: RushSauce) {
    const up = this.up().filter((x) => x.cups.some((c) => c.sauce === sauce && !c.in));
    return up.find(packed) ?? up[0];
  }
  private stepLadle(dt: number) {
    const s = this.ladle;
    if (!s) return;
    this.fill[s] += dt / RUSH.ladle[s];
    if (this.fill[s] < RUSH.ladle.over) return;
    this.fill[s] = 0;
    this.ladle = null;
    this.events.push({ type: 'spill', sauce: s });
  }
  /** Rub parsley and parm over a box, this many box widths. */
  dress(box: number, by: number) {
    const t = this.tickets[box];
    if (!t || this.over || !packed(t) || t.dress >= 1) return false;
    t.dress = Math.min(1, t.dress + by / RUSH.dress);
    if (t.dress >= 1) this.events.push({ type: 'dressed', box });
    return true;
  }
  /** Shut it, out it goes. */
  send(box: number) {
    const t = this.tickets[box];
    if (!t || this.over) return;
    if (!ready(t)) {
      this.events.push({ type: 'missing', box, what: packed(t) ? 'sauce' : 'ravs' });
      return;
    }
    const marks = marksOf(t);
    const golden = marks.includes('golden');
    const perfect = marks.length === 5;
    const good = golden && marks.length >= 4;
    const was = this.mult;
    if (good) {
      this.chain++;
      this.bestChain = Math.max(this.bestChain, this.chain);
    } else if (marks.length < 3 || !golden) this.stepDown();
    if (perfect) this.perfects++;
    const price = Math.round(t.lines.reduce((s, l) => s + l.cents, 0) * (golden ? 1 : RUSH.darkPay));
    const tip = Math.round((marks.length * RUSH.tip * this.mult + RUSH.quick * Math.max(0, t.patience / t.max) + (perfect ? RUSH.perfect : 0)) * (this.frenzy > 0 ? RUSH.frenzy.tips : 1));
    this.cents += price + tip;
    this.tips += tip;
    this.boxes++;
    this.free(box);
    this.events.push({ type: 'sent', box, ticket: t, cents: price + tip, tip, marks, good, perfect });
    if (this.mult > was) this.events.push({ type: 'mult', mult: this.mult });
    if (good) this.light(perfect ? 2 : 1);
  }

  private light(n: number) {
    if (this.frenzy > 0) return;
    this.letters += n;
    if (this.letters < RUSH.letters.length) return;
    this.letters = RUSH.letters.length;
    this.frenzy = RUSH.frenzy.seconds;
    this.frenzies++;
    this.events.push({ type: 'frenzy', on: true });
  }
  private free(box: number) {
    this.tickets[box] = null;
    this.wait[box] = this.frenzy > 0 ? 0.1 : this.ramp().gap;
  }
  /** A slip costs one step of the multiplier, never the whole run of them. */
  private stepDown() {
    this.chain = Math.min(this.chain, RUSH.chain[Math.max(0, this.mult - 2)] ?? 0);
  }
  private slip() {
    this.stepDown();
    this.letters = Math.max(0, this.letters - RUSH.dim);
  }
  private pick<T>(xs: T[]) {
    return xs[Math.floor(this.rnd() * xs.length)]!;
  }

  private print(box: number) {
    const r = this.ramp();
    const newest = flavorOf(this.menu[this.menu.length - 1]!);
    const wanted = this.up().flatMap((t) => t.lines.filter((l) => !l.dropped && !boxed(l)).map((l) => l.flavor));
    let flavor = this.pick(this.menu);
    // (Something that's just gone on the menu gets asked for.)
    if (this.clock - newest.from < 8 && this.menu.length > 1) flavor = newest.id;
    else if (wanted.length && this.rnd() < RUSH.same) flavor = this.pick(wanted);
    // (Gooey's a treat, not a meal.)
    else if (flavor === 'gooey' && this.rnd() < 0.4) flavor = this.pick(this.menu);
    const f = flavorOf(flavor);
    const line = (id: RushFlavor, n: number, cents: number): Line => ({ flavor: id, n, cents, got: 0, dropped: false, golden: false, greasy: false, salt: 'bland' });
    const size = f.sizes[this.rnd() < r.ten + (flavor === 'gooey' ? 0.35 : 0) ? 1 : 0]!;
    let lines = [line(flavor, size.n, size.cents)];
    const mates = this.menu.filter((m) => m !== flavor && flavorOf(m).splits);
    if (f.splits && mates.length && this.rnd() < r.split) lines = [flavor, this.pick(mates)].map((id) => line(id, size.n / 2, size.cents / 2));
    const cups: Cup[] = [];
    for (const l of lines) {
      const sauce = flavorOf(l.flavor).sauce;
      if (!cups.some((c) => c.sauce === sauce)) cups.push({ sauce, sub: false, in: null });
    }
    if (cups.length === 1 && flavor !== 'gooey' && this.menu.includes('buffalo') && this.rnd() < r.sub) cups[0] = { sauce: cups[0]!.sauce === 'ranch' ? 'marinara' : 'ranch', sub: true, in: null };
    let name = this.last;
    while (name === this.last || this.up().some((t) => t.name.startsWith(name))) name = this.pick(NAMES);
    this.last = name;
    const ticket: Ticket = { id: this.id++, name: `${name} ${this.pick(INITIALS)}.`, lines, cups, dress: 0, patience: r.patience, max: r.patience };
    this.tickets[box] = ticket;
    this.events.push({ type: 'print', box, ticket });
  }

  update(dt: number) {
    if (this.over) return;
    this.time += dt;
    for (const f of RUSH.flavors)
      if (this.clock >= f.from && !this.menu.includes(f.id)) {
        this.menu.push(f.id);
        this.events.push({ type: 'menu', flavor: f.id });
      }
    this.stepBag(dt);
    this.stepPour(dt);
    this.stepLadle(dt);
    if (this.frenzy > 0) {
      this.frenzy = Math.max(0, this.frenzy - dt);
      if (this.frenzy === 0) {
        this.letters = 0;
        for (const b of this.baskets) if (b.flavor) b.cooked = Math.min(b.cooked, flavorOf(b.flavor).cook + 0.2);
        this.events.push({ type: 'frenzy', on: false });
      }
    }
    const hot = this.frenzy > 0;
    this.baskets.forEach((b, i) => {
      if (!b.flavor) return;
      if (this.doneness(b) === 'burst') {
        b.gone += dt;
        if (b.gone >= RUSH.burstClear) {
          this.baskets[i] = empty();
          this.events.push({ type: 'cleared', basket: i });
        }
        return;
      }
      if (!b.oil) {
        if (b.drip > 0) {
          b.drip = Math.max(0, b.drip - dt * (hot ? 2 : 1));
          if (b.drip === 0) this.events.push({ type: 'drained', basket: i });
        }
        return;
      }
      b.cooked += dt * (b.held ? RUSH.heldCook : 1) * (hot ? RUSH.frenzy.cook : 1);
      const d = this.doneness(b);
      if (d === 'golden' && !b.rang) {
        b.rang = true;
        this.events.push({ type: 'golden', basket: i });
      } else if (d === 'burst') {
        this.burst++;
        // (What was in it wants dropping again: as many lines as it was good for.)
        let n = b.count;
        for (const t of this.up()) for (const l of t.lines) if (l.flavor === b.flavor && l.dropped && !boxed(l) && n >= l.n - l.got) {
          n -= l.n - l.got;
          l.dropped = false;
        }
        this.slip();
        this.events.push({ type: 'burst', basket: i });
      }
    });
    const r = this.ramp();
    this.tickets.forEach((t, i) => {
      if (t) {
        // (Nobody walks out on a box that only wants its lid shut.)
        if (!hot && !ready(t)) t.patience -= dt;
        if (t.patience <= 0) {
          this.walked++;
          this.slip();
          this.free(i);
          this.events.push({ type: 'walked', box: i, ticket: t });
        }
        return;
      }
      this.wait[i] = (this.wait[i] ?? 0) - dt;
      if ([1, 0, 2].indexOf(i) < r.up && this.wait[i]! <= 0 && this.left > 14) this.print(i);
    });
    if (!this.called && this.left <= RUSH.lastCall) {
      this.called = true;
      this.events.push({ type: 'lastCall' });
    }
    if (this.left <= 0) {
      this.over = true;
      this.bag = null;
      this.ladle = null;
      this.events.push({ type: 'over' });
    }
  }
}

export type Move =
  | { do: 'grab'; flavor: RushFlavor; to: number }
  | { do: 'drop' | 'pull' | 'dump'; basket: number }
  | { do: 'salt' }
  | { do: 'pour'; box: number }
  | { do: 'sauce'; sauce: RushSauce }
  | { do: 'dress' | 'send'; box: number };

/** What a cook would do next, if anything: what the hand points at, what the title's ghost does, and how the balance is tested. */
export function rushMove(s: RushSim, opts: { batch?: boolean; dress?: boolean } = {}): Move | null {
  const up = s.up();
  const at = (t: Ticket) => s.tickets.indexOf(t);
  const down = (want: Doneness) => s.baskets.findIndex((b) => b.flavor && b.oil && !b.held && s.doneness(b) === want);
  if (down('late') >= 0) return { do: 'pull', basket: down('late') };
  // Finish counting what's in your hand.
  const open = s.baskets.findIndex((b) => b.flavor && !b.oil && b.cooked === 0);
  if (open >= 0) {
    const b = s.baskets[open]!;
    const T = s.targets(b.flavor!).filter((n) => n <= RUSH.capacity);
    const to = opts.batch === false ? T[0] : T[T.length - 1];
    return to && b.count < to ? { do: 'grab', flavor: b.flavor!, to } : { do: 'drop', basket: open };
  }
  if (down('golden') >= 0) return { do: 'pull', basket: down('golden') };
  const w = s.bowl;
  if (w) {
    const t = up.find((x) => x.lines.some((l) => l.flavor === w.flavor && !boxed(l)));
    if (t) return s.seasoned(w) === 'bland' ? { do: 'salt' } : { do: 'pour', box: at(t) };
  }
  const hung = s.baskets.findIndex((b) => b.flavor && !b.oil && !b.held && b.cooked > 0 && b.drip <= 0);
  if (hung >= 0) return { do: 'dump', basket: hung };
  for (const t of up) if (ready(t)) return opts.dress !== false && t.dress < 1 ? { do: 'dress', box: at(t) } : { do: 'send', box: at(t) };
  if (s.baskets.some((b) => !b.flavor))
    for (const t of up)
      for (const l of t.lines)
        if (!l.dropped && !boxed(l)) {
          const T = s.targets(l.flavor).filter((n) => n <= RUSH.capacity);
          return { do: 'grab', flavor: l.flavor, to: (opts.batch === false ? T[0] : T[T.length - 1]) ?? l.n };
        }
  for (const t of up) for (const c of t.cups) if (!c.in) return { do: 'sauce', sauce: c.sauce };
  return null;
}

/** Somebody working the line: does what rushMove says, in the time hands take. The title's ghost, and the balance. */
export class Ghost {
  private wait = 0;
  private job: { m: Move; t: number; stop: number } | null = null;
  constructor(private skill: { gap: number; slop: number; batch: number; dress: number }) {}
  /** What it's doing with its hands, for the view. */
  get doing() {
    return this.job;
  }
  update(s: RushSim, dt: number) {
    if (s.over) return;
    const j = this.job;
    if (j) {
      j.t += dt;
      const m = j.m;
      let done = false;
      if (m.do === 'grab') done = !s.bag || s.baskets[s.bag.basket]!.count >= m.to;
      else if (m.do === 'pour') done = !s.bowl || !s.tickets[m.box]?.lines.some((l) => l.flavor === s.bowl!.flavor && !boxed(l)) || j.t > 2.5;
      else if (m.do === 'sauce') done = !s.ladle || s.fill[m.sauce] >= j.stop;
      else if (m.do === 'dress') {
        s.dress(m.box, dt * 3.4);
        done = !s.tickets[m.box] || s.tickets[m.box]!.dress >= 1 || j.t > 1;
      } else if (m.do === 'dump') {
        done = j.t > 0.3;
        if (done) s.dump(m.basket);
      } else done = true;
      if (!done) return;
      if (m.do === 'grab') s.openBag(null);
      if (m.do === 'pour') s.tip(null);
      if (m.do === 'sauce') s.pourSauce(null);
      this.job = null;
      const quick = m.do === 'salt' ? 0.22 : m.do === 'dress' ? 0.4 : m.do === 'grab' ? 0.6 : 1;
      this.wait = this.skill.gap * quick * (0.6 + Math.random() * 0.8);
      return;
    }
    this.wait -= dt;
    if (this.wait > 0) return;
    const m = rushMove(s, { batch: Math.random() < this.skill.batch, dress: Math.random() < this.skill.dress });
    if (!m) return;
    if (Math.random() < this.skill.slop) {
      this.wait = this.skill.gap;
      return;
    }
    this.job = { m, t: 0, stop: 0.97 + (Math.random() + Math.random() - 1) * (0.06 + this.skill.slop * 2) };
    if (m.do === 'grab') s.openBag(m.flavor);
    else if (m.do === 'drop' || m.do === 'pull') s.dunk(m.basket);
    else if (m.do === 'dump') s.hold(m.basket, true);
    else if (m.do === 'salt') s.toss();
    else if (m.do === 'pour') s.tip(m.box);
    else if (m.do === 'sauce') s.pourSauce(m.sauce);
    else if (m.do === 'send') s.send(m.box);
  }
}
