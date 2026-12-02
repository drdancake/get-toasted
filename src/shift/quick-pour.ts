import * as THREE from 'three';
import { SAUCE } from '../config/shift';
import { haptic, sfx } from '../ui/feel';
import type { Kitchen } from './kitchen';

type Sauce = 'marinara' | 'ranch' | 'mascarpone';
type Box = NonNullable<ReturnType<Kitchen['cupBox']>>;

const COLOR: Record<Sauce, string> = { marinara: '#d9301f', ranch: '#f3f0df', mascarpone: '#c98bd6' };

/**
 * The sauce cup, as one beat of play you can see happen: touch the pan and a ladle and a clear cup
 * slide in over it (real things, lit like the kitchen), the ladle tips, the sauce runs, the cup
 * fills. A ring round the cup shows how full; touch again to stop. In the gold is a perfect cup.
 * You never leave the fryers. (The full sauce tables are still in the game, behind SAUCE.quick.)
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
  private fill: THREE.Mesh;
  private inLadle: THREE.Mesh;
  private stream: THREE.Mesh;
  private sauceMat = new THREE.MeshStandardMaterial({ color: COLOR.marinara, roughness: 0.35 });
  private rect = { x: 0, y: 0, w: 180, h: 212 };
  private slide = 0;
  private leave = 0;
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
        this.stop();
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
    s.add(this.fill, wall, rim, foot);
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
    this.stream = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 1, 10), this.sauceMat);
    this.stream.visible = false;
    s.add(this.stream);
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
    this.slide = 0;
    this.leave = 0;
    this.since = performance.now();
    this.sauceMat.color.set(COLOR[sauce]);
    const W = window.innerWidth;
    this.rect.w = Math.min(200, W * 0.5);
    this.rect.h = this.rect.w * 1.18;
    this.rect.x = over.left + over.width / 2 > W / 2 ? W - this.rect.w - 6 : 6;
    this.rect.y = Math.max(80, over.top - this.rect.h - 6);
    const max = SAUCE.quickMax;
    const el = document.createElement('div');
    el.className = 'pour-ring rig';
    el.style.setProperty('--sauce', COLOR[sauce]);
    el.style.setProperty('--g0', `${(SAUCE.perfect[0] / max) * 360}deg`);
    el.style.setProperty('--g1', `${(SAUCE.perfect[1] / max) * 360}deg`);
    el.style.width = el.style.height = `${this.rect.w - 8}px`;
    el.style.margin = '0';
    el.style.left = `${this.rect.x + 4}px`;
    el.style.top = `${this.rect.y + (this.rect.h - this.rect.w) / 2 + 4}px`;
    el.innerHTML = '<i></i><b>TAP TO STOP</b>';
    this.parent.appendChild(el);
    this.el = el;
    haptic(8);
  }

  update(dt: number) {
    this.t += dt;
    if (!this.el) return;
    this.slide = Math.min(1, this.slide + dt / 0.16);
    if (this.done) {
      this.leave += dt;
      return;
    }
    const el = this.el;
    this.p = Math.min(SAUCE.quickMax, this.p + (dt / SAUCE.quickSeconds) * SAUCE.quickMax);
    el.style.setProperty('--p', `${(this.p / SAUCE.quickMax) * 360}deg`);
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

  /** Draw the ladle and cup into the game's canvas, where the ring is. */
  renderInto(r: THREE.WebGLRenderer) {
    if (!this.el) return;
    const full = r.domElement.getBoundingClientRect();
    // Slides in from its side of the screen, and back out when it's done.
    const out = Math.max(1 - this.slide, Math.max(0, this.leave - 0.3) / 0.2);
    if (out >= 1) return;
    const fromRight = this.rect.x > full.width / 2;
    const x = this.rect.x + (fromRight ? 1 : -1) * out * (this.rect.w + 12) - full.left;
    const y = full.bottom - (this.rect.y + this.rect.h);
    // The pour: the ladle tips as it goes, the stream runs while it's tipped, the level climbs.
    const lvl = Math.min(1, this.p / SAUCE.quickMax);
    const tip = this.done ? Math.max(0, 0.9 - this.leave * 5) : Math.min(0.9, 0.25 + this.p * 0.9);
    this.ladle.position.set(0.72, 1.72 + Math.sin(this.t * 7) * 0.012, 0);
    this.ladle.rotation.z = tip;
    this.inLadle.scale.setScalar(Math.max(0.2, 1 - lvl * 0.75));
    const h = Math.max(0.02, 0.95 * lvl);
    this.fill.visible = lvl > 0.01;
    this.fill.scale.set(0.84 + 0.16 * lvl, h, 0.84 + 0.16 * lvl);
    this.fill.position.y = h / 2 + 0.02;
    const pouring = !this.done && this.p > 0.02;
    this.stream.visible = pouring;
    if (pouring) {
      const lipX = 0.72 - Math.cos(tip) * 0.4;
      const lipY = 1.72 - Math.sin(tip) * 0.4;
      const len = Math.max(0.05, lipY - h);
      this.stream.scale.set(1 + Math.sin(this.t * 23) * 0.12, len, 1);
      this.stream.position.set(lipX, h + len / 2, 0);
    }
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
    this.onResult?.(word, perfect, r.left + r.width / 2, r.top + 10);
    window.setTimeout(() => {
      if (el.parentElement) el.parentElement.removeChild(el);
      if (this.el === el) this.el = null;
    }, 520);
  }
}
