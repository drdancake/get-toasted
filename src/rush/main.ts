import './rush.css';
import * as THREE from 'three';
import { MATT_LINES } from '../config/matt-lines';
import { RUSH } from '../config/rush';
import { quality } from '../render/quality';
import { bandNote, drumRoll, haptic, perc, setMuted, sfx, synth, unlockAudio } from '../ui/feel';
import { Feedback } from '../ui/feedback';
import { mattFace } from '../ui/matt-face';
import { Pulse } from '../ui/pulse';
import { boxed, flavorOf, Ghost, marksOf, packed, ready, rushMove, RushSim, type Mark, type Move, type RushEvent, type Ticket } from './sim';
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
/** How many are in the basket you're filling; it goes gold on a number somebody wants. */
const counts = Array.from({ length: RUSH.baskets }, () => {
  const e = el('count');
  e.hidden = true;
  return e;
});
/** The cup under each ladle, with the line on it. */
const cups = RUSH.sauces.map((s) => {
  const e = el(`fillcup ${s.id}`, '<i></i><b></b>');
  e.hidden = true;
  const L = RUSH.ladle;
  e.style.setProperty('--lo', (L.shy / L.over).toFixed(3));
  e.style.setProperty('--hi', (L.much / L.over).toFixed(3));
  return e;
});
/** The pinches in the bowl. */
const pinch = el('pinch');
pinch.hidden = true;
const matt = el('boss', '<div class="face"></div><div class="says" hidden></div>');
const face = matt.firstElementChild as HTMLElement;
const says = matt.lastElementChild as HTMLElement;
const hand = el('hand', '👆<b></b>');
const handWord = hand.lastElementChild as HTMLElement;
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
    t.lines.map((l) => `<p class="${boxed(l) ? 'boxed' : l.dropped ? 'down' : ''}"><i style="--c:${flavorOf(l.flavor).dot}"></i>${l.got > 0 && !boxed(l) ? `${l.n - l.got} MORE` : `${l.n} ${flavorOf(l.flavor).name}`}</p>`).join('') +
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
  const html = s.chain > 0 ? `<small>${s.chain} GOOD</small>×${s.mult}` : '';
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
    // Full, but nothing on it: say so. (You can send it like that.)
    const bare = !!t && packed(t) && t.dress < 1;
    if (go) {
      const w = sends[i]!.firstElementChild as HTMLElement;
      const text = bare ? 'DRESS IT' : 'SEND IT';
      if (w.textContent !== text) w.textContent = text;
      sends[i]!.classList.toggle('bare', bare);
      at(sends[i]!, b.pos.x, b.group.position.y - 1.12 * view.u);
    }
  });
  s.baskets.forEach((b, i) => {
    const d = lcds[i]!;
    const q = b.flavor ? s.doneness(b) : 'raw';
    const f = b.flavor ? flavorOf(b.flavor) : null;
    const left = f && (b.oil || b.cooked === 0) ? Math.max(0, Math.ceil(f.wall * (1 - b.cooked / f.cook))) : 0;
    const text = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    const sp = d.firstElementChild as HTMLElement;
    if (sp.textContent !== text) sp.textContent = text;
    const tape = f ? `${b.count} ${f.tape}` : ' ';
    const sm = d.lastElementChild as HTMLElement;
    if (sm.textContent !== tape) sm.textContent = tape;
    sm.hidden = !f;
    d.style.setProperty('--c', f?.dot ?? '#0000');
    d.classList.toggle('off', !b.oil);
    d.classList.toggle('golden', b.oil && q === 'golden');
    d.classList.toggle('late', b.oil && q === 'late');
    const c = counts[i]!;
    c.hidden = !f || b.oil || b.cooked > 0;
    if (!c.hidden) {
      const n = String(b.count);
      if (c.textContent !== n) {
        c.textContent = n;
        bump(c);
      }
      c.classList.toggle('hit', s.targets(b.flavor!).includes(b.count));
      at(c, view.basketX(i), ROW.basket + 1.75);
    }
  });
  RUSH.sauces.forEach((x, i) => {
    const p = view.pans[i]!.group.position;
    tapes[i]!.hidden = !RUSH.flavors.some((f) => f.sauce === x.id && s.menu.includes(f.id));
    at(tapes[i]!, p.x, p.y - 0.78);
    const k = cups[i]!;
    k.hidden = s.fill[x.id] <= 0;
    if (!k.hidden) {
      k.style.setProperty('--fill', Math.min(1, s.fill[x.id] / RUSH.ladle.over).toFixed(3));
      const f = s.fill[x.id];
      k.classList.toggle('on', f >= RUSH.ladle.shy && f <= RUSH.ladle.much);
      k.classList.toggle('past', f > RUSH.ladle.much);
      at(k, p.x, p.y + 2.15);
    }
  });
  const w = s.bowl;
  pinch.hidden = !w;
  if (w) {
    const need = w.flavor === 'gooey' ? RUSH.salt.sweetMin : RUSH.salt.min;
    const html = `${w.flavor === 'gooey' ? 'SUGAR' : 'SALT'}<span class="${w.tosses > RUSH.salt.max ? 'over' : w.tosses >= need ? 'ok' : ''}">${Array.from({ length: Math.max(need, Math.min(9, w.tosses)) }, (_, k) => `<i class="${k < w.tosses ? 'in' : ''}"></i>`).join('')}</span>`;
    if (pinch.dataset.t !== html) pinch.innerHTML = pinch.dataset.t = html;
    at(pinch, view.bowl.position.x, view.bowl.position.y - 1.02 * view.u);
  }
  teach(now);
}

/** Where on the screen a move is made, where the finger ends up, and what it's doing. */
function spot(m: Move): { x: number; y: number; x2: number; y2: number; how: 'tap' | 'hold' | 'drag' | 'shake' | 'rub'; word: string } {
  const B = view.bowlPos;
  const still = (x: number, y: number, how: 'tap' | 'hold', word: string) => ({ x, y, x2: x, y2: y, how, word });
  switch (m.do) {
    case 'grab':
      return still(view.bagX(RUSH.flavors.findIndex((f) => f.id === m.flavor)), ROW.bag, 'hold', `HOLD TO ${m.to}`);
    case 'drop':
      return still(view.basketX(m.basket), ROW.basket, 'tap', 'DROP IT');
    case 'pull':
      return still(view.basketX(m.basket), ROW.basket, 'tap', 'PULL IT');
    case 'dump':
      return { x: view.basketX(m.basket), y: ROW.basket + 0.6, x2: B.x, y2: B.y, how: 'drag', word: 'IN THE BOWL' };
    case 'salt':
      return { x: B.x, y: B.y - 0.35, x2: B.x, y2: B.y + 0.9, how: 'shake', word: 'SALT & TOSS' };
    case 'pour':
      return { x: B.x, y: B.y, x2: view.boxX(m.box), y2: ROW.box + 0.2, how: 'drag', word: 'POUR' };
    case 'sauce':
      return still(view.panX(RUSH.sauces.findIndex((s) => s.id === m.sauce)), ROW.table, 'hold', 'TO THE LINE');
    case 'dress':
      return { x: view.boxX(m.box) - 1, y: ROW.box - 0.1, x2: view.boxX(m.box) + 1, y2: ROW.box - 0.1, how: 'rub', word: 'RUB IT ON' };
    case 'send':
      return still(view.boxX(m.box), ROW.box, 'tap', 'SHUT IT');
  }
}
const busy = () => grips.size > 0 || !!bowlGrip || boxGrips.size > 0 || !!sim.bag || !!sim.ladle;
/** A hand that does the next thing, for somebody who's never done it, or who's lost. */
function teach(now: number) {
  hand.hidden = true;
  if (mode !== 'play' || busy()) return;
  const first = green && sim.boxes < RUSH.nudgeBoxes;
  if (sim.time - acted < (first ? RUSH.nudgeFirst : RUSH.nudge)) return;
  const m = rushMove(sim, { batch: false });
  if (!m) return;
  const s = spot(m);
  const t = now / 1000;
  let e = 0;
  if (s.how === 'drag') {
    const p = Math.min(1, (t % 1.2) / 0.75);
    e = p * p * (3 - 2 * p);
  } else if (s.how === 'shake' || s.how === 'rub') e = 0.5 + 0.5 * Math.sin(t * (s.how === 'shake' ? 13 : 9));
  hand.hidden = false;
  hand.classList.toggle('press', s.how === 'hold');
  if (handWord.textContent !== s.word) handWord.textContent = s.word;
  at(hand, s.x + (s.x2 - s.x) * e, s.y - 1 + (s.y2 - s.y) * e + (s.how === 'tap' ? Math.abs(Math.sin(now / 170)) * 0.6 : 0));
}

// ---- The finger ----
interface Grip {
  basket: number;
  y0: number;
  far: number;
  hist: { x: number; y: number; t: number }[];
}
/** Any finger can be doing any of these: one thumb on the ladle and the other pulling a basket is the job. */
const grips = new Map<number, Grip>();
let bagFinger = -1;
let ladleFinger = -1;
/** The bowl in your hand: where the last stroke turned, so an up-stroke is a toss. */
let bowlGrip: { id: number; low: number; armed: boolean; top?: number; tossed: boolean; carried: boolean } | null = null;
const boxGrips = new Map<number, { box: number; x: number; y: number; path: number; dressed: boolean }>();
const nearest = (x: number, n: number, of: (i: number) => number) => {
  let b = 0;
  for (let i = 1; i < n; i++) if (Math.abs(of(i) - x) < Math.abs(of(b) - x)) b = i;
  return b;
};
const BOX_TOP = -2.75;

root.addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).closest('button, .fb-sheet, .end')) return;
  e.preventDefault();
  unlockAudio();
  if (mode === 'title') return begin();
  if (mode !== 'play' || paused) return;
  try {
    root.setPointerCapture(e.pointerId);
  } catch {
    /* a synthetic pointer */
  }
  const w = view.world(e.clientX, e.clientY);
  if (w.y < -5.9) {
    const f = RUSH.flavors[nearest(w.x, RUSH.flavors.length, (i) => view.bagX(i))]!;
    if (!sim.menu.includes(f.id)) return;
    sim.openBag(f.id);
    if (sim.bag) bagFinger = e.pointerId;
    haptic(8);
    return;
  }
  if (w.y < BOX_TOP) {
    const i = nearest(w.x, RUSH.boxes, (k) => view.boxX(k));
    if (sim.tickets[i]) boxGrips.set(e.pointerId, { box: i, x: e.clientX, y: e.clientY, path: 0, dressed: false });
    return;
  }
  if (w.y < 0.1) {
    if (w.x < view.half * -0.18) {
      if (sim.bowl && !bowlGrip) {
        bowlGrip = { id: e.pointerId, low: w.y, armed: true, tossed: false, carried: false };
        view.bowlFinger = new THREE.Vector3(view.bowlPos.x, view.bowlPos.y, 0);
      }
      return;
    }
    const on = RUSH.sauces.map((s, i) => ({ s, i })).filter(({ s }) => RUSH.flavors.some((f) => f.sauce === s.id && sim.menu.includes(f.id)));
    const hit = on.sort((a, b) => Math.abs(view.panX(a.i) - w.x) - Math.abs(view.panX(b.i) - w.x))[0];
    if (hit && Math.abs(view.panX(hit.i) - w.x) < view.half * 0.25) {
      sim.pourSauce(hit.s.id);
      if (sim.ladle) ladleFinger = e.pointerId;
      haptic(8);
    }
    return;
  }
  if (w.y > 4.9) return;
  const i = nearest(w.x, RUSH.baskets, (k) => view.basketX(k));
  const b = sim.baskets[i];
  if (!b?.flavor || b.held || sim.doneness(b) === 'burst') return;
  grips.set(e.pointerId, { basket: i, y0: e.clientY, far: 0, hist: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }] });
});
root.addEventListener('pointermove', (e) => {
  const w = view.world(e.clientX, e.clientY);
  if (bowlGrip?.id === e.pointerId) {
    const g = bowlGrip;
    // It comes with the finger, a little above it. Up on the table it's a toss; down over the boxes it pours.
    const low = w.y < BOX_TOP + 0.35;
    if (low) g.carried = true;
    view.bowlFinger = new THREE.Vector3(low || g.carried ? w.x : view.bowlPos.x + (w.x - view.bowlPos.x) * 0.5, w.y + (low ? 1.7 : 0.35), 0);
    sim.tip(low && sim.bowl ? nearest(w.x, RUSH.boxes, (k) => view.boxX(k)) : null);
    if (low) return;
    if (w.y < g.low) g.low = w.y;
    if (!g.armed && w.y < g.top! - 0.3) {
      g.armed = true;
      g.low = w.y;
    }
    if (g.armed && w.y > g.low + 0.42) {
      g.armed = false;
      g.tossed = true;
      g.top = w.y;
      if (!g.carried) sim.toss();
    }
    if (!g.armed) g.top = Math.max(g.top!, w.y);
    return;
  }
  const bg = boxGrips.get(e.pointerId);
  if (bg) {
    const step = Math.hypot(e.clientX - bg.x, e.clientY - bg.y);
    bg.x = e.clientX;
    bg.y = e.clientY;
    bg.path += step;
    const wide = (view.half * 2) / 3 / view.wide * window.innerWidth;
    if (bg.path > wide * 0.12 && sim.dress(bg.box, step / wide)) {
      bg.dressed = true;
      for (let k = 0; k < Math.min(4, 1 + step / 7); k++) view.sprinkle(bg.box, w.x, w.y + 0.25);
      crumble();
    }
    return;
  }
  const g = grips.get(e.pointerId);
  if (!g) return;
  g.hist.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
  if (g.hist.length > 6) g.hist.shift();
  g.far = Math.max(g.far, Math.abs(e.clientY - g.y0), Math.abs(e.clientX - g.hist[0]!.x));
  if (g.far < 12) return;
  if (!sim.baskets[g.basket]!.held) {
    sim.hold(g.basket, true);
    sfx.pull();
  }
  view.baskets[g.basket]!.finger = w.setY(w.y + 0.8);
});
/** The rasp of dried parsley between your fingers. */
let crumbled = 0;
function crumble() {
  const t = performance.now();
  if (t - crumbled < 45) return;
  crumbled = t;
  synth.burst(0.04, 4200 + Math.random() * 2200, 0.8, 0.1);
}
function letGo(id: number, cancelled: boolean) {
  if (id === bagFinger) {
    bagFinger = -1;
    sim.openBag(null);
    return true;
  }
  if (id === ladleFinger) {
    ladleFinger = -1;
    sim.pourSauce(null);
    return true;
  }
  if (bowlGrip?.id === id) {
    // A tap's a toss too.
    if (!cancelled && !bowlGrip.tossed && !bowlGrip.carried) sim.toss();
    bowlGrip = null;
    view.bowlFinger = null;
    sim.tip(null);
    return true;
  }
  const b = boxGrips.get(id);
  if (b) {
    boxGrips.delete(id);
    if (!cancelled && !b.dressed && mode === 'play' && sim.tickets[b.box]) sim.send(b.box);
    return true;
  }
  return false;
}
function release(e: PointerEvent, cancelled = false) {
  if (letGo(e.pointerId, cancelled)) return;
  const g = grips.get(e.pointerId);
  if (!g) return;
  grips.delete(e.pointerId);
  const i = g.basket;
  view.baskets[i]!.finger = null;
  sim.hold(i, false);
  const b = sim.baskets[i];
  if (cancelled || mode !== 'play' || !b?.flavor) return;
  // A tap: into the oil, or out of it.
  if (g.far < 12) return sim.dunk(i);
  // Anywhere down off the fryer is the bowl, and so is a flick that way.
  const a = g.hist[0]!;
  const vy = (e.clientY - a.y) / Math.max(8, e.timeStamp - a.t);
  const y = view.world(e.clientX, e.clientY + Math.max(0, vy) * 130).y;
  if (y < 1.0 && e.clientY - g.y0 > 14) sim.dump(i);
  else if ((e.clientY < g.y0) === b.oil) sim.dunk(i);
}
root.addEventListener('pointerup', (e) => release(e));
root.addEventListener('pointercancel', (e) => release(e, true));

// ---- What happened ----
const LADDER = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
let shown = 0;
function on(ev: RushEvent) {
  const q = quiet();
  const did = ['grab', 'drop', 'pull', 'dump', 'toss', 'pour', 'cup', 'dressed', 'sent'].includes(ev.type);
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
    case 'grab':
      view.load(ev.basket, ev.flavor, ev.count - 1, () => {
        if (!q) perc.conga(ev.hit ? 392 : 196 + (ev.count % 6) * 12, ev.hit ? 0.6 : 0.3);
      });
      if (q) break;
      haptic(ev.hit ? 18 : 5);
      if (ev.hit) bandNote('vibes', 76, 0.12, 0.12);
      break;
    case 'drop':
      view.plunge(ev.basket);
      redraw();
      if (!q) {
        sfx.drop();
        // The blunted click of the timer button.
        window.setTimeout(() => {
          synth.burst(0.03, 700, 2, 0.4);
          sfx.timerPress();
        }, 160);
        haptic(14);
      }
      break;
    case 'pull':
      if (q) break;
      sfx.pull();
      synth.burst(0.35, 3200, 0.7, 0.2, 1400);
      haptic(10);
      if (ev.done === 'golden') pop('GOLDEN', view.basketX(ev.basket), ROW.basket + 1.3, '#ffd84d', 6.5);
      else if (ev.done === 'late') pop('A LITTLE DARK', view.basketX(ev.basket), ROW.basket + 1.3, '#ffb08a', 5);
      break;
    case 'drained':
      if (!q) synth.tone(1500, 0.05, 'triangle', 0.1, 1900);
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
      if (ev.greasy) {
        pop('GREASY', view.bowlPos.x + 0.4, view.bowlPos.y + 1.5, '#ffb08a', 6);
        heckle(RUSH.matt.greasy!, 2);
      }
      break;
    case 'ate':
      view.eat();
      heckle(RUSH.matt.ate!, 4, true);
      break;
    case 'toss':
      view.toss(ev.sweet);
      if (q) break;
      sfx.toss();
      // Salt, off the fingers; then they land.
      for (let i = 0; i < 2; i++) perc.shaker(0.7, i * 0.06);
      window.setTimeout(() => {
        synth.burst(0.09, 520, 1, 0.3, 240);
        synth.tone(2350, 0.2, 'sine', 0.03);
      }, 340);
      haptic(16);
      if (ev.n === RUSH.salt.max + 1 && !ev.sweet) heckle(RUSH.matt.salty!, 2, true);
      break;
    case 'pour':
      view.pour(ev.box, ev.slot, () => {
        if (!q) bandNote('vibes', 60 + (sim.mult - 1) * 2 + LADDER[ev.slot % 10]!, 0.1, 0.11);
      });
      if (!q) {
        synth.burst(0.03, 1000 + ev.slot * 90, 1.4, 0.2);
        haptic(5);
      }
      if (!ev.full) {
        if (ev.left === 0) {
          redraw();
          pop(`${ev.line.n - ev.line.got} SHORT`, view.boxX(ev.box), ROW.box + 0.6, '#ffb08a', 6.5);
          heckle(MATT_LINES.short, 2);
        }
        break;
      }
      redraw();
      if (!q) sfx.ok();
      if (ev.line.salt === 'bland') heckle(RUSH.matt.bland!, 2);
      break;
    case 'batched':
      shout('BATCHED!', true);
      heckle(RUSH.matt.batched!, 4);
      break;
    case 'cup': {
      view.cup(ev.box, ev.sauce, () => {
        if (!q) synth.burst(0.05, 900, 2, 0.35);
      });
      const x = view.panX(RUSH.sauces.findIndex((s) => s.id === ev.sauce));
      if (ev.how === 'nailed') pop('NAILED IT', x, ROW.table + 1.5, '#ffd84d', 6.5);
      else pop(ev.how === 'shy' ? 'A LITTLE SHY' : 'A LITTLE MUCH', x, ROW.table + 1.5, '#fff', 4.8);
      if (!q && ev.how === 'nailed') sfx.perfect();
      break;
    }
    case 'spill':
      ladleFinger = -1;
      pop('OVER!', view.panX(RUSH.sauces.findIndex((s) => s.id === ev.sauce)), ROW.table + 1.5, '#ff5a48', 7);
      if (!q) {
        sfx.splat();
        haptic(24);
      }
      heckle(RUSH.matt.spill!, 1);
      break;
    case 'dressed':
      if (!q) sfx.ok();
      haptic(10);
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
      pop(dollars(ev.cents), x, ROW.box + 1.5, ev.perfect ? '#ffd84d' : '#fff', 7.5);
      // What you'd hear about it, if anything: the first thing that's off.
      if (ev.perfect) pop('PERFECT', x, ROW.box + 2.6, '#7dffb0', 6.5);
      else {
        const off = (['golden', 'drained', 'salted', 'sauced', 'dressed'] as Mark[]).find((k) => !ev.marks.includes(k))!;
        pop({ golden: 'DARK', drained: 'GREASY', salted: ev.ticket.lines.some((l) => l.salt === 'salty') ? 'TOO SALTY' : 'NO SALT', sauced: 'OFF THE LINE', dressed: 'NOT DRESSED' }[off], x, ROW.box + 2.6, '#ffb08a', 5);
      }
      if (q) break;
      // The lid, the spike.
      window.setTimeout(() => {
        synth.burst(0.06, 420, 1.2, 0.55);
        perc.block(700, 0.7);
      }, 180);
      window.setTimeout(() => sfx.spike(), 360);
      if (ev.perfect) window.setTimeout(() => sfx.perfect(), 380);
      haptic(20);
      mood = ev.good ? Math.min(5, Math.max(3, mood + 1)) : Math.max(2, Math.min(3, mood));
      drawMatt();
      if (ev.perfect) heckle(RUSH.matt.perfect!, 5);
      else if (!ev.marks.includes('dressed')) heckle(RUSH.matt.plain!, 2);
      break;
    }
    case 'mult':
      bump(mult);
      if (q) break;
      perc.cowbell(0.9);
      perc.cowbell(0.9, 0.11);
      shout(`TIPS ×${ev.mult}`, true);
      if (ev.mult > 3) heckle(MATT_LINES.bigCombo, 5);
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
  boxGrips.clear();
  bowlGrip = null;
  bagFinger = ladleFinger = -1;
  tix.forEach((e, i) => {
    e?.remove();
    tix[i] = null;
    inks[i]?.remove();
    inks[i] = null;
  });
  sim = new RushSim(head);
  ghost = new Ghost({ gap: 0.45, slop: 0, batch: 0.7, dress: 1 });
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
  fresh(76);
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
  boxGrips.clear();
  bowlGrip = null;
  view.bowlFinger = null;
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
    <div class="facts"><div><b>${s.boxes}</b>boxes out</div><div><b>${s.ravs}</b>ravs</div><div><b>${s.perfects}</b>perfect</div></div>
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
  feedback.saveRun({ game: 'rush3', cents: s.cents, tips: s.tips, boxes: s.boxes, perfects: s.perfects, burst: s.burst, walked: s.walked, chain: s.bestChain, batches: s.batches, frenzies: s.frenzies, first: green });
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
      game: 'rush3',
      mode,
      time: +sim.time.toFixed(1),
      cents: sim.cents,
      chain: sim.chain,
      letters: sim.letters,
      frenzy: +sim.frenzy.toFixed(1),
      baskets: sim.baskets.map((b) => (b.flavor ? `${b.count} ${b.flavor}${b.oil ? '~' : ''}:${b.cooked.toFixed(1)}:${sim.doneness(b)}` : '')),
      bowl: sim.bowl ? `${sim.bowl.count} ${sim.bowl.flavor} salt${sim.bowl.tosses}` : '',
      tickets: sim.tickets.map((t) => (t ? `${t.name} ${t.lines.map((l) => `${l.got}/${l.n} ${l.flavor}${l.dropped ? '.' : ''}`).join('+')} ${t.cups.map((c) => c.sauce + (c.in ? `:${c.in}` : '')).join('+')} ${marksOf(t).join(',')} ${t.patience.toFixed(1)}/${t.max.toFixed(1)}` : '')),
      boxes: sim.boxes,
      batches: sim.batches,
      burst: sim.burst,
      walked: sim.walked,
      first: green,
      fps: Math.round(quality.fps),
      ratio: quality.ratio,
    }),
  },
  'rush3',
);

// ---- Showing off: the title works the line by itself ----
let ghost = new Ghost({ gap: 0.45, slop: 0, batch: 0.7, dress: 1 });
function bot(dt: number) {
  ghost.update(sim, dt);
  const j = ghost.doing;
  view.baskets.forEach((v, i) => {
    if (j?.m.do === 'dump' && j.m.basket === i) v.finger = v.pos.clone().lerp(view.bowlPos.clone().setY(view.bowlPos.y + 1), Math.min(1, j.t / 0.3));
    else v.finger = null;
  });
  view.bowlFinger = j?.m.do === 'pour' ? new THREE.Vector3(view.boxX(j.m.box), ROW.box + 1.9, 0) : null;
  if (j?.m.do === 'dress') view.sprinkle(j.m.box, view.boxX(j.m.box) + Math.sin(j.t * 16), ROW.box);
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
      fresh(76);
    }
  }
  if (mode === 'play' && !rushed && sim.clock > 60) {
    rushed = true;
    shout('LUNCH RUSH', true);
    heckle(RUSH.matt.rush!, 2, true);
  }
  if (mode === 'ending' && now > endAt) showEnd();
  for (const ev of sim.events.splice(0)) on(ev);
  const hot = sim.frenzy > 0;
  if (pulse.running) {
    if (hot) pulse.streak = 12;
    pulse.update(
      {
        playing: mode === 'play',
        frying: sim.baskets.flatMap((v, i) => (v.oil ? [i] : [])),
        tickets: sim.tickets.filter(Boolean).length,
        groove: hot ? 1 : Math.min(1, sim.letters / 10 + sim.mult * 0.1),
        silent: false,
        lastCall: sim.left < RUSH.lastCall || hot,
        // The beat counts each basket in to golden.
        timers: hot ? [] : sim.baskets.flatMap((v) => (v.flavor && !v.held && v.oil && sim.doneness(v) === 'raw' ? [flavorOf(v.flavor).cook - v.cooked] : [])),
      },
      dt,
    );
    if (!hot) pulse.streak = Math.min(pulse.streak, 8);
  }
  if (!quiet()) sfx.sizzle(mode === 'play' ? sim.baskets.filter((v) => v.flavor && !v.held && v.oil).length * 0.5 : 0);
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
    return { ...m, how: s.how, a: view.px(s.x, s.y), b: view.px(s.x2, s.y2) };
  },
};
