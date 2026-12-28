import { INITIALS, NAMES } from '../config/names';
import { RUSH, type RushFlavor, type RushSauce } from '../config/rush';

// The rules of the Rush, with no screen and no sound, so a script can work ten thousand shifts of it.

export type Doneness = 'raw' | 'golden' | 'late' | 'burst';
export interface Line {
  flavor: RushFlavor;
  n: number;
  cents: number;
  /** Its ravs are down (the Sharpie dot on the ticket). */
  dropped: boolean;
  /** They're in the box. */
  boxed: boolean;
  golden: boolean;
}
export interface Cup {
  sauce: RushSauce;
  /** The guest swapped it: the only time the ticket says which sauce. */
  sub: boolean;
  in: boolean;
}
export interface Ticket {
  id: number;
  name: string;
  lines: Line[];
  cups: Cup[];
  patience: number;
  max: number;
}
export interface Basket {
  flavor: RushFlavor | null;
  count: number;
  /** Seconds left hanging over the oil before it drops. */
  hang: number;
  cooked: number;
  held: boolean;
  rang: boolean;
  /** Seconds since it burst. */
  gone: number;
  lines: Line[];
}
export interface Bowl {
  flavor: RushFlavor;
  count: number;
  golden: boolean;
  lines: Line[];
}
export type RushEvent =
  | { type: 'load'; basket: number; flavor: RushFlavor; n: number; from: number; batched: boolean; ahead: boolean }
  | { type: 'drop'; basket: number }
  | { type: 'full' }
  | { type: 'golden'; basket: number }
  | { type: 'burst'; basket: number }
  | { type: 'cleared'; basket: number }
  | { type: 'dump'; basket: number; flavor: RushFlavor; n: number; golden: boolean }
  | { type: 'notyet'; basket: number }
  | { type: 'bowlfull' }
  | { type: 'toss'; flavor: RushFlavor; to: { box: number; n: number; at: number }[]; extra: number; golden: boolean; batched: boolean }
  | { type: 'cup'; box: number; sauce: RushSauce; slot: number }
  | { type: 'noone'; sauce: RushSauce }
  | { type: 'missing'; box: number; what: 'ravs' | 'sauce' }
  | { type: 'ready'; box: number }
  | { type: 'sent'; box: number; ticket: Ticket; cents: number; tip: number; golden: boolean; mult: number }
  | { type: 'print'; box: number; ticket: Ticket }
  | { type: 'walked'; box: number; ticket: Ticket }
  | { type: 'mult'; mult: number }
  | { type: 'frenzy'; on: boolean }
  | { type: 'menu'; flavor: RushFlavor }
  | { type: 'lastCall' }
  | { type: 'over' };
export type Move = { do: 'load'; flavor: RushFlavor } | { do: 'dump'; basket: number } | { do: 'toss' } | { do: 'cup'; sauce: RushSauce } | { do: 'send'; box: number };

export const flavorOf = (id: RushFlavor) => RUSH.flavors.find((f) => f.id === id) ?? RUSH.flavors[0]!;
const empty = (): Basket => ({ flavor: null, count: 0, hang: 0, cooked: 0, held: false, rang: false, gone: 0, lines: [] });
export const ready = (t: Ticket) => t.lines.every((l) => l.boxed) && t.cups.every((c) => c.in);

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
  golds = 0;
  batches = 0;
  burst = 0;
  walked = 0;
  frenzies = 0;
  baskets: Basket[] = Array.from({ length: RUSH.baskets }, empty);
  bowl: Bowl | null = null;
  tickets: (Ticket | null)[] = Array.from({ length: RUSH.boxes }, () => null);
  menu: RushFlavor[] = [];
  events: RushEvent[] = [];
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
    if (!b.flavor || b.hang > 0) return 'raw';
    const f = flavorOf(b.flavor);
    if (b.cooked < f.cook) return 'raw';
    if (this.frenzy > 0 || b.cooked < f.cook + f.gold) return 'golden';
    return b.cooked < f.cook + f.gold + f.late ? 'late' : 'burst';
  }

  /** The lines still waiting for this flavor to go down, the most impatient guest's first. */
  private due(flavor: RushFlavor) {
    return this.up().flatMap((t) => t.lines.filter((l) => l.flavor === flavor && !l.dropped && !l.boxed));
  }
  private up() {
    return this.tickets.filter((t): t is Ticket => !!t).sort((a, b) => a.patience - b.patience);
  }

  /** Tap a bag: the next line's ravs go in a basket. Again before it drops, and the next ticket's go in with them. */
  load(flavor: RushFlavor) {
    if (this.over || !this.menu.includes(flavor)) return;
    const line = this.due(flavor)[0];
    const n = line?.n ?? (flavor === 'gooey' ? 1 : RUSH.ahead);
    let i = this.baskets.findIndex((b) => b.flavor === flavor && b.hang > 0);
    const batched = i >= 0;
    if (batched && (!line || this.baskets[i]!.count + n > RUSH.capacity)) {
      // (Nobody else wants any: a second tap by accident isn't six ravs in the bin.)
      if (!line) return;
      i = -1;
    }
    if (i < 0) i = this.baskets.findIndex((b) => !b.flavor);
    if (i < 0) {
      this.events.push({ type: 'full' });
      return;
    }
    const b = this.baskets[i]!;
    const from = b.count;
    b.flavor = flavor;
    b.count += n;
    b.hang = RUSH.hang;
    if (line) {
      line.dropped = true;
      b.lines.push(line);
    }
    this.events.push({ type: 'load', basket: i, flavor, n, from, batched: from > 0, ahead: !line });
  }
  hold(i: number, on: boolean) {
    const b = this.baskets[i];
    if (b?.flavor) b.held = on;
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
    if (this.bowl && this.bowl.flavor !== b.flavor) {
      this.events.push({ type: 'bowlfull' });
      return;
    }
    const golden = d === 'golden';
    if (this.bowl) this.bowl = { ...this.bowl, count: this.bowl.count + b.count, golden: this.bowl.golden && golden, lines: [...this.bowl.lines, ...b.lines] };
    else this.bowl = { flavor: b.flavor, count: b.count, golden, lines: b.lines };
    this.events.push({ type: 'dump', basket: i, flavor: b.flavor, n: b.count, golden });
    this.baskets[i] = empty();
  }
  /** Salt and toss: they land in the boxes that want them. Anything over is Matt's. */
  toss() {
    const w = this.bowl;
    if (!w || this.over) return;
    this.bowl = null;
    const open = this.up().flatMap((t) => t.lines.filter((l) => l.flavor === w.flavor && !l.boxed));
    // Whoever they were dropped for, then whoever's still waiting on theirs to go down, then anybody.
    const rank = (l: Line) => (w.lines.includes(l) ? 0 : l.dropped ? 2 : 1);
    open.sort((a, b) => rank(a) - rank(b));
    let left = w.count;
    const to: { box: number; n: number; at: number }[] = [];
    for (const l of open) {
      if (l.n > left) continue;
      left -= l.n;
      l.boxed = true;
      l.dropped = true;
      l.golden = w.golden;
      const box = this.tickets.findIndex((t) => t?.lines.includes(l));
      const t = this.tickets[box]!;
      to.push({ box, n: l.n, at: t.lines.slice(0, t.lines.indexOf(l)).reduce((s, x) => s + x.n, 0) });
    }
    // (Ravs that went to somebody else leave a hole: the line they were meant for needs dropping again.)
    for (const l of w.lines) if (!l.boxed) l.dropped = false;
    const batched = new Set(to.map((x) => x.box)).size > 1;
    this.ravs += w.count - left;
    this.events.push({ type: 'toss', flavor: w.flavor, to, extra: left, golden: w.golden, batched });
    if (batched) {
      this.batches++;
      if (w.golden) this.light();
    }
    for (const x of to) this.check(x.box);
  }
  /** Tap a sauce: a cup of it goes to the box that wants one, the most impatient first. */
  cup(sauce: RushSauce) {
    if (this.over) return;
    const t = this.up().find((x) => x.cups.some((c) => c.sauce === sauce && !c.in));
    if (!t) {
      this.events.push({ type: 'noone', sauce });
      return;
    }
    const slot = t.cups.findIndex((c) => c.sauce === sauce && !c.in);
    t.cups[slot]!.in = true;
    const box = this.tickets.indexOf(t);
    this.events.push({ type: 'cup', box, sauce, slot });
    this.check(box);
  }
  private check(box: number) {
    const t = this.tickets[box];
    if (t && ready(t)) this.events.push({ type: 'ready', box });
  }
  /** Dress it, shut it, out it goes. */
  send(box: number) {
    const t = this.tickets[box];
    if (!t || this.over) return;
    if (!ready(t)) {
      this.events.push({ type: 'missing', box, what: t.lines.every((l) => l.boxed) ? 'sauce' : 'ravs' });
      return;
    }
    const golden = t.lines.every((l) => l.golden);
    const was = this.mult;
    if (golden) {
      this.chain++;
      this.golds++;
      this.bestChain = Math.max(this.bestChain, this.chain);
    } else this.stepDown();
    const price = Math.round(t.lines.reduce((s, l) => s + l.cents, 0) * (golden ? 1 : RUSH.darkPay));
    const tip = golden ? Math.round((RUSH.tip * this.mult + RUSH.quick * Math.max(0, t.patience / t.max)) * (this.frenzy > 0 ? RUSH.frenzy.tips : 1)) : 0;
    this.cents += price + tip;
    this.tips += tip;
    this.boxes++;
    this.free(box);
    this.events.push({ type: 'sent', box, ticket: t, cents: price + tip, tip, golden, mult: this.mult });
    if (this.mult > was) this.events.push({ type: 'mult', mult: this.mult });
    if (golden) this.light();
  }

  private light() {
    if (this.frenzy > 0) return;
    this.letters++;
    if (this.letters < RUSH.letters.length) return;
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
    const wanted = this.up().flatMap((t) => t.lines.filter((l) => !l.dropped).map((l) => l.flavor));
    let flavor = this.pick(this.menu);
    // (Something that's just gone on the menu gets asked for.)
    if (this.clock - newest.from < 6 && this.menu.length > 1) flavor = newest.id;
    else if (wanted.length && this.rnd() < RUSH.same) flavor = this.pick(wanted);
    // (Gooey's a treat, not a meal.)
    else if (flavor === 'gooey' && this.rnd() < 0.4) flavor = this.pick(this.menu);
    const f = flavorOf(flavor);
    const line = (id: RushFlavor, n: number, cents: number): Line => ({ flavor: id, n, cents, dropped: false, boxed: false, golden: false });
    const size = f.sizes[this.rnd() < r.ten + (flavor === 'gooey' ? 0.35 : 0) ? 1 : 0]!;
    let lines = [line(flavor, size.n, size.cents)];
    const mates = this.menu.filter((m) => m !== flavor && flavorOf(m).splits);
    if (f.splits && mates.length && this.rnd() < r.split) lines = [flavor, this.pick(mates)].map((id) => line(id, size.n / 2, size.cents / 2));
    const cups: Cup[] = [];
    for (const l of lines) {
      const sauce = flavorOf(l.flavor).sauce;
      if (!cups.some((c) => c.sauce === sauce)) cups.push({ sauce, sub: false, in: false });
    }
    if (cups.length === 1 && flavor !== 'gooey' && this.menu.includes('buffalo') && this.rnd() < r.sub) cups[0] = { sauce: cups[0]!.sauce === 'ranch' ? 'marinara' : 'ranch', sub: true, in: false };
    let name = this.last;
    while (name === this.last || this.up().some((t) => t.name.startsWith(name))) name = this.pick(NAMES);
    this.last = name;
    const ticket: Ticket = { id: this.id++, name: `${name} ${this.pick(INITIALS)}.`, lines, cups, patience: r.patience, max: r.patience };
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
      if (b.hang > 0) {
        b.hang -= dt * (hot ? 1.6 : 1);
        if (b.hang <= 0) {
          b.hang = 0;
          this.events.push({ type: 'drop', basket: i });
        }
        return;
      }
      if (this.doneness(b) === 'burst') {
        b.gone += dt;
        if (b.gone >= RUSH.burstClear) {
          this.baskets[i] = empty();
          this.events.push({ type: 'cleared', basket: i });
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
        for (const l of b.lines) if (!l.boxed) l.dropped = false;
        b.lines = [];
        this.slip();
        this.events.push({ type: 'burst', basket: i });
      }
    });
    const r = this.ramp();
    this.tickets.forEach((t, i) => {
      if (t) {
        // (Nobody walks out on a box that's shut-the-lid ready: that one's only waiting on you.)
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
      if ([1, 0, 2].indexOf(i) < r.up && this.wait[i]! <= 0 && this.left > 7) this.print(i);
    });
    if (!this.called && this.left <= RUSH.lastCall) {
      this.called = true;
      this.events.push({ type: 'lastCall' });
    }
    if (this.left <= 0) {
      this.over = true;
      this.events.push({ type: 'over' });
    }
  }
}

/** What a cook would do next, if anything: what the hand points at, what the title's ghost does, and how the balance is tested. */
export function rushMove(s: RushSim, opts = { batch: true }): Move | null {
  const up = s.tickets.flatMap((t, i) => (t ? [{ t, i }] : [])).sort((a, b) => a.t.patience - b.t.patience);
  // A second ticket's worth goes in before the basket drops.
  if (opts.batch)
    for (const b of s.baskets) {
      if (!b.flavor || b.hang <= 0.1) continue;
      const l = up.flatMap(({ t }) => t.lines).find((x) => x.flavor === b.flavor && !x.dropped && !x.boxed);
      if (l && b.count + l.n <= RUSH.capacity) return { do: 'load', flavor: b.flavor };
    }
  if (s.bowl) return { do: 'toss' };
  const hot = s.baskets.findIndex((b) => b.flavor && !b.held && s.doneness(b) === 'late');
  if (hot >= 0) return { do: 'dump', basket: hot };
  const gold = s.baskets.flatMap((b, i) => (b.flavor && !b.held && s.doneness(b) === 'golden' && b.lines.some((l) => up.some(({ t }) => t.lines.includes(l) && !l.boxed)) ? [i] : []));
  if (gold.length) return { do: 'dump', basket: gold[0]! };
  for (const { t, i } of up) if (ready(t)) return { do: 'send', box: i };
  if (s.baskets.some((b) => !b.flavor)) for (const { t } of up) for (const l of t.lines) if (!l.dropped && !l.boxed) return { do: 'load', flavor: l.flavor };
  for (const { t } of up) for (const c of t.cups) if (!c.in) return { do: 'cup', sauce: c.sauce };
  return null;
}
export function doMove(s: RushSim, m: Move) {
  if (m.do === 'load') s.load(m.flavor);
  else if (m.do === 'dump') s.dump(m.basket);
  else if (m.do === 'toss') s.toss();
  else if (m.do === 'cup') s.cup(m.sauce);
  else s.send(m.box);
}
