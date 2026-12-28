import type { Cabinet } from './cabinet';
import { FLAVORS } from '../config/flavors';
import { HINT, MATT, MATT_DROP_COOLDOWN } from '../config/game';
import { CABINET } from '../config/cabinet';
import { dollars, REPUTATION } from '../config/money';
import { MATT_MOODS, mattFace } from '../ui/matt-face';
import { addToBoard, loadBoard, makesBoard, VIRAL } from '../config/arcade';
import { MATT_LINES, type MattMood } from '../config/matt-lines';
import type { Kitchen, KitchenEvent } from './kitchen';
import { SHIFT_TICKETS } from '../config/shift';
import type { TicketLine, TicketPaint } from './ticket-layer';
import { haptic, sfx, drumRoll } from '../ui/feel';
import { STAMPS } from '../config/stamps';
import { MATT_MATH, SHIFT, WRITE_UPS } from '../config/shifts';
import { stamp, stampFrom } from '../ui/stamp';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement) => {
  const e = document.createElement(tag);
  e.className = cls;
  parent?.appendChild(e);
  return e;
};

/** Always-on layer: score, ticket rail, Matt, toasts, start and clock-out screens. */

/** Room kept at the left of the rail for the face-down pile, px. */
const RAIL_PILE_W = 22;
/** A split names two flavors on one line, so they go short. */
const SPLIT_SHORT: Partial<Record<string, string>> = { beef: 'BEEF', cheese: 'CHZ', buffalo: 'BUFF' };
/** What a flavor is called on a ticket: the way it's rung in, short enough to read at a glance. */
const TICKET_NAME: Partial<Record<string, string>> = { beef: 'BEEF' };

function escapeHtml(t: string) {
  return t.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

/** The score, as money. */
/** (Points are kept in thousandths of a dollar, so a box of ravs comes to something like $15.80.) */
/** (Past a thousand dollars the cents are dropped, to fit.) */
const money = (n: number) => (n >= 1e6 ? `$${Math.round(n / 1000).toLocaleString('en-US')}` : `$${(Math.round(n / 10) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

/** Matt's number for a shift (the same sum the kitchen does). */
function nextShiftTarget(shift: number) {
  const i = shift - 1;
  const last = SHIFT.targets.length - 1;
  return Math.round(((SHIFT.targets[Math.min(i, last)] ?? 40) * Math.pow(SHIFT.targetGrowth, Math.max(0, i - last))) / 5) * 5;
}

/** What Matt says when the job gets bigger. */
const LEVEL_LINES = ['Good. More.', 'You’re not drowning. Here’s more.', 'Second fryer’s yours. Don’t make me regret it.', 'Dessert’s on. Don’t salt it.', 'Sticks. Watch them, they blow.', 'Chicken. 165. Temp it.'];

/** How long the checkered wipe takes to cross (the same as its CSS animation). */
const WIPE_MS = 900;

export class ShiftHud {
  private score: HTMLElement;
  private combo: HTMLElement;
  private face: HTMLElement;
  private pips: HTMLElement;
  private best: HTMLElement;
  private patienceFill!: HTMLElement;
  private viralBanner!: HTMLElement;
  private attractTimer = 0;
  /** The shift whose last call has been announced. */
  private lastCallFor = -1;
  private rail: HTMLElement;
  private tickets = new Map<number, { card: HTMLElement; bar: HTMLElement; marble: HTMLElement; x: number; born: number; w?: number; name: string; lines: (TicketLine & { item: number })[]; left: number; flag?: string }>();
  private pileEl!: HTMLElement;
  private piled = 0;
  private railU = 0;
  private railW = 0;
  /** The rail: an aluminum bar the tickets hang from (held by steel marbles), and the spike at the end. */
  private track!: HTMLElement;
  private spike!: HTMLElement;
  private spikeCount!: HTMLElement;
  private spiked = 0;
  private expiredIds = new Set<number>();
  private matt: HTMLElement;
  private mattLine: HTMLElement;
  private mattUntil = 0;
  private lastDropLine = -99;
  private lastLine = new Map<MattMood, string>();
  private toast: HTMLElement;
  private toastUntil = 0;
  private screen: HTMLElement;
  private screenReadyAt = 0;

  private onStart: (prep: boolean, fromShift?: number) => void;
  /** The NEXT SHIFT button on the summary between shifts. */
  onNext: (() => void) | null = null;
  private writeups!: HTMLElement;
  private clockOutBtn: HTMLButtonElement;

  constructor(root: HTMLElement, private k: Kitchen, onStart: (prep: boolean, fromShift?: number) => void, buildId: string, private cabinet: Cabinet) {
    this.onStart = onStart;
    root.classList.add('toss');
    const hud = el('div', 'strip hud', root);
    hud.style.top = '0';
    hud.style.height = '6.5%';
    this.score = el('div', 'score', hud);
    this.combo = el('div', 'combo', hud);
    // The beat, where you can see it: four lamps that light in turn, and the groove you're in.
    this.lamps = el('div', 'beat-lamps', hud);
    this.lamps.innerHTML = '<i></i><i></i><i></i><i></i><b></b>';
    this.pips = el('div', 'pips', hud);
    // Matt and his patience: the bar empties, his face sours, and at the end of it you're fired.
    const matt = el('div', 'patience', hud);
    this.face = el('div', 'hud-face', matt);
    const meter = el('div', 'patience-bar', matt);
    this.patienceFill = el('i', '', meter);
    this.best = el('div', 'best', hud);
    this.writeups = el('div', 'writeups', matt);
    this.bulbs = el('div', 'bulbs', root);
    this.viralBanner = el('div', 'viral-banner', root);
    this.viralBanner.innerHTML = '<b>GOING VIRAL</b><span></span>';
    this.rail = el('div', 'strip rail', root);
    this.track = el('div', 'rail-track', this.rail);
    el('div', 'rail-bar', this.rail);
    this.pileEl = el('div', 'rail-pile', this.rail);
    this.spike = el('div', 'spike', this.rail);
    el('div', 'spike-rod', this.spike);
    el('div', 'spike-base', this.spike);
    this.spikeCount = el('div', 'spike-count', this.spike);
    // Tap the spike: the tickets on it, newest on top, each with what was wrong with it.
    this.spike.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.showLog(root);
    });
    this.matt = el('div', 'mattpop', root);
    el('div', 'mattpop-face', this.matt).innerHTML = mattFace(4);
    this.mattLine = el('div', 'mattpop-line', this.matt);
    this.toast = el('div', 'toast', root);
    this.screen = el('div', 'screen', root);
    // Tapping anywhere starts a real shift; the PREP button starts practice with no clock.
    this.screen.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (performance.now() < this.screenReadyAt || this.screen.classList.contains('entering')) return;
      const hit = e.target as HTMLElement | null;
      // Between shifts only the button moves you on (so the summary can be read).
      if (this.screen.classList.contains('between')) {
        if (hit?.closest('.next-shift')) {
          this.screen.classList.remove('between');
          this.onNext?.();
        }
        return;
      }
      const prep = hit?.closest('.start-prep');
      this.onStart(!!prep, hit?.closest('.start-rush') ? SHIFT.rushFrom : 1);
    });
    this.clockOutBtn = el('button', 'clockout-btn', root);
    this.clockOutBtn.textContent = 'END PREP';
    this.clockOutBtn.hidden = true;
    this.clockOutBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.k.clockOut();
    });
    this.screen.innerHTML = `
      <div class="title-card">
        <div class="title-flag"><i></i><i></i><i></i></div>
        <div class="title">GET<br>TOASTED</div>
        <div class="title-sub">the fryer station at STL Toasted</div>
      </div>
      <ul class="howto">
        <li><b>Freezer.</b> Tap a bin, catch the ravs in a basket.</li>
        <li><b>Fryers.</b> Drop it in. Pull it when the ring turns gold.</li>
        <li><b>Table.</b> Box, name, sauce. Salt and toss. Plate it.</li>
      </ul>
      <div class="start-row">
        <button class="start-shift">CLOCK IN<small>shift one</small></button>
        <button class="start-prep">PREP<small>no clock, practice</small></button>
      </div>
      <button class="start-rush">FULL KITCHEN · start at shift ${SHIFT.rushFrom}</button>
      <div class="build"><a class="to-rush" href="?">‹ the 90-second game</a> · build ${buildId} · <a href="?v=toss1">first toss toy</a> · <a href="?v=tap">tap build</a></div>`;
    for (const a of this.screen.querySelectorAll('a')) a.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.screen.querySelector('.to-rush')?.addEventListener('click', (e) => {
      // (Came here from the Rush's title: the page is still its page.)
      if (new URLSearchParams(location.search).has('v')) return;
      e.preventDefault();
      location.reload();
    });
    this.coinPanel();
    this.attract();
    cabinet.onChange(() => {
      this.coinPanel();
      this.renderOperator();
    });
    this.buildOperator(root);
    if (new URLSearchParams(location.search).has('operator')) this.openOperator();
  }

  /** On the start and game-over screens: what a run costs, where it goes, and the credits in. */
  private coinPanel() {
    const c = this.cabinet;
    let p = this.screen.querySelector<HTMLElement>('.coin-panel');
    if (!c.gate) {
      p?.remove();
      this.screen.classList.remove('gated', 'no-credit');
      return;
    }
    if (!p) {
      p = el('div', 'coin-panel', this.screen);
      const row = this.screen.querySelector('.start-row');
      if (row) this.screen.insertBefore(p, row);
    }
    // A coin dropping in gets a ka-ching.
    if (c.credits > this.lastCredits) sfx.perfect();
    this.lastCredits = c.credits;
    const cents = CABINET.coinCents;
    const price = cents < 100 ? `${cents}¢` : dollars(cents);
    p.innerHTML = `<div class="coin-slot"><i></i></div>
      <div class="coin-text"><b>${c.credits ? `${c.credits} CREDIT${c.credits > 1 ? 'S' : ''}` : `INSERT ${price}`}</b>
      <span>every coin goes to ${escapeHtml(c.cause)}</span></div>`;
    this.screen.classList.add('gated');
    this.screen.classList.toggle('no-credit', !c.credits);
  }

  /** Tapped start with no credit: nudge toward the slot. */
  needCoin() {
    const p = this.screen.querySelector<HTMLElement>('.coin-panel');
    if (!p) return;
    p.classList.remove('nudge');
    void p.offsetWidth;
    p.classList.add('nudge');
  }

  // ---------- Operator panel (staff only) ----------

  private operator!: HTMLElement;
  private lastCredits = 0;
  private spot!: HTMLElement;

  private operatorSpot() {
    return this.spot;
  }

  /** A hidden hotspot in the top-left corner of the start screen: hold it to open the operator panel. */
  private buildOperator(root: HTMLElement) {
    const spot = el('div', 'operator-spot', this.screen);
    this.spot = spot;
    let timer = 0;
    spot.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      clearTimeout(timer);
      timer = window.setTimeout(() => this.openOperator(), CABINET.operatorHoldMs);
    });
    const cancel = () => clearTimeout(timer);
    spot.addEventListener('pointerup', cancel);
    spot.addEventListener('pointercancel', cancel);
    spot.addEventListener('pointerleave', cancel);
    this.operator = el('div', 'operator', root);
    this.operator.hidden = true;
    this.operator.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.operator.addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
      const c = this.cabinet;
      if (act === 'gate') c.setGate(!c.gate);
      else if (act === 'credit') c.insertCoin();
      else if (act === 'close') this.operator.hidden = true;
    });
    this.operator.addEventListener('change', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.name === 'cause') this.cabinet.setCause(t.value);
    });
  }

  private openOperator() {
    this.renderOperator();
    this.operator.hidden = false;
  }

  private renderOperator() {
    if (!this.operator) return;
    const c = this.cabinet;
    this.operator.innerHTML = `<div class="op-card">
      <div class="op-title">OPERATOR</div>
      <button data-act="gate" class="${c.gate ? 'on' : ''}">COIN GATE: ${c.gate ? 'ON' : 'OFF (free play)'}</button>
      <label>Coins go to<input name="cause" value="${escapeHtml(c.cause)}" maxlength="60"></label>
      <button data-act="credit">+1 CREDIT (test coin)</button>
      <div class="op-stat">credits ${c.credits} · coins counted ${c.coins}</div>
      <button data-act="close" class="primary">DONE</button>
    </div>`;
  }

  hideScreen() {
    // (It's still on screen until the wipe covers it: a second tap in that moment mustn't start another shift.)
    this.screenReadyAt = performance.now() + WIPE_MS;
    this.wipe(() => (this.screen.hidden = true));
  }

  /**
   * A checkered flag whenever the screen changes hands: it comes across and covers everything, the
   * change happens behind it, and it carries on off the other side to show what's new.
   */
  private wipe(change: () => void) {
    const w = el('div', 'wipe', this.screen.parentElement ?? document.body);
    window.setTimeout(change, WIPE_MS * 0.5);
    window.setTimeout(() => w.remove(), WIPE_MS + 50);
  }

  handle(ev: KitchenEvent, now: number) {
    // A shift starts: which one, and Matt's number.
    if (ev.type === 'shiftStart') {
      document.querySelector('.level-banner')?.remove();
      const banner = el('div', 'level-banner', this.screen.parentElement ?? document.body);
      banner.innerHTML = `<i>SHIFT ${ev.shift}</i><b>MATT NEEDS $${ev.target}</b>`;
      window.setTimeout(() => banner.remove(), 3200);
    }
    // A write-up: the slip, and Matt.
    if (ev.type === 'strike') {
      const w = WRITE_UPS[ev.reason] ?? { slip: 'WRITTEN UP', matt: 'That’s a write-up.' };
      stamp(`WRITE-UP ${ev.strikes} OF ${SHIFT.strikesOut}`, w.slip, 'red');
      this.heckle(w.matt, now);
      sfx.reject();
      haptic(40);
    }
    if (ev.type === 'shiftEnd') this.summary(ev);
    // The lights.
    if (ev.type === 'levelUp' && ev.level > 0) {
      // A stamp, not the toast: the toast is about to be taken by the box that just went out.
      // (And not a stamp either: those are gone in half a second. This one stays up long enough to read.)
      document.querySelector('.level-banner')?.remove();
      const banner = el('div', 'level-banner', this.screen.parentElement ?? document.body);
      banner.innerHTML = `<i>NEW ON THE MENU</i><b>${ev.name}</b>`;
      window.setTimeout(() => banner.remove(), 3200);
      sfx.perfect();
      this.lights('green', 3);
      this.heckle(LEVEL_LINES[ev.level % LEVEL_LINES.length] ?? '', now);
    }
    if (ev.type === 'trayed') {
      this.flash(ev.juicy ? `JUICY · ${ev.temp}°` : `SAFE, A BIT DRY · ${ev.temp}°`, ev.juicy ? 'good' : '', now);
      this.lights('gold', ev.juicy ? 1.2 : 0.5);
    }
    if (ev.type === 'served') this.lights('gold', ev.quality === 'perfect' ? 1.6 : 0.7);
    if (ev.type === 'bigCombo') this.lights('gold', 2.2);
    if (ev.type === 'viral') ev.on ? this.lights('red', 0) : this.lights('gold', 1.2);
    if (ev.type === 'gameOver') this.bulbs.className = 'bulbs';
    switch (ev.type) {
      case 'dead':
        if (now - this.lastDropLine > MATT_DROP_COOLDOWN) {
          this.lastDropLine = now;
          this.say('dropped', now);
        }
        break;
      case 'waste':
        // Every lost rav is Matt's money, and he's keeping count.
        // A run of losses is one alert that keeps adding up, punching in again each time.
        if (now < this.wasteUntil) {
          this.wasteRun += ev.cents;
          this.wasteHits++;
        } else {
          this.wasteRun = ev.cents;
          this.wasteHits = 1;
        }
        this.wasteUntil = now + HINT.showSeconds;
        this.flash(`${dollars(-this.wasteRun)} of Matt's money`, 'bad', now);
        if (this.wasteHits > 1) {
          this.toast.classList.remove('punch');
          void this.toast.offsetWidth;
          this.toast.style.setProperty('--rot', `${((this.wasteHits * 37) % 13) - 6}deg`);
          this.toast.style.setProperty('--grow', String(Math.min(1.6, 1 + this.wasteHits * 0.08)));
          this.toast.classList.add('punch');
        }
        if (ev.cents >= 500 && now - this.lastDropLine > MATT_DROP_COOLDOWN) {
          this.lastDropLine = now;
          this.say('money', now);
        }
        break;
      case 'silly':
        this.noNameAt = now;
        stampFrom(STAMPS.silly, { name: (ev.name || 'THE GUEST').toUpperCase() }, 'gold');
        break;
      case 'noName':
        this.noNameAt = now;
        stampFrom(STAMPS.noName, { name: (ev.name || 'THE GUEST').toUpperCase(), other: (ev.other || 'SOMEBODY').toUpperCase() }, 'red');
        sfx.reject();
        break;
      case 'mixed':
        this.flash('MIXED FLAVORS', 'bad', now);
        this.say('mixed', now);
        break;
      case 'served': {
        const label = ev.strays
          ? `${ev.strays} STRAY`
          : ev.quality === 'perfect' && ev.style >= 6
            ? 'PLATED'
            : ev.quality === 'perfect'
              ? 'PERFECT'
              : ev.uneven
                ? 'GREASY/UNEVEN'
                : 'OK';
        if (ev.coldSauce) this.flash('COLD MARINARA', 'bad', now);
        if (ev.missingSauce) {
          // He names the sauce that's actually missing.
          const what = ev.wantedSauce === 'mascarpone' ? 'mascarpone' : (ev.wantedSauce ?? 'sauce');
          const lines = [`Where is the ${what}, bud?`, `No ${what}. They are going to call about that.`, `A box with no ${what}. Bold.`];
          this.heckle(lines[Math.floor(Math.random() * lines.length)] ?? '', now);
        }
        else if (ev.salty) this.say('salty', now);
        else if (ev.generous && Math.random() < 0.5) this.say('generous', now);
        const tip = (ev.orderDone && ev.tip ? ` + ${dollars(ev.tip)} tip` : '') + (ev.generous ? ' · +1 on the house' : '');
        this.flash(`${ev.pts ? `${label} +${money(ev.pts)}` : `COMPED · ${label}`}${ev.mult > 1 && ev.pts ? ` ×${ev.mult}` : ''}${ev.generous ? ' · +1 on the house' : ''}`, ev.quality === 'perfect' ? 'good' : '', now);
        void tip;
        if (ev.strays) this.say('mixed', now);
        // The table's big moments: a perfectly dressed box, and clean tickets in a row.
        // The guest by name: the person this was for.
        // A box that just went to the wrong guest doesn't also get a pat on the back.
        if (now - this.noNameAt < 0.3) break;
        // No pat on the back for a box with the sauce missing or wrong.
        if (ev.missingSauce || ev.wrongSauce) break;
        if (ev.bigTip && ev.name) {
          sfx.perfect();
          stampFrom(STAMPS.bigTip, { name: ev.name.toUpperCase(), tip: dollars(ev.tip) });
        } else if (ev.orderDone && ev.combo >= 3) stampFrom(STAMPS.streak, { n: ev.combo }, 'green');
        else if (ev.quality === 'perfect' && ev.style >= 6) stampFrom(STAMPS.plated, {});
        break;
      }
      case 'sauced':
        if (ev.perfect) {
          sfx.perfect();
          stampFrom(STAMPS.sauced, {}, 'green');
        } else this.flash(ev.fill < 0.82 ? 'A LITTLE LIGHT' : 'A LITTLE FULL', '', now);
        break;
      case 'spill':
        this.flash('SAUCE ON THE TABLE', 'bad', now);
        break;
      case 'outOfSauce':
        this.flash(`OUT OF ${ev.sauce.toUpperCase()} · LADLE MORE`, 'bad', now);
        break;
      case 'pulled':
        if (ev.perfect || ev.onTime) sfx.perfect();
        if (ev.perfect && ev.onTime) stamp('GOLDEN!', 'AND ON THE BEEP.', 'green');
        else if (ev.perfect) stampFrom(STAMPS.perfectPull, {});
        else if (ev.onTime) stampFrom(STAMPS.onTheBeep, {}, 'green');
        break;
      case 'batched':
        sfx.perfect();
        stampFrom(STAMPS.batched, { n: ev.orders });
        break;
      case 'rejected':
        this.flash(
          ev.reason === 'short' ? `SHORT ${ev.missing}` : ev.reason === 'wrongorder' ? 'WRONG ORDER' : ev.reason === 'cold' ? 'COLD' : ev.reason === 'burst' ? 'BURST' : ev.reason === 'raw' ? 'HEALTH CODE VIOLATION' : 'BURNT',
          'bad',
          now,
        );
        this.say(ev.reason, now);
        if (ev.name) {
          const why = { cold: 'IT WAS COLD', burnt: 'IT WAS BURNT', burst: 'THEY BURST', short: `SHORT ${ev.missing}`, wrongorder: 'WRONG ORDER', raw: 'RAW CHICKEN' }[ev.reason];
          stampFrom(STAMPS.hatesYou, { name: ev.name.toUpperCase(), why }, 'red');
        }
        break;
      case 'greasy':
        this.flash('GREASY: DRAIN IT FIRST', 'bad', now);
        break;
      case 'forgot':
        this.flash(`${ev.count} BASKET${ev.count > 1 ? 'S' : ''} LEFT IN THE FREEZER`, 'bad', now);
        this.say('forgot', now);
        break;
      case 'bigCombo':
        this.say('bigCombo', now);
        break;
      case 'ticketExpired':
        this.expiredIds.add(ev.ticket.id);
        this.flash('TICKET EXPIRED', 'bad', now);
        break;
      case 'timerDone':
        this.flash(`TIMER ${ev.channel + 1}!`, 'good', now);
        break;
      case 'hint':
        this.flash(ev.text, '', now);
        break;
      case 'viral':
        if (ev.on) {
          stamp('GOING VIRAL!', 'SOMEBODY POSTED IT. HERE THEY COME.', 'green');
          sfx.perfect();
          haptic(30);
        } else stamp('IT BLEW OVER', 'THE PLACE IS BUSIER NOW.', 'gold');
        break;
      case 'gameOver':
        this.screenReadyAt = performance.now() + 900 + WIPE_MS * 0.5;
        this.wipe(() => {
          this.results(ev);
          this.screen.hidden = false;
          this.coinPanel();
          this.screen.appendChild(this.operatorSpot());
        });
        break;
      default:
        break;
    }
  }

  /** Between shifts: what you brought in against Matt's number, a grade, any write-up, and what's new next shift. */
  private summary(ev: Extract<KitchenEvent, { type: 'shiftEnd' }>) {
    const ratio = ev.earned / Math.max(1, ev.target);
    const grade = ratio >= 2 ? 'S' : ratio >= 1.5 ? 'A' : ratio >= 1.2 ? 'B' : ratio >= 1 ? 'C' : 'F';
    // Stars: one for making Matt's number, two for a good margin over it, three for crushing it.
    const stars = ratio >= SHIFT.stars[2] ? 3 : ratio >= SHIFT.stars[1] ? 2 : ratio >= SHIFT.stars[0] ? 1 : 0;
    const nextTarget = this.k.target; // (asked before the shift number moves on: recomputed below)
    void nextTarget;
    const math = MATT_MATH[ev.shift % MATT_MATH.length] ?? '';
    // A drum roll, then the grade lands.
    drumRoll(1.5);
    this.wipe(() => {
      this.screen.classList.add('between');
      this.screen.innerHTML = `
        <div class="title small">SHIFT ${ev.shift} DONE</div>
        <div class="grade g-${grade}">${grade}</div>
        <div class="stars" aria-label="${stars} of 3 stars">${[0, 1, 2].map((i) => `<i class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</i>`).join('')}</div>
        <div class="final-stats shift-stats">
          <span><b>${money(ev.earned * 1000)}</b>brought in</span>
          <span><b>$${ev.target}</b>Matt needed</span>
          <span><b>${ev.served}</b>orders out${ev.online ? ` · ${ev.online} online` : ''}</span>
          <span><b>${ev.strikes} / ${SHIFT.strikesOut}</b>write-ups</span>
          <span class="wide"><b>${money(this.k.points)}</b>this run so far</span>
        </div>
        ${ev.made ? '' : `<div class="slip">WRITE-UP<small>${WRITE_UPS.target?.slip ?? ''}</small></div>`}
        ${ev.next ? `<div class="recipe"><i>NEW NEXT SHIFT</i><b>${ev.next}</b></div>` : '<div class="recipe"><i>NEXT SHIFT</i><b>SAME MENU. MORE OF THEM.</b></div>'}
        <div class="matt-math">${mattFace(ev.made ? 3 : 1)}<span>“${math.replace('{n}', String(nextShiftTarget(ev.shift + 1)))}”</span></div>
        <button class="next-shift">NEXT SHIFT</button>`;
      this.screen.hidden = false;
    });
  }

  /** The end of a shift: what happened, your initials if you made the board, and the board. */
  private results(ev: Extract<KitchenEvent, { type: 'gameOver' }>) {
    this.screen.classList.remove('between');
    const pts = money(ev.points);
    const head = ev.prep ? 'Prep’s done.' : ev.fired ? 'YOU’RE FIRED.' : 'Clocked out.';
    const sub = ev.prep ? '' : ev.fired ? `Three write-ups. You made it to shift ${this.k.shift}.` : 'Matt will allow it.';
    const onBoard = !ev.prep && makesBoard(ev.points);
    const stats = `
      <div class="final-stats">
        <span><b>${dollars(ev.score)}</b>in the register</span>
        <span><b>${ev.served}</b>boxes out</span>
        <span><b>${ev.bestCombo}</b>best streak</span>
        <span><b>${dollars(ev.wasted)}</b>on the floor</span>
      </div>`;
    const buttons = `
      <div class="start-row">
        <button class="start-shift">CLOCK IN<small>another shift</small></button>
        <button class="start-prep">PREP<small>no clock</small></button>
      </div>`;
    const render = (placed: number) => {
      this.screen.classList.remove('entering');
      this.screen.innerHTML = `
        <div class="title small ${ev.fired ? 'fired' : ''}">${head}</div>
        <div class="title-sub">${sub}</div>
        <div class="final">${pts}</div>
        ${stats}
        ${boardHtml(placed)}
        ${buttons}`;
      this.screenReadyAt = performance.now() + 700;
      this.coinPanel();
      this.screen.appendChild(this.operatorSpot());
    };
    if (!onBoard) return render(-1);
    // Three letters, arcade style: tap a letter's arrows, then OK.
    this.screen.classList.add('entering');
    const letters = [0, 0, 0];
    const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    this.screen.innerHTML = `
      <div class="title small ${ev.fired ? 'fired' : ''}">${head}</div>
      <div class="final">${pts}</div>
      <div class="title-sub">That’s on the board. Initials?</div>
      <div class="initials">${[0, 1, 2].map((i) => `<div class="initial" data-i="${i}"><button data-d="1">▲</button><b>A</b><button data-d="-1">▼</button></div>`).join('')}</div>
      <button class="initials-ok">OK</button>`;
    this.screen.querySelectorAll<HTMLElement>('.initial button').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const i = Number(btn.parentElement?.dataset.i ?? 0);
        letters[i] = ((letters[i] ?? 0) + Number(btn.dataset.d) + 26) % 26;
        const b = btn.parentElement?.querySelector('b');
        if (b) b.textContent = A[letters[i] ?? 0] ?? 'A';
        sfx.rim();
        haptic(4);
      });
    });
    this.screen.querySelector('.initials-ok')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      sfx.perfect();
      render(addToBoard(letters.map((n) => A[n]).join(''), ev.points));
    });
  }

  /**
   * Nobody's playing: the title screen takes turns with the high scores and a few cards, the way
   * a cabinet does when it's left alone.
   */
  private attract() {
    window.clearInterval(this.attractTimer);
    let i = 0;
    const card = el('div', 'attract', this.screen);
    const cards = () => [
      '',
      boardHtml(-1),
      '<div class="attract-card red"><b>LOVE THE GAME?</b><span>Try it in real life.</span><i>STL Toasted is hiring.</i></div>',
      '<div class="attract-card"><b>WINNERS DON’T OVERCOOK RAVS</b><i>a message from Matt</i></div>',
      `<div class="attract-card green"><b>THIS FRYER HAS GONE</b><em>0</em><b>DAYS WITHOUT AN INCIDENT</b></div>`,
      `<div class="attract-card matt">${mattFace(1)}<b>MATT IS WATCHING</b></div>`,
    ];
    this.attractTimer = window.setInterval(() => {
      if (this.screen.hidden || !card.isConnected || this.screen.classList.contains('entering') || this.screen.classList.contains('demo')) return;
      i = (i + 1) % cards().length;
      const html = cards()[i] ?? '';
      // An empty board isn't worth a turn.
      card.innerHTML = html.includes('board-empty') ? '' : html;
      this.screen.classList.toggle('attracting', card.innerHTML !== '');
    }, 5200);
  }

  /** Is the title up with nothing on top of it (no operator panel, no results)? */
  titleIdle() {
    return !this.screen.hidden && !!this.screen.querySelector('.title-card') && this.operator.hidden;
  }

  /** The demo: the title steps back to a banner and the kitchen plays behind it. */
  demo(on: boolean) {
    this.wipe(() => {
      this.screen.classList.toggle('demo', on);
      this.screen.classList.remove('attracting');
      this.screen.querySelector('.demo-banner')?.remove();
      if (on) el('div', 'demo-banner', this.screen).innerHTML = '<b>GET TOASTED</b><i>TAP TO PLAY</i>';
    });
  }

  /** The beat: the next lamp lights, Matt nods along. */
  pulse(beat = 0, groove = 0) {
    const lamps = this.lamps.querySelectorAll('i');
    lamps.forEach((l, i) => l.classList.toggle('on', i === beat % 4));
    const tag = this.lamps.querySelector('b');
    if (tag) tag.textContent = groove ? `GROOVE +${groove}` : '';
    this.lamps.classList.toggle('grooving', groove > 0);
    this.face.classList.remove('nod');
    void this.face.offsetWidth;
    this.face.classList.add('nod');
  }

  /** You did that on the beat: a little note pops off the score, with the run you're on. */
  beatPop(points: number, streak: number) {
    const pop = el('div', 'beat-pop', this.score);
    pop.textContent = streak > 1 ? `♪ +${money(points)} ×${streak}` : `♪ +${money(points)}`;
    window.setTimeout(() => pop.remove(), 700);
  }

  private lamps!: HTMLElement;
  private grooveLevel = 0;
  private grooveSilent = false;

  /** The groove meter, for the bar. */
  groove(level: number, silent: boolean) {
    this.grooveLevel = level;
    this.grooveSilent = silent;
  }
  private shownPoints = -1;
  private rollTo = 0;
  private hiScore = 0;
  private bulbs!: HTMLElement;
  private bulbsUntil = 0;

  /** The lights: a frame of bulbs round the screen chases for a moment (gold: a box out; green: the groove; red: viral, which stays on). */
  lights(kind: 'gold' | 'green' | 'red', seconds: number) {
    this.bulbs.className = `bulbs on ${kind}`;
    this.bulbsUntil = seconds > 0 ? performance.now() + seconds * 1000 : Infinity;
  }

  /** A new run: the counter starts over and the number to beat is read off the board. */
  newRun() {
    this.shownPoints = -1;
    this.hiScore = loadBoard()[0]?.points ?? 0;
    this.bulbs.className = 'bulbs';
    this.bulbsUntil = 0;
  }

  /** A good-news line on the toast. */
  note(text: string, now: number) {
    this.flash(text, 'good', now);
  }

  /** Matt, with something to say that isn't one of his stock moods (a nudge). */
  heckle(line: string, now: number) {
    this.mattLine.textContent = `“${line}”`;
    this.matt.classList.remove('on');
    void this.matt.offsetWidth;
    this.matt.classList.add('on');
    this.mattUntil = now + MATT.showSeconds;
  }

  private say(mood: MattMood, now: number) {
    const lines = MATT_LINES[mood];
    let line = lines[Math.floor(Math.random() * lines.length)] ?? '';
    if (lines.length > 1 && line === this.lastLine.get(mood)) line = lines[(lines.indexOf(line) + 1) % lines.length] ?? line;
    this.lastLine.set(mood, line);
    this.mattLine.textContent = `“${line}”`;
    this.matt.classList.remove('on');
    void this.matt.offsetWidth;
    this.matt.classList.add('on');
    this.mattUntil = now + MATT.showSeconds;
  }

  private noNameAt = -9;
  private moodShown = -1;
  private wasteRun = 0;
  private wasteHits = 0;
  private wasteUntil = 0;

  private flash(text: string, kind: string, now: number) {
    this.toast.textContent = text;
    this.toast.className = `toast on ${kind}`;
    this.toastUntil = now + HINT.showSeconds;
  }

  update(now: number) {
    const k = this.k;
    if (this.bulbsUntil && performance.now() > this.bulbsUntil) {
      this.bulbs.className = 'bulbs';
      this.bulbsUntil = 0;
    }
    // Money on the left, the restaurant's stars in the middle, Matt's face reads the stars.
    // Points on the left with the multiplier, Matt and his patience in the middle, what you've made him on the right.
    // The score is money and it rolls up like a pinball counter: it never jumps, it spins there.
    // (During a shift the big number is the shift's take: that's what is measured against Matt's number. The run's total is on the summary.)
    const showing = k.prep ? k.points : Math.round(k.shiftEarned * 1000);
    if (this.shownPoints !== showing) {
      const gap = showing - this.shownPoints;
      const jumped = this.rollTo !== showing && gap > 0;
      this.rollTo = showing;
      this.shownPoints = Math.abs(gap) < 10 || gap < 0 ? showing : this.shownPoints + Math.sign(gap) * Math.max(10, Math.ceil(Math.abs(gap) * 0.18 / 10) * 10);
      this.score.firstChild && this.score.firstChild.nodeType === 3 ? (this.score.firstChild.textContent = money(this.shownPoints)) : this.score.prepend(document.createTextNode(money(this.shownPoints)));
      if (jumped) {
        this.score.classList.remove('bump');
        void this.score.offsetWidth;
        this.score.classList.add('bump');
      }
    }
    // The number to beat: the top of the board, until you pass it.
    const hi = Math.max(this.hiScore, k.points);
    void hi;
    // The shift's clock, and which shift it is. (It goes red for last call.)
    const left = Math.ceil(k.shiftLeft);
    // The clock runs down to close: the moment the last order can come in. After that it's last call, and the shift is over when the rail's clear.
    const toClose = Math.max(0, left - SHIFT.lastCall);
    const last = !k.prep && left <= SHIFT.lastCall && k.phase === 'playing';
    const clockText = k.prep ? '' : last ? `SHIFT ${k.shift} · LAST CALL` : `SHIFT ${k.shift} · ${Math.floor(toClose / 60)}:${String(toClose % 60).padStart(2, '0')}`;
    if (this.best.textContent !== clockText) this.best.textContent = clockText;
    if (last && this.lastCallFor !== k.shift) {
      this.lastCallFor = k.shift;
      document.querySelector('.level-banner')?.remove();
      const banner = el('div', 'level-banner last', this.screen.parentElement ?? document.body);
      // (Just the two words: Dan, 2026-12-02, "less text is better especially mid shift".)
      banner.innerHTML = '<b>LAST CALL</b>';
      window.setTimeout(() => banner.remove(), 3200);
      sfx.golden();
      haptic(30);
    }
    if (!last && k.time < 5) this.lastCallFor = -1;
    this.best.classList.toggle('beat', !k.prep && left <= SHIFT.lastCall && k.phase === 'playing');
    const mult = k.multiplier;
    // (The chip is for a streak or a groove: the shift's own pay rate is always on, and isn't news.)
    this.combo.textContent = mult > k.shiftPay + 0.05 ? `×${mult}` : '';
    // What the shift has brought in against what Matt needs.
    const need = k.prep ? 'PREP' : `of $${k.target}`;
    if (this.pips.textContent !== need) this.pips.textContent = need;
    this.pips.classList.toggle('made', !k.prep && k.shiftEarned >= k.target);
    // The write-ups, pinned up where you can see them.
    const slips = k.prep ? '' : Array.from({ length: SHIFT.strikesOut }, (_, i) => `<i class="${i < k.strikes ? 'on' : ''}"></i>`).join('');
    if (this.writeups.dataset.n !== slips) {
      this.writeups.dataset.n = slips;
      this.writeups.innerHTML = slips;
    }
    // The bar is your groove. Matt's patience is his face (and when it's nearly gone, his face shakes).
    const pat = k.prep ? 1 : k.patience;
    this.patienceFill.style.transform = `scaleX(${this.grooveLevel.toFixed(3)})`;
    this.patienceFill.className = this.grooveSilent ? 'quiet' : this.grooveLevel >= 0.68 ? 'hot' : this.grooveLevel >= 0.42 ? 'warm' : '';
    this.face.classList.toggle('shake', pat < 0.25 && !k.prep && k.phase === 'playing');
    // Viral: the banner counts it down.
    const viral = k.viral && k.phase === 'playing';
    document.body.classList.toggle('viral', viral);
    if (viral) {
      const left = Math.max(0, Math.ceil(k.viralUntil - k.time));
      const span = this.viralBanner.querySelector('span');
      if (span) span.textContent = `×${VIRAL.points} · ${left}s`;
    }
    this.clockOutBtn.hidden = !(k.prep && k.phase === 'playing' && k.scene === 'station');
    const mood = Math.max(0, Math.min(MATT_MOODS - 1, Math.round(((k.rep - REPUTATION.fireAt) / (REPUTATION.max - REPUTATION.fireAt)) * (MATT_MOODS - 1))));
    if (mood !== this.moodShown) {
      this.moodShown = mood;
      this.face.innerHTML = mattFace(mood);
    }
    if (now > this.mattUntil) this.matt.classList.remove('on');
    if (now > this.toastUntil) this.toast.classList.remove('on');
    const live = new Set(k.tickets.map((t) => t.id));
    let gone = 0;
    for (const [id, v] of this.tickets) {
      if (live.has(id)) continue;
      this.tickets.delete(id);
      v.marble.remove();
      gone++;
      if (this.expiredIds.delete(id)) {
        // Walked out: the ticket comes down off the rail.
        v.card.classList.add('dropped');
        sfx.railSlide(2);
      } else {
        // Sold: onto the spike.
        this.spikeTicket(v.card, v.x);
      }
      window.setTimeout(() => v.card.remove(), 650);
    }
    if (k.tickets.length === 0 && k.phase !== 'playing' && this.spiked) this.resetSpike();
    // Receipts: everything on the ticket readable at once. Patience runs along the top, by the rail;
    // a Sharpie dot marks a line once its ravs are in the oil; a line that has gone out is struck.
    const stages = k.itemStages();
    for (const t of k.tickets) {
      let v = this.tickets.get(t.id);
      if (!v) {
        const card = el('div', 'receipt', this.track);
        const bar = el('div', 'timer', card);
        el('div', 'receipt-no', card).textContent = (t.name ?? '').toUpperCase();
        if (t.remake) el('div', 'receipt-flag', card).textContent = 'REMAKE · RUSH';
        const body = el('div', 'receipt-body', card);
        const lines: (TicketLine & { item: number })[] = [];
        for (const it of t.items) {
          const line = el('div', 'receipt-line', body);
          line.dataset.item = String(it.id);
          const tints = it.lines.map((l) => FLAVORS[l.flavor].tint);
          const split = it.lines.length > 1;
          const what = it.lines.map((l) => (split ? SPLIT_SHORT[l.flavor] : TICKET_NAME[l.flavor]) ?? FLAVORS[l.flavor].short).join('/');
          line.innerHTML = `<i style="background:linear-gradient(${tints[0]} 50%, ${tints[tints.length - 1]} 50%)"></i><b>${it.size}</b><span>${what}</span><u></u>`;
          const mod = it.sub ? `SUB ${it.sub.toUpperCase()}` : undefined;
          if (mod) el('div', 'receipt-mod', body).textContent = mod;
          lines.push({ item: it.id, size: it.size, what, tints, mod, dotted: false, done: false });
        }
        // It comes in at the far end and slides down the rail into place; the marble clacks.
        const marble = el('i', 'marble', this.track);
        card.style.transform = marble.style.transform = 'translateX(-130px)';
        v = { card, bar, marble, x: -130, born: t.remake ? -1e6 + t.id : t.bornAt, name: (t.name ?? '').toUpperCase(), lines, left: 1, flag: t.remake ? 'REMAKE · RUSH' : t.online ? 'ONLINE · BONUS' : undefined };
        this.tickets.set(t.id, v);
        // The printer chatters, then the ticket's shoved onto the rail.
        sfx.printer();
        window.setTimeout(() => sfx.marble(), 360);
      }
      for (const line of v.card.querySelectorAll<HTMLElement>('.receipt-line')) {
        const it = t.items.find((x) => String(x.id) === line.dataset.item);
        line.classList.toggle('done', !!it?.done);
        // Dotted once it's dropped: frying or anything past it.
        line.classList.toggle('dotted', !!it && (it.done || (stages.get(it.id) ?? 0) >= 2));
      }
      for (const l of v.lines) {
        const it = t.items.find((x) => x.id === l.item);
        l.done = !!it?.done;
        l.dotted = !!it && (it.done || (stages.get(it.id) ?? 0) >= 2);
      }
      const left = Math.max(0, 1 - (k.time - t.bornAt) / t.life);
      v.left = left;
      v.bar.style.transform = `scaleX(${left})`;
      v.card.classList.toggle('warm', left < 0.55 && left >= 0.3);
      v.card.classList.toggle('urgent', left < 0.3);
    }
    // The pile: tickets the rail has no room for yet, face-down at its left end.
    const piled = k.pile.length;
    if (piled !== this.piled) {
      if (piled > this.piled) sfx.printer();
      this.piled = piled;
      this.pileEl.classList.toggle('on', piled > 0);
      this.pileEl.innerHTML = `${'<i></i>'.repeat(Math.min(3, piled))}<b>+${piled}</b>`;
    }
    this.layoutRail(gone > 0);
  }

  /** The spike, read back: every box that went out (or didn't) and why the guest felt how they felt. */
  private showLog(root: HTMLElement) {
    if (root.querySelector('.order-log') || !this.k.log.length) return;
    const was = this.k.phase;
    if (was === 'playing') this.k.pause();
    const veil = el('div', 'order-log', root);
    const sheet = el('div', 'order-log-sheet', veil);
    el('div', 'order-log-title', sheet).textContent = 'ON THE SPIKE';
    for (const entry of [...this.k.log].reverse()) {
      const row = el('div', `order-log-row ${entry.result === 'served' ? (entry.issues.length ? 'meh' : 'clean') : 'bad'}`, sheet);
      const head = el('div', 'order-log-head', row);
      el('b', '', head).textContent = entry.name.toUpperCase();
      el('span', '', head).textContent = entry.what;
      el('i', '', head).textContent = entry.result === 'served' ? dollars(entry.cents) : entry.result.toUpperCase();
      if (entry.issues.length) for (const issue of entry.issues) el('div', 'order-log-issue', row).textContent = issue;
      else el('div', 'order-log-issue ok', row).textContent = 'Nothing to complain about.';
    }
    el('div', 'order-log-foot', sheet).textContent = 'tap anywhere to get back to it';
    veil.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      veil.remove();
      if (was === 'playing') this.k.resume();
    });
  }

  /**
   * Paint the tickets in the scene (so ravs fly in front of them) instead of as DOM over it. The
   * hidden DOM cards still do the layout and the sliding; this reports where each one is.
   */
  paintInScene(on: boolean) {
    this.rail.classList.toggle('gl', on);
  }

  /** Where the build card goes: on the wall just under the rail, at its left end. */
  cardSpot() {
    const r = this.rail.getBoundingClientRect();
    const u = this.railU || 1;
    return { x: r.left + 6, y: r.top + 19 * u, w: Math.round(84 * u), u, menu: this.k.flavorsNow() };
  }

  ticketPaints(): TicketPaint[] {
    const out: TicketPaint[] = [];
    for (const [id, v] of this.tickets) {
      const r = v.card.getBoundingClientRect();
      out.push({ id, x: r.left, y: r.top, w: v.w ?? Math.round(r.width), u: this.railU || 1, name: v.name, lines: v.lines, left: v.left, flag: v.flag });
    }
    return out;
  }

  /**
   * Hang the tickets on the rail: oldest at the spike end, each newer one behind it. Every receipt is
   * the same width; a long order hangs longer. Anything that moves, slides (and rattles).
   */
  private layoutRail(closedGap: boolean) {
    const w = this.track.clientWidth;
    const colW = (w - RAIL_PILE_W) / SHIFT_TICKETS.railMax;
    // Type grows with the rail: a receipt is about 80 px wide on a phone.
    const u = Math.max(1, Math.min(1.6, colW / 80));
    if (Math.abs(u - this.railU) > 0.01 || w !== this.railW) {
      this.railU = u;
      this.railW = w;
      this.rail.style.setProperty('--u', u.toFixed(2));
      // The rail hangs off the bottom edge of the timers, wherever that lands on this screen.
      const bank = this.rail.parentElement?.querySelector<HTMLElement>('.timer-bank');
      if (bank?.offsetHeight) this.rail.style.top = `${bank.offsetTop + bank.offsetHeight - 6}px`;
    }
    const list = [...this.tickets.values()].sort((a, b) => a.born - b.born);
    const n = list.length;
    let moved = false;
    let right = w;
    list.forEach((v, i) => {
      const cw = Math.round(colW - 4);
      const x = Math.round(right - cw - 2);
      right -= colW;
      if (v.w !== cw) {
        v.w = cw;
        v.card.style.width = `${cw}px`;
      }
      if (Math.abs(x - v.x) < 1) return;
      if (v.x > -100) moved = true;
      v.x = x;
      v.card.style.transform = `translateX(${x}px)`;
      v.marble.style.transform = `translateX(${x + cw / 2 - 5}px)`;
      v.card.style.zIndex = String(n - i);
    });
    if (closedGap && moved) window.setTimeout(() => sfx.railSlide(), 120);
  }

  /** A sold ticket flies down the rail onto the spike, and the stack on the spike grows. */
  private spikeTicket(card: HTMLElement, x: number) {
    const sx = this.spike.offsetLeft + this.spike.clientWidth / 2 - card.clientWidth / 2;
    card.classList.add('to-spike');
    card.style.transform = `translateX(${x}px)`;
    requestAnimationFrame(() => {
      card.style.transform = `translate(${sx}px, 6px) rotate(${(Math.random() * 16 - 8).toFixed(1)}deg) scale(0.42)`;
    });
    window.setTimeout(() => {
      sfx.spike();
      this.spiked++;
      this.spikeCount.textContent = String(this.spiked);
      const slip = el('i', 'slip', this.spike);
      slip.style.transform = `rotate(${(Math.random() * 30 - 15).toFixed(0)}deg)`;
      slip.style.bottom = `${Math.min(10, this.spiked) * 3 + 6}px`;
      const slips = this.spike.querySelectorAll('.slip');
      if (slips.length > 10) slips[0]?.remove();
      this.spike.classList.remove('hit');
      void this.spike.offsetWidth;
      this.spike.classList.add('hit');
    }, 380);
  }

  private resetSpike() {
    this.spiked = 0;
    this.spikeCount.textContent = '';
    for (const s of this.spike.querySelectorAll('.slip')) s.remove();
  }
}

/** The high-score board, with one row marked if it's the score just made. */
function boardHtml(placed: number) {
  const rows = loadBoard();
  if (!rows.length) return '<div class="board board-empty"></div>';
  return `<div class="board"><div class="board-title">TOP FRY COOKS</div>${rows
    .map((r, i) => `<div class="board-row${i === placed ? ' you' : ''}"><i>${i + 1}</i><b>${escapeHtml(r.name)}</b><span>${money(r.points)}</span></div>`)
    .join('')}</div>`;
}
