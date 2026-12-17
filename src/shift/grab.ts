import * as THREE from 'three';
import { FLAVORS, SHIFT_FLAVORS, type FlavorId } from '../config/flavors';
import { FREEZER } from '../config/shift';
import { foodGeometry, ravGeometry } from '../render/models';
import { haptic, sfx } from '../ui/feel';
import type { Kitchen } from './kitchen';

/**
 * The grab (two prototypes, Dan 2026-12-02: "I want to try them before leaning in a direction").
 *
 * What the freezer step is, boiled down: a ticket becomes raw food in a basket. In the real kitchen the unit is a grip,
 * about six ("sometimes it's tricky and I only grab 5"), and the thing worth looking at is the food. So the food comes
 * up big, close to the glass, and your finger is on it.
 *
 * - `swipe`: tap a bin and what the order wants (a grip at most) pops up out of the cold and hangs. Swipe through them:
 *   every one your finger crosses is grabbed and drops into the basket. One clean stroke gets them all. Any you miss fall
 *   back in the bin; nothing is wasted, a sloppy grab only costs a second go.
 * - `squeeze`: press a bin and hold. They gather into your grip one after another, above your finger, with the number;
 *   let go on the number and the handful drops into the basket. A grip holds six.
 *
 * Either way there's no aiming: they go to the basket you're loading.
 */
export type GrabMode = 'catch' | 'swipe' | 'squeeze';

interface Hero {
  mesh: THREE.Mesh;
  bin: number;
  /** 'air' (swipe: flying), 'grip' (squeeze: gathered), 'caught' (on its way to the basket), 'gone'. */
  state: 'air' | 'grip' | 'caught' | 'gone';
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: THREE.Vector3;
  /** (caught) Where it was grabbed, and how far along it is to the basket. */
  /** (air) Where it's fanning out to. */
  tx: number;
  fx: number;
  fy: number;
  t: number;
  delay: number;
  /** (grip) Its place in the handful. */
  slot: number;
  /** (one tap, one rav) Its own hop: where it left from, the top, the basket's mouth, gravity up and down, and its size there. */
  hop?: { y0: number; apex: number; mouth: number; gu: number; gd: number; rx: number; ry: number; rz: number };
}

export interface GrabHost {
  scene: THREE.Scene;
  k: Kitchen;
  project(x: number, y: number): { x: number; y: number };
  worldAt(u: number, v: number): THREE.Vector3;
  /** A puff of frost at this spot (world). */
  puff(x: number, y: number, n: number): void;
  /** A word, popped at this spot on the screen. */
  word(text: string, x: number, y: number, good: boolean): void;
  /** The bin got reached into. */
  squash(bin: number): void;
}

export class GrabGame {
  mode: GrabMode;
  private heroes: Hero[] = [];
  private geos = new Map<FlavorId, THREE.BufferGeometry>();
  private mats = new Map<FlavorId, THREE.MeshStandardMaterial>();
  /** (swipe) The stroke in progress: where the finger was, and how many it's caught. */
  private stroke: { id: number; x: number; y: number; got: number } | null = null;
  /** (swipe) How many popped in the volley that's up, and how many of them have been caught: all in one stroke is clean. */
  private volley = { n: 0, caught: 0, strokes: 0, missed: 0 };
  /** (one tap, one rav) When each tub last sent up the last one wanted. */
  private doneAt: number[] = [];
  /** (squeeze) The hold in progress. */
  hold: { id: number; bin: number; x: number; y: number; t: number; n: number } | null = null;
  private g = 1;

  constructor(private host: GrabHost) {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem('gt-grab2');
    } catch {
      /* private window */
    }
    this.mode = saved === 'squeeze' || saved === 'swipe' || saved === 'catch' ? saved : (FREEZER.grab as GrabMode);
  }

  setMode(m: GrabMode) {
    this.mode = m;
    this.clear();
    try {
      localStorage.setItem('gt-grab2', m);
    } catch {
      /* private window */
    }
  }

  /** Are there any up in the air to be swiped? */
  get live() {
    return this.heroes.some((h) => h.state === 'air');
  }

  get busy() {
    return this.heroes.length > 0 || !!this.hold;
  }

  /** How many of this bin's food the basket still wants: one grip of it. Nothing wanted, and it's a small handful anyway. */
  private want(bin: number) {
    const flavor = SHIFT_FLAVORS[bin];
    if (!flavor) return 0;
    const k = this.host.k;
    // (On their way: grabbed and flying to the basket, or dropping the last little way into it.)
    const pending = this.heroes.filter((h) => h.bin === bin && h.state === 'caught').length + k.world.ravs.filter((r) => r.flavor === flavor && r.state === 'air').length;
    return k.grabCount(flavor, pending, FREEZER.grip);
  }

  private spawn(bin: number): Hero {
    const flavor = SHIFT_FLAVORS[bin] ?? 'beef';
    let geo = this.geos.get(flavor);
    if (!geo) {
      const model = FLAVORS[flavor].model;
      geo = model ? foodGeometry(model) : ravGeometry(0);
      this.geos.set(flavor, geo);
    }
    let mat = this.mats.get(flavor);
    if (!mat) {
      // Frozen: pale, a little blue in the shadows. Drawn over everything: it's up against the glass.
      mat = new THREE.MeshStandardMaterial({ color: '#f1e6c9', roughness: 0.82, vertexColors: true, emissive: '#3a4a58', emissiveIntensity: 0.25, depthTest: false, transparent: true });
      this.mats.set(flavor, mat);
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 50;
    mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    this.host.scene.add(mesh);
    const g = this.host.k.freezerGeo;
    const h: Hero = {
      mesh,
      bin,
      state: 'air',
      x: g?.bagX[bin] ?? 0,
      y: (g?.bagYs?.[bin] ?? g?.bagY ?? 0) + 0.7,
      vx: 0,
      vy: 0,
      spin: new THREE.Vector3((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5),
      tx: 0,
      fx: 0,
      fy: 0,
      t: 0,
      delay: 0,
      slot: 0,
    };
    this.heroes.push(h);
    return h;
  }

  /** A finger went down on a bin. */
  press(bin: number, e: PointerEvent) {
    const k = this.host.k;
    if (!this.ensureBasket()) {
      k.say('No free basket: drop one in a fryer or wait for one to come back');
      return;
    }
    if (this.mode === 'squeeze') {
      if (this.hold) return;
      this.hold = { id: e.pointerId, bin, x: e.clientX, y: e.clientY, t: 0, n: 0 };
      this.host.squash(bin);
      haptic(5);
      return;
    }
    const catching = this.mode === 'catch';
    if (catching && FREEZER.catchOne) return this.pressOne(bin);
    // (catch) One tub at a time is in the air from each bin; another bin's can go up alongside.
    if (catching && this.heroes.some((h) => h.bin === bin && h.state === 'air')) return;
    if (!catching && this.live) return this.strokeStart(e);
    // The pop: one grip's worth comes up out of the cold, fans out, and hangs.
    const n = this.want(bin) || FREEZER.gripSpare;
    const g = k.freezerGeo;
    if (!g) return;
    const by = (g.bagYs?.[bin] ?? g.bagY) + 0.7;
    const apex = this.host.worldAt(0.5, catching ? FREEZER.catchApex : FREEZER.popApex).y;
    const rise = Math.max(1, apex - by);
    const up = FREEZER.popRise;
    this.g = (2 * rise) / (up * up);
    const spread = catching ? FREEZER.catchSpread : FREEZER.popSpread;
    const left = this.host.worldAt(0.5 - spread / 2, 0.5).x;
    const right = this.host.worldAt(0.5 + spread / 2, 0.5).x;
    for (let j = 0; j < n; j++) {
      const h = this.spawn(bin);
      const f = n === 1 ? 0.5 : j / (n - 1);
      // (An arc of them, a little ragged, so one curved stroke can take the lot.)
      // (catch: the same rain every time, left to right, so the sweep can be learned.)
      const tx = left + (right - left) * f + (catching ? 0 : (Math.random() - 0.5) * 0.25);
      const lift = catching ? 1 : 1 - 0.16 * Math.abs(f - 0.5) * 2 + (Math.random() - 0.5) * 0.08;
      h.vy = this.g * up * Math.sqrt(lift);
      h.tx = tx;
      h.delay = j * (catching ? FREEZER.catchStagger : 0.035);
    }
    this.volley = { n, caught: 0, strokes: 0, missed: 0 };
    this.host.squash(bin);
    this.host.puff(g.bagX[bin] ?? 0, by, 14);
    sfx.toss();
    haptic(8);
  }

  /** One tap, one rav: it hops out of the tub and comes down in its lane. */
  private pressOne(bin: number) {
    const k = this.host.k;
    const g = k.freezerGeo;
    const flavor = SHIFT_FLAVORS[bin];
    if (!g || !flavor) return;
    const up = this.heroes.filter((h) => h.bin === bin && h.state === 'air').length;
    const landing = k.world.ravs.filter((r) => r.flavor === flavor && r.state === 'air').length;
    const have = (k.loading?.ravs.filter((r) => r.flavor === flavor).length ?? 0) + landing + up;
    const wanted = k.grabCount(flavor, landing + up, FREEZER.grip);
    if (!wanted) {
      // Everything the order wants is in the basket or on its way. A tap too many, straight after, is swallowed;
      // a tap later on is a spare, on purpose.
      if (up > 0 || k.time - (this.doneAt[bin] ?? -99) < FREEZER.oneRest) return;
    } else if (wanted === 1) this.doneAt[bin] = k.time;
    const by = (g.bagYs?.[bin] ?? g.bagY) + 0.7;
    const apex = this.host.worldAt(0.5, FREEZER.oneApex).y;
    const rise = Math.max(1, apex - by);
    // (Where it's caught: the mouth of the basket.)
    const mouth = Math.min(apex - 0.5, (k.loading ?? k.hands[0])?.top ?? by + rise * 0.5);
    const gu = (2 * rise) / (FREEZER.oneRise * FREEZER.oneRise);
    const gd = (2 * (apex - mouth)) / (FREEZER.oneDrop * FREEZER.oneDrop);
    const lanes = FREEZER.oneLanes;
    const f = lanes[have % lanes.length] ?? 0.5;
    const left = this.host.worldAt(0.5 - FREEZER.oneSpread / 2, 0.5).x;
    const right = this.host.worldAt(0.5 + FREEZER.oneSpread / 2, 0.5).x;
    const h = this.spawn(bin);
    h.vy = gu * FREEZER.oneRise;
    h.tx = left + (right - left) * f;
    // One arc: sideways at an even speed, so it's over its lane when it gets to the basket's mouth.
    h.vx = (h.tx - h.x) / (FREEZER.oneRise + FREEZER.oneDrop);
    h.hop = { y0: h.y, apex, mouth, gu, gd, rx: h.mesh.rotation.x, ry: h.mesh.rotation.y, rz: h.mesh.rotation.z };
    // (A run of taps with nothing dropped is one volley, for the word at the end.)
    if (!this.live1(bin, h) && this.volley.caught + this.volley.missed >= this.volley.n) this.volley = { n: 0, caught: 0, strokes: 0, missed: 0 };
    this.volley.n++;
    this.host.squash(bin);
    this.host.puff(g.bagX[bin] ?? 0, by, 5);
    sfx.toss();
    haptic(6);
  }

  private live1(bin: number, but: Hero) {
    return this.heroes.some((h) => h !== but && h.bin === bin && h.state === 'air');
  }

  private ensureBasket() {
    const k = this.host.k;
    if (!k.hands.length) {
      for (let sl = 0; sl < k.slots.length && !k.hands.length; sl++) {
        const nb = k.takeFromBar(sl, 0, 0);
        if (nb) k.activeHand = nb;
      }
    }
    return k.hands.length > 0;
  }

  strokeStart(e: PointerEvent) {
    this.stroke = { id: e.pointerId, x: e.clientX, y: e.clientY, got: 0 };
    this.volley.strokes++;
    this.sweep(e.clientX, e.clientY, e.clientX, e.clientY);
  }

  /** Returns true if this finger is the grab's. */
  move(e: PointerEvent) {
    if (this.hold?.id === e.pointerId) {
      this.hold.x = e.clientX;
      this.hold.y = e.clientY;
      return true;
    }
    if (this.stroke?.id === e.pointerId) {
      this.sweep(this.stroke.x, this.stroke.y, e.clientX, e.clientY);
      this.stroke.x = e.clientX;
      this.stroke.y = e.clientY;
      return true;
    }
    return false;
  }

  up(e: PointerEvent) {
    if (this.hold?.id === e.pointerId) {
      this.hold = null;
      // Let go: the handful drops into the basket, one after another.
      const grip = this.heroes.filter((x) => x.state === 'grip');
      grip.forEach((x, j) => this.catch(x, j * 0.05));
      if (grip.length) {
        sfx.toss();
        haptic(10 + grip.length);
      }
      return true;
    }
    if (this.stroke?.id === e.pointerId) {
      const s = this.stroke;
      this.stroke = null;
      // The whole volley in one stroke: that's a clean grab.
      if (s.got > 0 && this.volley.caught >= this.volley.n && this.volley.strokes === 1 && this.volley.n > 1) {
        this.host.word('CLEAN GRAB!', s.x, s.y - 40, true);
        sfx.perfect();
        haptic(18);
      }
      return true;
    }
    return false;
  }

  /** Everything the finger's path crosses is grabbed. */
  private sweep(x0: number, y0: number, x1: number, y1: number) {
    const R = FREEZER.grabPx;
    for (const h of this.heroes) {
      if (h.state !== 'air' || h.delay > 0) continue;
      const p = this.host.project(h.x, h.y);
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len2 = dx * dx + dy * dy;
      const t = len2 ? Math.max(0, Math.min(1, ((p.x - x0) * dx + (p.y - y0) * dy) / len2)) : 0;
      if (Math.hypot(p.x - (x0 + dx * t), p.y - (y0 + dy * t)) > R) continue;
      this.catch(h, 0);
      this.volley.caught++;
      if (this.stroke) this.stroke.got++;
      sfx.catch(this.volley.caught);
      haptic(6);
      this.host.puff(h.x, h.y, 5);
    }
  }

  private catch(h: Hero, delay: number) {
    h.state = 'caught';
    h.fx = h.x;
    h.fy = h.y;
    h.t = 0;
    h.delay = delay;
  }

  update(dt: number) {
    const k = this.host.k;
    if (k.scene !== 'freezer' || k.phase !== 'playing') {
      if (this.busy) this.clear();
      return;
    }
    const g = k.freezerGeo;
    const hold = this.hold;
    if (hold && g) {
      // The grip fills: the first is in your hand at once, the rest come one after another, quicker at first.
      hold.t += dt;
      const n = Math.min(FREEZER.grip, 1 + Math.floor(hold.t / FREEZER.gripEvery));
      while (hold.n < n) {
        const h = this.spawn(hold.bin);
        h.state = 'grip';
        h.slot = hold.n;
        hold.n++;
        this.host.squash(hold.bin);
        sfx.catch(hold.n);
        haptic(hold.n === this.want(hold.bin) ? 14 : 4);
      }
    }
    const basket = k.loading;
    for (const h of this.heroes) {
      if (h.delay > 0) {
        h.delay -= dt;
        if (h.state === 'air') {
          h.mesh.visible = false;
          continue;
        }
      }
      h.mesh.visible = true;
      h.mesh.rotation.x += h.spin.x * dt;
      h.mesh.rotation.y += h.spin.y * dt;
      h.mesh.rotation.z += h.spin.z * dt;
      let scale = this.mode === 'catch' ? FREEZER.catchScale : FREEZER.heroScale;
      if (h.state === 'air') {
        // (Up fast, down slow: they hang where you can get at them.)
        const catching = this.mode === 'catch';
        const hop = h.hop;
        if (hop) {
          // (one tap, one rav) Its own arc, and it comes at you on the way up and settles back to basket size on the way down.
          h.vy -= (h.vy > 0 ? hop.gu : hop.gd) * dt;
          h.x += h.vx * dt;
          h.y += h.vy * dt;
          const S = FREEZER;
          if (h.vy > 0) {
            const p = Math.max(0, Math.min(1, (h.y - hop.y0) / (hop.apex - hop.y0)));
            const e = 1 - (1 - p) * (1 - p);
            scale *= S.oneScaleStart + (S.oneScalePeak - S.oneScaleStart) * e;
          } else {
            const q = Math.max(0, Math.min(1, (hop.apex - h.y) / (hop.apex - hop.mouth)));
            scale *= S.oneScalePeak + (S.oneScaleEnd - S.oneScalePeak) * q * q * (3 - 2 * q);
          }
          // (Tumbling out of the tub and into the basket, but turned to face you at the top: that's the close-up.)
          hop.rx += h.spin.x * dt;
          hop.ry += h.spin.y * dt;
          hop.rz += h.spin.z * dt * 0.4;
          const near = Math.max(0, Math.min(1, (scale / FREEZER.catchScale - S.oneScaleStart) / (S.oneScalePeak - S.oneScaleStart)));
          const w = near * near * (3 - 2 * near) * S.oneFaceOn;
          // (Face-on is flat side to the glass, turned about its own middle: the spin that stays is around the axis that
          // points at you, so it never goes edge-on at the top.)
          h.mesh.rotation.set(hop.rx + (S.oneFaceTilt + Math.PI / 2 - hop.rx) * w, hop.rz, hop.ry * (1 - w));
        } else {
          h.vy -= this.g * (h.vy > 0 ? 1 : catching ? FREEZER.catchFall : FREEZER.popFloat) * dt;
          h.x += (h.tx - h.x) * (1 - Math.exp(-4.5 * dt));
          h.y += h.vy * dt;
        }
        const floor = (g?.bagYs?.[h.bin] ?? g?.bagY ?? 0) + 0.5;
        // (catch) Coming down into a basket's mouth: it's caught, and that's the basket being loaded.
        if (catching && h.vy < 0) {
          const b = k.hands.find((c) => Math.abs(h.x - c.x) < c.w / 2 + FREEZER.catchGrace && h.y < c.top + 0.45 && h.y > c.y);
          if (b) {
            k.activeHand = b;
            h.state = 'gone';
            // (Handed to the kitchen just above the rim, inside the walls: it drops the last little way in.)
            if (k.tossHandful(h.bin, 1, null, { x: Math.max(b.x - b.w * 0.3, Math.min(b.x + b.w * 0.3, h.x)), y: b.top + 0.3 }, true)) {
              // (It keeps the basket's sideways speed, so a basket already sliding on to the next one doesn't leave it behind on the floor.)
              const r = k.world.ravs[k.world.ravs.length - 1];
              if (r) {
                r.vx = b.vx;
                r.vy = -7;
              }
            }
            this.volley.caught++;
            sfx.catch(this.volley.caught);
            haptic(6);
            this.host.puff(h.x, h.y, 4);
            if (this.volley.caught >= this.volley.n && this.volley.n > 1 && !(FREEZER.catchOne && (this.volley.missed > 0 || this.want(h.bin) > 0))) {
              const sp = this.host.project(b.x, b.top + 1.2);
              this.host.word(`ALL ${this.volley.n}!`, sp.x, sp.y, true);
              sfx.perfect();
              haptic(18);
            }
            continue;
          }
        }
        if (h.vy < 0 && h.y < floor) {
          // Missed: back in the bin it goes.
          h.state = 'gone';
          this.volley.missed++;
          this.host.squash(h.bin);
        }
      } else if (h.state === 'grip' && hold) {
        // The handful rides above your finger, where you can see it.
        const c = this.host.worldAt(Math.max(0.2, Math.min(0.8, hold.x / window.innerWidth)), (hold.y - FREEZER.gripLift) / window.innerHeight);
        const ring = h.slot === 0 ? 0 : 1;
        const a = (h.slot - 1) * ((Math.PI * 2) / 5) + 0.3;
        const tx = c.x + (ring ? Math.cos(a) * 1.05 : 0);
        const ty = c.y + (ring ? Math.sin(a) * 0.85 : 0);
        const kk = 1 - Math.exp(-12 * dt);
        h.x += (tx - h.x) * kk;
        h.y += (ty - h.y) * kk;
        h.mesh.rotation.x -= h.spin.x * dt * 0.8;
        h.mesh.rotation.z -= h.spin.z * dt * 0.8;
      } else if (h.state === 'caught') {
        if (h.delay > 0) {
          h.mesh.position.set(h.x, h.y, 0.4);
          continue;
        }
        h.t += dt / FREEZER.grabFly;
        const e = Math.min(1, h.t);
        const tx = basket ? basket.x : h.fx;
        const ty = basket ? basket.y + 1.7 : h.fy;
        const ease = e * e * (3 - 2 * e);
        h.x = h.fx + (tx - h.fx) * ease;
        h.y = h.fy + (ty - h.fy) * ease + Math.sin(e * Math.PI) * 0.5;
        scale *= 1 - 0.62 * ease;
        if (e >= 1) {
          // It's the kitchen's now: a real rav, dropping the last little way into the basket.
          h.state = 'gone';
          k.tossHandful(h.bin, 1, null, { x: h.x, y: h.y });
        }
      }
      h.mesh.position.set(h.x, h.y, 0.4);
      h.mesh.scale.setScalar(scale);
    }
    for (const h of this.heroes) if (h.state === 'gone') this.host.scene.remove(h.mesh);
    this.heroes = this.heroes.filter((h) => h.state !== 'gone');
  }

  /** (squeeze) What the grip's showing: how many, and whether that's the number. */
  gripInfo() {
    if (!this.hold) return null;
    const n = this.hold.n;
    const flavor = SHIFT_FLAVORS[this.hold.bin];
    const want = flavor ? this.host.k.grabCount(flavor, 0, FREEZER.grip) + 0 : 0;
    // (What the order wanted when you went in: the handful itself isn't in the basket yet.)
    return { n, want, x: Math.max(0.2, Math.min(0.8, this.hold.x / window.innerWidth)) * window.innerWidth, y: this.hold.y - FREEZER.gripLift, frac: Math.min(1, this.hold.t / (FREEZER.gripEvery * (FREEZER.grip - 1))) };
  }

  clear() {
    for (const h of this.heroes) this.host.scene.remove(h.mesh);
    this.heroes = [];
    this.hold = null;
    this.stroke = null;
  }
}
