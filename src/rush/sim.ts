import { RUSH, type RushFlavor } from '../config/rush';

// The rules of the Rush, with no screen and no sound, so a script can play ten thousand runs of it.

export type Doneness = 'raw' | 'golden' | 'late' | 'burnt';
export interface Vat {
  flavor: RushFlavor | null;
  /** Seconds in the oil, at the flavor's own pace. */
  cooked: number;
  held: boolean;
  /** Seconds since it burnt. */
  smoke: number;
  /** It has rung golden (once a basket). */
  rang: boolean;
}
export interface Portion {
  flavor: RushFlavor;
  done: boolean;
}
export interface Guest {
  id: number;
  matt: boolean;
  order: Portion[];
  patience: number;
  max: number;
}
export type RushEvent =
  | { type: 'load'; vat: number; flavor: RushFlavor; auto: boolean }
  | { type: 'full' }
  | { type: 'golden'; vat: number }
  | { type: 'burnt'; vat: number }
  | { type: 'cleared'; vat: number }
  | { type: 'fed'; vat: number; seat: number; flavor: RushFlavor; golden: boolean; cents: number; chain: number; mult: number; done: boolean; frenzy: boolean; cooked: number }
  | { type: 'refused'; vat: number; seat: number; why: 'raw' | 'wrong' | 'burnt' }
  | { type: 'arrive'; seat: number; guest: Guest }
  | { type: 'leave'; seat: number; happy: boolean; matt: boolean }
  | { type: 'mult'; mult: number }
  | { type: 'frenzy'; on: boolean }
  | { type: 'menu'; flavor: RushFlavor }
  | { type: 'lastCall' }
  | { type: 'over' };

export const flavorOf = (id: RushFlavor) => RUSH.flavors.find((f) => f.id === id) ?? RUSH.flavors[0]!;

export class RushSim {
  time = 0;
  cents = 0;
  chain = 0;
  bestChain = 0;
  letters = 0;
  /** Seconds of frenzy left. */
  frenzy = 0;
  over = false;
  fed = 0;
  golds = 0;
  burnt = 0;
  walked = 0;
  frenzies = 0;
  vats: Vat[] = Array.from({ length: RUSH.vats }, () => ({ flavor: null, cooked: 0, held: false, smoke: 0, rang: false }));
  seats: (Guest | null)[] = Array.from({ length: RUSH.seats }, () => null);
  events: RushEvent[] = [];
  menu: RushFlavor[] = [];
  private wait: number[] = Array.from({ length: RUSH.seats }, () => 0);
  private nextId = 1;
  private mattCame = false;
  private called = false;

  constructor(private headStart = 0, private rnd: () => number = Math.random, private seconds: number = RUSH.seconds) {}

  get left() {
    return Math.max(0, this.seconds - this.time);
  }
  /** Seconds on the difficulty clock. */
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
      if (t < b.at) {
        const f = (t - a.at) / (b.at - a.at);
        const l = (x: number, y: number) => x + (y - x) * f;
        return { seats: a.seats, patience: l(a.patience, b.patience), gap: l(a.gap, b.gap), two: l(a.two, b.two), three: l(a.three, b.three) };
      }
    }
    return R[R.length - 1]!;
  }

  doneness(v: Vat): Doneness {
    if (!v.flavor) return 'raw';
    const f = flavorOf(v.flavor);
    if (v.cooked < f.cook) return 'raw';
    if (v.cooked < f.cook + f.gold || this.frenzy > 0) return 'golden';
    return v.cooked < f.cook + f.gold + f.late ? 'late' : 'burnt';
  }

  /** Tap a tub: it goes in the next free fryer. */
  load(flavor: RushFlavor, auto = false) {
    if (this.over || !this.menu.includes(flavor)) return -1;
    const i = this.vats.findIndex((v) => !v.flavor);
    if (i < 0) {
      this.events.push({ type: 'full' });
      return -1;
    }
    this.vats[i] = { flavor, cooked: 0, held: false, smoke: 0, rang: false };
    this.events.push({ type: 'load', vat: i, flavor, auto });
    return i;
  }

  hold(vat: number, on: boolean) {
    const v = this.vats[vat];
    if (v?.flavor) v.held = on;
  }

  wants(seat: number, flavor: RushFlavor) {
    const g = this.seats[seat];
    return !!g && (this.frenzy > 0 || g.order.some((p) => !p.done && p.flavor === flavor));
  }

  /** Throw a basket at a seat. If they won't have it, it's back in the oil and nothing's lost but the time. */
  feed(vat: number, seat: number): boolean {
    const v = this.vats[vat];
    const g = this.seats[seat];
    if (!v?.flavor || !g || this.over) return false;
    const d = this.doneness(v);
    v.held = false;
    const no = (why: 'raw' | 'wrong' | 'burnt') => {
      this.events.push({ type: 'refused', vat, seat, why });
      return false;
    };
    if (d === 'burnt') return no('burnt');
    if (!this.wants(seat, v.flavor)) return no('wrong');
    if (d === 'raw') return no('raw');
    const golden = d === 'golden';
    const frenzy = this.frenzy > 0;
    const before = this.mult;
    if (golden) {
      this.chain++;
      this.golds++;
      this.bestChain = Math.max(this.bestChain, this.chain);
    } else {
      // (Late: it still sells, but the run drops back a step.)
      this.stepDown();
    }
    this.fed++;
    let pay = golden ? RUSH.golden : RUSH.okay;
    const portion = g.order.find((p) => !p.done && p.flavor === v.flavor);
    if (portion) portion.done = true;
    // (In the frenzy anything will do: what they didn't order is a snack, what they did still counts.)
    const done = !!portion && g.order.every((p) => p.done);
    if (done) pay += RUSH.filled + Math.round(RUSH.tip * Math.max(0, g.patience / g.max)) + (g.matt ? RUSH.mattBonus : 0);
    pay = Math.round(pay * this.mult * (frenzy ? RUSH.frenzy.pay : 1));
    this.cents += pay;
    const { flavor, cooked } = v;
    this.vats[vat] = { flavor: null, cooked: 0, held: false, smoke: 0, rang: false };
    this.events.push({ type: 'fed', vat, seat, flavor, golden, cents: pay, chain: this.chain, mult: this.mult, done, frenzy, cooked });
    if (this.mult > before) this.events.push({ type: 'mult', mult: this.mult });
    if (done) this.leave(seat, true);
    if (golden && !frenzy) {
      this.letters++;
      if (this.letters >= RUSH.letters.length) {
        this.frenzy = RUSH.frenzy.seconds;
        this.frenzies++;
        this.events.push({ type: 'frenzy', on: true });
      }
    }
    return true;
  }

  private leave(seat: number, happy: boolean) {
    const g = this.seats[seat];
    this.seats[seat] = null;
    this.wait[seat] = this.frenzy > 0 ? 0.25 : this.ramp().gap;
    this.events.push({ type: 'leave', seat, happy, matt: !!g?.matt });
  }

  /** A slip costs one step of the multiplier, never the whole run of them. */
  private stepDown() {
    this.chain = Math.min(this.chain, RUSH.chain[Math.max(0, this.mult - 2)] ?? 0);
  }
  private slip() {
    this.stepDown();
    this.letters = Math.max(0, this.letters - RUSH.dim);
  }

  private newGuest(seat: number) {
    const r = this.ramp();
    const matt = !this.mattCame && this.time >= RUSH.mattAt && this.left > 20;
    if (matt) this.mattCame = true;
    const roll = this.rnd();
    const n = matt ? RUSH.mattBaskets : roll < r.three ? 3 : roll < r.three + r.two ? 2 : 1;
    const newest = this.menu[this.menu.length - 1]!;
    const f = RUSH.flavors.find((x) => x.id === newest)!;
    const order = Array.from({ length: n }, (): Portion => {
      // (A flavor that's just joined the menu gets asked for.)
      const flavor = this.clock - f.from < 5 && this.menu.length > 1 ? newest : this.menu[Math.floor(this.rnd() * this.menu.length)]!;
      return { flavor, done: false };
    });
    const max = r.patience + (n - 1) * RUSH.patiencePerExtra;
    const guest: Guest = { id: this.nextId++, matt, order, patience: max, max };
    this.seats[seat] = guest;
    this.events.push({ type: 'arrive', seat, guest });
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
      this.frenzy -= dt;
      if (this.frenzy <= 0) {
        this.frenzy = 0;
        this.letters = 0;
        // (Whatever's in the oil is golden as of now: the frenzy never leaves you a burnt basket.)
        for (const v of this.vats) if (v.flavor) v.cooked = Math.min(v.cooked, flavorOf(v.flavor).cook + 0.2);
        this.events.push({ type: 'frenzy', on: false });
      } else if (this.vats.some((v) => !v.flavor)) this.load(this.menu[Math.floor(this.rnd() * this.menu.length)]!, true);
    }
    const hot = this.frenzy > 0;
    this.vats.forEach((v, i) => {
      if (!v.flavor) return;
      const was = this.doneness(v);
      if (was === 'burnt') {
        v.smoke += dt;
        if (v.smoke >= RUSH.burnClear) {
          this.vats[i] = { flavor: null, cooked: 0, held: false, smoke: 0, rang: false };
          this.events.push({ type: 'cleared', vat: i });
        }
        return;
      }
      v.cooked += dt * (v.held ? RUSH.heldCook : 1) * (hot ? RUSH.frenzy.cook : 1);
      const now = this.doneness(v);
      if (now === 'golden' && !v.rang) {
        v.rang = true;
        this.events.push({ type: 'golden', vat: i });
      } else if (now === 'burnt') {
        this.burnt++;
        this.slip();
        this.events.push({ type: 'burnt', vat: i });
      }
    });
    const r = this.ramp();
    this.seats.forEach((g, i) => {
      if (g) {
        if (!hot) g.patience -= dt;
        if (g.patience <= 0) {
          this.walked++;
          this.slip();
          this.leave(i, false);
        }
        return;
      }
      this.wait[i] = (this.wait[i] ?? 0) - dt;
      // (The middle seat fills first.)
      const order = [1, 0, 2];
      const open = order.slice(0, hot ? RUSH.seats : r.seats).includes(i);
      if (open && (this.wait[i] ?? 0) <= 0 && this.left > 3) this.newGuest(i);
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

/**
 * Somebody playing it: what to do next, if anything. The attract mode watches a good one; the balance
 * script plays bad ones too. Looks only at what a player can see.
 */
export function rushMove(s: RushSim, opts = { early: 0.25 }): { load: RushFlavor } | { vat: number; seat: number } | null {
  let best: { vat: number; seat: number; p: number } | null = null;
  s.vats.forEach((v, i) => {
    if (!v.flavor || v.held) return;
    const f = flavorOf(v.flavor);
    const d = s.doneness(v);
    if (!((d === 'golden' && (s.frenzy > 0 || v.cooked > f.cook + opts.early)) || d === 'late')) return;
    s.seats.forEach((g, j) => {
      if (!g || !s.wants(j, v.flavor!)) return;
      const p = g.patience - (d === 'late' ? 100 : 0);
      if (!best || p < best.p) best = { vat: i, seat: j, p };
    });
  });
  if (best) return { vat: (best as { vat: number }).vat, seat: (best as { seat: number }).seat };
  if (s.frenzy > 0 || !s.vats.some((v) => !v.flavor)) return null;
  // What's ordered and isn't cooking yet, the most impatient guest's first.
  const cooking = s.vats.map((v) => v.flavor).filter(Boolean) as RushFlavor[];
  for (const g of [...s.seats].filter((x): x is Guest => !!x).sort((a, b) => a.patience - b.patience))
    for (const p of g.order) {
      if (p.done) continue;
      const i = cooking.indexOf(p.flavor);
      if (i >= 0) cooking.splice(i, 1);
      else return { load: p.flavor };
    }
  return null;
}
