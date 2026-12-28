import './rush.css';
import { RUSH, type RushFlavor } from '../config/rush';
import { bandNote, drumRoll, haptic, perc, setMuted, sfx, synth, unlockAudio } from '../ui/feel';
import { Feedback } from '../ui/feedback';
import { mattFace } from '../ui/matt-face';
import { Pulse } from '../ui/pulse';
import { quality } from '../render/quality';
import { flavorOf, rushMove, RushSim, type Guest, type RushEvent } from './sim';
import { ROW, RushView } from './view';

// The Rush on the screen: the finger, the words, the noise. The rules are in sim.ts.

const root = document.createElement('div');
root.className = 'rush';
(document.getElementById('app') ?? document.body).appendChild(root);
const canvas = document.createElement('canvas');
root.appendChild(canvas);
const ui = document.createElement('div');
ui.className = 'ui';
root.appendChild(ui);
const el = (cls: string, html = '', to: HTMLElement = ui, tag = 'div') => {
  const e = document.createElement(tag);
  e.className = cls;
  e.innerHTML = html;
  to.appendChild(e);
  return e;
};
const store = {
  get: (k: string) => {
    try {
      return Number(localStorage.getItem(k)) || 0;
    } catch {
      return 0;
    }
  },
  set: (k: string, v: number) => {
    try {
      localStorage.setItem(k, String(v));
    } catch {
      /* no storage */
    }
  },
};
const money = (c: number) => `$${Math.round(c / 100).toLocaleString('en-US')}`;

const view = new RushView(canvas);
const pulse = new Pulse();
let sim = new RushSim(RUSH.headStart);
let mode: 'title' | 'play' | 'ending' | 'end' = 'title';
let paused = false;
let muted = false;
let endAt = 0;
/** This run's player has never finished one: show them the two gestures until they've done them. */
let green = store.get(RUSH.playedKey) === 0;
let loads = 0;

// ---- The words ----
const top = el('top');
const cash = el('cash', '$0', top);
const clock = el('clock', '', top);
const mult = el('mult', '', top);
const sign = el('sign');
const letters = RUSH.letters.split('').map((c, i) => {
  if (i === 3) el('gap', '', sign, 'i');
  const e = el('', c, sign, 'i');
  e.style.setProperty('--i', String(i));
  return e;
});
const wants = Array.from({ length: RUSH.seats }, () => {
  const e = el('want');
  e.hidden = true;
  return e;
});
const dials = Array.from({ length: RUSH.vats }, () => {
  const e = el('dial', '<span></span>');
  e.hidden = true;
  return e;
});
const tubNames = RUSH.flavors.map((f) => el('tubname', `<em>${f.icon}</em>${f.name}`));
const hand = el('hand', '👆');
hand.hidden = true;
const place = (e: HTMLElement, x: number, y: number) => {
  e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
};
const at = (e: HTMLElement, x: number, y: number) => {
  const p = view.px(x, y);
  place(e, p.x, p.y);
};
function pop(text: string, x: number, y: number, color = '#fff', size = 7) {
  const p = view.px(x, y);
  const w = el('', '');
  // (Kept on the screen: a word over the left customer doesn't hang off the glass.)
  w.style.cssText = `position:absolute;left:0;top:0`;
  place(w, Math.max(60, Math.min(window.innerWidth - 60, p.x)), p.y);
  const e = el('pop', text, w);
  e.style.cssText = `position:static;--c:${color};--s:${size}`;
  window.setTimeout(() => w.remove(), 950);
}
function shout(text: string, small = false) {
  ui.querySelectorAll('.shout').forEach((x) => x.remove());
  const e = el(`shout${small ? ' small' : ''}`, text);
  window.setTimeout(() => e.remove(), 1250);
}
function bump(e: HTMLElement) {
  e.classList.remove('bump');
  void e.offsetWidth;
  e.classList.add('bump');
}

function layout() {
  sign.style.top = `${view.px(0, ROW.sign).y}px`;
  RUSH.flavors.forEach((_, i) => at(tubNames[i]!, view.colX(i), ROW.tub - 0.45));
  dials.forEach((d, i) => at(d, view.colX(i), ROW.dial));
}
window.addEventListener('resize', () => {
  view.resize();
  sim.vats.forEach((v, i) => (view.vats[i]!.shown = v.flavor ? RUSH.ravs : 0));
  layout();
});
layout();

function drawWant(seat: number, g: Guest | null) {
  const w = wants[seat]!;
  w.hidden = !g;
  if (!g) return;
  w.className = `want n${g.order.length}${g.matt ? ' matt' : ''}`;
  w.innerHTML = g.order.map((p) => `<b class="${p.done ? 'done' : ''}" style="--c:${flavorOf(p.flavor).color}"><span>${flavorOf(p.flavor).icon}</span></b>`).join('') + '<u></u>';
}

function hud(now: number) {
  const s = sim;
  const t = Math.ceil(s.left);
  clock.textContent = mode === 'title' ? '' : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  clock.classList.toggle('last', mode === 'play' && s.left < RUSH.lastCall);
  top.hidden = mode === 'title';
  const m = s.mult;
  const html = s.chain > 0 ? `<small>${s.chain} GOLDEN</small>×${m}` : '';
  if (mult.innerHTML !== html) mult.innerHTML = html;
  const hot = s.frenzy > 0;
  // (In the frenzy the sign is the fuse: it goes out letter by letter.)
  const lit = mode === 'title' ? letters.length : hot ? Math.ceil((s.frenzy / RUSH.frenzy.seconds) * letters.length) : s.letters;
  letters.forEach((l, i) => {
    const on = i < lit;
    if (on && !l.classList.contains('lit')) l.className = 'lit new';
    else if (!on) l.className = '';
  });
  sign.classList.toggle('full', hot);
  s.seats.forEach((g, i) => {
    const w = wants[i]!;
    const gv = view.seats[i];
    w.hidden = !g || !gv || gv.state === 'in' || hot;
    if (w.hidden || !g || !gv) return;
    const k = Math.max(0, g.patience / g.max);
    at(w, view.colX(i), ROW.bubble);
    w.style.setProperty('--left', k.toFixed(3));
    w.style.setProperty('--p', k > 0.5 ? '#1f9d55' : k > 0.25 ? '#f5a31f' : '#e0322f');
    w.classList.toggle('hurry', k < 0.25);
  });
  s.vats.forEach((v, i) => {
    const d = dials[i]!;
    d.hidden = !v.flavor;
    if (!v.flavor) return;
    const f = flavorOf(v.flavor);
    const q = s.doneness(v);
    // Fills up to golden, then empties: how long you've got.
    const p = q === 'raw' ? v.cooked / f.cook : q === 'golden' ? (hot ? 1 : 1 - (v.cooked - f.cook) / f.gold) : q === 'late' ? 1 - (v.cooked - f.cook - f.gold) / f.late : 0;
    d.style.setProperty('--p', p.toFixed(3));
    d.style.setProperty('--c', q === 'raw' ? '#cfd6db' : q === 'golden' ? '#ffd23f' : '#ff3b1f');
    d.style.setProperty('--f', f.color);
    const sp = d.firstElementChild as HTMLElement;
    if (sp.textContent !== f.icon) sp.textContent = f.icon;
    d.classList.toggle('golden', q === 'golden');
    d.classList.toggle('late', q === 'late');
  });
  RUSH.flavors.forEach((f, i) => (tubNames[i]!.hidden = !s.menu.includes(f.id)));
  teach(now);
}

/** A hand that does the next thing, for somebody who's never done it. */
function teach(now: number) {
  hand.hidden = true;
  if (mode !== 'play' || !green || sim.golds >= 2 || grips.size) return;
  const gold = sim.vats.findIndex((v) => v.flavor && sim.doneness(v) === 'golden');
  if (gold >= 0) {
    const seat = sim.seats.findIndex((_, i) => sim.wants(i, sim.vats[gold]!.flavor!));
    if (seat < 0) return;
    const p = Math.min(1, ((now / 1000) % 1.1) / 0.75);
    const e = p * p * (3 - 2 * p);
    hand.hidden = false;
    at(hand, view.colX(gold) + (view.colX(seat) - view.colX(gold)) * e, ROW.vat - 1.1 + (ROW.head - ROW.vat) * e);
    return;
  }
  if (loads >= 2 || sim.vats.some((v) => v.flavor)) return;
  const g = sim.seats.find(Boolean);
  const want = g?.order.find((p) => !p.done);
  if (!want) return;
  hand.hidden = false;
  at(hand, view.colX(RUSH.flavors.findIndex((f) => f.id === want.flavor)), ROW.tub - 1.2 + Math.abs(Math.sin(now / 170)) * 0.7);
}

// ---- The finger ----
interface Grip {
  vat: number;
  x0: number;
  y0: number;
  hist: { x: number; y: number; t: number }[];
}
const grips = new Map<number, Grip>();

function tapTub(f: RushFlavor) {
  if (sim.load(f) >= 0) {
    loads++;
    haptic(10);
  }
}
root.addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).closest('button, .fb-sheet, .end')) return;
  e.preventDefault();
  unlockAudio();
  if (mode === 'title') return begin();
  if (mode !== 'play' || paused) return;
  const w = view.world(e.clientX, e.clientY);
  const col = Math.max(0, Math.min(2, Math.round(w.x / view.col) + 1));
  if (w.y < ROW.dial - 0.9) {
    const f = RUSH.flavors[col];
    if (f && sim.menu.includes(f.id)) tapTub(f.id);
    return;
  }
  if (w.y > ROW.vat + 2.3) return;
  const v = sim.vats[col];
  if (!v?.flavor || v.held || sim.doneness(v) === 'burnt') return;
  try {
    root.setPointerCapture(e.pointerId);
  } catch {
    /* a synthetic pointer */
  }
  sim.hold(col, true);
  grips.set(e.pointerId, { vat: col, x0: e.clientX, y0: e.clientY, hist: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }] });
  // (It rides a little above the finger, so the food's never under it.)
  view.vats[col]!.finger = view.world(e.clientX, e.clientY).setY(w.y + 0.9);
  sfx.pull();
  haptic(6);
});
root.addEventListener('pointermove', (e) => {
  const g = grips.get(e.pointerId);
  if (!g) return;
  g.hist.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
  if (g.hist.length > 6) g.hist.shift();
  const w = view.world(e.clientX, e.clientY);
  view.vats[g.vat]!.finger = w.setY(w.y + 0.9);
});
/** Where a throw is headed: along the finger's line to the row of heads, then to whoever near there ordered it. */
function aim(g: Grip, x: number, y: number, vx: number, vy: number) {
  const H = window.innerHeight;
  const headY = view.px(0, ROW.head).y;
  let tx = x;
  if (y > headY) {
    const fast = vy < -0.25;
    const dx = fast ? vx : x - g.x0;
    const dy = fast ? vy : y - g.y0;
    if (dy < 0) tx = x + (dx / dy) * (headY - y);
  }
  const seat = view.world(tx, H / 2).x / view.col + 1;
  const flavor = sim.vats[g.vat]!.flavor!;
  let best = -1;
  let bd = 99;
  sim.seats.forEach((s, i) => {
    if (!s) return;
    // (Somebody who ordered it gets the benefit of the doubt.)
    const d = Math.abs(seat - i) - (sim.wants(i, flavor) ? RUSH.magnet - 0.5 : 0);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}
function release(e: PointerEvent, cancelled = false) {
  const g = grips.get(e.pointerId);
  if (!g) return;
  grips.delete(e.pointerId);
  view.vats[g.vat]!.finger = null;
  sim.hold(g.vat, false);
  if (cancelled || mode !== 'play' || !sim.vats[g.vat]?.flavor) return;
  const a = g.hist[0]!;
  const dt = Math.max(8, e.timeStamp - a.t);
  const H = window.innerHeight;
  const vx = (e.clientX - a.x) / dt;
  const vy = (e.clientY - a.y) / dt;
  const thrown = g.y0 - e.clientY > RUSH.throwUp * H || (-vy * 1000) / H > RUSH.flick;
  if (!thrown) {
    if (sim.doneness(sim.vats[g.vat]!) !== 'raw') pop('FLICK IT UP!', view.colX(g.vat), ROW.vat + 1, '#ffd84d', 5.5);
    return;
  }
  const seat = aim(g, e.clientX, e.clientY, vx, vy);
  if (seat >= 0) sim.feed(g.vat, seat);
}
root.addEventListener('pointerup', (e) => release(e));
root.addEventListener('pointercancel', (e) => release(e, true));

// ---- What happened ----
const quiet = () => mode === 'title';
const LADDER = [0, 2, 4, 7, 9, 12];
function on(ev: RushEvent) {
  const q = quiet();
  switch (ev.type) {
    case 'load':
      view.load(ev.vat, ev.flavor, (n) => {
        if (q) return;
        if (n === 0) sfx.drop();
        perc.conga([196, 233, 262, 233, 311, 262][n] ?? 262, 0.35);
      });
      if (!q && !ev.auto) sfx.launch();
      break;
    case 'full':
      if (!q) sfx.rim();
      pop('FRYERS FULL', 0, ROW.dial + 0.4, '#fff', 5.5);
      break;
    case 'golden':
      if (!q && sim.frenzy <= 0) sfx.golden();
      break;
    case 'burnt':
      if (!q) {
        sfx.oilDeath();
        sfx.reject();
        haptic(30);
      }
      view.shake(0.4);
      view.spray(view.colX(ev.vat), ROW.vat, '#2a211d', 16, 6);
      pop('BURNT!', view.colX(ev.vat), ROW.vat + 0.8, '#ff5a48', 8);
      break;
    case 'refused': {
      const g = view.seats[ev.seat];
      if (g) g.no = 0.5;
      if (!q) sfx.reject();
      const f = sim.vats[ev.vat]?.flavor;
      pop(ev.why === 'raw' ? 'STILL COLD!' : ev.why === 'wrong' ? `NO ${f ? flavorOf(f).icon : ''}!` : 'EW!', view.colX(ev.seat), ROW.head - 0.4, '#fff', 6.5);
      break;
    }
    case 'fed': {
      const x = view.colX(ev.seat);
      if (!q) {
        sfx.toss();
        haptic(ev.golden ? 16 : 8);
      }
      const bub = sim.seats[ev.seat];
      if (bub) drawWant(ev.seat, bub);
      view.throwTo(ev.vat, ev.seat, (n, last) => {
        // Each one's a bite, a step up the scale; a longer run plays it higher.
        if (!q) {
          const base = 60 + Math.min(12, (ev.mult - 1) * 2);
          synth.burst(0.05, 1500 + n * 260, 1.4, 0.34);
          if (ev.golden) bandNote('vibes', base + (LADDER[n] ?? 12), 0.12, 0.13);
        }
        if (!last) return;
        bump(cash);
        cash.textContent = money(shownCents(ev.cents));
        pop(`+${money(ev.cents)}`, x, ROW.head + 0.5, ev.golden ? '#ffd84d' : '#fff', ev.frenzy ? 8 : Math.min(12, 7 + ev.mult));
        if (!ev.golden) pop('A LITTLE DARK', x, ROW.head - 1, '#ffb08a', 4.6);
        if (ev.done && !q) sfx.perfect();
        if (ev.golden) view.spray(x, ROW.head, '#ffd84d', 10, 7, 1);
        view.shake(ev.golden ? 0.09 : 0.04);
      });
      break;
    }
    case 'mult':
      bump(mult);
      if (!q) {
        perc.cowbell(0.9);
        perc.cowbell(0.9, 0.11);
      }
      if (mode === 'play') shout(`×${ev.mult}`, true);
      break;
    case 'arrive':
      view.arrive(ev.seat, ev.guest.matt);
      drawWant(ev.seat, ev.guest);
      if (!q) {
        synth.tone(380, 0.12, 'sine', 0.13, 640);
        if (ev.guest.matt) shout('MATT’S HUNGRY', true);
      }
      break;
    case 'leave':
      view.leave(ev.seat, ev.happy, ev.happy ? 0.62 : 0);
      if (!ev.happy) {
        pop('I’M OUT!', view.colX(ev.seat), ROW.head, '#ff5a48', 7);
        if (!q) {
          synth.tone(300, 0.45, 'sawtooth', 0.12, 90);
          haptic(24);
        }
      }
      break;
    case 'menu':
      if (mode === 'play' && sim.time > 1) shout(`NOW FRYING<br>${flavorOf(ev.flavor).icon} ${flavorOf(ev.flavor).name}`, true);
      break;
    case 'frenzy':
      if (ev.on) {
        if (!q) {
          shout('GET TOASTED!');
          perc.crash(1);
          perc.kick(1);
          [60, 64, 67, 72].forEach((m, i) => bandNote('horn', m, 0.5, 0.14, i * 0.07));
          haptic(40);
        }
        view.shake(0.6);
      } else if (!q) perc.crash(0.8);
      break;
    case 'lastCall':
      if (!q) {
        shout('LAST CALL!', true);
        sfx.alarm();
      }
      break;
    case 'over':
      if (mode === 'title') break;
      finish();
      break;
    case 'cleared':
      break;
  }
}
/** The register catches up as the food lands, not when it's thrown. */
let shown = 0;
const shownCents = (add: number) => (shown = Math.min(sim.cents, shown + add));

// ---- A run ----
const title = el('marquee', '<div class="go">TAP TO PLAY</div><div class="record"></div>');
const old = el('old', 'The full kitchen ›', title, 'button');
const snd = el('snd', '', title, 'button');
snd.textContent = '♪ ON';
snd.addEventListener('click', () => {
  muted = !muted;
  setMuted(muted);
  snd.textContent = muted ? '♪ OFF' : '♪ ON';
});
old.addEventListener('click', () => {
  mode = 'end';
  pulse.stop();
  cancelAnimationFrame(raf);
  view.dispose();
  root.remove();
  void import('../shift/main');
});
let endCard: HTMLElement | null = null;

function toTitle() {
  endCard?.remove();
  endCard = null;
  mode = 'title';
  title.hidden = false;
  const b = store.get(RUSH.bestKey);
  title.querySelector('.record')!.textContent = b ? `Best run ${money(b)}` : '90 seconds. Feed everybody.';
  fresh(RUSH.headStart + 18);
}
function fresh(head: number) {
  view.clearGuests();
  grips.clear();
  sim = new RushSim(head);
  shown = 0;
  loads = 0;
  cash.textContent = '$0';
  wants.forEach((w) => (w.hidden = true));
}
function begin() {
  endCard?.remove();
  endCard = null;
  green = store.get(RUSH.playedKey) === 0;
  title.hidden = true;
  mode = 'play';
  fresh(green ? 0 : RUSH.headStart);
  if (pulse.enabled) pulse.start(3);
  sfx.freezerOpen();
  shout(green ? 'FEED THEM!' : 'GO!', true);
}
function finish() {
  mode = 'ending';
  endAt = performance.now() + 1500;
  for (const g of grips.values()) view.vats[g.vat]!.finger = null;
  grips.clear();
  shout('TIME!');
  perc.crash(1);
  haptic(40);
}
function showEnd() {
  mode = 'end';
  pulse.stop();
  const s = sim;
  const best = store.get(RUSH.bestKey);
  const rec = s.cents > best;
  if (rec) store.set(RUSH.bestKey, s.cents);
  store.set(RUSH.playedKey, store.get(RUSH.playedKey) + 1);
  const dollars = s.cents / 100;
  const i = RUSH.ranks.reduce((a, r, j) => (dollars >= r.at ? j : a), 0);
  const rank = RUSH.ranks[i]!;
  const next = RUSH.ranks[i + 1];
  const line = rec ? 'NEW BEST!' : next ? `$${(next.at - Math.floor(dollars)).toLocaleString('en-US')} short of ${next.name}` : `Best ${money(best)}`;
  const card = (endCard = el('end', `<div class="card"><div class="rank">${rank.name}</div><div class="take">$0</div><div class="rec${rec ? '' : ' no'}">${line}</div>
    <div class="facts"><div><b>${s.fed}</b>baskets served</div><div><b>${s.bestChain}</b>golden in a row</div><div><b>${s.frenzies}</b>${s.frenzies === 1 ? 'time' : 'times'} toasted</div></div>
    <div class="says">${mattFace(Math.min(5, i))}<span>“${rank.matt}”</span></div><button class="again">AGAIN</button></div>`));
  const take = card.querySelector('.take')!;
  const t0 = performance.now();
  drumRoll(0.7);
  const count = () => {
    const p = Math.min(1, (performance.now() - t0) / 1100);
    take.textContent = money(s.cents * p * (2 - p));
    if (p < 1 && card.isConnected) requestAnimationFrame(count);
  };
  count();
  // (A finger still flicking when time ran out doesn't start the next one by accident.)
  const btn = card.querySelector('.again') as HTMLButtonElement;
  window.setTimeout(() => btn.addEventListener('click', begin), 450);
  feedback.saveRun({ game: 'rush', cents: s.cents, fed: s.fed, golds: s.golds, burnt: s.burnt, walked: s.walked, chain: s.bestChain, frenzies: s.frenzies, first: green });
  const mine = card;
  // Nobody there: back to showing off.
  window.setTimeout(() => {
    if (endCard === mine) toTitle();
  }, 45000);
}

const feedback = new Feedback(
  root,
  {
    pause: () => (paused = true),
    resume: () => (paused = false),
    shot: () => {
      try {
        return view.shot();
      } catch {
        return '';
      }
    },
    state: () => ({
      game: 'rush',
      mode,
      time: +sim.time.toFixed(1),
      cents: sim.cents,
      chain: sim.chain,
      letters: sim.letters,
      frenzy: +sim.frenzy.toFixed(1),
      vats: sim.vats.map((v) => (v.flavor ? `${v.flavor}:${v.cooked.toFixed(1)}:${sim.doneness(v)}` : '')),
      seats: sim.seats.map((g) => (g ? `${g.matt ? 'matt ' : ''}${g.order.map((p) => p.flavor + (p.done ? '*' : '')).join('+')} ${g.patience.toFixed(1)}/${g.max.toFixed(1)}` : '')),
      fed: sim.fed,
      golds: sim.golds,
      burnt: sim.burnt,
      walked: sim.walked,
      first: green,
      fps: Math.round(quality.fps),
      ratio: quality.ratio,
    }),
  },
  'rush',
);

// ---- Showing off: the title plays itself ----
let botAt = 0;
let botGo: { vat: number; seat: number; t: number } | null = null;
function bot(dt: number) {
  if (botGo) {
    const v = view.vats[botGo.vat]!;
    botGo.t += dt / 0.32;
    const p = Math.min(1, botGo.t);
    v.finger = v.pos.clone();
    v.finger.x += (view.colX(botGo.seat) - v.pos.x) * p * 0.8;
    v.finger.y += (ROW.head - 2.4 - v.pos.y) * p;
    if (p < 1) return;
    v.finger = null;
    sim.feed(botGo.vat, botGo.seat);
    botGo = null;
    botAt = sim.time + 0.25;
    return;
  }
  if (sim.time < botAt) return;
  const m = rushMove(sim, { early: 0.35 });
  if (!m) return;
  if ('load' in m) sim.load(m.load);
  else {
    botGo = { ...m, t: 0 };
    sim.hold(m.vat, true);
  }
  botAt = sim.time + 0.5;
}

let last = performance.now();
let raf = 0;
function frame(now: number) {
  raf = requestAnimationFrame(frame);
  const real = (now - last) / 1000;
  last = now;
  quality.feed(real);
  const dt = Math.min(0.05, real);
  if (paused) return;
  if (mode === 'play' || mode === 'title') sim.update(dt);
  if (mode === 'title') {
    bot(dt);
    if (sim.over) {
      botGo = null;
      botAt = 0;
      fresh(RUSH.headStart + 18);
    }
  }
  if (mode === 'ending' && now > endAt) showEnd();
  for (const ev of sim.events.splice(0)) on(ev);
  const hot = sim.frenzy > 0;
  if (pulse.running) {
    if (hot) pulse.streak = 12;
    pulse.update(
      {
        playing: mode === 'play',
        frying: sim.vats.flatMap((v, i) => (v.flavor ? [i] : [])),
        tickets: sim.seats.filter(Boolean).length,
        groove: hot ? 1 : Math.min(1, sim.letters / 10 + sim.mult * 0.1),
        silent: false,
        lastCall: sim.left < RUSH.lastCall || hot,
        // The beat counts each basket in to golden.
        timers: hot ? [] : sim.vats.flatMap((v) => (v.flavor && !v.held && sim.doneness(v) === 'raw' ? [flavorOf(v.flavor).cook - v.cooked] : [])),
      },
      dt,
    );
    if (!hot) pulse.streak = Math.min(pulse.streak, 8);
  }
  if (!quiet()) sfx.sizzle(mode === 'play' ? sim.vats.filter((v) => v.flavor && !v.held).length * 0.6 : 0);
  view.render(sim, dt, pulse.running ? pulse.env : Math.max(0, Math.sin(now / 160)) * 0.5);
  hud(now);
}
document.addEventListener('visibilitychange', () => {
  last = performance.now();
  if (document.hidden) sfx.sizzle(0);
});
toTitle();
raf = requestAnimationFrame(frame);

/** For tests. */
(window as unknown as { __rush: unknown }).__rush = {
  view,
  get sim() {
    return sim;
  },
  get mode() {
    return mode;
  },
  move: () => rushMove(sim),
  begin,
};
