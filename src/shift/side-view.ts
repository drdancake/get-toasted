import { ArchSling } from '../render/arch';
import { GrabGame } from './grab';
import * as THREE from 'three';
import { FLAVORS, SHIFT_FLAVORS } from '../config/flavors';
import { ARRIVE, FREEZER, PASS, PLATE, STATION, STAGE, BENCH } from '../config/shift';
import { BASKET, BOX, RAV, WORLD } from '../config/toss';
import { SCREENS } from '../config/screens';
import { foodGeometry, bagModel, basketModel, BOWL_STEEL, bowlRim, binModel, chestFreezerModel, clamshellModel, mixingBowlProfile, ravGeometry, stageBasketModel } from '../render/models';
import { haptic, perc, sfx } from '../ui/feel';
import { STAMPS } from '../config/stamps';
import { type Gesture, prompt } from '../ui/prompt';
import { pop, stamp, stampFrom } from '../ui/stamp';
import { type Basket, bigCupsFor, type Box, saucesFor, type Kitchen, type KitchenEvent, lidOrder, spoutOf } from './kitchen';
import { halfOf, type Rav } from './physics';
import { RavMeshes } from './rav-meshes';
import { clear, dispose, flatten } from '../render/dispose';
import { LID_INK } from './lid-ink';
import { FreezerTop } from './freezer-top';

const VIEW_KEY = 'get-toasted.freezerView';
function loadView(): 'top' | 'side' {
  const q = new URLSearchParams(location.search).get('freezer');
  if (q === 'top' || q === 'side') return q;
  try {
    // The freezer opens on the fryer screen now; the old top-down cut-away is ?freezer=top.
    void localStorage;
    return 'side';
  } catch {
    return 'side';
  }
}

const FOV = 40;
const TILT_DEG = 16;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement) => {
  const e = document.createElement(tag);
  e.className = cls;
  parent?.appendChild(e);
  return e;
};

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  g: number;
  color: THREE.Color;
}

class Particles {
  mesh: THREE.InstancedMesh;
  private list: Particle[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  constructor(cap = 300) {
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial(), cap);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < cap; i++) this.mesh.setColorAt(i, new THREE.Color());
    this.mesh.count = 0;
  }
  /** Fall straight down in a little cone (salt). */
  sprinkle(x: number, y: number, n: number, color: THREE.Color) {
    for (let i = 0; i < n; i++) {
      this.list.push({ x: x + rnd(-0.12, 0.12), y, z: rnd(-0.1, 0.3), vx: rnd(-0.6, 0.6), vy: rnd(-4, -2), life: rnd(0.25, 0.45), max: 0.45, size: 0.025, g: -12, color });
    }
  }
  burst(x: number, y: number, n: number, color: THREE.Color, speed: number, size: number, g: number) {
    for (let i = 0; i < n; i++) {
      const a = rnd(0.15, Math.PI - 0.15);
      const s = rnd(0.4, 1) * speed;
      this.list.push({ x: x + rnd(-0.3, 0.3), y, z: rnd(-0.2, 0.4), vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rnd(0.35, 0.8), max: 0.8, size: size * rnd(0.6, 1.3), g, color });
    }
    if (this.list.length > 300) this.list.splice(0, this.list.length - 300);
  }
  update(dt: number) {
    this.list = this.list.filter((p) => (p.life -= dt) > 0);
    this.list.forEach((p, i) => {
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      this.s.setScalar(Math.max(0.0001, p.size * Math.min(1, (p.life / p.max) * 2.5)));
      this.m.compose(this.v.set(p.x, p.y, p.z), this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
      this.mesh.setColorAt(i, p.color);
    });
    this.mesh.count = this.list.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

const FROST = new THREE.Color('#eaf6ff');
const CONFETTI = ['#ffd43b', '#ff6b6b', '#4dabf7', '#69db7c', '#f783ac'].map((c) => new THREE.Color(c));
const CRUMB = new THREE.Color('#a8662a');
const SALT = new THREE.Color('#ffffff');

/** The salt shaker: a glass-ish body, a steel cap with holes. Origin at its middle. */
function shakerModel() {
  const g = new THREE.Group();
  const glass = new THREE.MeshStandardMaterial({ color: '#e9eef2', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.75 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.62, 12), glass);
  body.position.y = -0.1;
  g.add(body);
  const fill = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.22, 0.4, 12), new THREE.MeshStandardMaterial({ color: '#fafaf6', roughness: 1 }));
  fill.position.y = -0.2;
  g.add(fill);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#c9ced3', metalness: 0.8, roughness: 0.25 }));
  cap.position.y = 0.2;
  g.add(cap);
  return g;
}

/**
 * The salt bowl at the pass, sized to the physics bowl (origin at the floor center).
 * Polished steel all the way round; you see what's in it over the rim.
 */
function platingBowl(w: number, wall: number) {
  const g = new THREE.Group();
  // A big round mixing bowl: deeper than the physics wall so the belly reads round.
  const depth = wall * 1.3;
  const pts = mixingBowlProfile(w / 2, depth, w * 0.17, 0);
  const glassy = new THREE.MeshStandardMaterial({ color: '#d9dee3', metalness: 0.7, roughness: 0.2, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide });
  g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 32, Math.PI / 2, Math.PI), BOWL_STEEL));
  // (The front half was see-through, to show the ravs. Dan, 2026-12-02: "I don't like that it's translucent." It's a steel bowl all the way round.)
  void glassy;
  g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 32, -Math.PI / 2, Math.PI), BOWL_STEEL));
  g.add(bowlRim(w / 2, depth, BOWL_STEEL));
  // Salt in the bottom once you've shaken some in.
  const salt = new THREE.Mesh(new THREE.CircleGeometry(w * 0.2, 16), new THREE.MeshStandardMaterial({ color: '#f4f4f0', roughness: 1 }));
  salt.rotation.x = -Math.PI / 2;
  salt.position.y = 0.03;
  g.add(salt);
  // Sunk a little so the ravs sit down in the belly, not on a flat floor.
  g.position.y = -wall * 0.25;
  const outer = new THREE.Group();
  outer.add(g);
  outer.scale.z = 0.8;
  outer.userData.salt = salt;
  return outer;
}

/** A pour into a box on the table: which box, and where your finger was when you got there. */
type Pour = { box: Box; y0: number };

/** Table box sizes on the stage (width, depth), before they're scaled to their spot. */
const TABLE_BOX: Record<string, [number, number]> = { S: [1.2, 1.0], M: [1.7, 1.4], L: [2.1, 1.7] };

type Grip =
  /** A basket held by its body: it follows your finger (freezer catch, pass carry). */
  | { kind: 'basket'; b: Basket; dx: number; dy: number; hist: { x: number; y: number; t: number }[]; x0: number; y0: number; t0: number; moved: boolean; pour?: Pour }
  | { kind: 'rav'; r: Rav; dx: number; dy: number }
  | { kind: 'bowl'; dx: number; dy: number; pour?: Pour }
  | { kind: 'shaker'; dx: number; dy: number; lastY: number; dir: number; turnY: number; moved: boolean }
  | { kind: 'box'; box: Box; y0: number; t0: number };

/** Freezer and pass microgames: side view, things follow your fingers. */
export class SideView {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  private raycaster = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private fixtures = new THREE.Group();
  /** One mesh per basket you can hold at once: a pivot at the near (left) rim, the model inside it. */
  private basketMeshes: THREE.Group[] = [];
  private boxMeshes = new Map<number, { g: THREE.Group; key: string }>();
  private bowl = platingBowl(PLATE.bowlW, PLATE.bowlWall);
  private bowlSalt: THREE.Mesh;
  private shaker = shakerModel();
  private bags: THREE.Group[] = [];
  private bagSquash: number[] = [];
  /** Each bin's lid: how far off it is (0 shut, 1 standing in front), and until when it stays off. */
  private binOpen: number[] = [];
  /** The count over the basket you're loading. */
  private countTag!: HTMLElement;
  /** A bin being held down: it keeps firing. */
  private stream: { bin: number; id: number; next: number } | null = null;
  /** A handful being gathered and aimed: which bin, how many, since when, and where the finger is. */
  private sling: { bin: number; id: number; n: number; next: number; x0: number; y0: number; x: number; y: number } | null = null;
  private handTag!: HTMLElement;
  /** The Arch, its rubber band and the pouch under your finger. */
  private slingFx!: HTMLElement;
  /** The Arch itself, its tricolor band and the cup: real things in the freezer's scene. */
  private archSling = new ArchSling(FREEZER.archSize);
  private archUp = false;
  /** The basket that tips over the bowl when one's dumped in: seconds into the tip, or -1. */
  private dumpT = -1;
  private dumpGhost: THREE.Group | null = null;
  /** The grab: the food comes up big and your finger's on it. */
  private grab!: GrabGame;
  private grabChip!: HTMLElement;
  private fogEl!: HTMLElement;
  /** (Flick) The bin the Arch is standing over, or -1. */
  private archBin = -1;
  /** The ghost hand that shows the slingshot move, until you've thrown a handful yourself this run. */
  private coachEl!: HTMLElement;
  /** A handful being pulled out of the salt bowl for a box: the finger, the count, and the box it's for. */
  private scoop: { id: number; x0: number; y0: number; x: number; y: number; n: number; box: Box | null } | null = null;
  private scoopTag!: HTMLElement;
  /** At the bowl: the arrow over the shaker, then the bowl. */
  private passArrow!: HTMLElement;
  private slingLearned = false;
  /** The shooter lane: which bin's ravs are in it and how many; and the plunger being pulled. */
  private lane = { bin: -1, n: 0 };
  private pull: { id: number; y0: number; power: number; target: number } | null = null;
  private plungerEl!: HTMLElement;
  private laneShown = -1;
  private aimDots: HTMLElement[] = [];
  /** A new flavor's bin, waiting to drop into the freezer (or dropping): which, how long it's been falling, and how far up it's drawn. */
  private binDrop: { i: number; t: number; off: number; landed: boolean } | null = null;
  private binOpenUntil: number[] = [];
  private ravs: RavMeshes;
  private particles = new Particles();
  private grips = new Map<number, Grip>();
  /** The freezer seen from above (the default), or the original side view. */
  top: FreezerTop;
  freezerView: 'top' | 'side' = loadView();
  private viewBtn!: HTMLButtonElement;
  /** What the tickets need from the freezer, right where you're looking. */
  private needBar!: HTMLElement;
  /** The box on the table row (DOM) under a screen point, for drops from the pass. */
  boxUnder: ((x: number, y: number) => Box | null) | null = null;
  /** One stage: the slot whose oil a basket at this spot is down in (freezer: drop it straight in). */
  oilSlotFor: ((x: number, y: number) => number | null) | null = null;
  private shelfX: (u: number) => number = () => 0;
  private binCount = -1;

  /**
   * Where the bins sit: one per flavor on the menu, spread across the freezer. Fewer flavors,
   * bigger bins (and a wider reach for a tap).
   */
  private binXs() {
    const n = Math.max(1, this.k.flavorsNow().length);
    // Up to four in a row. More than that and they go in two staggered rows (the bigger row at
    // the back), so each bin stays big enough to hit.
    const back = n > 4 ? Math.ceil(n / 2) : n;
    const front = n - back;
    const scale = Math.min(n > 4 ? FREEZER.binScaleRows : FREEZER.binScaleMax, FREEZER.binScaleFit / back);
    (FREEZER as { bagScale: number }).bagScale = scale;
    (FREEZER as { bagReach: number }).bagReach = scale * 0.9;
    const row = (m: number) => {
      const span = Math.min(0.8, 0.22 * m);
      return Array.from({ length: m }, (_, i) => this.shelfX(m === 1 ? 0.5 : 0.5 - span / 2 + (span * i) / (m - 1)));
    };
    this.binRows = Array.from({ length: n }, (_, i) => (i < back ? (front ? 1 : 0) : 0));
    this.rowLift = front ? FREEZER.binRowLift * scale : 0;
    // Staggered: with the same number in each row, the back row sits a little left and the front a little right, so every lid shows.
    const step = back > 1 ? Math.abs(row(back)[1]! - row(back)[0]!) : 0;
    const nudge = front === back ? step / 4 : 0;
    return [...row(back).map((x) => x - nudge), ...row(front).map((x) => x + nudge)];
  }

  private binRows: number[] = [];
  private rowLift = 0;

  /** A new flavor is on this shift: its bin drops in the first time the freezer's opened. */
  arriveBin(i: number) {
    if (this.binDrop) this.bags[this.binDrop.i]?.position.setY((this.bags[this.binDrop.i]?.position.y ?? 0) - this.binDrop.off);
    this.binDrop = { i, t: 0, off: 0, landed: false };
  }

  /**
   * Where a pull on the sling is aimed: the opposite way, further than you pulled. It looks along
   * that line for a basket (so the arc ends on one), and it's armed once you've pulled far enough.
   */
  private slingAim(s: { x: number; y: number; x0: number; y0: number }) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const dx = s.x - s.x0;
    const dy = s.y - s.y0;
    const dist = Math.hypot(dx, dy) || 1;
    // (A pull-back aims the opposite way; a flick aims the way it goes.)
    const dir = FREEZER.flick ? 1 : -1;
    const sx = Math.max(24, Math.min(W - 24, s.x0 + dir * (dx / dist) * FREEZER.slingReach));
    const k = this.k;
    const canLoad = (sl: number) => k.hands.some((b) => b.home === sl) || (k.hung[sl]?.length ?? 0) > 0 || (!!k.hooked[sl] && (k.hooked[sl]?.ravs.every((r) => r.cooked <= FREEZER.topUpMax) ?? false));
    let slot: number | null = null;
    let sy = H * 0.44;
    // A basket right where it's pointing, or a thumb's width either side, catches it.
    for (const off of [0, -FREEZER.slingMagnet / 2, FREEZER.slingMagnet / 2, -FREEZER.slingMagnet, FREEZER.slingMagnet]) {
      for (let v = 0.3; v <= 0.6 && slot === null; v += 0.03) {
        const hit = this.slotAt?.(sx + off, H * v) ?? null;
        if (hit !== null && canLoad(hit)) {
          slot = hit;
          sy = H * (v + 0.05);
        }
      }
      if (slot !== null) break;
    }
    // (Flicking: the ring sits on the basket that'll catch them, not on the line you drew.)
    let cx = sx;
    if (FREEZER.flick && slot !== null) {
      let sum = 0;
      let cnt = 0;
      for (let x = sx - 90; x <= sx + 90; x += 6) {
        if ((this.slotAt?.(x, sy - H * 0.05) ?? null) === slot) {
          sum += x;
          cnt++;
        }
      }
      if (cnt) cx = sum / cnt;
    }
    return { sx: cx, sy, slot, armed: FREEZER.flick ? dy < -FREEZER.flickPx : Math.hypot(dx, dy) > FREEZER.aimPx };
  }

  /** How far you have to pull (px) for the count to become n. The same every time: that's what makes it learnable. */
  private pullEdge(n: number) {
    let d = FREEZER.pullStart;
    for (let k2 = 2; k2 < n; k2++) d += FREEZER.pullWidths[k2 - 2] ?? 3.5;
    return n <= 1 ? 0 : d;
  }

  /** The count a pull of this many px gives. */
  private pullCount(dist: number) {
    let n = 1;
    while (n < FREEZER.handMax && dist >= this.pullEdge(n + 1)) n++;
    return n;
  }

  /** The menu grew: lay the bins out again. */
  private syncBins() {
    const g = this.k.freezerGeo;
    const n = this.k.flavorsNow().length;
    if (!g || n === this.binCount) return;
    this.binCount = n;
    g.bagX = this.binXs();
    g.bagYs = this.binRows.map((r) => g.bagY + r * this.rowLift);
    g.rowLift = this.rowLift;
    this.bags.forEach((b, i) => {
      if (i >= n) b.visible = false;
      else if (this.k.scene === 'freezer') b.visible = true;
      b.position.x = g.bagX[i] ?? 0;
      // The back row stands higher and further back.
      b.position.y = g.bagYs?.[i] ?? g.bagY;
      b.position.z = this.binRows[i] ? -1.3 : -0.2;
    });
  }

  /** The camera, shared with the stage so both draw the same world. */
  get cam() {
    return this.camera;
  }
  /** One stage: a touch that started on the stage (on the bowl or the shaker) carries on here. */
  passTouch(e: PointerEvent) {
    const p = this.worldAt(e.clientX / window.innerWidth, e.clientY / window.innerHeight);
    this.passDown(e, p.x, p.y);
  }

  /** One stage: the basket a finger was carrying on the stage is now the basket at the bowl, under the same finger. */
  adoptBasket(e: PointerEvent, b: Basket) {
    const p = this.worldAt(e.clientX / window.innerWidth, e.clientY / window.innerHeight);
    const off = this.k.grab(b, p.x, p.y);
    if (off) this.grips.set(e.pointerId, { kind: 'basket', b, dx: off.dx, dy: off.dy, hist: [{ x: p.x, y: p.y, t: e.timeStamp }], x0: e.clientX, y0: e.clientY, t0: e.timeStamp, moved: true });
  }

  /** The step the pass is on. */
  get stepNow() {
    return this.step;
  }

  /** What the pass wants next, in words (the stage shows it on its coach line). */
  get passHintText() {
    return SideView.HINTS[this.step].replace('{sauce}', this.needSauce === 'marinara' ? 'hot marinara' : this.needSauce);
  }

  /** One stage: the slot whose oil is under a screen point (freezer: take a basket back out). */
  oilAt: ((x: number, y: number) => number | null) | null = null;
  /** The fryer slot under a screen point (freezer: grab a basket off its bar). */
  slotAt: ((x: number, y: number) => number | null) | null = null;
  /** The table-row box's rect on screen (for ravs flying into it). */
  boxRect: ((id: number) => DOMRect | null) | null = null;
  /** Light up the box a drop would land in (null: none). */
  hoverBox: ((box: Box | null) => void) | null = null;
  /** Tap an empty prepped box on the table (wired to the Sharpie picker). */
  onBoxTap: ((box: Box) => void) | null = null;
  /** Tap a box with ravs in it: bring it up close to set, dress and shut. */
  onBoxFocus: ((box: Box) => void) | null = null;

  /** The box on the table under a screen point. */
  boxAtScreen(x: number, y: number) {
    const p = this.worldAt(x / window.innerWidth, y / window.innerHeight);
    return this.k.boxAt(p.x, p.y);
  }
  /** When the last NAILED IT went up, to merge it with an ALL 6! right after. */
  private nailedAt = -1e9;

  private dom: HTMLElement;
  private tags: HTMLElement[] = [];
  private boxLabels = new Map<number, HTMLElement>();
  private bowlLabel: HTMLElement;
  private freezerBar: HTMLElement;
  /** The chest freezer's lid, swinging open as you get there (0 shut, 1 open). */
  private chestLid: THREE.Object3D | null = null;
  private chestOpen = 0;
  private chest: THREE.Object3D | null = null;
  private chestY = 0;
  private chestDrop = 0;
  private propDuck = 0;
  private lastBagTap = 0;
  /** Tongs armed? Then a touch on the bowl takes one rav out with them (returns true if it did). */
  private lidLen = 2.6;
  private passBar: HTMLElement;
  private passHint!: HTMLElement;
  /** What the pass wants from you next (drives the hint line and the pulse). */
  private step: 'pour' | 'tongs' | 'salt' | 'toss' | 'box' | 'serve' | 'sauce' | 'prep' | 'done' = 'done';
  private needSauce = '';

  constructor(
    private canvas: HTMLCanvasElement,
    ui: HTMLElement,
    private k: Kitchen,
  ) {
    this.scene.add(new THREE.HemisphereLight('#fff3dc', '#5a3a22', 1.4));
    const key = new THREE.DirectionalLight('#fff6e8', 2.6);
    key.position.set(-3, 9, 10);
    this.scene.add(key);
    this.scene.add(this.fixtures, this.particles.mesh);
    this.ravs = new RavMeshes(this.scene);
    this.scene.add(this.archSling.group);
    this.top = new FreezerTop(k);
    this.top.onCatch = (n, x, y) => pop(String(n), x, y);
    for (let i = 0; i < FREEZER.maxBaskets; i++) {
      const pivot = new THREE.Group();
      // One stage: the same front-on basket the fryers draw.
      const m = k.stage ? stageBasketModel(BASKET.width, BASKET.wall, 1.9, STAGE.taper) : basketModel(BASKET.width, BASKET.wall);
      m.position.set(0, -BASKET.wall / 2, 0);
      pivot.add(m);
      pivot.visible = false;
      this.basketMeshes.push(pivot);
      this.scene.add(pivot);
    }
    this.bowlSalt = this.bowl.userData.salt as THREE.Mesh;
    this.scene.add(this.bowl, this.shaker);
    const geo = ravGeometry(0);
    SHIFT_FLAVORS.forEach((f) => {
      const bag = k.stage ? binModel(FLAVORS[f].short, FLAVORS[f].model ? foodGeometry(FLAVORS[f].model) : geo, FLAVORS[f].tint, FLAVORS[f].model === 'cutlet' ? 0.62 : FLAVORS[f].model === 'stick' ? 0.6 : 0.5) : bagModel(FLAVORS[f].short, geo, FLAVORS[f].tint);
      bag.scale.setScalar(FREEZER.bagScale);
      this.bags.push(bag);
      this.bagSquash.push(0);
      this.binOpen.push(0);
      this.binOpenUntil.push(0);
      this.scene.add(bag);
    });

    this.dom = el('div', 'side-ui', ui);
    for (let i = 0; i < FREEZER.maxBaskets; i++) this.tags.push(el('div', 'basket-tag', this.dom));
    this.bowlLabel = el('div', 'bowl-tag', this.dom);
    this.freezerBar = el('div', 'scene-bar', this.dom);
    el('div', 'scene-hint', this.freezerBar).textContent = k.stage ? 'Grab a basket. Tap a bag. Catch. Lower it into the oil, or let go and it hangs back up.' : 'Grab a basket off its bar. Tap a bag. Catch. Let go and it hangs back up.';
    this.needBar = el('div', 'need-bar', this.dom);
    this.plungerEl = el('div', 'plunger', this.dom);
    this.plungerEl.innerHTML = '<div class="chute"></div><div class="rod"><b></b></div><i>PULL</i>';
    this.plungerEl.hidden = true;
    this.plungerEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!this.lane.n) return this.k.say('Tap a bin to load the lane first');
      // Every basket that's free comes out: they're the lanes you can hit.
      for (let s = 0; s < this.k.slots.length; s++) if (!this.k.hands.some((b) => b.home === s)) this.k.takeFromBar(s, 0, 0);
      if (!this.k.hands.length) return this.k.say('No basket free');
      this.pull = { id: e.pointerId, y0: e.clientY, power: 0, target: 0 };
      try {
        this.plungerEl.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic pointer */
      }
      haptic(6);
    });
    this.plungerEl.addEventListener('pointermove', (e) => {
      const pl = this.pull;
      if (!pl || pl.id !== e.pointerId) return;
      pl.power = Math.max(0, Math.min(1, (e.clientY - pl.y0) / FREEZER.plungerPull));
      const lanes = [...this.k.hands].sort((a, b) => a.x - b.x);
      const t = Math.min(lanes.length - 1, Math.floor(pl.power * lanes.length));
      if (t !== pl.target) {
        pl.target = t;
        sfx.catch(2 + t * 3);
        haptic(5);
      }
    });
    const fire = (e: PointerEvent) => {
      const pl = this.pull;
      if (!pl || pl.id !== e.pointerId) return;
      this.pull = null;
      if (pl.power < FREEZER.plungerMin) return;
      const k = this.k;
      const lanes = [...k.hands].sort((a, b) => a.x - b.x);
      const to = lanes[Math.min(lanes.length - 1, pl.target)];
      if (!to) return;
      k.activeHand = to;
      const r = this.plungerEl.getBoundingClientRect();
      const from = this.worldAt((r.left + r.width / 2) / window.innerWidth, r.top / window.innerHeight);
      if (k.tossHandful(this.lane.bin, this.lane.n, { x: to.x, y: to.y + 0.72 }, from)) {
        sfx.launch();
        sfx.toss();
        haptic(18);
      }
      this.lane = { bin: -1, n: 0 };
    };
    this.plungerEl.addEventListener('pointerup', fire);
    this.plungerEl.addEventListener('pointercancel', fire);
    this.passArrow = el('div', 'guide-arrow pass', this.dom);
    this.passArrow.hidden = true;
    this.scoopTag = el('div', 'count-tag hand', this.dom);
    this.scoopTag.hidden = true;
    this.coachEl = el('div', 'sling-coach', this.dom);
    this.coachEl.innerHTML = FREEZER.flick ? `<i></i><b></b><u>FLICK UP · ${FREEZER.flickHandful} AT A TIME</u>` : '<i></i><b></b><u>PRESS · PULL BACK FOR MORE · LET GO</u>';
    this.coachEl.classList.toggle('flick', FREEZER.flick);
    if (FREEZER.grab) this.coachEl.classList.add('grab');
    this.coachEl.hidden = true;
    this.slingFx = el('div', 'sling-fx', this.dom);
    this.slingFx.innerHTML = '<div class="sling-tip"></div><div class="pull-mark"></div><div class="pull-mark"></div><div class="pull-mark"></div>';
    this.slingFx.hidden = true;
    this.handTag = el('div', 'count-tag hand', this.dom);
    this.handTag.hidden = true;
    this.grab = new GrabGame({
      scene: this.scene,
      k: this.k,
      project: (x, y) => this.project(x, y),
      worldAt: (u, v) => this.worldAt(u, v),
      puff: (x, y, n) => this.particles.burst(x, y, n, FROST, 2.2, 0.07, 1),
      word: (text, x, y, good) => {
        const pop = el('div', `pop-word ${good ? 'gold' : 'plain'}`, document.body);
        pop.textContent = text;
        pop.style.left = `${Math.max(80, Math.min(window.innerWidth - 80, x))}px`;
        pop.style.top = `${y}px`;
        window.setTimeout(() => pop.parentNode === document.body && document.body.removeChild(pop), 900);
      },
      squash: (bin) => {
        this.bagSquash[bin] = 1;
        this.binOpenUntil[bin] = performance.now() + FREEZER.binLidSeconds * 1000;
      },
    });
    // Two ways to try it: the chip flips between them.
    this.grabChip = el('button', 'grab-chip', this.dom);
    const chipText = () => (this.grabChip.textContent = this.grab.mode === 'catch' ? 'TRYING: CATCH · tap for SWIPE' : 'TRYING: SWIPE · tap for CATCH');
    chipText();
    this.grabChip.addEventListener('click', () => {
      this.grab.setMode(this.grab.mode === 'catch' ? 'swipe' : 'catch');
      chipText();
    });
    this.grabChip.hidden = true;
    // Cold air, pouring out of the open chest.
    this.fogEl = el('div', 'freezer-fog', this.dom);
    this.fogEl.innerHTML = '<i></i><i></i><i></i><i></i><i></i>';
    this.fogEl.hidden = true;
    for (let i = 0; i < 9; i++) {
      const d = el('div', 'aim-dot', this.dom);
      d.hidden = true;
      this.aimDots.push(d);
    }
    this.countTag = el('div', 'count-tag', this.dom);
    this.countTag.hidden = true;
    this.viewBtn = el('button', 'scene-btn view-btn', this.freezerBar);
    this.viewBtn.hidden = true;
    this.viewBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.setFreezerView(this.freezerView === 'top' ? 'side' : 'top');
    });
    const done = el('button', 'scene-btn primary', this.freezerBar);
    done.textContent = k.stage ? 'SHUT IT' : 'WALK OUT';
    done.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.k.leaveFreezer();
      haptic(10);
    });
    this.passBar = el('div', 'scene-bar pass-bar', this.dom);
    this.passHint = el('div', 'scene-hint pass-hint', this.passBar);
    const back = el('button', 'scene-btn', this.passBar);
    back.textContent = 'BACK TO FRYERS';
    back.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.k.leavePass();
      haptic(10);
    });
    this.bind();
    this.viewBtn.textContent = this.freezerView === 'top' ? 'SIDE VIEW' : 'TOP VIEW';
  }

  setVisible(on: boolean) {
    this.dom.hidden = !on;
    if (!on) this.letGoAll();
  }

  /** Drop everything your fingers were holding (scene change). */
  private letGoAll() {
    for (const g of this.grips.values()) {
      if (g.kind === 'rav') this.k.dropRav(g.r);
      else if (g.kind === 'bowl') this.k.releaseBowl();
      else if (g.kind === 'basket') this.k.release(g.b, 0, 0);
    }
    this.grips.clear();
  }

  /** Switch freezer views (and remember it). Ravs in the air are lost in the switch. */
  setFreezerView(v: 'top' | 'side') {
    this.freezerView = v;
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* no storage */
    }
    this.viewBtn.textContent = v === 'top' ? 'SIDE VIEW' : 'TOP VIEW';
    if (this.k.scene !== 'freezer') return;
    this.letGoAll();
    if (v === 'top') this.top.enter();
    else {
      this.top.leave();
      this.layout();
      this.k.relayFreezerBaskets();
    }
  }

  private get topMode() {
    return this.k.scene === 'freezer' && this.freezerView === 'top';
  }

  resize(w: number, h: number) {
    this.top.resize(w, h);
    const aspect = w / h;
    this.camera.aspect = aspect;
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    // Fit the room's width; on a wide (landscape) screen, back off so it's still tall enough to play in.
    const dist = Math.max(WORLD.width / 2 / (tan * aspect), SCREENS.sideMinHalfHeight / tan);
    this.camera.position.set(0, dist * Math.tan(THREE.MathUtils.degToRad(this.k.stage ? STAGE.tilt : TILT_DEG)), dist);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.layout();
  }

  /** Rebuild the backdrop for whichever room you're in and tell the kitchen where things are. */
  layout() {
    const at = (u: number, v: number) => this.worldAt(u, v);
    const leftX = at(0, 0.6).x;
    const rightX = at(1, 0.6).x;
    const topY = at(0.5, 0).y;
    clear(this.fixtures);

    const shelfY = at(0.5, FREEZER.shelfV).y;
    const floorY = shelfY + 0.1; // a rav that falls back to the bins is dead
    this.shelfX = (u: number) => at(u, FREEZER.shelfV).x;
    const bagX = this.binXs();
    this.binCount = -1;
    this.k.freezerGeo = { leftX, rightX, topY, floorY, bagY: shelfY, bagX, homeX: 0, homeY: shelfY + 3.2 };
    let counterY = at(0.5, PASS.counterV).y;
    let rackY = at(0.5, PASS.bowlV).y;
    let bowlX = at(PASS.bowlU, PASS.bowlV).x;
    let shakerX = at(PASS.shakerU, PASS.bowlV).x;
    let shakerY = rackY + 0.42;
    if (this.k.stage) {
      // One stage: the bowl sits on the table at the left end of the boxes row, and that's where you
      // pour, salt and toss. The shaker stands by it, in front of the fryer.
      const vh = window.innerHeight;
      const benchMid = 1 - (BENCH.bottomPx + BENCH.heightFrac * vh * 0.5) / vh;
      const rest = at(STAGE.bowlU, benchMid);
      bowlX = rest.x;
      rackY = rest.y - 0.3;
      counterY = rackY - 0.35;
      // Above the bowl's left side, clear of the boxes row (a box there would cover it).
      shakerX = bowlX - PLATE.bowlW * 0.22;
      shakerY = rackY + PLATE.bowlWall + 1.55;
    }
    // The basket comes in with its near corner (the spout) just right of the bowl's middle.
    // Where the basket's tipped pour corner sits relative to its middle.
    const spoutOff = spoutOf({ x: 0, y: 0, w: BASKET.width, wall: BASKET.wall }, 1).x;
    const homeX = bowlX + PLATE.bowlW / 2 - PLATE.pourMargin + PASS.spoutLead + PLATE.pourDrift - spoutOff;
    this.k.passGeo = {
      leftX,
      rightX,
      topY,
      counterY,
      homeX,
      homeY: rackY + PLATE.bowlWall + PASS.basketAbove,
      bowlX,
      bowlY: rackY,
      shakerX,
      shakerY,
    };

    if (this.k.scene === 'freezer') {
      // The freezer swings open right at the bottom of the fryer screen: the fryers stay drawn
      // behind (a cold veil over them) and the ravs fly up over them.
      this.scene.background = null;
      const veil = new THREE.Mesh(
        new THREE.PlaneGeometry(WORLD.width * 3, (topY - at(0.5, 1.1).y) * 1.6),
        new THREE.MeshBasicMaterial({ color: '#0b1a24', transparent: true, opacity: this.k.stage ? 0 : FREEZER.veil, depthWrite: false }),
      );
      veil.position.set(0, (topY + at(0.5, 1.1).y) / 2, -3);
      veil.renderOrder = -1;
      this.fixtures.add(veil);
      // One stage: the lid stands open behind the chest (as tall as fits under the fryers' ledge),
      // and it's what you push to shut the freezer.
      this.lidLen = Math.max(1.1, Math.min(STAGE.lidMax, at(0.5, STAGE.tableV).y - shelfY - 1.5));
      const chest = this.k.stage
        ? chestFreezerModel(WORLD.width * 1.3, 0.3, at(0.5, 1.08).y - shelfY, { lidLen: this.lidLen, decal: 'PUSH TO SHUT', gauge: { x: WORLD.width * 0.32, y: -1.05, r: 0.78, min: FREEZER.tempCold, max: FREEZER.tempMax, warn: FREEZER.tempBeep, danger: FREEZER.tempDanger } })
        : chestFreezerModel(WORLD.width * 1.3, 0.55, at(0.5, 1.08).y - shelfY);
      chest.position.set(0, shelfY, -0.2);
      this.fixtures.add(chest);
      this.chest = chest;
      this.chestY = shelfY;
      this.chestDrop = this.k.stage ? shelfY - at(0.5, 1.12).y + 1.4 : 0;
      this.chestLid = (chest.userData.lid as THREE.Object3D) ?? null;
      this.chestOpen = 0;
      this.bags.forEach((b, i) => {
        b.visible = i < bagX.length;
        b.position.set(bagX[i] ?? 0, shelfY + (this.binRows[i] ?? 0) * this.rowLift, this.binRows[i] ? -1.3 : -0.2);
      });
    } else {
      // The pass happens right over the fryers: no wall, no shelf, no table. A veil dims the
      // fryers behind so the bowl and basket stand out, and the boxes are the real ones on the
      // table row under it.
      this.scene.background = null;
      const veil = new THREE.Mesh(
        new THREE.PlaneGeometry(WORLD.width * 3, (topY - at(0.5, 1.1).y) * 1.6),
        new THREE.MeshBasicMaterial({ color: '#0d0906', transparent: true, opacity: this.k.stage ? STAGE.passVeil : PASS.veil, depthWrite: false }),
      );
      veil.position.set(0, (topY + at(0.5, 1.1).y) / 2, -3);
      veil.renderOrder = -1;
      this.fixtures.add(veil);
      for (const b of this.bags) b.visible = false;
    }
  }

  /** The freezer-world point under a screen point (px). */
  worldAtScreen(x: number, y: number) {
    const p = this.worldAt(x / window.innerWidth, y / window.innerHeight);
    return { x: p.x, y: p.y };
  }

  private worldAt(u: number, v: number) {
    this.raycaster.setFromCamera(new THREE.Vector2(u * 2 - 1, 1 - v * 2), this.camera);
    const p = new THREE.Vector3();
    this.raycaster.ray.intersectPlane(this.plane, p);
    return p;
  }

  project(x: number, y: number) {
    const p = new THREE.Vector3(x, y, 0).project(this.camera);
    return { x: ((p.x + 1) / 2) * window.innerWidth, y: ((1 - p.y) / 2) * window.innerHeight };
  }

  // ---------- Input ----------

  private bind() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      const k = this.k;
      if (k.scene === 'station' || k.scene === 'expo' || k.phase !== 'playing') return;
      e.preventDefault();
      // Keep this finger's drag on the canvas even over the box labels.
      try {
        c.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic pointer */
      }
      if (this.topMode) return this.top.down(e);
      const p = this.worldAt(e.clientX / window.innerWidth, e.clientY / window.innerHeight);
      if (FREEZER.grab && k.scene === 'freezer' && this.grab.mode === 'swipe' && this.grab.live) return this.grab.strokeStart(e);
      // In the freezer, the basket you touch is the one you're loading.
      if (k.scene === 'freezer') {
        const near = k.hands.find((b) => Math.abs(p.x - b.x) < b.w * 0.7 && p.y > b.y - 0.4 && p.y < b.y + 2.2);
        if (near) k.activeHand = near;
        // One that's parked: it's in your hand again (to carry to a fryer, or to pick one out of it).
        if (near && !near.held && ![...this.grips.values()].some((g) => g.kind === 'basket' && g.b === near)) {
          const off = k.grab(near, p.x, p.y);
          if (off) {
            this.grips.set(e.pointerId, { kind: 'basket', b: near, dx: off.dx, dy: off.dy, hist: [{ x: p.x, y: p.y, t: e.timeStamp }], x0: e.clientX, y0: e.clientY, t0: e.timeStamp, moved: false });
            haptic(6);
            return;
          }
        }
      }
      if (k.scene === 'pass') {
        // One stage: touch the fryers and you're back at the fryers (whatever's in the bowl waits);
        // the stage picks this same touch up.
        if (k.stage && !k.handAt(p.x, p.y) && !k.bowlAt(p.x, p.y) && !k.shakerAt(p.x, p.y) && (this.slotAt?.(e.clientX, e.clientY) ?? null) !== null && !k.pickable(p.x, p.y)) {
          this.letGoAll();
          k.leavePass();
          return;
        }
        this.passDown(e, p.x, p.y);
        return;
      }
      // Freezer: each finger can hold its own basket.
      const b = k.handAt(p.x, p.y);
      if (b) {
        const off = k.grab(b, p.x, p.y);
        if (off) {
          this.grips.set(e.pointerId, { kind: 'basket', b, dx: off.dx, dy: off.dy, hist: [{ x: p.x, y: p.y, t: e.timeStamp }], x0: e.clientX, y0: e.clientY, t0: e.timeStamp, moved: false });
          haptic(6);
          return;
        }
      }
      if (k.freezerGeo) {
        const g = k.freezerGeo;
        let best = -1;
        let bestD = Infinity;
        // The whole bin is the button: the tub, its lid, and a finger's width around it. (With two
        // rows the front row is checked last, so it wins where they overlap.)
        const tall = 1.55 * FREEZER.bagScale + 0.45;
        g.bagX.forEach((x, i) => {
          const y = g.bagYs?.[i] ?? g.bagY;
          const d = Math.abs(p.x - x);
          if (p.y > y - 0.8 && p.y < y + tall && d < FREEZER.bagReach && d <= bestD + 0.2) [best, bestD] = [i, d];
        });
        if (best >= 0) {
          this.lastBagTap = performance.now();
          if (FREEZER.parkBaskets && !k.hands.length && k.freezerGeo) {
            const g2 = k.freezerGeo;
            for (let s = 0; s < k.slots.length && !k.hands.length; s++) {
              const nb = k.takeFromBar(s, 0, 0);
              if (!nb) continue;
              k.grab(nb, nb.x, nb.y);
              k.moveHand(nb, 0, g2.bagY + (g2.rowLift ?? 0) + FREEZER.parkAbove);
              k.release(nb, 0, 0);
              k.activeHand = nb;
            }
          }
          if (FREEZER.grab) return this.grab.press(best, e);
          // The plunger: a tap drops one into the shooter lane; held, they keep coming. One food at a time.
          if (FREEZER.plunger) {
            if (this.lane.n && this.lane.bin !== best) {
              k.say('Launch what’s in the lane first');
              return;
            }
            if (this.lane.n >= FREEZER.handMax) return;
            this.lane = { bin: best, n: this.lane.n + 1 };
            this.stream = { bin: best, id: e.pointerId, next: performance.now() + FREEZER.streamAfter * 1000 };
            this.bagSquash[best] = 1;
            this.binOpenUntil[best] = performance.now() + FREEZER.binLidSeconds * 1000;
            sfx.catch(this.lane.n);
            haptic(5);
            return;
          }
          // The toss: this press is a hand going into the bin. Nothing flies until you let go.
          if (FREEZER.sling) {
            this.sling = { bin: best, id: e.pointerId, n: 1, next: performance.now() + FREEZER.gatherEvery * 1000, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
            this.bagSquash[best] = 1;
            this.binOpenUntil[best] = performance.now() + 60000;
            sfx.catch(1);
            haptic(5);
            return;
          }
          if (k.tapBag(best)) {
            // (Held down, it keeps coming.)
            this.stream = { bin: best, id: e.pointerId, next: performance.now() + FREEZER.streamAfter * 1000 };
            this.bagSquash[best] = 1;
            // Its lid comes off and stands in front while you're pulling from it.
            this.binOpenUntil[best] = performance.now() + FREEZER.binLidSeconds * 1000;
            haptic(5);
          }
          return;
        }
      }
      // One stage: the lid standing open behind the bins is what you push to shut the freezer.
      // (It starts well clear of the bins, so reaching for one never shuts it.)
      if (k.stage && k.freezerGeo && p.y > k.freezerGeo.bagY + (k.freezerGeo.rowLift ?? 0) + 1.55 * FREEZER.bagScale + 0.75 && p.y < k.freezerGeo.bagY + 2.0 + this.lidLen) {
        // Not while ravs are in the air (a fast run of taps on the bins can stray up onto the lid).
        // (Even with ravs in the air: shut it and catch them after. Only a touch right on the heels
        // of a bin tap is ignored, as a slip.)
        if (performance.now() - this.lastBagTap > 350) {
          k.leaveFreezer();
          haptic(10);
        }
        return;
      }
      // A basket on its bar, up on the fryers: grab it and it's in your hand. One you lowered into
      // the oil too soon comes back the same way.
      const oil = this.oilAt?.(e.clientX, e.clientY) ?? null;
      const slot = this.slotAt?.(e.clientX, e.clientY) ?? null;
      // A basket in the oil that's past topping up is the fryer's business: that touch pulls it.
      if (oil !== null && k.slots[oil]?.at(-1)?.ravs.some((r) => r.cooked > FREEZER.topUpMax)) return;
      const nb = (oil !== null ? k.takeFromOil(oil) : null) ?? (slot === null ? null : k.takeFromBar(slot, p.x, p.y));
      const off = nb ? k.grab(nb, p.x, p.y) : null;
      if (nb && off) {
        k.activeHand = nb;
        this.grips.set(e.pointerId, { kind: 'basket', b: nb, dx: off.dx, dy: off.dy, hist: [{ x: p.x, y: p.y, t: e.timeStamp }], x0: e.clientX, y0: e.clientY, t0: e.timeStamp, moved: true });
        haptic(8);
      }
    });
    c.addEventListener('pointermove', (e) => {
      if (this.topMode) return this.top.move(e);
      if (this.grab.move(e)) return;
      if (this.sling?.id === e.pointerId) {
        this.sling.x = e.clientX;
        this.sling.y = e.clientY;
        return;
      }
      if (this.scoop?.id === e.pointerId) {
        this.scoop.x = e.clientX;
        this.scoop.y = e.clientY;
        return;
      }
      const g = this.grips.get(e.pointerId);
      if (!g) return;
      const p = this.worldAt(e.clientX / window.innerWidth, e.clientY / window.innerHeight);
      const k = this.k;
      switch (g.kind) {
        case 'basket':
          if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) > 10) g.moved = true;
          k.moveHand(g.b, p.x + g.dx, p.y + g.dy);
          // Only dessert pours straight from the basket into its box; everything else goes through the bowl.
          if (k.scene === 'pass' && g.b.flavor === 'gooey') this.tip(g, g.b, e);
          g.hist.push({ x: p.x, y: p.y, t: e.timeStamp });
          while (g.hist.length > 2 && e.timeStamp - (g.hist[0]?.t ?? 0) > 160) g.hist.shift();
          break;
        case 'rav':
          k.moveRav(g.r, p.x + g.dx, p.y + g.dy);
          this.hoverBox?.(this.boxUnder?.(e.clientX, e.clientY) ?? null);
          break;
        case 'bowl':
          k.moveBowl(p.x + g.dx, p.y + g.dy);
          this.tip(g, 'bowl', e);
          break;
        case 'shaker': {
          const y = p.y + g.dy;
          k.moveShaker(p.x + g.dx, y);
          g.moved = true;
          // A shake is a down-stroke that turns back up.
          const dir = Math.sign(y - g.lastY);
          if (dir && dir !== g.dir) {
            if (g.dir < 0 && g.turnY - g.lastY > PASS.shakeStroke) this.shake();
            g.dir = dir;
            g.turnY = g.lastY;
          }
          g.lastY = y;
          break;
        }
        case 'box':
          if (p.y - g.y0 > BOX.serveSwipe) {
            this.grips.delete(e.pointerId);
            k.serve(g.box);
            haptic(14);
          }
          break;
      }
    });
    const end = (e: PointerEvent) => {
      if (this.grab.up(e)) return;
      if (this.stream?.id === e.pointerId) this.stream = null;
      if (this.scoop?.id === e.pointerId) {
        const sc = this.scoop;
        this.scoop = null;
        this.hoverBox?.(null);
        if (sc.box && sc.n > 0) {
          if (this.k.scoopToBox(sc.box, sc.n)) {
            sfx.toss();
            haptic(10 + sc.n);
          }
        } else this.k.say(this.k.board.some((bx) => bx.mode === 'ready' && bx.prepped) ? 'Drag from the bowl to the box they’re for' : 'Set out a box first');
        return;
      }
      if (this.sling?.id === e.pointerId) {
        const s = this.sling;
        this.sling = null;
        const k = this.k;
        this.binOpenUntil[s.bin] = performance.now() + FREEZER.binLidSeconds * 1000;
        const sa = this.slingAim(s);
        const aiming = sa.armed;
        if (FREEZER.flick) s.n = aiming ? FREEZER.flickHandful : 1;
        // A handful, pulled back and let go: you've got it. A lone tap gets told there's more to it.
        if (aiming && s.n > 1) this.slingLearned = true;
        else if (!this.slingLearned) this.k.say(FREEZER.flick ? `Flick up from the bin to toss ${FREEZER.flickHandful}. A tap tosses one` : 'Press the bin and pull back: the further you pull, the more you grab');
        let aim: { x: number; y: number } | null = null;
        if (aiming) {
          // The basket the arc ends on is the one they're for: it's out and loading. No basket there, and they land on the floor.
          const slot = sa.slot;
          const there = slot === null ? null : (k.hands.find((b) => b.home === slot) ?? k.takeFromBar(slot, 0, 0));
          if (there) {
            k.activeHand = there;
            aim = { x: there.x, y: there.y + 0.72 };
          } else aim = this.worldAt(sa.sx / window.innerWidth, sa.sy / window.innerHeight);
        } else if (!k.hands.length) {
          for (let sl = 0; sl < k.slots.length && !k.hands.length; sl++) {
            const nb = k.takeFromBar(sl, 0, 0);
            if (nb) k.activeHand = nb;
          }
        }
        // No basket to catch them (they're all in the oil, or full of something cooked): say so, and keep the ravs.
        if (!k.hands.length) {
          k.say('No free basket: drop one in a fryer or wait for one to come back');
          return;
        }
        if (k.tossHandful(s.bin, s.n, aim)) {
          sfx.toss();
          haptic(10 + s.n);
        }
        return;
      }
      if (this.topMode) return this.top.up(e);
      const g = this.grips.get(e.pointerId);
      if (!g) return;
      this.grips.delete(e.pointerId);
      const k = this.k;
      switch (g.kind) {
        case 'basket': {
          // Freezer: a tap (no drag) on a basket picks out the rav under your finger.
          if (k.scene === 'freezer' && !g.moved && e.timeStamp - g.t0 < STATION.tapMs) {
            g.b.held = false;
            const p = this.worldAt(e.clientX / window.innerWidth, e.clientY / window.innerHeight);
            const r = k.ravAt(g.b, p.x, p.y);
            if (r) {
              k.pickOut(g.b, r);
              haptic(8);
            }
            // (It stays out: a tap chooses it, or takes one back out of it. It goes on its bar when you shut the lid.)
            if (!FREEZER.parkBaskets) k.returnToBar(g.b);
            return;
          }
          if (g.pour) {
            k.endPour();
            this.hoverBox?.(null);
          }
          const v = velocity(g.hist, e.timeStamp);
          const had = g.b.ravs.length;
          k.release(g.b, v.vx, v.vy);
          // Freezer: let go down in a fryer and it's in the oil; anywhere else it goes back on its bar.
          const oil = k.scene === 'freezer' && had ? (this.oilSlotFor?.(g.b.x, g.b.y) ?? null) : null;
          if (oil !== null && k.handToOil(g.b, oil)) haptic(14);
          else if (!(FREEZER.parkBaskets && k.scene === 'freezer')) k.returnToBar(g.b);
          if (had && !g.b.ravs.length) haptic(12);
          break;
        }
        case 'rav': {
          const box = this.boxUnder?.(e.clientX, e.clientY) ?? null;
          this.hoverBox?.(null);
          if (box && k.ravInto(g.r, box)) haptic(8);
          else k.dropRav(g.r);
          haptic(4);
          break;
        }
        case 'bowl':
          // Let go: it rights itself (stop pouring) and goes back to its spot.
          k.endPour();
          this.hoverBox?.(null);
          k.releaseBowl();
          break;
        case 'shaker':
          // Classic: a tap on the shaker is a shake. On the stage it stands over the bowl, so you have to actually shake it.
          if (!g.moved) this.shake();
          k.shaker.held = false;
          if (k.passGeo) k.moveShaker(k.passGeo.shakerX, k.passGeo.shakerY);
          break;
        case 'box': {
          // A tap on an empty box (no swipe): Sharpie it.
          const p = this.worldAt(e.clientX / window.innerWidth, e.clientY / window.innerHeight);
          const tap = Math.abs(p.y - g.y0) < 0.3 && e.timeStamp - g.t0 < STATION.tapMs;
          if (tap && g.box.ravs.length) this.onBoxFocus?.(g.box);
          else if (tap && g.box.prepped) this.onBoxTap?.(g.box);
          break;
        }
      }
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
  }

  /**
   * Over a box on the table with the bowl (or a basket): pull down to tip it in. The further you pull
   * past where you got there, the more it tips and the faster they come; ease back up to stop.
   */
  private tip(g: { pour?: Pour }, from: 'bowl' | Basket, e: PointerEvent) {
    const k = this.k;
    const has = from === 'bowl' ? k.bowl.ravs.length : from.ravs.length;
    if (k.stage) {
      // One stage: hold the bowl (or the dessert basket) over a box and it tips and pours, one at a
      // time; take it away to stop. Where the bowl is decides, not where your finger is.
      const at = from === 'bowl' ? this.project(k.bowl.x, k.bowl.y) : this.project(from.x, from.y);
      const box = has ? (this.boxUnder?.(at.x, at.y) ?? null) : null;
      if (!box && g.pour) k.tipInto(null, from, 0);
      g.pour = box ? { box, y0: e.clientY } : undefined;
      if (box) k.tipInto(box, from, 1);
      this.hoverBox?.(box);
      return;
    }
    let box = has ? (this.boxUnder?.(e.clientX, e.clientY) ?? null) : null;
    // Pulled down past the box, you're still pouring into it.
    if (!box && g.pour && e.clientY > g.pour.y0) box = g.pour.box;
    if (!box) {
      if (g.pour) k.tipInto(null, from, 0);
      g.pour = undefined;
      this.hoverBox?.(null);
      return;
    }
    if (!g.pour || g.pour.box !== box) g.pour = { box, y0: e.clientY };
    k.tipInto(box, from, (e.clientY - g.pour.y0) / PLATE.boxPourPull);
    this.hoverBox?.(box);
  }

  private shake() {
    this.k.shakeSalt();
    haptic(4);
  }

  /**
   * At the pass, a touch takes the first thing under it. Pouring is two-handed like the line:
   * basket in one thumb (by its body or handle), bowl in the other (anywhere, while there's a basket to pour).
   */
  private passDown(e: PointerEvent, x: number, y: number) {
    const k = this.k;
    const id = e.pointerId;
    const startBasket = (b: Basket) => {
      const off = k.grab(b, x, y);
      if (!off) return false;
      this.grips.set(id, { kind: 'basket', b, dx: off.dx, dy: off.dy, hist: [{ x, y, t: e.timeStamp }], x0: e.clientX, y0: e.clientY, t0: e.timeStamp, moved: false });
      haptic(6);
      return true;
    };
    for (const b of k.hands) {
      if (b.held || !b.ravs.length || b.flavor === 'gooey') continue;
      const hx = x - (b.x + b.w / 2);
      const hy = y - (b.y + b.wall);
      const onHandle = hx > -0.25 && hx < 1.3 && hy > -0.5 && hy < 1.3;
      const onBody = Math.abs(x - b.x) < b.w / 2 + 0.3 && y > b.y - 0.6 && y < b.top + 0.6;
      if ((onHandle || onBody) && startBasket(b)) return;
    }
    if (k.hands.some((b) => b.ravs.length && b.flavor !== 'gooey') && k.bowlAt(x, y) && (!k.bowl.held || k.bowlReturning)) {
      const off = k.grabBowl(x, y);
      this.grips.set(id, { kind: 'bowl', dx: off.dx, dy: off.dy });
      haptic(6);
      return;
    }
    for (const b of k.hands) {
      const hx = x - (b.x + b.w / 2);
      const hy = y - (b.y + b.wall);
      if (!b.held && hx > -0.25 && hx < 1.3 && hy > -0.5 && hy < 1.3 && startBasket(b)) return;
    }
    if (k.shakerAt(x, y) && !k.shaker.held) {
      k.shaker.held = true;
      this.grips.set(id, { kind: 'shaker', dx: k.shaker.x - x, dy: k.shaker.y - y, lastY: k.shaker.y, dir: 0, turnY: k.shaker.y, moved: false });
      haptic(5);
      return;
    }
    // Salted and tossed: a press on the bowl is a hand going in for some. Pull back for how many; they go to the box across from the pull.
    if (PLATE.scoop && k.bowl.ravs.length && k.bowlReady() && k.bowlAt(x, y) && !k.hands.some((b) => b.ravs.length)) {
      const sp = this.project(x, y);
      this.scoop = { id, x0: sp.x, y0: sp.y, x: sp.x, y: sp.y, n: 0, box: null };
      haptic(6);
      return;
    }
    // Until the bowl is salted and tossed, a touch on it is for the bowl. After that, touch a rav and
    // you've got that rav; touch the bowl anywhere else and you've got the bowl.
    if (k.bowl.ravs.length && !k.bowlReady() && k.bowlAt(x, y) && (!k.bowl.held || k.bowlReturning)) {
      const off = k.grabBowl(x, y);
      this.grips.set(id, { kind: 'bowl', dx: off.dx, dy: off.dy });
      haptic(6);
      return;
    }
    // One stage: a touch on the bowl is the bowl. Single ravs move with the tongs, not by accident.
    const r = k.stage ? null : k.pickRav(x, y);
    if (r) {
      this.grips.set(id, { kind: 'rav', r, dx: r.x - x, dy: r.y - y + PASS.liftRav });
      k.moveRav(r, r.x, r.y + PASS.liftRav);
      haptic(5);
      return;
    }
    const b = k.handAt(x, y);
    if (b) {
      const off = k.grab(b, x, y);
      if (off) {
        this.grips.set(id, { kind: 'basket', b, dx: off.dx, dy: off.dy, hist: [{ x, y, t: e.timeStamp }], x0: e.clientX, y0: e.clientY, t0: e.timeStamp, moved: false });
        haptic(6);
        return;
      }
    }
    if (k.bowlAt(x, y) && (!k.bowl.held || k.bowlReturning)) {
      const off = k.grabBowl(x, y);
      this.grips.set(id, { kind: 'bowl', dx: off.dx, dy: off.dy });
      haptic(6);
      return;
    }
  }

  handle(ev: KitchenEvent) {
    switch (ev.type) {
      case 'scene':
        // One stage: arriving at the bowl, whatever your fingers already have hold of stays held.
        if (!(this.k.stage && ev.scene === 'pass')) this.letGoAll();
        if (ev.scene !== 'station' && ev.scene !== 'expo') this.layout();
        if (ev.scene === 'freezer') sfx.freezerOpen();
        if (ev.scene === 'freezer' && this.freezerView === 'top') this.top.enter();
        else this.top.leave();
        break;
      case 'launch':
        sfx.launch();
        this.particles.burst(ev.x, ev.y, 5, FROST, 1.5, 0.05, 1);
        break;
      case 'catch': {
        sfx.catch(ev.into === 'bowl' ? Math.min(ev.count, 8) * 0.3 : ev.count);
        // In the freezer, every catch counts up over the basket.
        if (this.k.scene === 'freezer' && ev.into === 'basket' && !this.topMode) {
          const p = this.project(ev.x, ev.y + 0.9);
          pop(String(ev.count), p.x, p.y);
        }
        break;
      }
      case 'volley':
        if (ev.caught === ev.count) {
          sfx.perfect();
          haptic(18);
          // Caught them all AND landed the count: one stamp that says both.
          if (performance.now() - this.nailedAt < 1500) stamp(STAMPS.allCaught.title.replace('{n}', String(ev.count)), STAMPS.bothLine, 'green');
          else stampFrom(STAMPS.allCaught, { n: ev.count });
          for (const c of CONFETTI) this.particles.burst(0, 0, 10, c, 7, 0.07, -9);
        }
        break;
      case 'nailed':
        this.nailedAt = performance.now();
        sfx.perfect();
        haptic(14);
        stampFrom(STAMPS.nailed, { n: ev.count, flavor: FLAVORS[ev.flavor].short }, 'green');
        break;
      case 'rim':
      case 'spill':
        sfx.rim();
        break;
      case 'dead':
        sfx.splat();
        this.particles.burst(ev.x, ev.y, 12, CRUMB, 3, 0.05, -16);
        break;
      case 'freezerShut':
        sfx.freezerShut();
        break;
      case 'freezerBeep':
        sfx.freezerBeep();
        break;
      case 'toss':
      case 'dump':
        sfx.toss();
        this.dumpT = 0;
        break;
      case 'salt':
        this.particles.sprinkle(ev.x, ev.y, 10, SALT);
        sfx.rim();
        if (ev.ready) haptic(10);
        break;
      case 'placed':
        sfx.catch(2);
        break;
      case 'pourIn': {
        // A rav arcs from the lip down into the box.
        const k = this.k;
        const src = ev.from === 'bowl' ? this.project(k.bowl.x - k.bowl.w * 0.3, k.bowl.top) : (() => { const b = k.hands.find((h) => k.pourFrom === h); return b ? this.project(b.x - b.w / 2, b.top) : null; })();
        const r = this.boxRect?.(ev.boxId);
        if (src && r) plop(this.dom, src, { x: r.left + r.width * (0.3 + Math.random() * 0.4), y: r.top + r.height * 0.55 }, FLAVORS[ev.flavor].tint);
        sfx.catch(1);
        haptic(4);
        break;
      }
      case 'onCount':
        stampFrom(STAMPS.onCount, { n: ev.count }, 'green');
        sfx.perfect();
        haptic(14);
        break;
      case 'overCount':
        if (ev.over > 1) stampFrom(STAMPS.tooMany, { n: ev.over }, 'red');
        break;
      case 'pickout':
        sfx.pull();
        this.particles.burst(ev.x, ev.y, 6, ev.wasted ? CRUMB : FROST, 2, 0.05, -6);
        break;
      case 'served':
        if (ev.quality === 'perfect') sfx.perfect();
        else sfx.ok();
        break;
      case 'rejected':
        sfx.reject();
        break;
      default:
        break;
    }
  }

  // ---------- Frame ----------

  render(renderer: THREE.WebGLRenderer, dt: number) {
    const k = this.k;
    const inPass = k.scene === 'pass';
    const t = k.world.time;
    this.freezerBar.hidden = inPass || k.stage; // one stage: the freezer's own front is the button
    this.passBar.hidden = !inPass || k.stage; // one stage: no mode bar, you're still at the fryers
    // One stage: this view also draws the bowl and shaker while you're just at the fryers.
    this.fixtures.visible = k.scene !== 'station';
    if (k.scene !== 'freezer') for (const b of this.bags) b.visible = false;
    // A bin held down keeps firing, an eighth note apart: let go on the number.
    if (this.stream) {
      if (k.scene !== 'freezer' || k.phase !== 'playing') this.stream = null;
      else if (performance.now() >= this.stream.next && FREEZER.plunger) {
        this.stream.next += FREEZER.streamEvery * 1000;
        if (this.lane.bin === this.stream.bin && this.lane.n < FREEZER.handMax) {
          this.lane.n++;
          this.bagSquash[this.stream.bin] = 1;
          this.binOpenUntil[this.stream.bin] = performance.now() + FREEZER.binLidSeconds * 1000;
          sfx.catch(this.lane.n);
        }
      } else if (performance.now() >= this.stream.next) {
        this.stream.next += FREEZER.streamEvery * 1000;
        if (k.tapBag(this.stream.bin)) {
          this.bagSquash[this.stream.bin] = 1;
          this.binOpenUntil[this.stream.bin] = performance.now() + FREEZER.binLidSeconds * 1000;
        }
      }
    }
    // The plunger and its lane.
    const plOn = FREEZER.plunger && k.scene === 'freezer' && !k.freezerLeaving && k.phase === 'playing';
    if (this.plungerEl.hidden === plOn) this.plungerEl.hidden = !plOn;
    if (!plOn && (this.lane.n || this.pull)) {
      this.lane = { bin: -1, n: 0 };
      this.pull = null;
    }
    let ringAt: { x: number; y: number } | null = null;
    if (plOn) {
      if (this.laneShown !== this.lane.n) {
        this.laneShown = this.lane.n;
        const chute = this.plungerEl.firstElementChild;
        const tint = FLAVORS[SHIFT_FLAVORS[this.lane.bin] ?? 'beef'].tint;
        if (chute) chute.innerHTML = Array.from({ length: this.lane.n }, () => `<s style="background:${tint}"></s>`).join('');
        const want = this.lane.n ? k.handTarget(this.lane.bin) : 0;
        this.plungerEl.dataset.n = this.lane.n ? String(this.lane.n) : '';
        this.plungerEl.classList.toggle('hit', !!want && this.lane.n === want);
        this.plungerEl.classList.toggle('over', !!want && this.lane.n > want);
        this.plungerEl.classList.toggle('loaded', this.lane.n > 0);
      }
      const power = this.pull?.power ?? 0;
      this.plungerEl.style.setProperty('--pull', `${power * FREEZER.plungerPull}px`);
      this.plungerEl.classList.toggle('pulling', !!this.pull);
      if (this.pull) {
        const lanes = [...k.hands].sort((a, b) => a.x - b.x);
        const to = lanes[Math.min(lanes.length - 1, this.pull.target)];
        if (to && this.pull.power >= FREEZER.plungerMin) ringAt = this.project(to.x, to.y + 0.9);
      }
    }
    // A basket dumped into the bowl: it swings in over the rim, tips, the ravs pour out, and it's whisked away.
    if (this.dumpT >= 0) {
      if (!this.dumpGhost) {
        const pivot = new THREE.Group();
        const m = stageBasketModel(BASKET.width, BASKET.wall, 1.9, STAGE.taper);
        m.position.set(0, -BASKET.wall / 2, 0);
        pivot.add(m);
        this.dumpGhost = pivot;
        this.scene.add(pivot);
      }
      this.dumpT += dt;
      const f = this.dumpT / PASS.dumpSeconds;
      const gh = this.dumpGhost;
      gh.visible = f < 1 && k.scene === 'pass';
      const tip = Math.min(1, f / 0.3);
      const away = Math.max(0, (f - 0.7) / 0.3);
      const e = tip * tip * (3 - 2 * tip);
      // (Mouth toward the bowl's middle, a little jiggle while they pour.)
      // (It comes in from the fryer's side, so it's on the screen: the bowl sits at the left edge.)
      gh.rotation.z = e * 2.25 + (f > 0.3 && f < 0.7 ? Math.sin(this.dumpT * 38) * 0.06 : 0);
      gh.position.set(k.bowl.x + k.bowl.w * 0.75 - e * k.bowl.w * 0.25 + away * 2.4, k.bowl.y + 3.3 + (1 - e) * 0.8 + away * 1.6, 0.6);
      if (f >= 1) this.dumpT = -1;
    } else if (this.dumpGhost?.visible) this.dumpGhost.visible = false;
    // The grab: the big food, the grip's number, the cold air.
    this.grab.update(dt);
    const inFreezer = k.scene === 'freezer' && k.phase === 'playing' && !k.freezerLeaving;
    // (Swipe was chosen, 2026-12-02: the try-the-other-one chip only shows when FREEZER.grabChoice is on.)
    const chip = !!FREEZER.grab && FREEZER.grabChoice && inFreezer;
    if (this.grabChip.hidden === chip) this.grabChip.hidden = !chip;
    const foggy = k.scene === 'freezer' && this.chestOpen > 0.3;
    if (this.fogEl.hidden === foggy) this.fogEl.hidden = !foggy;
    if (foggy && k.freezerGeo) {
      const fp = this.project(0, k.freezerGeo.bagY + 4.2);
      this.fogEl.style.transform = `translate(0, ${fp.y}px)`;
    }
    const gi = FREEZER.grab ? this.grab.gripInfo() : null;
    // The handful: it grows while you hold, and once you drag an arc shows where it'll land.
    const sg = this.sling;
    if (sg && (k.scene !== 'freezer' || k.phase !== 'playing')) this.sling = null;
    const hold = this.sling;
    this.handTag.hidden = !hold;
    let dots = 0;
    if (hold && k.freezerGeo) {
      const want = k.handTarget(hold.bin);
      // How many is how far you've pulled: nothing counts up on its own, and the order's number is a wide notch.
      // The notches are always in the same place: count from the pull, with a little stickiness at each edge.
      const dist = Math.hypot(hold.x - hold.x0, hold.y - hold.y0);
      const up = this.pullCount(dist - FREEZER.pullSticky);
      const down = this.pullCount(dist + FREEZER.pullSticky);
      const flickArmed = FREEZER.flick && hold.y - hold.y0 < -FREEZER.flickPx;
      const n = FREEZER.flick ? (flickArmed ? FREEZER.flickHandful : 1) : up > hold.n ? up : down < hold.n ? down : hold.n;
      // Markers along the pull for the usual amounts, so the distance for six (and ten) can be learned.
      const ux = dist > 10 ? (hold.x - hold.x0) / dist : 0;
      const uy = dist > 10 ? (hold.y - hold.y0) / dist : 1;
      const marks = this.slingFx.querySelectorAll<HTMLElement>('.pull-mark');
      FREEZER.pullMarks.forEach((m, i) => {
        const el2 = marks[i];
        if (!el2) return;
        const at = (this.pullEdge(m) + this.pullEdge(m + 1)) / 2;
        el2.textContent = String(m);
        el2.style.left = `${hold.x0 + ux * at + uy * 34}px`;
        el2.style.top = `${hold.y0 + uy * at - ux * 34}px`;
        el2.classList.toggle('want', m === want);
        el2.classList.toggle('on', m === n);
      });
      if (n !== hold.n) {
        hold.n = n;
        this.bagSquash[hold.bin] = 1;
        if (!FREEZER.flick) sfx.catch(n);
        haptic(n === want ? 14 : 4);
      }
      const text = FREEZER.flick ? `+${hold.n}` : String(hold.n);
      if (this.handTag.textContent !== text) this.handTag.textContent = text;
      // (Flicking: no number of its own. The basket's count is the number, and the ring says which basket.)
      if (FREEZER.flick) this.handTag.hidden = true;
      const cls = `count-tag hand ${want && hold.n === want ? 'hit' : want && hold.n > want ? 'over' : ''}`;
      if (this.handTag.className !== cls) this.handTag.className = cls;
      const sa = this.slingAim(hold);
      // The number rides at the reticle once you're aiming, so the count and the target are one glance (Dan, 2026-12-02:
      // "so the user isn't darting their eyes back and forth"); before that, beside the pouch where a thumb doesn't cover it.
      if (sa.armed) this.handTag.style.transform = `translate(-50%, -50%) translate(${Math.max(46, Math.min(window.innerWidth - 46, sa.sx))}px, ${sa.sy - 58}px)`;
      else this.handTag.style.transform = `translate(-50%, -50%) translate(${Math.max(46, Math.min(window.innerWidth - 46, hold.x + (hold.x > window.innerWidth / 2 ? -78 : 78)))}px, ${hold.y - 30}px)`;
      // The Arch stands on the bin you pressed, and the cup is under your finger.
      const g3 = k.freezerGeo;
      if (!FREEZER.flick && !this.archUp) {
        this.archUp = true;
        this.archSling.show(g3.bagX[hold.bin] ?? 0, (g3.bagYs?.[hold.bin] ?? g3.bagY) + FREEZER.archUp, 1.1);
      }
      const fw = this.worldAt(hold.x / window.innerWidth, hold.y / window.innerHeight);
      if (!FREEZER.flick) this.archSling.hold(dt, fw.x, fw.y, hold.n, want && hold.n === want ? 'hit' : want && hold.n > want ? 'over' : '');
      const tip = this.slingFx.children[0] as HTMLElement | undefined;
      if (tip) {
        const text = sa.armed ? (sa.slot === null ? 'NO BASKET THERE' : want && hold.n === want ? 'THAT’S IT · LET GO!' : 'LET GO!') : 'PULL BACK FOR MORE';
        if (tip.textContent !== text) tip.textContent = text;
        tip.style.left = `${Math.max(90, Math.min(window.innerWidth - 90, hold.x))}px`;
        // (Right over your finger, where you're looking.)
        tip.style.top = `${Math.max(70, hold.y - 96)}px`;
        tip.classList.toggle('go', sa.armed && sa.slot !== null);
      }
      if (sa.armed) {
        // The arc: from the bin, up as high as they fly, down to the finger.
        const g = k.freezerGeo;
        const x0 = g.bagX[hold.bin] ?? 0;
        const y0 = (g.bagYs?.[hold.bin] ?? g.bagY) + 0.8;
        const vy = Math.sqrt(2 * 22 * Math.max(1, (g.topY - g.bagY) * STAGE.hopTo));
        const to = this.worldAt(sa.sx / window.innerWidth, sa.sy / window.innerHeight);
        const tt = (vy + Math.sqrt(Math.max(0, vy * vy - 2 * 22 * (to.y - y0)))) / 22;
        const over = sa.slot !== null;
        for (const d of this.aimDots) {
          const f = (dots + 1) / this.aimDots.length;
          const t = tt * f;
          const sp = this.project(x0 + ((to.x - x0) * t) / tt, y0 + vy * t - 11 * t * t);
          d.hidden = false;
          d.classList.toggle('on', over);
          d.classList.toggle('end', dots === this.aimDots.length - 1);
          d.style.transform = `translate(-50%, -50%) translate(${sp.x}px, ${sp.y}px)`;
          dots++;
        }
      }
    }
    const fxOn = !!hold && !FREEZER.flick;
    if (this.slingFx.hidden === fxOn) this.slingFx.hidden = !fxOn;
    // The ghost hand, over the bin that's wanted: press and hold, pull back, let go. On a loop until you do it.
    const needs = k.scene === 'freezer' && !k.freezerLeaving && k.phase === 'playing' ? k.freezerNeeds() : [];
    const teach = FREEZER.sling && !this.slingLearned && !hold && !this.grab.busy && needs.every((n2) => n2.have === 0) && needs.length > 0 && !!k.freezerGeo && this.chestOpen > 0.9;
    if (this.coachEl.hidden === teach) this.coachEl.hidden = !teach;
    if (FREEZER.grab) {
      const u = this.coachEl.querySelector('u');
      const words = this.grab.mode === 'catch' ? (FREEZER.catchOne ? 'TAP THE TUB: ONE A TAP · CATCH IT IN THE BASKET' : 'TAP THE BIN · CATCH THEM IN THE BASKET') : this.grab.mode === 'swipe' ? 'TAP THE BIN · THEN SWIPE THROUGH THEM' : 'PRESS AND HOLD · LET GO ON THE NUMBER';
      if (u && u.textContent !== words) u.textContent = words;
    }
    if (teach && k.freezerGeo) {
      const bi = Math.max(0, SHIFT_FLAVORS.indexOf(needs[0]?.flavor ?? 'beef'));
      const sp = this.project(k.freezerGeo.bagX[bi] ?? 0, (k.freezerGeo.bagYs?.[bi] ?? k.freezerGeo.bagY) + 0.5);
      this.coachEl.style.transform = `translate(${sp.x}px, ${sp.y}px)`;
    }
    if (FREEZER.grab) {
      // (No apparatus: the hand is the apparatus.)
      if (this.archUp) {
        this.archUp = false;
        this.archBin = -1;
        this.archSling.release();
      }
      this.archSling.idle(dt);
      if (gi) {
        this.handTag.hidden = false;
        const text = gi.want ? `${gi.n}/${gi.want}` : String(gi.n);
        if (this.handTag.textContent !== text) this.handTag.textContent = text;
        const cls = `count-tag hand grip ${gi.want && gi.n === gi.want ? 'hit' : gi.want && gi.n > gi.want ? 'over' : ''}`;
        if (this.handTag.className !== cls) this.handTag.className = cls;
        this.handTag.style.transform = `translate(-50%, -50%) translate(${gi.x}px, ${gi.y - 100}px)`;
      }
    } else if (FREEZER.flick) {
      // The Arch stands over the bin that's wanted for as long as the freezer's open: that's where you flick from.
      const g4 = k.freezerGeo;
      const bi = needs.length && g4 && this.chestOpen > 0.9 ? Math.max(0, SHIFT_FLAVORS.indexOf(needs[0]?.flavor ?? 'beef')) : -1;
      if (bi >= 0 && g4 && bi !== this.archBin) {
        this.archBin = bi;
        this.archUp = true;
        this.archSling.show(g4.bagX[bi] ?? 0, (g4.bagYs?.[bi] ?? g4.bagY) + FREEZER.archUp, 1.1);
      } else if (bi < 0 && this.archUp) {
        this.archUp = false;
        this.archBin = -1;
        this.archSling.release();
      }
      if (this.archUp) this.archSling.hold(dt, this.archSling.group.position.x, this.archSling.group.position.y + FREEZER.archSize * 0.3, 0, '');
      else this.archSling.idle(dt);
    } else {
      // Let go (or put away): the band snaps back, the Arch twangs and sinks.
      if (!hold && this.archUp) {
        this.archUp = false;
        this.archSling.release();
      }
      if (!hold) this.archSling.idle(dt);
    }
    for (let i = dots; i < this.aimDots.length; i++) {
      const d = this.aimDots[i];
      if (d && !d.hidden) d.hidden = true;
    }
    // (The plunger's skill shot: a ring on the basket this much pull will hit.)
    const ring = this.aimDots[this.aimDots.length - 1];
    if (ringAt && ring) {
      ring.hidden = false;
      ring.className = 'aim-dot end on';
      ring.style.transform = `translate(-50%, -50%) translate(${ringAt.x}px, ${ringAt.y}px)`;
    }
    // The count, over the basket you're loading: big, gold on the number, red past it.
    const loading = k.scene === 'freezer' && !k.freezerLeaving ? k.loading : null;
    this.countTag.hidden = !loading;
    if (loading) {
      const c = k.countFor(loading);
      const state = !c.need ? 'idle' : c.have === c.need ? 'hit' : c.have > c.need ? 'over' : '';
      const text = c.need ? `${c.have}/${c.need}` : `${c.have}`;
      if (this.countTag.textContent !== text) {
        this.countTag.textContent = text;
        this.countTag.classList.remove('tick');
        void this.countTag.offsetWidth;
        this.countTag.classList.add('tick');
      }
      const cls = `count-tag tick ${state}`;
      if (this.countTag.dataset.state !== state) {
        this.countTag.dataset.state = state;
        this.countTag.className = cls;
      }
      const sp = this.project(loading.x, loading.y + 2.6);
      this.countTag.style.transform = `translate(-50%, -50%) translate(${sp.x}px, ${sp.y}px)`;
    }
    // At the bowl: salt it (the arrow's on the shaker), then toss it (the arrow's on the bowl).
    let passAt: { x: number; y: number; word: string } | null = null;
    if (k.scene === 'pass' && k.phase === 'playing' && k.bowl.ravs.length && !k.hands.some((b) => b.ravs.length) && k.bowlReady() && PLATE.scoop && !this.scoop && !document.body.classList.contains('box-focusing')) {
      const sp = this.project(k.bowl.x, k.bowl.top + 1.0);
      passAt = { x: sp.x, y: sp.y, word: 'DRAG TO THE BOX' };
    } else if (k.scene === 'pass' && k.phase === 'playing' && k.bowl.ravs.length && !k.hands.some((b) => b.ravs.length) && !k.bowlReady() && !document.body.classList.contains('box-focusing')) {
      if (!k.bowl.ravs.some((r) => r.salted) && k.saltCount < 1) {
        const sp = this.project(k.shaker.x, k.shaker.y + 1.5);
        passAt = { x: sp.x, y: sp.y, word: 'TAP: SALT' };
      } else {
        const sp = this.project(k.bowl.x, k.bowl.top + 1.0);
        passAt = { x: sp.x, y: sp.y, word: 'SHAKE THE BOWL' };
      }
    }
    if (this.passArrow.hidden === !!passAt) this.passArrow.hidden = !passAt;
    if (passAt) {
      this.passArrow.style.transform = `translate(${passAt.x}px, ${passAt.y}px)`;
      if (this.passArrow.dataset.word !== passAt.word) this.passArrow.dataset.word = passAt.word;
    }
    // The handful out of the bowl: the count is the pull (the slingshot's own distances), and the box is the one across from it.
    const sc = this.scoop;
    if (sc && (k.scene !== 'pass' || k.phase !== 'playing' || !k.bowl.ravs.length)) this.scoop = null;
    const sco = this.scoop;
    if (this.scoopTag.hidden === !!sco) this.scoopTag.hidden = !sco;
    if (sco) {
      const dx = sco.x - sco.x0;
      const dy = sco.y - sco.y0;
      const dist = Math.hypot(dx, dy);
      // The finger goes where the food goes: drag from the bowl to a box (or at it), and that box gets what it still needs.
      // (Dan, 2026-12-02: "Launching from the bowl to the box didn't make sense and I didn't like it".)
      let best: Box | null = null;
      let bestScore = -Infinity;
      let target = { x: sco.x0, y: sco.y0 };
      const open = k.board.filter((bx) => bx.mode === 'ready' && bx.prepped && k.boxNeed(bx) > 0);
      for (const bx of open) {
        const r = this.boxRect?.(bx.id);
        if (!r) continue;
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const over = sco.x > r.left - 24 && sco.x < r.right + 24 && sco.y > r.top - 24 && sco.y < r.bottom + 24;
        const bxX = cx - sco.x0;
        const bxY = cy - sco.y0;
        const toward = dist > FREEZER.aimPx ? (dx * bxX + dy * bxY) / (dist * (Math.hypot(bxX, bxY) || 1)) : -1;
        const score = over ? 2 : toward > 0.75 ? toward : -1;
        if (score > bestScore && score > 0) {
          bestScore = score;
          best = bx;
          target = { x: cx, y: cy };
        }
      }
      // (Not dragging anywhere, and there's only one box waiting: that's the one.)
      if (!best && dist <= FREEZER.aimPx && open.length === 1 && open[0]) {
        best = open[0];
        const r = this.boxRect?.(best.id);
        if (r) target = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }
      const n = best ? Math.min(k.bowl.ravs.length, k.boxNeed(best)) : 0;
      if (best !== sco.box) {
        sco.box = best;
        this.hoverBox?.(best);
      }
      if (n !== sco.n) {
        sco.n = n;
        if (n) sfx.catch(n);
        haptic(n ? 12 : 4);
      }
      const want = best ? k.boxNeed(best) : 0;
      const text = sco.n ? String(sco.n) : '→ BOX';
      if (this.scoopTag.textContent !== text) this.scoopTag.textContent = text;
      const cls = `count-tag hand ${want && sco.n === want ? 'hit' : want && sco.n > want ? 'over' : ''}`;
      if (this.scoopTag.className !== cls) this.scoopTag.className = cls;
      this.scoopTag.style.transform = `translate(-50%, -50%) translate(${Math.max(56, Math.min(window.innerWidth - 56, sco.x))}px, ${sco.y - 64}px)`;
      // A line of dots from the bowl to that box.
      this.aimDots.forEach((d, i) => {
        d.hidden = !best;
        if (!best) return;
        const f = (i + 1) / this.aimDots.length;
        const hop = Math.sin(f * Math.PI) * 46;
        d.className = `aim-dot on${i === this.aimDots.length - 1 ? ' end' : ''}`;
        d.style.transform = `translate(-50%, -50%) translate(${sco.x0 + (target.x - sco.x0) * f}px, ${sco.y0 + (target.y - sco.y0) * f - hop}px)`;
      });
    }
    // The NEED bar: flavor chips counting down as you catch.
    this.needBar.hidden = k.scene !== 'freezer';
    if (k.scene === 'freezer') {
      const needs = k.freezerNeeds();
      // Only when something's needed: the freezer bar glows for that, no need to say "nothing".
      this.needBar.hidden = !needs.length;
      const html = `<i>NEED</i>${needs.map((n) => `<b class="${n.have >= n.need ? 'done' : n.have > n.need ? 'over' : ''}" style="--tint:${FLAVORS[n.flavor].tint}">${Math.min(n.have, n.need)}/${n.need} ${FLAVORS[n.flavor].short}${n.have >= n.need ? ' ✓' : ''}</b>`).join('')}`;
      if (this.needBar.innerHTML !== html) this.needBar.innerHTML = html;
    }
    if (this.topMode) {
      this.updateDom();
      this.top.render(renderer, dt);
      return;
    }

    this.basketMeshes.forEach((m, i) => {
      const w = k.hands[i];
      m.visible = !!w;
      if (!w) return;
      m.position.set(w.x, w.y + w.wall / 2, -0.05 * i);
      const swing = w.held && !inPass ? THREE.MathUtils.clamp(-w.vx * 0.015, -0.25, 0.25) : 0;
      if (inPass) m.rotation.z = w.tilt * PLATE.tiltAngle;
      else m.rotation.z += (swing - m.rotation.z) * 0.3;
    });
    this.syncBins();
    const nowMs = performance.now();
    const drop = this.binDrop;
    const dropping = drop ? this.bags[drop.i] : null;
    if (drop && dropping) {
      if (this.k.scene === 'freezer' && this.chestOpen >= ARRIVE.binAfterOpen) drop.t += dt;
      const u = drop.t / ARRIVE.binSeconds;
      // It falls, lands with a thump (its lid jumps), and settles.
      const off = u < 1 ? ARRIVE.binHeight * (1 - u * u) : u < 1.6 ? ARRIVE.binBounce * Math.sin(((u - 1) / 0.6) * Math.PI) : 0;
      dropping.position.y += off - drop.off;
      drop.off = off;
      if (!drop.landed && u >= 1) {
        drop.landed = true;
        perc.kick(1);
        perc.tom(90, 0.8, 0.04);
        haptic(25);
        this.binOpenUntil[drop.i] = nowMs + 700;
      }
      if (u >= 1.6) this.binDrop = null;
    }
    this.bags.forEach((b, i) => {
      // The lid: off and standing in front while you're reaching in, back on when you've stopped.
      const lid = b.userData.lid as THREE.Object3D | undefined;
      if (lid) {
        const want = nowMs < (this.binOpenUntil[i] ?? 0) ? 1 : 0;
        const o = (this.binOpen[i] = (this.binOpen[i] ?? 0) + (want - (this.binOpen[i] ?? 0)) * Math.min(1, dt * 14));
        const e = o * o * (3 - 2 * o);
        lid.position.lerpVectors(b.userData.lidShut as THREE.Vector3, b.userData.lidOff as THREE.Vector3, e);
        lid.position.y += Math.sin(e * Math.PI) * 0.7;
        lid.rotation.x = e * 1.05;
      }
      const s = (this.bagSquash[i] = Math.max(0, (this.bagSquash[i] ?? 0) - dt * 6));
      b.scale.set(FREEZER.bagScale * (1 + 0.12 * s), FREEZER.bagScale * (1 - 0.16 * s), FREEZER.bagScale);
    });

    // One stage: the bowl and shaker are always there, the same objects whether or not you're pouring.
    const props = inPass || k.stage;
    const g0 = k.passGeo;
    if (k.stage && !inPass && g0) {
      // Resting on the table; the freezer sliding up over the table pushes them down out of the way.
      const duck = k.scene === 'freezer' && !k.freezerLeaving ? 1 : 0;
      this.propDuck += (duck - this.propDuck) * (1 - Math.exp(-dt * 9));
      const bw = k.bowl;
      bw.x = bw.px = bw.tx = g0.bowlX;
      bw.y = bw.py = bw.ty = g0.bowlY - this.propDuck * 7;
      bw.held = false;
      k.shaker.x = g0.shakerX;
      k.shaker.y = g0.shakerY - this.propDuck * 7;
      k.shaker.held = false;
    }
    this.bowl.visible = props;
    this.shaker.visible = props;
    if (props) {
      const bw = k.bowl;
      this.bowl.position.set(bw.x, bw.y, -0.1);
      this.bowl.rotation.z = -k.bowlDir * k.bowlTilt * PASS.bowlTiltAngle + THREE.MathUtils.clamp(-bw.vx * 0.02, -0.3, 0.3) * (1 - k.bowlTilt);
      this.bowlSalt.visible = k.bowlSalt > 0;
      this.shaker.position.set(k.shaker.x, k.shaker.y, 0.3);
      this.shaker.rotation.z = k.shaker.held ? Math.PI * 0.85 : 0;
    }
    this.syncBoxes(false);
    if (inPass) {
      const step = this.nextStep();
      if (step !== this.step) {
        // The big word for the next move at the pass.
        const cmd = SideView.PROMPTS[step];
        if (cmd) prompt(cmd[0], cmd[1]);
      }
      this.step = step;
      // Whatever you need next breathes a little.
      const pulse = 1 + 0.07 * Math.sin(t * 7);
      this.shaker.scale.setScalar(this.step === 'salt' && !k.shaker.held ? pulse : 1);
      const bs = this.step === 'toss' || this.step === 'box' ? pulse : 1;
      this.bowl.scale.set(bs, bs, 0.7 * bs);
    }

    this.ravs.begin();
    // (After begin: the ravs in the table's boxes are drawn here too.)
    if (k.stage) this.syncTableBoxes(t);
    for (const r of k.world.ravs) this.drawRav(r, r.x, r.y, t);
    this.basketMeshes.forEach((m, i) => {
      const w = k.hands[i];
      if (!w) return;
      // Ravs ride the basket's tilt, turning about its middle.
      const a = m.rotation.z;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      for (const r of w.ravs) {
        // Tipped, what's left slides down toward the spout.
        const s = Math.min(1, w.tilt * 1.6);
        // One stage: the basket narrows toward its floor, and what's in it sits inside that.
        const lx = (r.lx + (-w.w / 2 + halfOf(r).hx + 0.05 - r.lx) * s) * (k.stage ? STAGE.taper + (1 - STAGE.taper) * Math.min(1, Math.max(0, r.ly / w.wall)) : 1);
        const ly = r.ly - w.wall / 2;
        this.drawRav(r, m.position.x + lx * ca - ly * sa, m.position.y + lx * sa + ly * ca, t);
      }
    });
    if (props) {
      const ba = this.bowl.rotation.z;
      const bc = Math.cos(ba);
      const bs = Math.sin(ba);
      for (const r of k.bowl.ravs) {
        // Sit them in the middle of the bowl's depth so they read as inside it; tipped, they ride the tilt.
        // The bowl is round: ravs settle toward the middle and down into the belly.
        const lx = (r.lx + (k.bowlDir * (k.bowl.w / 2 - 0.3) - r.lx) * k.bowlTilt * 0.6) * 0.7;
        // (Heaped up toward the rim: the bowl is solid steel now, so what's in it has to show over the top.)
        const ly = PLATE.bowlHeap + (r.ly - 0.06) * 0.7 + Math.abs(lx) * 0.12;
        this.drawRav(r, k.bowl.x + lx * bc - ly * bs, k.bowl.y + lx * bs + ly * bc, t);
        const m = this.ravs.get(r);
        m.position.z = -0.1 + (m.userData.zj as number) * 0.6;
      }
      for (const r of k.heldRavs) {
        this.drawRav(r, r.x, r.y, t);
        const m = this.ravs.get(r);
        m.position.z = 0.6;
      }
    }
    this.ravs.end();

    this.particles.update(dt);
    this.updateDom();
    if (k.scene === 'freezer' && this.chestLid) {
      // The lid swings up and back as you open it.
      this.chestOpen = k.freezerLeaving ? Math.max(0, this.chestOpen - dt / FREEZER.lidSeconds) : Math.min(1, this.chestOpen + dt / FREEZER.lidSeconds);
      const e = 1 - (1 - this.chestOpen) ** 3;
      this.chestLid.rotation.x = -(k.stage ? STAGE.lidOpen : FREEZER.lidOpen) * e;
      // The whole chest slides up into frame as it opens, and back down as it shuts.
      const down = (1 - e) * this.chestDrop;
      if (this.chest) this.chest.position.y = this.chestY - down;
      // The dial on its front reads the freezer's temperature; in the red it shivers.
      const needle = this.chest?.userData.needle as THREE.Object3D | undefined;
      if (needle) {
        const hot = k.freezerTemp >= FREEZER.tempDanger;
        needle.rotation.z = (this.chest?.userData.sweep as (v: number) => number)(k.freezerTemp) + (hot ? Math.sin(performance.now() / 40) * 0.05 : 0);
      }
      // One stage: the bins sit up on a shelf in the chest, so their labels clear its front wall.
      for (const b of this.bags) b.position.y = this.chestY - down + (k.stage ? 0.3 : 0);
    }
    if (inPass || k.scene === 'freezer' || k.stage) {
      // Over the fryer scene main just drew.
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(this.scene, this.camera);
      renderer.autoClear = auto;
    } else renderer.render(this.scene, this.camera);
  }

  /** One styrofoam mesh per box on the table, rebuilt when the table resizes it. */
  private syncBoxes(show: boolean) {
    const k = this.k;
    const live = new Set<number>();
    if (show) {
      for (const bx of k.board) {
        live.add(bx.id);
        // The box you prepped, as you prepped it: paper, cups, and the lid in Sharpie.
        const ref = bx.labeled ? k.itemFor(bx) : null;
        const label = ref ? { name: ref.order.name ?? '', order: lidOrder(ref.item) } : undefined;
        const key = `${bx.w.toFixed(2)}|${bx.wax}|${bx.sauces.join()}|${label ? label.name + label.order : ''}`;
        let e = this.boxMeshes.get(bx.id);
        if (!e || e.key !== key) {
          if (e) this.scene.remove(e.g);
          e = { g: clamshellModel(bx.w, bx.wall, 1.1, { paper: !!bx.wax, cups: bx.sauces, bigCups: bigCupsFor(bx.size ?? (bx.w > 1.9 ? 'L' : 'M'), bx.sauces), label }), key };
          this.boxMeshes.set(bx.id, e);
          this.scene.add(e.g);
        }
        e.g.position.set(bx.x, bx.y, 0);
        e.g.rotation.z = bx.mode === 'serving' ? Math.min(0.3, bx.vy * 0.01) : 0;
      }
    }
    for (const [id, e] of this.boxMeshes) {
      if (live.has(id)) continue;
      this.scene.remove(e.g);
      dispose(e.g);
      this.boxMeshes.delete(id);
    }
  }

  /**
   * One stage: the boxes on the table are real boxes in this scene, set a little behind the bowl, so
   * the bowl and a basket pass in front of them and you watch the ravs land. Each one sits where its
   * spot on the table row is.
   */
  private syncTableBoxes(time: number) {
    const k = this.k;
    const live = new Set<number>();
    const vw = window.innerWidth;
    const span = this.worldAt(1, 0.8).x - this.worldAt(0, 0.8).x;
    const lift = Math.tan(THREE.MathUtils.degToRad(STAGE.tilt));
    const zb = -0.75;
    if (k.scene === 'station' || k.scene === 'pass' || this.propDuck > 0.02) {
      for (const bx of k.board) {
        if (bx.mode !== 'ready') continue;
        const r = this.boxRect?.(bx.id);
        if (!r || !r.width) continue;
        live.add(bx.id);
        const [w0, d0] = TABLE_BOX[bx.size ?? 'M'] ?? [1.7, 1.4];
        const s = Math.min(1, ((r.width / vw) * span * 0.94) / w0);
        const ref = k.itemFor(bx);
        const ink = LID_INK.get(bx.id);
        const label = ink || (bx.labeled && ref) ? { name: ref?.order.name ?? '', order: ref ? lidOrder(ref.item) : '', ink } : undefined;
        const cupSlots = ref ? saucesFor(ref.item).length : 0;
        const key = `t|${bx.size}|${(Math.round(s * 10) / 10).toFixed(1)}|${bx.wax}|${bx.sauces.join()}|${cupSlots}|${label ? label.name + label.order + (ink ? 'i' : '') : ''}`;
        let e = this.boxMeshes.get(bx.id);
        if (!e || e.key !== key) {
          if (e) {
            this.scene.remove(e.g);
            dispose(e.g);
          }
          e = { g: flatten(clamshellModel(w0 * s, 0.5 * s, d0 * s, { paper: !!bx.wax, cups: bx.sauces, cupSlots, bigCups: bigCupsFor(bx.size, bx.sauces), label, lidOpen: Math.PI * 0.6 })), key };
          this.boxMeshes.set(bx.id, e);
          this.scene.add(e.g);
        }
        const p = this.worldAt((r.left + r.width / 2) / vw, (r.bottom - r.height * 0.3) / window.innerHeight);
        const y = p.y + zb * lift - this.propDuck * 7;
        e.g.position.set(p.x, y, zb);
        e.g.rotation.z = 0;
        // What's in it, laid out across its floor.
        const cols = bx.ravs.length > 6 ? 4 : 3;
        bx.ravs.forEach((rv, i) => {
          const big = FLAVORS[rv.flavor].size > 1.2;
          const c = big ? 2 : cols;
          const gx = ((i % c) - (c - 1) / 2) * (big ? 0.62 : 0.4) * s;
          const gz = (Math.floor(i / c) - 0.6) * (big ? 0.55 : 0.36) * s;
          const m = this.ravs.get(rv);
          m.scale.multiplyScalar(s * 0.92);
          m.position.set(p.x + gx, y + 0.1 * s, zb + gz);
          m.rotation.set(0.05, ((m.userData.yaw as number) ?? 0) * 0.6, 0);
          void time;
        });
      }
    }
    for (const [id, e] of this.boxMeshes) {
      if (live.has(id)) continue;
      this.scene.remove(e.g);
      dispose(e.g);
      this.boxMeshes.delete(id);
    }
  }

  private drawRav(r: Rav, x: number, y: number, time: number) {
    const m = this.ravs.get(r);
    const { hy } = halfOf(r);
    if (r.state === 'dead') {
      const t = (time - r.diedAt) / RAV.deadLinger;
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.transparent = true;
      mat.opacity = Math.max(0, 1 - t * t);
      m.scale.y *= 0.55;
    }
    m.position.set(x, y - hy * 0.2, m.userData.zj as number);
    m.rotation.set(r.tumble * 0.6 + 0.08, (m.userData.yaw as number) + r.a * 0.3, r.a);
  }

  /** The next thing to do at the pass, in the order the line does it. */
  private nextStep(): SideView['step'] {
    const k = this.k;
    const basket = k.hands.find((b) => b.ravs.length);
    if (basket) return basket.flavor === 'gooey' ? 'tongs' : 'pour';
    const n = k.bowl.ravs.length;
    if (n) {
      const need = Math.ceil(Math.max(PLATE.saltMin, n * PLATE.saltPerRav));
      if (k.bowlSalt < need) return 'salt';
      if (k.bowlToss < PLATE.tossNeed) return 'toss';
      return 'box';
    }
    if (k.board.some((bx) => bx.mode === 'ready' && bx.ravs.length)) return 'serve';
    // A box that needs a sauce you're out of: go make it (hot marinara is made as you need it).
    for (const bx of k.board) {
      const ref = bx.mode === 'ready' && bx.prepped ? k.itemFor(bx) : null;
      const miss = ref ? saucesFor(ref.item).find((s) => !bx.sauces.includes(s) && !(k.cupStock[s] ?? 0)) : undefined;
      if (miss) {
        this.needSauce = miss;
        return 'sauce';
      }
    }
    if (k.unboxedItems().length && k.board.filter((bx) => bx.mode === 'ready').length < PLATE.tableMax) return 'prep';
    return 'done';
  }

  private static PROMPTS: Partial<Record<SideView['step'], [string, Gesture]>> = {
    pour: ['POUR!', 'drag'],
    tongs: ['INTO THE BOX!', 'pour'],
    salt: ['SALT!', 'shake'],
    toss: ['TOSS!', 'toss'],
    box: ['INTO THE BOX!', 'pour'],
  };

  private static HINTS: Record<SideView['step'], string> = {
    pour: 'Drag the basket over the bowl to dump it',
    tongs: 'Dessert skips the salt: hold the basket over its box to pour',
    salt: 'Grab the shaker and shake it over the bowl',
    toss: 'Toss them: slide the bowl side to side',
    box: 'Bring the bowl to a box and pull down to pour. Let go to stop',
    serve: 'Tap the box to set it and shut the lid',
    sauce: 'Out of {sauce}: tap its pan to make more',
    prep: 'Set out a box: tap a stack, drag paper and a cup in, tap the box to Sharpie it',
    done: 'All set. Back to the fryers',
  };

  private updateDom() {
    const k = this.k;
    const inPass = k.scene === 'pass';
    if (inPass) {
      const h = SideView.HINTS[this.step].replace('{sauce}', this.needSauce === 'marinara' ? 'hot marinara' : this.needSauce);
      if (this.passHint.textContent !== h) this.passHint.textContent = h;
    }
    this.tags.forEach((tag, i) => {
      const w = k.hands[i];
      if (!w || !w.ravs.length) {
        tag.hidden = true;
        return;
      }
      const p = (this.topMode ? this.top.tagAt(w) : null) ?? (inPass ? this.project(Math.min(w.x, 1.2), w.y - 0.4) : this.project(w.x, w.top + 0.5));
      const f = w.flavor;
      tag.hidden = false;
      tag.style.transform = `translate(-50%, -50%) translate(${p.x}px, ${p.y}px)`;
      const name = f === 'mixed' ? 'MIXED!' : f ? FLAVORS[f].short : '';
      tag.textContent = inPass ? (f === 'gooey' ? `${w.ravs.length} ${name} · no salt, straight to its box` : w.tilt > 0.1 ? `${w.ravs.length} ${name}` : `${w.ravs.length} ${name} · drag to the bowl`) : `${w.ravs.length} ${name}`;
      tag.classList.toggle('mixed', f === 'mixed');
      tag.style.setProperty('--tint', f && f !== 'mixed' ? FLAVORS[f].tint : '#b5372b');
    });

    // The bowl: what's in it, and whether it's salted and tossed yet.
    const n = k.bowl.ravs.length;
    this.bowlLabel.hidden = !inPass || !n;
    if (inPass && n) {
      const p = this.project(k.bowl.x, k.bowl.y - 0.45);
      // Kept on screen: the bowl sits near the left edge on the stage.
      const half = (this.bowlLabel.offsetWidth || 160) / 2 + 6;
      this.bowlLabel.style.transform = `translate(-50%, -50%) translate(${Math.max(half, p.x)}px, ${p.y}px)`;
      const need = Math.ceil(Math.max(PLATE.saltMin, n * PLATE.saltPerRav));
      const salt = Math.min(need, k.bowlSalt);
      const toss = Math.min(100, Math.round((k.bowlToss / PLATE.tossNeed) * 100));
      const html = k.bowlReady()
        ? `<b>${n} · salted ✓</b>`
        : `<b>${n}</b> in the bowl · salt ${salt}/${need} · toss ${toss}%`;
      if (this.bowlLabel.innerHTML !== html) this.bowlLabel.innerHTML = html;
      this.bowlLabel.classList.toggle('ready', k.bowlReady());
    }

    // The boxes are the real ones on the table row now: no floating labels at the pass.
    const live = new Set<number>();
    for (const [id, tag] of this.boxLabels) {
      if (live.has(id)) continue;
      tag.remove();
      this.boxLabels.delete(id);
    }
  }
}

function velocity(hist: { x: number; y: number; t: number }[], now: number) {
  const last = hist[hist.length - 1];
  if (!last || now - last.t > 90) return { vx: 0, vy: 0 };
  let first = last;
  for (let i = hist.length - 1; i >= 0; i--) {
    const h = hist[i];
    if (!h) continue;
    first = h;
    if (last.t - h.t > 80) break;
  }
  const dt = (last.t - first.t) / 1000;
  if (dt < 0.008) return { vx: 0, vy: 0 };
  return { vx: (last.x - first.x) / dt, vy: (last.y - first.y) / dt };
}

/** A rav's little arc from the bowl's lip into a box on the table. */
function plop(parent: HTMLElement, a: { x: number; y: number }, b: { x: number; y: number }, tint: string) {
  const e = el('div', 'rav-plop', parent);
  e.style.setProperty('--tint', tint);
  e.style.transform = `translate(${a.x}px, ${a.y}px)`;
  const mid = { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 30 };
  e.animate(
    [
      { transform: `translate(${a.x}px, ${a.y}px) rotate(0deg)` },
      { transform: `translate(${mid.x}px, ${mid.y}px) rotate(120deg)`, offset: 0.4 },
      { transform: `translate(${b.x}px, ${b.y}px) rotate(260deg) scale(0.8)` },
    ],
    { duration: 380, easing: 'ease-in' },
  ).onfinish = () => e.remove();
}
