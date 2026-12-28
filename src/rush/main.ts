import './rush.css';
import { MATT_LINES } from '../config/matt-lines';
import { RUSH } from '../config/rush';
import { quality } from '../render/quality';
import { bandNote, drumRoll, haptic, perc, setMuted, sfx, synth, unlockAudio } from '../ui/feel';
import { Feedback } from '../ui/feedback';
import { mattFace } from '../ui/matt-face';
import { Pulse } from '../ui/pulse';
import { doMove, flavorOf, ready, rushMove, RushSim, type Move, type RushEvent, type Ticket } from './sim';
import { ROW, RushView } from './view';

// The Rush on the screen: the finger, the tickets, Matt, the noise. The rules are in sim.ts.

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
const dollars = (c: number) => `$${(c / 100).toFixed(2)}`;
const round = (c: number) => `$${Math.round(c / 100).toLocaleString('en-US')}`;

const view = new RushView(canvas);
const pulse = new Pulse();
let sim = new RushSim(RUSH.headStart);
let mode: 'title' | 'play' | 'ending' | 'end' = 'title';
let paused = false;
let muted = false;
let endAt = 0;
let green = store.get(RUSH.playedKey) === 0;
/** When the player last did something that worked (seconds of the shift). */
let acted = 0;
const quiet = () => mode === 'title';

// ---- The words ----
const top = el('top');
const cash = el('cash', '$0.00', top);
const clock = el('clock', '', top);
const mult = el('mult', '', top);
const sign = el('sign');
const letters = RUSH.letters.split('').map((c, i) => {
  if (i === 3) el('gap', '', sign, 'i');
  const e = el('', c, sign, 'i');
  e.style.setProperty('--i', String(i));
  return e;
});
const lcds = Array.from({ length: RUSH.baskets }, () => el('lcd off', '<span>0:00</span><small></small>'));
const tapes = RUSH.sauces.map((s) => el('tape', `<b>${s.name}</b><span>${RUSH.flavors.filter((f) => f.sauce === s.id).map((f) => `<i style="--c:${f.dot}"></i>`).join('')}</span>`));
const inks: (HTMLElement | null)[] = Array.from({ length: RUSH.boxes }, () => null);
const sends = Array.from({ length: RUSH.boxes }, () => {
  const e = el('sendit', '<span>SEND IT</span>');
  e.hidden = true;
  return e;
});
const tix: (HTMLElement | null)[] = Array.from({ length: RUSH.boxes }, () => null);
const matt = el('boss', '<div class="face"></div><div class="says" hidden></div>');
const face = matt.firstElementChild as HTMLElement;
const says = matt.lastElementChild as HTMLElement;
const hand = el('hand', '👆');
hand.hidden = true;

const place = (e: HTMLElement, x: number, y: number) => {
  e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
};
const at = (e: HTMLElement, x: number, y: number) => {
  const p = view.px(x, y);
  place(e, p.x, p.y);
};
/** A hundredth of the play width, as the stylesheet has it. */
const vw = () => Math.min(window.innerWidth / 100, window.innerHeight * 0.006);
function pop(text: string, x: number, y: number, color = '#fff', size = 7) {
  const p = view.px(x, y);
  const w = el('');
  w.style.cssText = 'position:absolute;left:0;top:0';
  place(w, Math.max(text.length * size * 0.42 * vw(), Math.min(window.innerWidth - text.length * size * 0.42 * vw(), p.x)), p.y);
  const e = el('pop', text, w);
  e.style.cssText = `position:static;transform:none;--c:${color};--s:${size}`;
  window.setTimeout(() => w.remove(), 950);
}
function shout(text: string, small = false) {
  if (quiet()) return;
  ui.querySelectorAll('.shout').forEach((x) => x.remove());
  const e = el(`shout${small ? ' small' : ''}`, text);
  window.setTimeout(() => e.remove(), 1250);
}
function bump(e: HTMLElement) {
  e.classList.remove('bump');
  void e.offsetWidth;
  e.classList.add('bump');
}

// ---- Matt ----
let mood = 3;
let mattAt = -99;
let mattOff = 0;
const said = new Map<string, string>();
/** One voice, about what just happened. Only the big things talk over him. */
function heckle(lines: string[], to: number, big = false, name = '') {
  if (quiet()) return;
  mood = to;
  drawMatt();
  if (sim.time - mattAt < (big ? 1.2 : RUSH.mattGap)) return;
  mattAt = sim.time;
  const key = lines[0]!;
  const fresh = lines.filter((l) => l !== said.get(key));
  const line = (fresh.length ? fresh : lines)[Math.floor(Math.random() * (fresh.length || lines.length))]!;
  said.set(key, line);
  says.textContent = line.replace('{name}', name);
  says.hidden = true;
  void says.offsetWidth;
  says.hidden = false;
  face.classList.remove('talk');
  void face.offsetWidth;
  face.classList.add('talk');
  mattOff = performance.now() + 2300;
}
let drawn = -1;
function drawMatt() {
  if (drawn === mood) return;
  drawn = mood;
  face.innerHTML = mattFace(mood);
}
drawMatt();

function layout() {
  sign.style.top = `${view.px(0, 7.42).y}px`;
  matt.style.top = `${view.px(0, 7.4).y}px`;
  lcds.forEach((d, i) => at(d, view.basketX(i), ROW.dial));
}
window.addEventListener('resize', () => {
  view.resize();
  layout();
});
layout();

function drawTicket(i: number, t: Ticket, fresh = false) {
  let e = tix[i];
  if (!e) e = tix[i] = el('tix');
  e.className = `tix${fresh ? ' new' : ''}`;
  e.innerHTML =
    `<u></u><strong>${t.name.toUpperCase()}</strong>` +
    t.lines.map((l) => `<p class="${l.boxed ? 'boxed' : l.dropped ? 'down' : ''}"><i style="--c:${flavorOf(l.flavor).dot}"></i>${l.n} ${flavorOf(l.flavor).name}</p>`).join('') +
    t.cups.filter((c) => c.sub).map((c) => `<p class="sub">SUB ${c.sauce === 'ranch' ? 'RANCH' : 'MARINARA'}</p>`).join('');
  const p = view.px(view.boxX(i), ROW.rail - 0.12);
  e.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, 0)`;
}
/** The ticket's off the rail: onto the spike, or onto the floor. */
function dropTicket(i: number, how: 'spiked' | 'walked') {
  const e = tix[i];
  tix[i] = null;
  if (e) {
    e.classList.remove('hurry', 'new');
    void e.offsetWidth;
    e.classList.add(how);
    window.setTimeout(() => e.remove(), 520);
  }
  inks[i]?.remove();
  inks[i] = null;
}

function hud(now: number) {
  const s = sim;
  top.hidden = matt.hidden = mode === 'title';
  if (now > mattOff && !says.hidden) says.hidden = true;
  const m = Math.floor(RUSH.opens + ((RUSH.closes - RUSH.opens) * s.time) / RUSH.seconds);
  const h = Math.floor(m / 60);
  const time = `${((h + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')}<small>${h < 12 ? 'AM' : 'PM'}</small>`;
  if (clock.dataset.t !== time) clock.innerHTML = clock.dataset.t = time;
  clock.classList.toggle('last', mode === 'play' && s.left < RUSH.lastCall);
  const html = s.chain > 0 ? `<small>${s.chain} GOLDEN</small>×${s.mult}` : '';
  if (mult.dataset.t !== html) mult.innerHTML = mult.dataset.t = html;
  const hot = s.frenzy > 0;
  const lit = mode === 'title' ? letters.length : hot ? Math.ceil((s.frenzy / RUSH.frenzy.seconds) * letters.length) : s.letters;
  letters.forEach((l, i) => {
    const on = i < lit;
    if (on && !l.classList.contains('lit')) l.className = 'lit new';
    else if (!on) l.className = '';
  });
  sign.classList.toggle('full', hot);
  s.tickets.forEach((t, i) => {
    const e = tix[i];
    const go = !!t && ready(t);
    if (e && t) {
      const k = Math.max(0, t.patience / t.max);
      e.style.setProperty('--left', k.toFixed(3));
      e.style.setProperty('--p', k > 0.5 ? '#1f9d55' : k > 0.25 ? '#f5a31f' : '#e0322f');
      e.classList.toggle('hurry', k < 0.25 && !hot && !go);
    }
    const b = view.boxes[i]!;
    if (inks[i]) at(inks[i]!, b.pos.x, b.group.position.y + 1.42 * view.u);
    sends[i]!.hidden = !go;
    if (go) at(sends[i]!, b.pos.x, b.group.position.y - 1.12 * view.u);
  });
  s.baskets.forEach((b, i) => {
    const d = lcds[i]!;
    const q = b.flavor ? s.doneness(b) : 'raw';
    const f = b.flavor ? flavorOf(b.flavor) : null;
    const left = f ? Math.max(0, Math.ceil(f.wall * (1 - b.cooked / f.cook))) : 0;
    const text = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    const sp = d.firstElementChild as HTMLElement;
    if (sp.textContent !== text) sp.textContent = text;
    const tape = f ? `${b.count} ${f.tape}` : ' ';
    const sm = d.lastElementChild as HTMLElement;
    if (sm.textContent !== tape) sm.textContent = tape;
    sm.hidden = !f;
    d.style.setProperty('--c', f?.dot ?? '#0000');
    d.classList.toggle('off', !f);
    d.classList.toggle('golden', !!f && q === 'golden');
    d.classList.toggle('late', q === 'late');
  });
  RUSH.sauces.forEach((x, i) => {
    const p = view.pans[i]!.group.position;
    tapes[i]!.hidden = !RUSH.flavors.some((f) => f.sauce === x.id && s.menu.includes(f.id));
    at(tapes[i]!, p.x, p.y - 0.78);
  });
  teach(now);
}

/** Where on the screen a move is made, and where the finger ends up. */
function spot(m: Move) {
  const B = view.bowlPos;
  if (m.do === 'load') {
    const x = view.bagX(RUSH.flavors.findIndex((f) => f.id === m.flavor));
    return { x, y: ROW.bag, x2: x, y2: ROW.bag };
  }
  if (m.do === 'dump') return { x: view.basketX(m.basket), y: ROW.basket, x2: B.x, y2: B.y };
  if (m.do === 'toss') return { x: B.x, y: B.y - 0.3, x2: B.x, y2: B.y + 1.6 };
  if (m.do === 'cup') {
    const x = view.panX(RUSH.sauces.findIndex((s) => s.id === m.sauce));
    return { x, y: ROW.table, x2: x, y2: ROW.table };
  }
  return { x: view.boxX(m.box), y: ROW.box, x2: view.boxX(m.box), y2: ROW.box };
}
/** A hand that does the next thing, for somebody who's never done it, or who's lost. */
function teach(now: number) {
  hand.hidden = true;
  if (mode !== 'play' || grips.size) return;
  const wait = green && sim.boxes < RUSH.nudgeBoxes ? RUSH.nudgeFirst : RUSH.nudge;
  if (sim.time - acted < wait) return;
  const m = rushMove(sim, { batch: false });
  if (!m) return;
  const s = spot(m);
  const drag = s.y !== s.y2;
  const p = drag ? Math.min(1, ((now / 1000) % 1.1) / 0.7) : 0;
  const e = p * p * (3 - 2 * p);
  hand.hidden = false;
  at(hand, s.x + (s.x2 - s.x) * e, s.y - 1 + (s.y2 - s.y) * e + (drag ? 0 : Math.abs(Math.sin(now / 170)) * 0.6));
}

// ---- The finger ----
interface Grip {
  basket: number;
  y0: number;
  hist: { x: number; y: number; t: number }[];
}
const grips = new Map<number, Grip>();
let bowlTouch: { id: number; y: number } | null = null;
const nearest = (x: number, n: number, of: (i: number) => number) => {
  let b = 0;
  for (let i = 1; i < n; i++) if (Math.abs(of(i) - x) < Math.abs(of(b) - x)) b = i;
  return b;
};

root.addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).closest('button, .fb-sheet, .end')) return;
  e.preventDefault();
  unlockAudio();
  if (mode === 'title') return begin();
  if (mode !== 'play' || paused) return;
  const w = view.world(e.clientX, e.clientY);
  if (w.y < -5.9) {
    const f = RUSH.flavors[nearest(w.x, RUSH.flavors.length, (i) => view.bagX(i))]!;
    if (sim.menu.includes(f.id)) {
      sim.load(f.id);
      haptic(10);
    }
    return;
  }
  if (w.y < -2.75) {
    const i = nearest(w.x, RUSH.boxes, (k) => view.boxX(k));
    if (sim.tickets[i]) sim.send(i);
    return;
  }
  if (w.y < 0.1) {
    if (w.x < view.half * -0.18) {
      if (sim.bowl) bowlTouch = { id: e.pointerId, y: e.clientY };
      return;
    }
    const on = RUSH.sauces.map((s, i) => ({ s, i })).filter(({ s }) => RUSH.flavors.some((f) => f.sauce === s.id && sim.menu.includes(f.id)));
    const hit = on.sort((a, b) => Math.abs(view.panX(a.i) - w.x) - Math.abs(view.panX(b.i) - w.x))[0];
    if (hit && Math.abs(view.panX(hit.i) - w.x) < view.half * 0.25) {
      sim.cup(hit.s.id);
      haptic(8);
    }
    return;
  }
  if (w.y > 4.6) return;
  const i = nearest(w.x, RUSH.baskets, (k) => view.basketX(k));
  const b = sim.baskets[i];
  if (!b?.flavor || b.held || b.hang > 0 || sim.doneness(b) === 'burst') return;
  try {
    root.setPointerCapture(e.pointerId);
  } catch {
    /* a synthetic pointer */
  }
  sim.hold(i, true);
  grips.set(e.pointerId, { basket: i, y0: e.clientY, hist: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }] });
  // (It rides a little above the finger, so the food's never under it.)
  view.baskets[i]!.finger = w.setY(w.y + 0.8);
  sfx.pull();
  haptic(6);
});
root.addEventListener('pointermove', (e) => {
  if (bowlTouch?.id === e.pointerId) {
    if (Math.abs(e.clientY - bowlTouch.y) > 12) flip();
    return;
  }
  const g = grips.get(e.pointerId);
  if (!g) return;
  g.hist.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
  if (g.hist.length > 6) g.hist.shift();
  const w = view.world(e.clientX, e.clientY);
  view.baskets[g.basket]!.finger = w.setY(w.y + 0.8);
});
function flip() {
  bowlTouch = null;
  if (mode === 'play') sim.toss();
}
function release(e: PointerEvent, cancelled = false) {
  if (bowlTouch?.id === e.pointerId) {
    if (cancelled) bowlTouch = null;
    else flip();
    return;
  }
  const g = grips.get(e.pointerId);
  if (!g) return;
  grips.delete(e.pointerId);
  const i = g.basket;
  view.baskets[i]!.finger = null;
  sim.hold(i, false);
  if (cancelled || mode !== 'play' || !sim.baskets[i]?.flavor) return;
  // Anywhere down off the fryer is the bowl, and so is a flick that way.
  const a = g.hist[0]!;
  const vy = (e.clientY - a.y) / Math.max(8, e.timeStamp - a.t);
  const y = view.world(e.clientX, e.clientY + Math.max(0, vy) * 130).y;
  if (y < 1.0 && e.clientY - g.y0 > 14) sim.dump(i);
  else if (sim.doneness(sim.baskets[i]!) !== 'raw') pop('DOWN TO THE BOWL', view.basketX(i), ROW.basket - 0.4, '#ffd84d', 5);
}
root.addEventListener('pointerup', (e) => release(e));
root.addEventListener('pointercancel', (e) => release(e, true));

// ---- What happened ----
const LADDER = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
let shown = 0;
/** Things the last toss put in boxes, so a box isn't READY! before its ravs have landed. */
function on(ev: RushEvent) {
  const q = quiet();
  const did = ['load', 'dump', 'toss', 'cup', 'sent'].includes(ev.type);
  if (did) acted = sim.time;
  switch (ev.type) {
    case 'print':
      view.print(ev.box, ev.ticket);
      drawTicket(ev.box, ev.ticket, true);
      inks[ev.box]?.remove();
      inks[ev.box] = el('ink', `<span>${ev.ticket.name}</span>`);
      if (!q) {
        sfx.printer();
        // The Sharpie.
        for (let i = 0; i < 4; i++) window.setTimeout(() => synth.burst(0.05, 3800 + Math.random() * 900, 5, 0.07), 330 + i * 85);
      }
      break;
    case 'load':
      view.load(ev.basket, ev.flavor, ev.n, ev.from, (k) => {
        if (!q) perc.conga([196, 233, 262, 233, 311, 262][k % 6] ?? 262, 0.3);
      });
      redraw();
      if (q) break;
      sfx.launch();
      if (ev.batched) {
        pop('SAME BASKET', view.basketX(ev.basket), ROW.basket + 1.4, '#7dffb0', 5.5);
        heckle(RUSH.matt.batched!, 4);
      }
      break;
    case 'drop':
      view.plunge(ev.basket);
      if (!q) {
        sfx.drop();
        // The blunted click of the timer button.
        window.setTimeout(() => {
          synth.burst(0.03, 700, 2, 0.4);
          sfx.timerPress();
        }, 160);
        haptic(12);
      }
      break;
    case 'full':
      if (!q) sfx.rim();
      heckle(RUSH.matt.full!, 2);
      break;
    case 'golden':
      if (!q && sim.frenzy <= 0) sfx.golden();
      break;
    case 'burst':
      view.burstBasket(ev.basket);
      redraw();
      pop('BURST!', view.basketX(ev.basket), ROW.basket + 0.4, '#ff5a48', 8);
      if (!q) {
        sfx.splat();
        sfx.oilDeath();
        haptic(30);
      }
      heckle(MATT_LINES.burst, 1, true);
      break;
    case 'cleared':
      view.clearBasket(ev.basket);
      break;
    case 'notyet': {
      const b = sim.baskets[ev.basket]!;
      pop('NOT YET', view.basketX(ev.basket), ROW.basket + 0.4, '#fff', 6.5);
      if (!q) sfx.reject();
      heckle(b.flavor === 'buffalo' ? MATT_LINES.raw : MATT_LINES.cold, 2);
      break;
    }
    case 'bowlfull':
      pop('TOSS THAT FIRST', view.bowlPos.x, view.bowlPos.y + 1, '#ffd84d', 5.5);
      if (!q) sfx.rim();
      break;
    case 'dump':
      view.dump(ev.basket, () => {});
      if (!q) {
        window.setTimeout(() => sfx.dump(), 190);
        haptic(16);
      }
      if (ev.golden) pop('GOLDEN', view.bowlPos.x + 0.4, view.bowlPos.y + 1.5, '#ffd84d', 6.5);
      else pop('A LITTLE DARK', view.bowlPos.x + 0.6, view.bowlPos.y + 1.5, '#ffb08a', 5);
      break;
    case 'toss': {
      const base = 60 + (sim.mult - 1) * 2;
      view.toss(ev.to, ev.extra, ev.flavor === 'gooey', (k) => {
        if (q) return;
        synth.burst(0.04, 1200 + k * 90, 1.4, 0.24);
        if (ev.golden) bandNote('vibes', base + LADDER[k % 10]! + (k > 9 ? 12 : 0), 0.1, 0.1);
      });
      window.setTimeout(redraw, 620);
      if (q) break;
      sfx.toss();
      // Salt, off the fingers.
      for (let i = 0; i < 3; i++) perc.shaker(0.7, i * 0.07);
      haptic(18);
      if (ev.batched) shout(ev.to.length > 2 ? 'TRIPLE BATCH!' : 'BATCHED!', true);
      if (ev.extra) heckle(RUSH.matt.ate!, 4);
      break;
    }
    case 'cup':
      view.cup(ev.box, ev.sauce, () => {
        if (!q) synth.burst(0.05, 900, 2, 0.35);
      });
      if (!q) {
        synth.tone(ev.sauce === 'ranch' ? 260 : 190, 0.2, 'sine', 0.22, ev.sauce === 'ranch' ? 520 : 330);
        synth.burst(0.12, 500, 1, 0.18, 1100);
      }
      break;
    case 'noone':
      if (!q) sfx.rim();
      heckle(RUSH.matt.noone!, 2);
      break;
    case 'missing':
      if (q) break;
      if (ev.what === 'sauce') {
        sfx.reject();
        heckle(RUSH.matt.noSauce!, 2);
        pop('NO SAUCE', view.boxX(ev.box), ROW.box + 0.6, '#fff', 6);
      }
      break;
    case 'ready':
      if (!q) window.setTimeout(() => sfx.ok(), 420);
      break;
    case 'sent': {
      const x = view.boxX(ev.box);
      view.send(ev.box);
      dropTicket(ev.box, 'spiked');
      shown = sim.cents;
      cash.textContent = dollars(shown);
      bump(cash);
      pop(dollars(ev.cents), x, ROW.box + 1.5, ev.golden ? '#ffd84d' : '#fff', 7.5);
      if (q) break;
      // Parsley, the lid, the spike.
      synth.burst(0.12, 5200, 0.8, 0.12);
      window.setTimeout(() => {
        synth.burst(0.06, 420, 1.2, 0.55);
        perc.block(700, 0.7);
      }, 180);
      window.setTimeout(() => sfx.spike(), 360);
      if (ev.golden) window.setTimeout(() => sfx.perfect(), 380);
      haptic(20);
      mood = Math.min(5, Math.max(3, mood + 1));
      drawMatt();
      if (ev.tip > 750) pop(`${ev.ticket.name.split(' ')[0]!.toUpperCase()} TIPPED BIG`, x, ROW.box + 2.6, '#7dffb0', 5);
      break;
    }
    case 'mult':
      bump(mult);
      if (q) break;
      perc.cowbell(0.9);
      perc.cowbell(0.9, 0.11);
      shout(`TIPS ×${ev.mult}`, true);
      if (ev.mult > 2) heckle(MATT_LINES.bigCombo, 5);
      break;
    case 'walked':
      view.dropBox(ev.box);
      dropTicket(ev.box, 'walked');
      if (!q) {
        synth.tone(300, 0.45, 'sawtooth', 0.12, 90);
        haptic(24);
      }
      heckle(RUSH.matt.walked!, 1, true, ev.ticket.name.split(' ')[0]);
      break;
    case 'menu':
      if (sim.time > 1) shout(`NOW FRYING<br>${flavorOf(ev.flavor).name}`, true);
      break;
    case 'frenzy':
      if (q) break;
      if (ev.on) {
        shout('GET TOASTED!');
        heckle(RUSH.matt.fever!, 5, true);
        perc.crash(1);
        perc.kick(1);
        [60, 64, 67, 72].forEach((m, i) => bandNote('horn', m, 0.5, 0.14, i * 0.07));
        haptic(40);
        view.shake(0.6);
      } else perc.crash(0.8);
      break;
    case 'lastCall':
      if (q) break;
      shout('LAST CALL!', true);
      sfx.alarm();
      heckle(RUSH.matt.lastCall!, 3, true);
      break;
    case 'over':
      if (!q) finish();
      break;
  }
}
/** The Sharpie dots and the crossed-off lines. */
function redraw() {
  sim.tickets.forEach((t, i) => t && tix[i] && drawTicket(i, t));
}

// ---- A shift ----
const title = el('marquee', '<div class="go">CLOCK IN</div><div class="record"></div>');
const old = el('old', 'The full kitchen ›', title, 'button');
const snd = el('snd', '♪ ON', title, 'button');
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

function fresh(head: number) {
  view.clear();
  grips.clear();
  bowlTouch = null;
  tix.forEach((e, i) => {
    e?.remove();
    tix[i] = null;
    inks[i]?.remove();
    inks[i] = null;
  });
  sim = new RushSim(head);
  shown = 0;
  acted = 0;
  mood = 3;
  mattAt = -99;
  said.clear();
  says.hidden = true;
  drawMatt();
  cash.textContent = '$0.00';
}
function toTitle() {
  endCard?.remove();
  endCard = null;
  mode = 'title';
  title.hidden = false;
  const b = store.get(RUSH.bestKey);
  title.querySelector('.record')!.textContent = b ? `Best shift ${round(b)}` : 'You’re on the fryer. Eleven to three.';
  fresh(60);
}
let rushed = false;
function begin() {
  endCard?.remove();
  endCard = null;
  green = store.get(RUSH.playedKey) === 0;
  rushed = false;
  title.hidden = true;
  mode = 'play';
  fresh(green ? 0 : RUSH.headStart);
  if (pulse.enabled) pulse.start(3);
  sfx.freezerOpen();
  heckle(RUSH.matt.opener!, 3, true);
}
function finish() {
  mode = 'ending';
  endAt = performance.now() + 1500;
  for (const g of grips.values()) view.baskets[g.basket]!.finger = null;
  grips.clear();
  shout('3 O’CLOCK!');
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
  const d = s.cents / 100;
  const i = RUSH.ranks.reduce((a, r, j) => (d >= r.at ? j : a), 0);
  const rank = RUSH.ranks[i]!;
  const next = RUSH.ranks[i + 1];
  const line = rec ? 'BEST SHIFT YET' : next ? `$${Math.ceil(next.at - d)} short of ${next.name}` : `Best ${round(best)}`;
  const card = (endCard = el('end', `<div class="card"><div class="rank">${rank.name}</div><div class="take">$0.00</div><div class="rec${rec ? '' : ' no'}">${line}</div>
    <div class="facts"><div><b>${s.boxes}</b>boxes out</div><div><b>${s.ravs}</b>ravs</div><div><b>${s.batches}</b>batched</div></div>
    <div class="says">${mattFace(Math.min(5, i))}<span>“${rank.matt}”</span></div><button class="again">CLOCK BACK IN</button></div>`));
  const take = card.querySelector('.take')!;
  const t0 = performance.now();
  drumRoll(0.7);
  const count = () => {
    const p = Math.min(1, (performance.now() - t0) / 1100);
    take.textContent = dollars(s.cents * p * (2 - p));
    if (p < 1 && card.isConnected) requestAnimationFrame(count);
  };
  count();
  const btn = card.querySelector('.again') as HTMLButtonElement;
  window.setTimeout(() => btn.addEventListener('click', begin), 450);
  feedback.saveRun({ game: 'rush2', cents: s.cents, tips: s.tips, boxes: s.boxes, golds: s.golds, burst: s.burst, walked: s.walked, chain: s.bestChain, batches: s.batches, frenzies: s.frenzies, first: green });
  const mine = card;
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
      game: 'rush2',
      mode,
      time: +sim.time.toFixed(1),
      cents: sim.cents,
      chain: sim.chain,
      letters: sim.letters,
      frenzy: +sim.frenzy.toFixed(1),
      baskets: sim.baskets.map((b) => (b.flavor ? `${b.count} ${b.flavor}:${b.cooked.toFixed(1)}:${sim.doneness(b)}` : '')),
      bowl: sim.bowl ? `${sim.bowl.count} ${sim.bowl.flavor}` : '',
      tickets: sim.tickets.map((t) => (t ? `${t.name} ${t.lines.map((l) => `${l.n} ${l.flavor}${l.boxed ? '*' : l.dropped ? '.' : ''}`).join('+')} ${t.cups.map((c) => c.sauce + (c.in ? '*' : '')).join('+')} ${t.patience.toFixed(1)}/${t.max.toFixed(1)}` : '')),
      boxes: sim.boxes,
      batches: sim.batches,
      burst: sim.burst,
      walked: sim.walked,
      first: green,
      fps: Math.round(quality.fps),
      ratio: quality.ratio,
    }),
  },
  'rush2',
);

// ---- Showing off: the title works the line by itself ----
let botAt = 0;
let botGo: { basket: number; t: number } | null = null;
function bot(dt: number) {
  if (botGo) {
    const v = view.baskets[botGo.basket]!;
    botGo.t += dt / 0.36;
    const p = Math.min(1, botGo.t);
    v.finger = v.pos.clone().lerp(view.bowlPos.clone().setY(view.bowlPos.y + 1), p);
    if (p < 1) return;
    v.finger = null;
    sim.dump(botGo.basket);
    botGo = null;
    botAt = sim.time + 0.45;
    return;
  }
  if (sim.time < botAt) return;
  const m = rushMove(sim);
  if (!m) return;
  if (m.do === 'dump') {
    botGo = { basket: m.basket, t: 0 };
    sim.hold(m.basket, true);
  } else doMove(sim, m);
  botAt = sim.time + (m.do === 'load' ? 0.3 : 0.6);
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
      fresh(60);
    }
  }
  if (mode === 'play' && !rushed && sim.clock > 45) {
    rushed = true;
    shout('LUNCH RUSH', true);
    heckle(RUSH.matt.rush!, 2, true);
  }
  if (mode === 'ending' && now > endAt) showEnd();
  for (const ev of sim.events.splice(0)) on(ev);
  view.bowlDip += ((bowlTouch ? 1 : 0) - view.bowlDip) * (1 - Math.exp(-dt * 20));
  const hot = sim.frenzy > 0;
  if (pulse.running) {
    if (hot) pulse.streak = 12;
    pulse.update(
      {
        playing: mode === 'play',
        frying: sim.baskets.flatMap((v, i) => (v.flavor ? [i] : [])),
        tickets: sim.tickets.filter(Boolean).length,
        groove: hot ? 1 : Math.min(1, sim.letters / 10 + sim.mult * 0.1),
        silent: false,
        lastCall: sim.left < RUSH.lastCall || hot,
        // The beat counts each basket in to golden.
        timers: hot ? [] : sim.baskets.flatMap((v) => (v.flavor && !v.held && v.hang <= 0 && sim.doneness(v) === 'raw' ? [flavorOf(v.flavor).cook - v.cooked] : [])),
      },
      dt,
    );
    if (!hot) pulse.streak = Math.min(pulse.streak, 8);
  }
  if (!quiet()) sfx.sizzle(mode === 'play' ? sim.baskets.filter((v) => v.flavor && !v.held && v.hang <= 0).length * 0.5 : 0);
  view.render(sim, dt, pulse.running ? pulse.env : 0);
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
  next: () => {
    const m = rushMove(sim);
    if (!m) return null;
    const s = spot(m);
    return { do: m.do, a: view.px(s.x, s.y), b: view.px(s.x2, s.y2) };
  },
};
