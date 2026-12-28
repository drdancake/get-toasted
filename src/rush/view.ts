import * as THREE from 'three';
import { RUSH, type RushFlavor, type RushSauce } from '../config/rush';
import { bowlModel, clamshellModel, rampColor, ravGeometry, SAUCE_COLORS, stageBasketModel, wallModel, woodMaterial } from '../render/models';
import { quality } from '../render/quality';
import { flavorOf, ready, packed, type Basket, type RushSim, type Ticket } from './sim';

// The line, drawn the way the cook sees it: tickets over two fryers, the steel table with the bowl and
// the sauces, the boxes you're filling, and the freezer at your hip. One camera, square on; the world is
// 18 tall and as wide as the screen, so nothing moves from a phone to the cabinet.
// Every rav is one rav from the bag to the box: nothing is swapped for a picture of itself.

const TALL = 18;
export const ROW = { rail: 6.62, basket: 2.55, dial: 0.72, table: -1.35, box: -4.42, bag: -7.35 };
/** How far back a box's lid sits open. */
const LID = Math.PI * 0.53;
const BURNT = new THREE.Color('#5a2f14');

const CRUMB = new THREE.BoxGeometry(1, 0.5, 0.7);
const PARSLEY = new THREE.MeshBasicMaterial({ color: '#2f8f2a' });
const PARM = new THREE.MeshBasicMaterial({ color: '#fffbe8' });

type Place = { kind: 'basket' | 'bowl' | 'box'; i: number };
interface Rav {
  flavor: RushFlavor;
  color: THREE.Color;
  place: Place;
  slot: number;
  yaw: number;
  tilt: number;
  /** In the air: where from, how far along, how long, how high; what happens when it lands. */
  fly: { from: THREE.Vector3; t: number; dur: number; delay: number; arc: number; land?: () => void } | null;
  spin: number;
  /** Matt's: it leaves the screen instead. */
  gone: boolean;
}
interface BasketView {
  group: THREE.Group;
  tilt: THREE.Group;
  glow: THREE.MeshBasicMaterial;
  pos: THREE.Vector3;
  finger: THREE.Vector3 | null;
  plunge: number;
  tip: number;
}
interface BoxView {
  group: THREE.Group;
  model: THREE.Group | null;
  pos: THREE.Vector3;
  ticket: Ticket | null;
  pop: number;
  bump: number;
  /** The parsley and parm on it (it stays through a cup being set in). */
  green: THREE.Group;
}
interface Leaving {
  box: BoxView;
  ravs: Rav[];
  t: number;
}
interface Speck {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  g: number;
  life: number;
  max: number;
  size: number;
  color: string;
}

/** A six is three, two, one and the cup in the corner; a ten is four, three, two, one. (Dan's layouts.) */
function boxSlot(total: number, k: number, out: THREE.Vector3) {
  const side = total >= 10 ? 4 : total > 3 ? 3 : 2;
  if (total === 1) return out.set(-0.3, 0, -0.1);
  let row = 0;
  let n = k;
  while (n >= side - row && row < side - 1) {
    n -= side - row;
    row++;
  }
  const s = side === 4 ? 0.58 : side === 3 ? 0.74 : 0.95;
  return out.set((n - (side - 1) / 2) * s - 0.04, 0, (row - (side - 1) / 2) * s * 0.86 - 0.05);
}
const boxRavSize = (total: number) => (total >= 10 ? 0.54 : total > 3 ? 0.68 : 0.6);

export class RushView {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  cam = new THREE.OrthographicCamera(-5, 5, 9, -9, 0.1, 100);
  wide = 10;
  /** Half the width things are laid out in (it stops growing on a wide screen). */
  half = 4.8;
  u = 1;
  baskets: BasketView[] = [];
  boxes: BoxView[] = [];
  bags: { group: THREE.Group; kick: number }[] = [];
  pans: { group: THREE.Group; ladle: THREE.Group; kick: number; glow: THREE.MeshBasicMaterial }[] = [];
  bowl = new THREE.Group();
  bowlPos = new THREE.Vector3();
  /** Where the hand has the bowl, or null when it's on the table. */
  bowlFinger: THREE.Vector3 | null = null;
  private bowlKick = 0;
  private bowlGlow!: THREE.MeshBasicMaterial;
  private stage = new THREE.Group();
  private ravs: Rav[] = [];
  private leaving: Leaving[] = [];
  private cups: { mesh: THREE.Group; from: THREE.Vector3; to: () => THREE.Vector3; t: number; land: () => void }[] = [];
  private inst: THREE.InstancedMesh[] = [];
  private specks: Speck[] = [];
  private speckMesh: THREE.InstancedMesh;
  private col = new THREE.Color();
  private burst: THREE.ShaderMaterial;
  private shakeAmt = 0;
  private time = 0;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.cam.position.set(0, 0, 40);
    this.scene.background = new THREE.Color('#7c2a20');
    this.scene.add(new THREE.HemisphereLight('#fff6e6', '#b98a66', 2.0));
    const sun = new THREE.DirectionalLight('#fff1d6', 2.1);
    sun.position.set(-4, 9, 12);
    this.scene.add(sun, this.stage);
    const ravMat = new THREE.MeshStandardMaterial({ roughness: 0.8, vertexColors: true });
    for (let i = 0; i < 4; i++) {
      const m = new THREE.InstancedMesh(ravGeometry(i), ravMat, 90);
      m.frustumCulled = false;
      m.setColorAt(0, this.col.set('#fff'));
      this.inst.push(m);
      this.scene.add(m);
    }
    this.speckMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 5), new THREE.MeshBasicMaterial(), 260);
    this.speckMesh.frustumCulled = false;
    this.speckMesh.setColorAt(0, this.col.set('#fff'));
    this.scene.add(this.speckMesh);
    this.burst = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { t: { value: 0 }, a: { value: 0 }, asp: { value: 1 } },
      vertexShader: 'varying vec2 v; void main(){ v = uv - .5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec2 v; uniform float t,a,asp;
        void main(){ vec2 p = vec2(v.x*asp, v.y-.1); float r = length(p); float k = fract(atan(p.y,p.x)/6.28318*9. + t*.35 + sin(r*9.-t*5.)*.09);
        vec3 c = k<.33 ? vec3(.93,.12,.09) : k<.66 ? vec3(1.,.78,.13) : vec3(.07,.55,.27); c = mix(vec3(1.,.97,.85), c, smoothstep(.02,.34,r)); gl_FragColor = vec4(c, a);
        #include <colorspace_fragment>
        }`,
    });
    this.resize();
    quality.onChange = () => this.resize();
  }

  basketX(i: number) {
    return ((i - 1.5) * this.half) / 2 + (i < 2 ? -0.07 : 0.07);
  }
  bagX(i: number) {
    return ((i - 1.5) * this.half) / 2;
  }
  boxX(i: number) {
    return ((i - 1) * this.half * 2) / 3;
  }
  panX(i: number) {
    // The cold table (ranch, mascarpone), then the hot one with the marinara.
    return this.half * [0.78, 0.0, 0.39][i]!;
  }
  world(px: number, py: number) {
    return new THREE.Vector3((px / window.innerWidth - 0.5) * this.wide, (0.5 - py / window.innerHeight) * TALL, 0);
  }
  px(x: number, y: number) {
    return { x: (x / this.wide + 0.5) * window.innerWidth, y: (0.5 - y / TALL) * window.innerHeight };
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(quality.ratio);
    this.renderer.setSize(w, h, false);
    const wide = (TALL * w) / h;
    if (Math.abs(wide - this.wide) < 0.001 && this.baskets.length) return;
    this.wide = wide;
    this.cam.left = -wide / 2;
    this.cam.right = wide / 2;
    this.cam.updateProjectionMatrix();
    this.half = Math.min(6, wide / 2 - 0.04);
    this.u = this.half / 4.75;
    this.build();
  }

  private build() {
    const S = this.stage;
    S.clear();
    const W = this.wide + 1;
    const H = this.half;
    const u = this.u;
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, to: THREE.Object3D = S) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      to.add(b);
      return b;
    };
    const std = (color: string, metalness = 0, roughness = 0.6) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
    const wall = wallModel(Math.max(W, 14), 11, 5);
    wall.position.z = -12;
    S.add(wall);
    const rays = new THREE.Mesh(new THREE.PlaneGeometry(W, 9), this.burst);
    rays.position.set(0, 6, -11);
    this.burst.uniforms.asp!.value = W / 9;
    S.add(rays);
    // The ticket rail.
    box(W, 0.26, 0.3, std('#c9d0d5', 0.4, 0.3), 0, ROW.rail, -4);
    box(W, 0.07, 0.34, std('#8d969c', 0.4, 0.3), 0, ROW.rail - 0.14, -4);
    const steel = std('#cfd6db', 0.35, 0.3);
    const lite = std('#eef2f4', 0.3, 0.25);
    const dark = std('#3a4147', 0.3, 0.4);
    // Two fryers, two baskets each.
    for (const f of [-1, 1]) {
      const cx = (f * H) / 2 + f * 0.07;
      const w = H * 0.965;
      box(w, 4.3, 1.2, steel, cx, 2.0, 2.4);
      box(w * 0.99, 0.12, 1.3, lite, cx, 4.12, 2.42);
      box(w * 0.94, 0.9, 0.1, dark, cx, ROW.dial, 3.02);
      box(w * 0.94, 2.5, 0.1, std('#2a1606'), cx, ROW.basket + 0.1, 3.0);
      const oil = std('#a8630f', 0.1, 0.12);
      oil.emissive.set('#5a2c04');
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, 2.3), oil);
      pool.position.set(cx, ROW.basket + 0.1, 3.08);
      S.add(pool);
    }
    const old = this.baskets;
    this.baskets = [];
    for (let i = 0; i < RUSH.baskets; i++) {
      const cx = this.basketX(i);
      const glow = new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0, depthWrite: false });
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(H * 0.465, 2.5), glow);
      halo.position.set(cx, ROW.basket + 0.1, 3.1);
      S.add(halo);
      const group = new THREE.Group();
      const tilt = new THREE.Group();
      tilt.rotation.x = 0.85;
      const m = stageBasketModel(1.95, 0.8, 1.75, 0.84);
      tilt.add(m);
      group.add(tilt);
      group.scale.setScalar(u);
      const pos = new THREE.Vector3(cx, ROW.basket, 4.6);
      group.position.copy(old[i]?.group.position ?? pos);
      group.position.x = cx;
      S.add(group);
      this.baskets.push({ group, tilt, glow, pos, finger: null, plunge: 0, tip: 0 });
    }
    // The steel table: the bowl on the left, the sauces on the right.
    box(W, 2.9, 0.4, std('#aeb7bd', 0.35, 0.34), 0, ROW.table - 0.05, 1.6);
    box(W, 0.12, 0.6, lite, 0, 0.1, 2.0);
    this.bowl = new THREE.Group();
    const steelBowl = bowlModel();
    steelBowl.rotation.x = 0.8;
    steelBowl.scale.setScalar(1.12 * u);
    this.bowl.add(steelBowl);
    this.bowlPos.set(-H * 0.64, ROW.table - 0.02, 9);
    this.bowl.position.copy(this.bowlPos);
    S.add(this.bowl);
    this.bowlGlow = new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0, depthWrite: false });
    const bh = new THREE.Mesh(new THREE.CircleGeometry(1.5 * u, 32), this.bowlGlow);
    bh.scale.y = 0.86;
    bh.position.set(this.bowlPos.x, this.bowlPos.y + 0.05, 1.9);
    S.add(bh);
    this.pans = RUSH.sauces.map((s, i) => {
      const g = new THREE.Group();
      const w = H * 0.35;
      const hot = s.id === 'marinara';
      const glow = new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0, depthWrite: false });
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.1, 2.35), glow);
      halo.position.set(0, -0.05, -0.6);
      g.add(halo);
      box(w, 2.1, 1, hot ? std('#8f989e', 0.4, 0.35) : std('#dfe6ea', 0.25, 0.3), 0, 0, 0, g);
      box(w * 0.86, 1.18, 0.1, std('#5b656c', 0.4, 0.3), 0, 0.32, 0.5, g);
      const sauce = std(SAUCE_COLORS[s.id] ?? '#fff', 0, 0.3);
      sauce.emissive.set(SAUCE_COLORS[s.id] ?? '#fff').multiplyScalar(0.12);
      box(w * 0.78, 1.04, 0.1, sauce, 0, 0.32, 0.56, g);
      if (s.id === 'mascarpone') box(w * 0.3, 1.0, 0.1, std('#8d2150', 0, 0.3), w * 0.23, 0.32, 0.58, g);
      const ladle = new THREE.Group();
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.5, 8), lite);
      rod.position.y = 0.75;
      const cup = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), std('#dfe5ea', 0.5, 0.25));
      (cup.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      ladle.add(rod, cup);
      ladle.position.set(-w * 0.17, 0.32, 1);
      ladle.rotation.z = -0.35;
      g.add(ladle);
      g.position.set(this.panX(i), ROW.table + 0.02, 3);
      S.add(g);
      return { group: g, ladle, kick: 0, glow };
    });
    // Where the boxes go: the wood table.
    box(W, 3.35, 0.2, woodMaterial(W / 5, 0.6), 0, ROW.box - 0.05, 1.5);
    const had = this.boxes;
    this.boxes = Array.from({ length: RUSH.boxes }, (_, i) => {
      const group = new THREE.Group();
      const pos = new THREE.Vector3(this.boxX(i), ROW.box - 0.1, 6);
      group.position.copy(pos);
      S.add(group);
      const b: BoxView = { group, model: null, pos, ticket: null, pop: 1, bump: 0, green: new THREE.Group() };
      const t = had[i]?.ticket;
      if (t) this.dressBox(b, t);
      return b;
    });
    // The chest freezer, open, with the bags in it.
    const white = std('#f2f7fa', 0, 0.4);
    box(W, 3.4, 1, std('#b9dcec', 0, 0.8), 0, -7.6, 1.6);
    box(W, 0.3, 2.4, white, 0, -5.98, 2.4);
    box(W, 0.5, 5, white, 0, -8.98, 6);
    const label = (text: string) => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 72;
      const x = c.getContext('2d')!;
      x.fillStyle = '#17181a';
      x.fillRect(0, 0, 256, 72);
      x.fillStyle = '#fdfdf8';
      x.font = '900 50px ui-monospace, Menlo, Consolas, monospace';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText(text, 128, 39);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    this.bags = RUSH.flavors.map((f, i) => {
      const g = new THREE.Group();
      const w = H * 0.46;
      box(w, 2.0, 1.4, std(f.dot, 0, 0.5), 0, -0.55, 0, g);
      box(w * 1.03, 0.2, 1.6, std(f.dot, 0, 0.35), 0, 0.5, 0, g);
      const cold = new THREE.MeshStandardMaterial({ color: f.raw, roughness: 0.85, vertexColors: true });
      const n = f.size > 1 ? 5 : 8;
      for (let j = 0; j < n; j++) {
        const r = new THREE.Mesh(ravGeometry(j % 4), cold);
        r.position.set((((j * 0.618) % 1) - 0.5) * w * 0.72, 0.72 + (j % 3) * 0.17, -0.5 + (j % 3) * 0.3);
        r.rotation.set(0.8 + (j % 4) * 0.2, j * 1.3, 0.3 * ((j % 3) - 1));
        r.scale.setScalar(0.72 * u * (f.size > 1 ? 1.35 : 1));
        g.add(r);
      }
      const tape = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.84, w * 0.236), new THREE.MeshBasicMaterial({ map: label(f.tape) }));
      tape.position.set(0, -0.28, 0.75);
      tape.rotation.z = [-0.03, 0.02, -0.015, 0.03][i] ?? 0;
      g.add(tape);
      g.position.set(this.bagX(i), ROW.bag, 5);
      S.add(g);
      return { group: g, kick: 0 };
    });
  }

  private dressBox(b: BoxView, t: Ticket) {
    b.ticket = t;
    if (b.model) b.group.remove(b.model);
    const n = t.lines.reduce((s, l) => s + l.n, 0);
    const [first, ...rest] = t.lines;
    const order = [first!, ...rest].map((l) => `${l.n} ${flavorOf(l.flavor).tape}`).join('\n');
    // (The cups go in in the order they're poured; the empty ones are still owed.)
    const m = clamshellModel(2.55, 0.5, 2.15, { paper: true, small: false, cups: t.cups.filter((c) => c.in).map((c) => c.sauce), cupSlots: t.cups.length, bigCups: n >= 10 || (first!.flavor === 'gooey' && n > 1), label: { name: t.name, order }, lidOpen: LID });
    m.rotation.x = 0.95;
    m.scale.setScalar(this.u * 0.99);
    m.add(b.green);
    b.model = m;
    b.group.add(m);
  }

  // ---- What happens ----

  print(i: number, t: Ticket) {
    const b = this.boxes[i]!;
    b.green = new THREE.Group();
    this.dressBox(b, t);
    b.pop = 0;
  }
  /** Nobody's coming for it: the box and what's in it go. */
  dropBox(i: number) {
    const b = this.boxes[i]!;
    if (b.model) b.group.remove(b.model);
    b.model = null;
    b.ticket = null;
    for (const r of this.ravs) if (r.place.kind === 'box' && r.place.i === i) this.bin(r, 0);
  }
  private bin(r: Rav, delay: number) {
    r.gone = true;
    r.fly = { from: this.at(r, new THREE.Vector3()).clone(), t: 0, dur: 0.55, delay, arc: 3 };
  }

  /** One frozen rav, out of the bag and into the basket. */
  load(i: number, flavor: RushFlavor, slot: number, landed: () => void) {
    const bag = this.bags[RUSH.flavors.findIndex((f) => f.id === flavor)]!;
    bag.kick = 1;
    this.ravs.push({
      flavor, color: new THREE.Color(flavorOf(flavor).raw), place: { kind: 'basket', i }, slot, yaw: Math.random() * 6, tilt: (Math.random() - 0.5) * 0.5, spin: Math.random() * 9, gone: false,
      fly: { from: bag.group.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.3 * this.u, 0.9, 6)), t: 0, dur: 0.3, delay: 0, arc: 2.2, land: landed },
    });
  }
  plunge(i: number) {
    const b = this.baskets[i]!;
    b.plunge = 1;
    this.spray(b.pos.x, b.pos.y - 0.2, '#ffcf5a', 14, 8);
  }
  dump(i: number, landed: (k: number) => void) {
    const b = this.baskets[i]!;
    b.finger = null;
    b.tip = 1;
    const mine = this.ravs.filter((r) => r.place.kind === 'basket' && r.place.i === i);
    const had = this.ravs.filter((r) => r.place.kind === 'bowl').length;
    mine.forEach((r, k) => {
      const from = this.at(r, new THREE.Vector3()).clone().setZ(10);
      r.place = { kind: 'bowl', i: 0 };
      r.slot = had + k;
      r.fly = { from, t: 0, dur: 0.24, delay: k * Math.min(0.022, 0.2 / mine.length), arc: 0.5, land: () => landed(k) };
    });
    window.setTimeout(() => (this.bowlKick = 1), 220);
  }
  /** A pinch, and up they go, and back down into the bowl. */
  toss(sweet: boolean) {
    this.bowlKick = 1.6;
    for (const r of this.ravs)
      if (r.place.kind === 'bowl' && !r.gone) {
        r.yaw = Math.random() * 6;
        r.fly = { from: this.at(r, new THREE.Vector3()).clone().setZ(14), t: 0, dur: 0.34 + Math.random() * 0.1, delay: 0, arc: 1.7 + Math.random() * 1.1 };
      }
    const { x, y } = this.bowl.position;
    for (let i = 0; i < 20; i++) this.specks.push({ x: x + (Math.random() - 0.5) * 2, y: y + 1.6 + Math.random() * 1.2, z: 17, vx: (Math.random() - 0.5) * 2, vy: Math.random() * 2, g: 13, life: 0.55, max: 0.55, size: sweet ? 0.06 : 0.035 + Math.random() * 0.03, color: '#ffffff' });
  }
  /** One rav off the lip of the bowl and into its place in the box. */
  pour(box: number, slot: number, landed: () => void) {
    const mine = this.ravs.filter((r) => r.place.kind === 'bowl' && !r.gone);
    const r = mine[mine.length - 1];
    if (!r) return;
    const from = this.at(r, new THREE.Vector3()).clone().setZ(14);
    r.place = { kind: 'box', i: box };
    r.slot = slot;
    r.fly = { from, t: 0, dur: 0.2, delay: 0, arc: 0.5, land: () => { this.boxes[box]!.bump = 0.6; landed(); } };
  }
  /** What nobody ordered is Matt's. */
  eat() {
    this.ravs.filter((r) => r.place.kind === 'bowl' && !r.gone).forEach((r, j) => this.bin(r, j * 0.05));
  }
  /** A pinch of green and white where the finger is. */
  sprinkle(i: number, x: number, y: number) {
    const b = this.boxes[i]!;
    if (!b.model) return;
    this.specks.push({ x: x + (Math.random() - 0.5) * 0.5, y: y + 0.9, z: 25, vx: 0, vy: -4, g: 8, life: 0.18, max: 0.18, size: 0.05, color: Math.random() < 0.5 ? '#3f8f2c' : '#fff7dc' });
    if (b.green.children.length > 46) return;
    const p = b.model.worldToLocal(new THREE.Vector3(x + (Math.random() - 0.5) * 0.5, y, b.group.position.z));
    const m = new THREE.Mesh(CRUMB, Math.random() < 0.55 ? PARSLEY : PARM);
    m.position.set(THREE.MathUtils.clamp(p.x, -1.05, 1.05), 0.52, THREE.MathUtils.clamp(p.z * 1.6 + (Math.random() - 0.5) * 0.9, -0.85, 0.85));
    m.rotation.set(Math.random() * 6, Math.random() * 6, 0);
    m.scale.setScalar(0.05 + Math.random() * 0.045);
    b.green.add(m);
  }
  cup(i: number, sauce: RushSauce, landed: () => void) {
    const p = this.pans[RUSH.sauces.findIndex((s) => s.id === sauce)]!;
    p.kick = 1;
    const mesh = new THREE.Group();
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * this.u, 0.34 * this.u, 0.4 * this.u, 18), new THREE.MeshStandardMaterial({ color: SAUCE_COLORS[sauce], roughness: 0.3 }));
    c.rotation.x = 0.95;
    mesh.add(c);
    this.scene.add(mesh);
    const b = this.boxes[i]!;
    this.cups.push({ mesh, from: p.group.position.clone().setZ(14), to: () => b.pos.clone().add(new THREE.Vector3(0.75 * this.u, -0.55, 8)), t: 0, land: () => {
      if (b.ticket) this.dressBox(b, b.ticket);
      b.bump = 1;
      landed();
    } });
  }
  /** The lid, and out. */
  send(i: number) {
    const b = this.boxes[i]!;
    if (!b.model || !b.ticket) return;
    // (Anything still in the air for it is in it.)
    const mine = this.ravs.filter((r) => r.place.kind === 'box' && r.place.i === i && !r.gone);
    for (const r of mine) r.fly = null;
    this.ravs = this.ravs.filter((r) => !mine.includes(r));
    const group = new THREE.Group();
    group.position.copy(b.group.position).setZ(12);
    b.group.remove(b.model);
    group.add(b.model);
    this.scene.add(group);
    this.leaving.push({ box: { ...b, group }, ravs: mine, t: 0 });
    b.model = null;
    b.ticket = null;
  }
  burstBasket(i: number) {
    const b = this.baskets[i]!;
    for (const r of this.ravs) if (r.place.kind === 'basket' && r.place.i === i) r.color.copy(BURNT);
    this.spray(b.pos.x, b.pos.y, '#c9793a', 18, 8);
    this.spray(b.pos.x, b.pos.y, '#f3d9a4', 10, 6);
    this.shake(0.4);
  }
  clearBasket(i: number) {
    this.ravs = this.ravs.filter((r) => !(r.place.kind === 'basket' && r.place.i === i));
    this.baskets[i]!.finger = null;
  }
  clear() {
    this.ravs = [];
    for (const l of this.leaving) this.scene.remove(l.box.group);
    for (const c of this.cups) this.scene.remove(c.mesh);
    this.leaving = [];
    this.cups = [];
    for (const b of this.boxes) {
      if (b.model) b.group.remove(b.model);
      b.model = null;
      b.ticket = null;
    }
    for (const b of this.baskets) b.finger = null;
    this.bowlFinger = null;
  }

  spray(x: number, y: number, color: string, n: number, speed: number) {
    for (let i = 0; i < n && this.specks.length < 220; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.7);
      const life = 0.3 + Math.random() * 0.35;
      this.specks.push({ x, y, z: 13, vx: Math.cos(a) * s, vy: Math.sin(a) * s + speed * 0.6, g: 20, life, max: life, size: 0.05 + Math.random() * 0.08, color });
    }
  }
  private puff(x: number, y: number, color: string, z: number, size = 0.07) {
    if (this.specks.length >= 200) return;
    const life = 0.6 + Math.random() * 0.4;
    this.specks.push({ x: x + (Math.random() - 0.5) * 1.5 * this.u, y, z, vx: (Math.random() - 0.5) * 0.6, vy: 1.4 + Math.random(), g: -1, life, max: life, size: size + Math.random() * 0.08, color });
  }
  shake(a: number) {
    this.shakeAmt = Math.max(this.shakeAmt, a);
  }

  /** Where a rav belongs, now, wherever the thing it's in has got to. */
  private at(r: Rav, out: THREE.Vector3): THREE.Vector3 {
    const k = r.slot;
    if (r.place.kind === 'basket') {
      const b = this.baskets[r.place.i]!;
      if (flavorOf(r.flavor).size > 1) out.set(((k % 2) - 0.5) * 0.85, 0.35 + (k >> 2) * 0.25, (((k >> 1) % 2) - 0.5) * 0.8);
      else out.set(((k % 3) - 1) * 0.52, 0.3 + Math.floor(k / 6) * 0.24, ((Math.floor(k / 3) % 2) - 0.5) * 0.66 - 0.12);
      return b.tilt.localToWorld(out);
    }
    if (r.place.kind === 'bowl') {
      const ring = k < 1 ? 0 : k < 7 ? 1 : 2;
      const a = ring === 1 ? k * 1.047 : k * 0.69;
      const rad = [0, 0.52, 0.86][ring]! * this.u;
      return out.set(this.bowl.position.x + Math.cos(a) * rad, this.bowl.position.y + 0.08 + Math.sin(a) * rad * 0.62 + (ring === 0 ? 0.12 : 0), this.bowl.position.z + 3 + (ring === 0 ? 1.2 : 0.6 - Math.sin(a)));
    }
    const b = this.boxes[r.place.i]!;
    const n = b.ticket ? b.ticket.lines.reduce((s, l) => s + l.n, 0) : 6;
    boxSlot(n, k, out);
    out.y = 0.22;
    return b.model ? b.model.localToWorld(out) : out.multiplyScalar(this.u).add(b.pos);
  }

  private doneness(b: Basket, hot: boolean) {
    const f = flavorOf(b.flavor!);
    if (b.cooked < f.cook) return 0.44 * Math.pow(b.cooked / f.cook, 1.4);
    if (hot || b.cooked < f.cook + f.gold) return 0.5 + 0.1 * Math.min(1, (b.cooked - f.cook) / f.gold);
    return Math.min(0.86, 0.68 + (0.18 * (b.cooked - f.cook - f.gold)) / f.late);
  }

  render(sim: RushSim, dt: number, beat: number) {
    this.time += dt;
    const T = this.time;
    const u = this.u;
    const hot = sim.frenzy > 0;
    const U = this.burst.uniforms;
    U.t!.value += dt;
    U.a!.value += ((hot ? 1 : 0) - U.a!.value) * (1 - Math.exp(-dt * 7));
    const ease = (k: number) => 1 - Math.exp(-dt * k);
    sim.baskets.forEach((s, i) => {
      const v = this.baskets[i]!;
      const d = s.flavor ? sim.doneness(s) : 'raw';
      const golden = !!s.flavor && s.oil && d === 'golden';
      const late = s.oil && d === 'late';
      const b = v.group.position;
      v.plunge *= Math.exp(-dt * 8);
      v.tip *= Math.exp(-dt * 7);
      const inOil = !!s.flavor && s.oil;
      const hung = !!s.flavor && !s.oil && s.cooked > 0;
      const hop = golden && !v.finger ? Math.abs(Math.sin(T * 9)) * 0.2 : 0;
      const tx = v.finger ? v.finger.x : v.pos.x + (late ? Math.sin(T * 55) * 0.05 : 0);
      const ty = v.finger ? v.finger.y : v.pos.y + (inOil ? Math.sin(T * 9 + i * 2) * 0.03 + hop - v.plunge * 0.25 : hung ? 0.72 + (s.drip > 0 ? 0 : Math.abs(Math.sin(T * 6)) * 0.12) : 0.42);
      const k = ease(v.finger ? 34 : 18);
      b.x += (tx - b.x) * k;
      b.y += (ty - b.y) * k;
      b.z = v.finger ? 11 : 4.6;
      v.group.rotation.z = v.finger ? THREE.MathUtils.clamp((tx - b.x) * -0.25, -0.5, 0.5) : v.group.rotation.z * Math.exp(-dt * 10);
      v.group.scale.setScalar(u * (v.finger ? 1.08 : 1));
      v.group.updateMatrixWorld(true);
      v.glow.color.set(late ? '#ff3b1f' : '#ffd23f');
      const g = golden ? 0.75 + 0.25 * Math.sin(T * 9) : late ? 0.6 + 0.4 * Math.sin(T * 22) : 0;
      v.glow.opacity += (g - v.glow.opacity) * ease(14);
      if (inOil && !v.finger && Math.random() < dt * (golden ? 20 : 14)) this.puff(v.pos.x, v.pos.y - 0.6 + Math.random() * 1.2, golden ? '#fff0a8' : '#ffd98a', 3.5);
      // Dripping dry.
      if (hung && s.drip > 0 && Math.random() < dt * (10 + 45 * (s.drip / RUSH.drain))) this.specks.push({ x: b.x + (Math.random() - 0.5) * 1.5 * u, y: b.y - 0.35, z: 12, vx: 0, vy: -1, g: 14, life: 0.35, max: 0.35, size: 0.05 + Math.random() * 0.03, color: '#ffc23a' });
      if (s.flavor && (late || d === 'burst') && Math.random() < dt * (d === 'burst' ? 50 : 14)) this.puff(b.x, b.y + 0.6, '#8a7568', 12, 0.12);
      if (s.flavor && d !== 'burst') {
        const f = flavorOf(s.flavor);
        rampColor(this.doneness(s, hot), this.col);
        const c = s.cooked / f.cook;
        const raw = new THREE.Color(f.raw);
        const cooked = this.col.clone().lerp(new THREE.Color(f.dot), f.blush);
        raw.lerp(cooked, Math.min(1, Math.max(0, c)) ** 1.2);
        for (const r of this.ravs) if (r.place.kind === 'basket' && r.place.i === i) r.color.copy(raw);
      }
    });
    // The bowl.
    this.bowlKick *= Math.exp(-dt * 8);
    const bw = sim.bowl;
    const bf = this.bowlFinger;
    const bp = this.bowl.position;
    const over = sim.tipped !== null && !!bw;
    const by = bf ? bf.y : this.bowlPos.y + this.bowlKick * 0.35 + (bw ? Math.abs(Math.sin(T * 8)) * 0.07 : 0);
    bp.x += ((bf ? bf.x : this.bowlPos.x) - bp.x) * ease(bf ? 30 : 16);
    bp.y += (by - bp.y) * ease(bf ? 30 : 22);
    bp.z = bf ? 11.5 : 9;
    const lean = over ? 0.5 : 0;
    this.bowl.rotation.z += (lean + Math.sin(T * 34) * 0.12 * this.bowlKick - this.bowl.rotation.z) * ease(20);
    this.bowlGlow.opacity += ((bw && !bf ? 0.65 + 0.3 * Math.sin(T * 9) : 0) - this.bowlGlow.opacity) * ease(14);
    // The sauces: one a box is waiting on glows.
    RUSH.sauces.forEach((s, i) => {
      const p = this.pans[i]!;
      const on = RUSH.flavors.some((f) => f.sauce === s.id && sim.menu.includes(f.id));
      p.kick *= Math.exp(-dt * 7);
      p.group.position.x += ((on ? this.panX(i) : this.wide / 2 + 3) - p.group.position.x) * ease(7);
      const owed = sim.tickets.filter((t) => t?.cups.some((c) => c.sauce === s.id && !c.in));
      const only = owed.some((t) => packed(t!));
      const pouring = sim.ladle === s.id;
      if (pouring) p.kick = 0.5;
      p.glow.opacity += ((only ? 0.75 + 0.25 * Math.sin(T * 9) : owed.length ? 0.28 : 0) - p.glow.opacity) * ease(12);
      p.ladle.position.y = 0.32 + Math.sin(p.kick * Math.PI) * 0.9;
      p.ladle.rotation.z = -0.35 - Math.sin(p.kick * Math.PI) * 1.2;
      if (s.id === 'marinara' && on && Math.random() < dt * 5) this.puff(p.group.position.x, p.group.position.y + 0.9, '#f3e9df', 4.6, 0.05);
    });
    // The boxes.
    this.boxes.forEach((b, i) => {
      b.pop = Math.min(1, b.pop + dt / 0.32);
      b.bump *= Math.exp(-dt * 12);
      const p = 1 + 2.7 * (b.pop - 1) ** 3 + 1.7 * (b.pop - 1) ** 2;
      const t = sim.tickets[i];
      const go = t && b.ticket === t && ready(t) ? Math.abs(Math.sin(T * 9)) * 0.16 : 0;
      b.group.position.set(b.pos.x, b.pos.y - b.bump * 0.12 + go, 6);
      b.group.scale.set(p * (1 + b.bump * 0.04), p * (1 - b.bump * 0.05), 1);
      b.group.updateMatrixWorld(true);
    });
    this.leaving = this.leaving.filter((l) => {
      l.t += dt;
      const g = l.box.group;
      const m = l.box.model!;
      const shut = Math.min(1, l.t / 0.2);
      (m.userData.hinge as THREE.Object3D).rotation.x = -LID * (1 - shut * shut);
      const up = Math.max(0, l.t - 0.3);
      g.position.y = l.box.pos.y + (l.t < 0.3 ? -Math.sin((l.t / 0.3) * Math.PI) * 0.15 : up * up * 60 + up * 6);
      g.scale.setScalar(1 + Math.min(0.12, l.t * 0.5));
      g.updateMatrixWorld(true);
      if (g.position.y < 12) return true;
      this.scene.remove(g);
      return false;
    });
    this.bags.forEach((t, i) => {
      t.kick *= Math.exp(-dt * 11);
      t.group.scale.set(1 + t.kick * 0.07, 1 - t.kick * 0.1, 1);
      const y = sim.menu.includes(RUSH.flavors[i]!.id) ? ROW.bag : ROW.bag - 4;
      t.group.position.y += (y - t.group.position.y) * ease(7);
    });
    this.cups = this.cups.filter((c) => {
      c.t += dt / 0.3;
      const p = Math.min(1, c.t);
      c.mesh.position.lerpVectors(c.from, c.to(), p);
      c.mesh.position.y += Math.sin(p * Math.PI) * 1.4;
      if (p < 1) return true;
      this.scene.remove(c.mesh);
      c.land();
      return false;
    });
    this.drawRavs(dt, beat);
    this.specks = this.specks.filter((s) => {
      s.life -= dt;
      s.vy -= s.g * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      return s.life > 0;
    });
    const n = Math.min(260, this.specks.length);
    for (let i = 0; i < n; i++) {
      const s = this.specks[i]!;
      const r = s.size * Math.min(1, (s.life / s.max) * 2);
      this.m4.makeScale(r, r, r).setPosition(s.x, s.y, s.z);
      this.speckMesh.setMatrixAt(i, this.m4);
      this.speckMesh.setColorAt(i, this.col.set(s.color));
    }
    this.speckMesh.count = n;
    this.speckMesh.instanceMatrix.needsUpdate = true;
    if (this.speckMesh.instanceColor) this.speckMesh.instanceColor.needsUpdate = true;
    this.shakeAmt *= Math.exp(-dt * 9);
    const a = this.shakeAmt + (hot ? 0.03 : 0);
    this.cam.position.x = (Math.random() - 0.5) * a;
    this.cam.position.y = (Math.random() - 0.5) * a;
    this.renderer.render(this.scene, this.cam);
  }

  private drawRavs(dt: number, beat: number) {
    const count = [0, 0, 0, 0];
    const put = (r: Rav, at: THREE.Vector3, size: number, lean: number) => {
      const g = r.slot % 4;
      if (count[g]! >= 90) return;
      this.q.setFromEuler(this.e.set(lean + r.tilt * 0.4, 0, r.tilt));
      this.q.multiply(this.q2.setFromEuler(this.e.set(0, r.yaw, 0)));
      this.m4.compose(at, this.q, this.s.setScalar(size));
      this.inst[g]!.setMatrixAt(count[g]!, this.m4);
      this.inst[g]!.setColorAt(count[g]!, r.color);
      count[g]!++;
    };
    const sizeOf = (r: Rav) => {
      const f = flavorOf(r.flavor).size;
      if (r.place.kind === 'basket') return 0.57 * f * this.u;
      if (r.place.kind === 'bowl') return 0.66 * f * this.u;
      const t = this.boxes[r.place.i]?.ticket;
      return boxRavSize(t ? t.lines.reduce((s, l) => s + l.n, 0) : 6) * f * this.u;
    };
    const landed: (() => void)[] = [];
    this.ravs = this.ravs.filter((r) => {
      const f = r.fly;
      if (!f) {
        // (In a box they're laid out square; anywhere else they lie how they fell.)
        if (r.place.kind === 'box') {
          r.yaw += (Math.round(r.yaw / (Math.PI / 2)) * (Math.PI / 2) - r.yaw) * (1 - Math.exp(-dt * 14));
          r.tilt *= Math.exp(-dt * 14);
        }
        put(r, this.at(r, this.v), sizeOf(r) * (1 + beat * 0.03), r.place.kind === 'bowl' ? 0.8 : 0.9);
        return true;
      }
      if (f.delay > 0) {
        f.delay -= dt;
        // (Still sitting where it was, until it goes. A frozen one's still in the bag.)
        if (r.color.r < 0.9 || r.place.kind !== 'basket') put(r, f.from, sizeOf(r), 0.9);
        return true;
      }
      f.t += dt / f.dur;
      const p = Math.min(1, f.t);
      if (r.gone) this.v.set(this.half * 0.82, 8.4, 16);
      else this.at(r, this.v);
      const z = this.v.z;
      this.v.lerpVectors(f.from, this.v, p);
      this.v.y += Math.sin(p * Math.PI) * f.arc;
      this.v.z = p < 1 ? 16 : z;
      const lean = r.spin + f.t * 9;
      const back = Math.min(1, p * 1.6);
      put(r, this.v, sizeOf(r) * (1 + 0.28 * Math.sin(p * Math.PI)), p > 0.75 ? 0.9 : lean * (1 - back * 0.4));
      if (p < 1) return true;
      if (r.gone) return false;
      r.fly = null;
      if (f.land) landed.push(f.land);
      return true;
    });
    for (const l of this.leaving) {
      if (l.t > 0.2) continue;
      const n = l.box.ticket!.lines.reduce((s, x) => s + x.n, 0);
      for (const r of l.ravs) {
        boxSlot(n, r.slot, this.v).setY(0.22);
        l.box.model!.localToWorld(this.v);
        r.tilt = 0;
        put(r, this.v, boxRavSize(n) * flavorOf(r.flavor).size * this.u, 0.9);
      }
    }
    this.inst.forEach((m, i) => {
      m.count = count[i]!;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
    for (const l of landed) l();
  }

  shot() {
    this.renderer.render(this.scene, this.cam);
    const c = document.createElement('canvas');
    c.width = 360;
    c.height = Math.round((360 * window.innerHeight) / window.innerWidth);
    c.getContext('2d')?.drawImage(this.renderer.domElement, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.6);
  }
  dispose() {
    quality.onChange = null;
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
