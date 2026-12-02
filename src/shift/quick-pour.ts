import { SAUCE } from '../config/shift';
import { haptic, sfx } from '../ui/feel';
import type { Kitchen } from './kitchen';

type Sauce = 'marinara' | 'ranch' | 'mascarpone';
type Box = NonNullable<ReturnType<Kitchen['cupBox']>>;

const COLOR: Record<Sauce, string> = { marinara: '#e23b2e', ranch: '#f3f0df', mascarpone: '#c98bd6' };

/**
 * The sauce cup, as one beat of play: touch the pan and a ring starts filling right there over
 * it; touch again to stop. Stop in the gold and it's a perfect cup. The same language as the
 * fryer's ring, and you never leave the fryers. (The full sauce tables are still in the game,
 * behind SAUCE.quick.)
 */
export class QuickPour {
  private el: HTMLElement | null = null;
  private p = 0;
  private sauce: Sauce = 'marinara';
  private box: Box | null = null;
  private since = 0;
  private done = false;
  private step = 0;
  /** Told how it went (for the pop of feedback at the pan). */
  onResult: ((word: string, good: boolean, x: number, y: number) => void) | null = null;

  constructor(
    private parent: HTMLElement,
    private k: Kitchen,
  ) {
    // The second touch, anywhere, stops the pour.
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (!this.el || this.done || performance.now() - this.since < 140) return;
        e.preventDefault();
        e.stopPropagation();
        this.stop();
      },
      true,
    );
  }

  get active() {
    return !!this.el;
  }

  start(sauce: Sauce, box: Box | null, over: DOMRect) {
    if (this.el) return;
    this.sauce = sauce;
    this.box = box;
    this.p = 0;
    this.step = 0;
    this.done = false;
    this.since = performance.now();
    const max = SAUCE.quickMax;
    const el = document.createElement('div');
    el.className = 'pour-ring';
    el.style.setProperty('--sauce', COLOR[sauce]);
    el.style.setProperty('--g0', `${(SAUCE.perfect[0] / max) * 360}deg`);
    el.style.setProperty('--g1', `${(SAUCE.perfect[1] / max) * 360}deg`);
    el.style.left = `${Math.max(64, Math.min(window.innerWidth - 64, over.left + over.width / 2))}px`;
    el.style.top = `${over.top - 66}px`;
    el.innerHTML = '<i></i><u><s></s></u><b>TAP!</b>';
    this.parent.appendChild(el);
    this.el = el;
    haptic(8);
  }

  update(dt: number) {
    const el = this.el;
    if (!el || this.done) return;
    this.p = Math.min(SAUCE.quickMax, this.p + (dt / SAUCE.quickSeconds) * SAUCE.quickMax);
    el.style.setProperty('--p', `${(this.p / SAUCE.quickMax) * 360}deg`);
    el.style.setProperty('--lvl', `${Math.min(100, (this.p / SAUCE.quickMax) * 100)}%`);
    const inGold = this.p >= SAUCE.perfect[0] && this.p <= SAUCE.perfect[1];
    el.classList.toggle('gold', inGold);
    // It climbs by ear too.
    const st = Math.floor((this.p / SAUCE.quickMax) * 8);
    if (st > this.step) {
      this.step = st;
      sfx.catch(st);
    }
    if (this.p >= SAUCE.quickMax) this.stop();
  }

  private stop() {
    const el = this.el;
    if (!el || this.done) return;
    this.done = true;
    const fill = this.p;
    const perfect = fill >= SAUCE.perfect[0] && fill <= SAUCE.perfect[1];
    const short = fill < SAUCE.okMin;
    const over = fill > SAUCE.perfect[1];
    if (!short) {
      this.k.fillBox = this.box;
      this.k.ladledCup(this.sauce, fill);
    }
    const word = perfect ? 'PERFECT' : short ? 'SHORT' : over ? 'OVER' : 'OK';
    el.classList.remove('gold');
    el.classList.add(perfect ? 'hit' : short ? 'miss' : 'ok');
    const label = el.querySelector('b');
    if (label) label.textContent = word;
    if (perfect) sfx.perfect();
    else if (short) sfx.reject();
    else sfx.ok();
    haptic(perfect ? 20 : 8);
    const r = el.getBoundingClientRect();
    this.onResult?.(word, perfect, r.left + r.width / 2, r.top + r.height / 2);
    window.setTimeout(
      () => {
        el.remove();
        if (this.el === el) this.el = null;
      },
      short ? 380 : 520,
    );
  }
}
