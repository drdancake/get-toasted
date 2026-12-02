import * as THREE from 'three';
import { SAUCE } from '../config/shift';
import { haptic, sfx } from '../ui/feel';
import type { Kitchen } from './kitchen';

type Sauce = 'marinara' | 'ranch' | 'mascarpone';
type Box = NonNullable<ReturnType<Kitchen['cupBox']>>;

const COLOR: Record<Sauce, string> = { marinara: '#d9301f', ranch: '#f3f0df', mascarpone: '#c98bd6' };

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const outCubic = (x: number) => 1 - (1 - clamp01(x)) ** 3;
const inCubic = (x: number) => clamp01(x) ** 3;
const outBack = (x: number) => {
  const t = clamp01(x) - 1;
  return 1 + t * t * (2.2 * t + 1.2);
};

/**
 * The sauce cup, as one beat of play you can see happen: touch the pan and a ladle and a clear cup
 * slide in over it (real things, lit like the kitchen). The ladle comes up full, tips, the sauce
 * runs and the cup fills; a ring round the cup shows how full. Touch again to stop: in the gold is
 * a perfect cup. Everything eases: it starts slowly, runs, and slows again into the gold, so the
 * stop is something you place, not something you snatch. (The full sauce tables are still in the
 * game, behind SAUCE.quick.)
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

  // The little scene: a cup, the sauce in it, a ladle over it and the stream between.
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(34, 0.85, 0.1, 50);
  private ladle = new THREE.Group();
  private cup = new THREE.Group();
  private fill: THREE.Mesh;
  private skin: THREE.Mesh;
  private inLadle: THREE.Mesh;
  private stream: THREE.Mesh;
  private drip: THREE.Mesh;
  private sauceMat = new THREE.MeshStandardMaterial({ color: COLOR.marinara, roughness: 0.3 });
  private skinMat = new THREE.MeshStandardMaterial({ color: COLOR.marinara, roughness: 0.18 });
  private rect = { x: 0, y: 0, w: 180, h: 212 };
  /** Seconds since it came in, seconds of pouring, seconds since the stop. */
  private age = 0;
  private run = 0;
  private after = 0;
  private flow = 0;
  /** Stopped short of the gold: waiting to be topped up (seconds so far), or null while it's running. */
  private held: number | null = null;
  private topping = false;
  private tilt = 0;
  /** How fast it's pouring now (fill a second), and since a tap, how long it's been easing out and from what speed. */
  private speed = 0;
  private coast: number | null = null;
  private coastFrom = 0;
  private tag: HTMLElement | null = null;
  private t = 0;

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
        this.since = performance.now();
        // A touch stops the pour; if it was stopped short, a touch tops it up.
        if (this.held !== null) {
          this.held = null;
          this.topping = true;
          this.speed = 0;
          this.say('TAP JUST BEFORE THE GOLD');
        } else if (this.coast === null && this.age >= SAUCE.quickIntro) {
          // It doesn't stop dead: it eases out from here.
          this.coast = 0;
          this.coastFrom = this.speed;
          haptic(6);
        }
      },
      true,
    );
    const s = this.scene;
    s.add(new THREE.HemisphereLight('#fff6e4', '#7a5a3a', 1.7));
    const key = new THREE.DirectionalLight('#fff3e0', 2.2);
    key.position.set(-2, 5, 4);
    s.add(key);
    // The cup: clear plastic, a rim, a foot.
    const clear = new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.26, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.44, 0.95, 32, 1, true), clear);
    wall.position.y = 0.475;
    wall.renderOrder = 3;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.565, 0.028, 8, 32), new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.75 }));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.95;
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.03, 32), clear);
    foot.position.y = 0.015;
    this.fill = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.42, 1, 32), this.sauceMat);
    this.fill.visible = false;
    // The surface: a glossier skin on top, which rocks as the sauce lands on it.
    this.skin = new THREE.Mesh(new THREE.CircleGeometry(0.5, 32), this.skinMat);
    this.skin.rotation.x = -Math.PI / 2;
    this.skin.visible = false;
    this.cup.add(this.fill, this.skin, wall, rim, foot);
    s.add(this.cup);
    // The ladle: a steel bowl on a long handle, sauce in it.
    const steel = new THREE.MeshStandardMaterial({ color: '#d9dee3', metalness: 0.7, roughness: 0.22, side: THREE.DoubleSide });
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.4, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), steel);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.2, 10), steel);
    handle.position.set(0.95, 0.75, 0);
    handle.rotation.z = -0.9;
    this.inLadle = new THREE.Mesh(new THREE.CircleGeometry(0.37, 24), this.sauceMat);
    this.inLadle.rotation.x = -Math.PI / 2;
    this.inLadle.position.y = -0.06;
    this.ladle.add(bowl, handle, this.inLadle);
    s.add(this.ladle);
    this.stream = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.075, 1, 12), this.sauceMat);
    this.stream.visible = false;
    this.drip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), this.sauceMat);
    this.drip.visible = false;
    s.add(this.stream, this.drip);
    this.cam.position.set(0, 1.75, 4.9);
    this.cam.lookAt(0.12, 0.95, 0);
  }

  get active() {
    return !!this.el;
  }

  /** Start a pour over this pan (its rectangle on screen): the ladle and cup come in on that side, above it. */
  start(sauce: Sauce, box: Box | null, over: DOMRect) {
    if (this.el) return;
    this.sauce = sauce;
    this.box = box;
    this.p = 0;
    this.step = 0;
    this.done = false;
    this.age = 0;
    this.run = 0;
    this.after = 0;
    this.flow = 0;
    this.held = null;
    this.topping = false;
    this.tilt = 0;
    this.speed = 0;
    this.coast = null;
    this.since = performance.now();
    this.sauceMat.color.set(COLOR[sauce]);
    this.skinMat.color.set(COLOR[sauce]).offsetHSL(0, 0, 0.07);
    const W = window.innerWidth;
    this.rect.w = Math.min(210, W * 0.52);
    this.rect.h = this.rect.w * 1.18;
    this.rect.x = over.left + over.width / 2 > W / 2 ? W - this.rect.w - 6 : 6;
    this.rect.y = Math.max(80, over.top - this.rect.h - 6);
    const max = SAUCE.quickMax;
    const el = document.createElement('div');
    el.className = 'pour-ring rig';
    el.style.setProperty('--sauce', COLOR[sauce]);
    el.style.setProperty('--g0', `${(SAUCE.perfect[0] / max) * 360}deg`);
    el.style.setProperty('--g1', `${(SAUCE.perfect[1] / max) * 360}deg`);
    el.style.setProperty('--f0', `${(SAUCE.fine[0] / max) * 360}deg`);
    el.style.setProperty('--f1', `${(SAUCE.fine[1] / max) * 360}deg`);
    el.style.width = el.style.height = `${this.rect.w - 8}px`;
    el.style.margin = '0';
    el.style.left = `${this.rect.x + 4}px`;
    el.style.top = `${this.rect.y + (this.rect.h - this.rect.w) / 2 + 4}px`;
    el.innerHTML = '<i></i><b>TAP TO STOP</b>';
    this.parent.appendChild(el);
    this.el = el;
    const tag = document.createElement('div');
    tag.className = 'pour-tag';
    tag.style.left = `${this.rect.x + this.rect.w / 2}px`;
    tag.style.top = `${this.rect.y + this.rect.h - 4}px`;
    this.parent.appendChild(tag);
    this.tag = tag;
    this.say('TAP JUST BEFORE THE GOLD');
    haptic(8);
  }

  update(dt: number) {
    this.t += dt;
    if (!this.el) return;
    this.age += dt;
    if (this.done) {
      this.after += dt;
      this.flow = Math.max(0, this.flow - dt * 7);
      return;
    }
    // It comes in and the ladle comes up before anything runs.
    if (this.age < SAUCE.quickIntro) return;
    const el = this.el;
    // Stopped short: it waits for a top-up. Enough in it to serve, and it's taken as it is after a moment.
    if (this.held !== null) {
      this.held += dt;
      this.flow = Math.max(0, this.flow - dt * 7);
      if (this.held > (this.p >= SAUCE.okMin ? SAUCE.topUpGrace : 5)) this.finish();
      return;
    }
    this.run += dt;
    // It eases in to a steady run (a top-up runs gently); from a tap it eases out, coasting a little further.
    const full = this.topping ? SAUCE.topUpRate : SAUCE.quickMax / SAUCE.quickSeconds;
    if (this.coast === null) this.speed += (full - this.speed) * Math.min(1, dt * 4.5);
    else {
      this.coast += dt;
      this.speed = this.coastFrom * (1 - smooth(this.coast / SAUCE.quickCoast));
    }
    this.p = Math.min(SAUCE.quickMax, this.p + this.speed * dt);
    this.flow += (clamp01(this.speed / (SAUCE.quickMax / SAUCE.quickSeconds)) - this.flow) * Math.min(1, dt * 12);
    el.style.setProperty('--p', `${(this.p / SAUCE.quickMax) * 360}deg`);
    el.classList.toggle('gold', this.p >= SAUCE.perfect[0] && this.p <= SAUCE.perfect[1]);
    // It climbs by ear too.
    const st = Math.floor((this.p / SAUCE.quickMax) * 8);
    if (st > this.step) {
      this.step = st;
      sfx.catch(st);
    }
    if (this.p >= SAUCE.quickMax) this.finish();
    else if (this.coast !== null && this.coast >= SAUCE.quickCoast) this.stop();
  }

  /** Draw the ladle and cup into the game's canvas, where the ring is. */
  renderInto(r: THREE.WebGLRenderer) {
    if (!this.el) return;
    const full = r.domElement.getBoundingClientRect();
    // It glides in from its side of the screen and settles; when it's done it draws back the way it came.
    const inn = outBack(this.age / 0.34);
    const out = inCubic((this.after - 0.34) / 0.26);
    const off = 1 - inn + out;
    if (out >= 1) return;
    const fromRight = this.rect.x > full.width / 2;
    const x = this.rect.x + (fromRight ? 1 : -1) * off * (this.rect.w + 14) - full.left;
    const y = full.bottom - (this.rect.y + this.rect.h);
    const lvl = clamp01(this.p / SAUCE.quickMax);
    // The ladle comes up out of the tub full, swings over the cup, and tips; after the stop it rights itself and lifts away.
    const up = outCubic((this.age - 0.08) / (SAUCE.quickIntro - 0.08));
    const back = smooth(this.after / 0.3);
    const want = this.done ? 0 : this.held !== null ? 0.3 : 0.18 * up + 0.72 * smooth(this.run / 0.45) * (0.45 + 0.55 * clamp01(this.flow * 1.4));
    this.tilt += (want - this.tilt) * 0.2;
    const tilt = this.tilt;
    const lx = 0.72 + (1 - up) * 0.5 + back * 0.25;
    const ly = 1.72 - (1 - up) * 1.3 + back * 0.35 + Math.sin(this.t * 5.2) * 0.01;
    this.ladle.position.set(lx, ly, 0);
    this.ladle.rotation.z = tilt;
    this.inLadle.scale.setScalar(Math.max(0.2, 1 - lvl * 0.75));
    // The cup: it rises as it fills, the skin rocks under the stream, and it gives a little as the pour stops.
    const h = Math.max(0.02, 0.95 * lvl);
    const wide = 0.84 + 0.16 * lvl;
    this.fill.visible = this.skin.visible = lvl > 0.01;
    this.fill.scale.set(wide, h, wide);
    this.fill.position.y = h / 2 + 0.02;
    this.skin.scale.setScalar(wide * (1 + Math.sin(this.t * 19) * 0.012 * this.flow));
    this.skin.position.y = h + 0.021;
    this.skin.rotation.y = this.t * 0.6;
    this.skin.rotation.z = Math.sin(this.t * 11) * 0.035 * this.flow;
    const settle = this.done ? Math.sin(Math.min(1, this.after / 0.28) * Math.PI) * 0.05 : 0;
    this.cup.scale.set(1 + settle, 1 - settle, 1 + settle);
    // The stream: thin as it starts, full in the run, thinning to a thread and a last drop.
    const lipX = lx - Math.cos(tilt) * 0.4;
    const lipY = ly - Math.sin(tilt) * 0.4;
    const pouring = this.flow > 0.04 && this.run > 0.05 && this.held === null;
    this.stream.visible = pouring;
    if (pouring) {
      // (It falls from the lip: the first of it takes a moment to reach the cup.)
      const fall = clamp01(this.run / 0.24) ** 2;
      const len = Math.max(0.05, (lipY - h) * fall);
      const thick = (0.35 + 0.85 * this.flow) * (1 + Math.sin(this.t * 23) * 0.06);
      this.stream.scale.set(thick, len, thick);
      this.stream.position.set(lipX, lipY - len / 2, 0);
    }
    const dropT = (this.after - 0.1) / 0.22;
    this.drip.visible = this.done && dropT > 0 && dropT < 1;
    if (this.drip.visible) this.drip.position.set(lipX, lipY - (lipY - h) * dropT * dropT, 0);
    this.cam.aspect = this.rect.w / this.rect.h;
    this.cam.updateProjectionMatrix();
    const auto = r.autoClear;
    r.autoClear = false;
    r.setViewport(x, y, this.rect.w, this.rect.h);
    r.setScissor(x, y, this.rect.w, this.rect.h);
    r.setScissorTest(true);
    r.clearDepth();
    r.render(this.scene, this.cam);
    r.setScissorTest(false);
    r.setViewport(0, 0, full.width, full.height);
    r.autoClear = auto;
  }

  private say(text: string) {
    if (this.tag && this.tag.textContent !== text) this.tag.textContent = text;
  }

  /** A touch while it's running: in the gold or past it, that's the cup. Short of it, it waits to be topped up. */
  private stop() {
    if (!this.el || this.done) return;
    this.coast = null;
    this.speed = 0;
    if (this.p < SAUCE.fine[0]) {
      this.held = 0;
      this.topping = false;
      this.say(this.p >= SAUCE.okMin ? 'A LITTLE SHORT · TAP TO TOP UP' : 'TOO SHORT · TAP TO TOP UP');
      haptic(6);
      return;
    }
    this.finish();
  }

  private finish() {
    const el = this.el;
    if (!el || this.done) return;
    this.done = true;
    this.held = null;
    const tag = this.tag;
    this.tag = null;
    if (tag?.parentElement) tag.parentElement.removeChild(tag);
    const fill = this.p;
    const perfect = fill >= SAUCE.perfect[0] && fill <= SAUCE.perfect[1];
    const short = fill < SAUCE.okMin;
    const over = fill > SAUCE.fine[1];
    if (!short) {
      this.k.fillBox = this.box;
      this.k.ladledCup(this.sauce, fill);
    }
    const word = perfect ? 'NAILED IT' : short ? 'SHORT' : over ? 'OVER' : fill < SAUCE.perfect[0] ? 'A LITTLE SHY' : 'A LITTLE MUCH';
    el.classList.remove('gold');
    el.classList.add(perfect ? 'hit' : short ? 'miss' : 'ok');
    const label = el.querySelector('b');
    if (label) label.textContent = word;
    if (perfect) sfx.perfect();
    else if (short) sfx.reject();
    else sfx.ok();
    haptic(perfect ? 20 : 8);
    const r = el.getBoundingClientRect();
    this.onResult?.(word, perfect, r.left + r.width / 2, r.top + 10);
    window.setTimeout(() => {
      if (el.parentElement) el.parentElement.removeChild(el);
      if (this.el === el) this.el = null;
    }, 640);
  }
}
