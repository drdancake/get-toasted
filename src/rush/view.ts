import * as THREE from 'three';
import { RUSH, type RushFlavor } from '../config/rush';
import { PALETTE, rampColor, ravGeometry, stageBasketModel, wallModel, woodMaterial } from '../render/models';
import { quality } from '../render/quality';
import { GuestView } from './guest';
import { flavorOf, type RushSim, type Vat } from './sim';

// The Rush, drawn: customers behind a checkered counter, three fryers, three tubs. One camera, square on;
// the world is always 18 tall and as wide as the screen is, so nothing moves from a phone to the cabinet.

const TALL = 18;
export const ROW = { sign: 6.55, bubble: 4.75, head: 2.35, counter: 0.55, vat: -2.75, dial: -4.55, tub: -7.05 };
const RAW = '#fbf1da';

interface Fly {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  to: () => THREE.Vector3;
  t: number;
  dur: number;
  delay: number;
  arc: number;
  s0: number;
  s1: number;
  spin: THREE.Vector3;
  done: () => void;
}
interface VatView {
  basket: THREE.Group;
  ravs: THREE.Mesh[];
  mat: THREE.MeshStandardMaterial;
  glow: THREE.MeshBasicMaterial;
  oil: THREE.MeshStandardMaterial;
  pos: THREE.Vector3;
  /** Where the finger has it, or null. */
  finger: THREE.Vector3 | null;
  shown: number;
  plunge: number;
  kick: number;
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
}

export class RushView {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  cam = new THREE.OrthographicCamera(-5, 5, 9, -9, 0.1, 100);
  wide = 10;
  /** A column's width, and how big things are to fit it. */
  col = 3.2;
  u = 1;
  vats: VatView[] = [];
  tubs: { group: THREE.Group; kick: number }[] = [];
  seats: (GuestView | null)[] = [null, null, null];
  private leaving: GuestView[] = [];
  private stage = new THREE.Group();
  private flies: Fly[] = [];
  private pool: THREE.Mesh[] = [];
  private geos = [0, 1, 2, 3].map((i) => ravGeometry(i));
  private specks: Speck[] = [];
  private speckMesh: THREE.InstancedMesh;
  private speckColor = new THREE.Color();
  private burst: THREE.ShaderMaterial;
  private shakeAmt = 0;
  private time = 0;
  private m4 = new THREE.Matrix4();
  private spare = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.cam.position.set(0, 0, 40);
    this.scene.background = new THREE.Color('#7c2a20');
    this.scene.add(new THREE.HemisphereLight('#fff6e6', '#b98a66', 2.1));
    const sun = new THREE.DirectionalLight('#fff1d6', 2.0);
    sun.position.set(-4, 9, 12);
    this.scene.add(sun, this.stage);
    const sg = new THREE.SphereGeometry(1, 6, 5);
    this.speckMesh = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial(), 220);
    this.speckMesh.frustumCulled = false;
    this.speckMesh.setColorAt(0, this.speckColor.set('#fff'));
    this.scene.add(this.speckMesh);
    // The frenzy: a sunburst in the house colors, turning behind everyone.
    this.burst = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { t: { value: 0 }, a: { value: 0 }, asp: { value: 1 } },
      vertexShader: 'varying vec2 v; void main(){ v = uv - .5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec2 v; uniform float t,a,asp;
        void main(){ vec2 p = vec2(v.x*asp, v.y-.13); float r = length(p); float k = fract(atan(p.y,p.x)/6.28318*9. + t*.35 + sin(r*9.-t*5.)*.09);
        vec3 c = k<.33 ? vec3(.93,.12,.09) : k<.66 ? vec3(1.,.78,.13) : vec3(.07,.55,.27); c = mix(vec3(1.,.97,.85), c, smoothstep(.02,.34,r)); gl_FragColor = vec4(c, a);
        #include <colorspace_fragment>
        }`,
    });
    this.resize();
    quality.onChange = () => this.resize();
  }

  colX(i: number) {
    return (i - 1) * this.col;
  }
  /** Screen pixels to the world (on the plane things are carried in), and back. */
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
    if (Math.abs(wide - this.wide) < 0.001 && this.vats.length) return;
    this.wide = wide;
    this.cam.left = -wide / 2;
    this.cam.right = wide / 2;
    this.cam.updateProjectionMatrix();
    this.col = Math.min(4.1, wide / 3.02);
    this.u = this.col / 3.2;
    this.build();
    this.seats.forEach((g, i) => g && (g.homeX = this.colX(i)));
  }

  private build() {
    const S = this.stage;
    S.clear();
    const W = this.wide + 1;
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, to: THREE.Object3D = S) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      to.add(b);
      return b;
    };
    const std = (color: string, metalness = 0, roughness = 0.6) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
    const wall = wallModel(Math.max(W, 14), 11, 4);
    wall.position.z = -12;
    S.add(wall);
    const rays = new THREE.Mesh(new THREE.PlaneGeometry(W, 11), this.burst);
    rays.position.set(0, 4, -11);
    this.burst.uniforms.asp!.value = W / 11;
    S.add(rays);
    // The counter they're standing behind: wood on top, the checkerboard down the front.
    box(W, 0.42, 5, woodMaterial(W / 5, 0.4), 0, ROW.counter, 4);
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 32;
    const x = c.getContext('2d')!;
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 2; j++) {
        x.fillStyle = (i + j) % 2 ? '#1c1210' : '#fffdf6';
        x.fillRect(i * 16, j * 16, 16, 16);
      }
    const check = new THREE.CanvasTexture(c);
    check.colorSpace = THREE.SRGBColorSpace;
    check.wrapS = THREE.RepeatWrapping;
    check.magFilter = THREE.NearestFilter;
    check.repeat.set(Math.round(W / 1.3), 1);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(W, 0.62), new THREE.MeshBasicMaterial({ map: check }));
    front.position.set(0, ROW.counter - 0.52, 6.6);
    S.add(front);
    // The floor behind the fryers, and the shelf the tubs are on.
    box(W, 9.6, 0.2, woodMaterial(W / 5, 1.6), 0, -4.9, 1.5);
    this.vats = [];
    this.tubs = [];
    const steel = std('#cfd6db', 0.35, 0.3);
    const dark = std('#3a4147', 0.3, 0.4);
    for (let i = 0; i < RUSH.vats; i++) {
      const cx = this.colX(i);
      const w = this.col * 0.94;
      box(w, 4.5, 1.2, steel, cx, -3.35, 2.4);
      box(w * 0.98, 0.1, 1.26, std('#eef2f4', 0.3, 0.25), cx, -1.12, 2.42);
      box(w * 0.86, 0.95, 0.1, dark, cx, ROW.dial, 3.02);
      // The well: dark, with the oil in it, tipped toward you so you can see in.
      box(w * 0.9, 2.5 * Math.min(1.1, this.u), 0.1, std('#2a1606'), cx, ROW.vat + 0.18, 3.0);
      const oil = std('#a8630f', 0.1, 0.12);
      oil.emissive.set('#5a2c04');
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.84, 2.3 * Math.min(1.1, this.u)), oil);
      pool.position.set(cx, ROW.vat + 0.18, 3.08);
      S.add(pool);
      const glow = new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0, depthWrite: false });
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.98, 2.75 * Math.min(1.1, this.u)), glow);
      halo.position.set(cx, ROW.vat + 0.18, 2.99 + 0.06);
      S.add(halo);
      const basket = new THREE.Group();
      const tilt = new THREE.Group();
      tilt.rotation.x = 0.85;
      tilt.add(stageBasketModel(2.25, 0.8, 1.75, 0.82));
      basket.add(tilt);
      const mat = new THREE.MeshStandardMaterial({ color: RAW, roughness: 0.8, vertexColors: true });
      const ravs: THREE.Mesh[] = [];
      for (let j = 0; j < RUSH.ravs; j++) {
        const r = new THREE.Mesh(this.geos[j % 4], mat);
        r.position.set(((j % 3) - 1) * 0.68, 0.34 + (j % 2) * 0.1, j < 3 ? -0.36 : 0.38);
        r.rotation.set((Math.random() - 0.5) * 0.4, Math.random() * 6, (Math.random() - 0.5) * 0.4);
        r.scale.setScalar(0.72);
        r.visible = false;
        tilt.add(r);
        ravs.push(r);
      }
      basket.scale.setScalar(this.u * 1.02);
      S.add(basket);
      const pos = new THREE.Vector3(cx, ROW.vat, 4.4);
      basket.position.copy(pos);
      this.vats.push({ basket, ravs, mat, glow, oil, pos, finger: null, shown: 0, plunge: 0, kick: 0 });
    }
    // The tubs: the flavor's color all over, heaped with frozen ravs.
    RUSH.flavors.forEach((f, i) => {
      const g = new THREE.Group();
      const m = std(f.color, 0, 0.45);
      const w = this.col * 0.88;
      box(w, 2.05, 1.6, m, 0, -0.35, 0, g);
      box(w * 1.05, 0.26, 1.8, std(f.color, 0, 0.3), 0, 0.72, 0, g);
      const cold = new THREE.MeshStandardMaterial({ color: RAW, roughness: 0.85, vertexColors: true });
      for (let j = 0; j < 9; j++) {
        const r = new THREE.Mesh(this.geos[j % 4], cold);
        r.position.set((((j * 0.618) % 1) - 0.5) * w * 0.78, 0.95 + (j % 3) * 0.17, -0.5 + (j % 3) * 0.3);
        r.rotation.set(0.7 + (j % 4) * 0.2, j * 1.3, 0.3 * ((j % 3) - 1));
        r.scale.setScalar(0.85 * this.u);
        g.add(r);
      }
      g.position.set(this.colX(i), ROW.tub, 5);
      S.add(g);
      this.tubs.push({ group: g, kick: 0 });
    });
    box(W, 0.5, 3, std(PALETTE.ink), 0, -9.0, 4);
  }

  // ---- What happens ----

  arrive(seat: number, matt: boolean) {
    const g = new GuestView(matt, this.colX(seat), ROW.head, 1.12 * Math.min(1.12, this.u));
    if (this.leaving.some((x) => x.homeX === g.homeX)) g.delay = 0.7;
    this.seats[seat] = g;
    this.scene.add(g.group);
    return g;
  }
  leave(seat: number, happy: boolean, after: number) {
    const g = this.seats[seat];
    this.seats[seat] = null;
    if (!g) return;
    this.leaving.push(g);
    if (after > 0) window.setTimeout(() => g.leave(happy), after * 1000);
    else g.leave(happy);
  }
  clearGuests() {
    for (const g of [...this.seats, ...this.leaving]) if (g) this.scene.remove(g.group);
    this.seats = [null, null, null];
    this.leaving = [];
    for (const f of this.flies) this.free(f.mesh);
    this.flies = [];
    for (const v of this.vats) {
      v.finger = null;
      v.shown = 0;
    }
  }

  private take(color: THREE.Color) {
    let m = this.pool.pop();
    if (!m) m = new THREE.Mesh(this.geos[this.spare++ % 4], new THREE.MeshStandardMaterial({ roughness: 0.75, vertexColors: true }));
    (m.material as THREE.MeshStandardMaterial).color.copy(color);
    m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    m.visible = false;
    this.scene.add(m);
    return m;
  }
  private free(m: THREE.Mesh) {
    this.scene.remove(m);
    this.pool.push(m);
  }
  private fly(color: THREE.Color, from: THREE.Vector3, to: () => THREE.Vector3, o: { dur: number; delay: number; arc: number; s0: number; s1: number }, done: () => void) {
    this.flies.push({ mesh: this.take(color), from, to, t: 0, ...o, spin: new THREE.Vector3(6 + Math.random() * 6, 4 + Math.random() * 6, 3), done });
  }

  /** A grip of frozen ravs leaps out of the tub and into the basket. */
  load(vat: number, flavor: RushFlavor, landed: (n: number) => void) {
    const v = this.vats[vat]!;
    const tub = this.tubs[RUSH.flavors.findIndex((f) => f.id === flavor)]!;
    tub.kick = 1;
    v.shown = 0;
    v.mat.color.set(RAW);
    const raw = new THREE.Color(RAW);
    for (let j = 0; j < RUSH.ravs; j++) {
      const from = tub.group.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.4 * this.u, 1, 4));
      this.fly(raw, from, () => new THREE.Vector3(v.pos.x + ((j % 3) - 1) * 0.6 * this.u, v.pos.y + 0.2, 9), { dur: 0.3, delay: j * 0.04, arc: 2.4, s0: 0.75 * this.u, s1: 0.72 * this.u }, () => {
        v.shown = Math.max(v.shown, j + 1);
        v.plunge = 1;
        this.spray(v.pos.x, v.pos.y, '#ffcf5a', 3, 5);
        landed(j);
      });
    }
  }

  /** The basket's thrown: the ravs go one after another down the hatch. */
  throwTo(vat: number, seat: number, bite: (n: number, last: boolean) => void) {
    const v = this.vats[vat]!;
    const g = this.seats[seat];
    const n = Math.max(1, RUSH.ravs);
    v.shown = 0;
    v.finger = null;
    v.kick = 1;
    if (!g) return;
    g.openTo = 1;
    const color = v.mat.color.clone();
    const at = v.basket.position.clone();
    for (let j = 0; j < n; j++) {
      const from = at.clone().add(new THREE.Vector3(((j % 3) - 1) * 0.6 * this.u, 0.5, 5));
      this.fly(color, from, () => g.mouthAt.clone().setZ(12), { dur: 0.24, delay: j * 0.05, arc: 1.5, s0: 0.95 * this.u, s1: 0.5 * this.u }, () => {
        g.bite();
        this.spray(g.mouthAt.x, g.mouthAt.y, '#e8a53a', 4, 5);
        if (j === n - 1) g.openTo = 0;
        bite(j, j === n - 1);
      });
    }
  }

  spray(x: number, y: number, color: string, n: number, speed: number, up = 0.6) {
    for (let i = 0; i < n && this.specks.length < 220; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.8);
      const life = 0.35 + Math.random() * 0.4;
      this.specks.push({ x, y, z: 13, vx: Math.cos(a) * s, vy: Math.sin(a) * s + speed * up, g: 18, life, max: life, size: 0.06 + Math.random() * 0.1, color } as Speck & { color: string });
    }
  }
  private puff(x: number, y: number, color: string, z = 3.4) {
    if (this.specks.length >= 220) return;
    const life = 0.7 + Math.random() * 0.4;
    this.specks.push({ x: x + (Math.random() - 0.5) * 1.6 * this.u, y, z, vx: (Math.random() - 0.5) * 0.6, vy: 1.4 + Math.random(), g: -1, life, max: life, size: 0.07 + Math.random() * 0.09, color } as Speck & { color: string });
  }
  shake(a: number) {
    this.shakeAmt = Math.max(this.shakeAmt, a);
  }

  private doneness(v: Vat, frenzy: boolean) {
    const f = flavorOf(v.flavor!);
    const c = v.cooked;
    if (c < f.cook) return 0.44 * Math.pow(c / f.cook, 1.4);
    if (frenzy || c < f.cook + f.gold) return 0.5 + 0.1 * Math.min(1, (c - f.cook) / f.gold);
    return Math.min(1, 0.7 + (0.3 * (c - f.cook - f.gold)) / f.late);
  }

  render(sim: RushSim, dt: number, beat: number) {
    this.time += dt;
    const hot = sim.frenzy > 0;
    const U = this.burst.uniforms;
    U.t!.value += dt;
    U.a!.value += ((hot ? 1 : 0) - U.a!.value) * (1 - Math.exp(-dt * 7));
    let look: { x: number; y: number } | null = null;
    sim.vats.forEach((s, i) => {
      const v = this.vats[i]!;
      const d = s.flavor ? sim.doneness(s) : 'raw';
      const golden = !!s.flavor && d === 'golden';
      const k = 1 - Math.exp(-dt * (v.finger ? 34 : 17));
      const home = v.pos;
      const b = v.basket.position;
      v.plunge *= Math.exp(-dt * 9);
      v.kick *= Math.exp(-dt * 8);
      const bob = s.flavor ? Math.sin(this.time * 9 + i * 2) * 0.035 : 0.25;
      const hop = golden && !v.finger ? Math.abs(Math.sin(this.time * 9)) * 0.22 : 0;
      const tx = v.finger ? v.finger.x : home.x + (d === 'late' ? Math.sin(this.time * 55) * 0.05 : 0);
      const ty = v.finger ? v.finger.y : home.y + bob + hop - v.plunge * 0.16;
      b.x += (tx - b.x) * k;
      b.y += (ty - b.y) * k;
      b.z = v.finger ? 9 : 4.4;
      v.basket.rotation.z = v.finger ? THREE.MathUtils.clamp((tx - b.x) * -0.25, -0.5, 0.5) : v.basket.rotation.z * Math.exp(-dt * 10);
      v.basket.scale.setScalar(this.u * (v.finger ? 1.12 : 1.02) * (1 + v.kick * 0.1));
      if (s.flavor) rampColor(this.doneness(s, hot), v.mat.color);
      v.mat.emissive.set(golden ? '#5a2a00' : '#000000');
      v.mat.emissiveIntensity = golden ? 0.35 + 0.3 * Math.sin(this.time * 9) : 0;
      v.ravs.forEach((r, j) => {
        r.visible = !!s.flavor && j < v.shown;
        if (s.flavor && !v.finger) r.position.y = 0.34 + (j % 2) * 0.1 + Math.sin(this.time * 7 + j * 1.9) * 0.05;
      });
      v.glow.color.set(d === 'late' ? '#ff3b1f' : d === 'burnt' ? '#1c1210' : '#ffd23f');
      const g = golden ? 0.75 + 0.25 * Math.sin(this.time * 9) : s.flavor && d === 'late' ? 0.6 + 0.4 * Math.sin(this.time * 22) : 0;
      v.glow.opacity += (g - v.glow.opacity) * (1 - Math.exp(-dt * 14));
      if (s.flavor && !v.finger && Math.random() < dt * (golden ? 16 : 11)) this.puff(home.x, home.y + (Math.random() - 0.5), golden ? '#fff0a8' : '#ffd98a');
      if (d === 'late' || d === 'burnt') if (s.flavor && Math.random() < dt * (d === 'burnt' ? 60 : 16)) this.puff(b.x, b.y + 0.6, d === 'burnt' ? '#2a211d' : '#6b5a50', 11);
      if (v.finger) look = { x: b.x, y: b.y };
      else if (golden && !look) look = { x: b.x, y: b.y };
    });
    this.tubs.forEach((t, i) => {
      t.kick *= Math.exp(-dt * 11);
      t.group.scale.set(1 + t.kick * 0.09, 1 - t.kick * 0.13, 1);
      const on = sim.menu.includes(RUSH.flavors[i]!.id);
      const y = on ? ROW.tub : ROW.tub - 5;
      t.group.position.y += (y - t.group.position.y) * (1 - Math.exp(-dt * 7));
    });
    // Whoever wants what's in your hand opens wide as it comes.
    const held = sim.vats.findIndex((_, i) => !!this.vats[i]!.finger);
    this.seats.forEach((g, i) => {
      if (!g) return;
      const s = sim.seats[i];
      g.cross = s && !hot ? Math.max(0, 1 - s.patience / Math.min(s.max, 12)) : 0;
      g.joy = hot ? 1 : 0;
      const flying = this.flies.length > 0 && g.chew > 0;
      if (held >= 0 && !flying) {
        const f = sim.vats[held]!.flavor;
        const b = this.vats[held]!.basket.position;
        const ready = f && sim.doneness(sim.vats[held]!) !== 'raw' && sim.wants(i, f);
        g.openTo = ready ? 0.45 + 0.55 * Math.max(0, 1 - Math.hypot(b.x - g.homeX, (b.y - g.homeY) * 0.5) / 4.5) : 0;
      } else if (!this.flies.length) g.openTo = hot ? 0.8 : 0;
      g.update(dt, look, beat);
    });
    for (const g of this.leaving) g.update(dt, look, beat);
    this.leaving = this.leaving.filter((g) => {
      if (g.dead) this.scene.remove(g.group);
      return !g.dead;
    });
    const landed: Fly[] = [];
    this.flies = this.flies.filter((f) => {
      if (f.delay > 0) {
        f.delay -= dt;
        return true;
      }
      f.mesh.visible = true;
      f.t += dt / f.dur;
      const p = Math.min(1, f.t);
      const to = f.to();
      f.mesh.position.lerpVectors(f.from, to, p);
      f.mesh.position.y += Math.sin(p * Math.PI) * f.arc;
      f.mesh.scale.setScalar((f.s0 + (f.s1 - f.s0) * p) * (1 + 0.25 * Math.sin(p * Math.PI)));
      f.mesh.rotation.x += f.spin.x * dt;
      f.mesh.rotation.y += f.spin.y * dt;
      if (p < 1) return true;
      this.free(f.mesh);
      landed.push(f);
      return false;
    });
    for (const f of landed) f.done();
    this.specks = this.specks.filter((s) => {
      s.life -= dt;
      s.vy -= s.g * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      return s.life > 0;
    });
    this.specks.forEach((s, i) => {
      const r = s.size * Math.min(1, (s.life / s.max) * 2);
      this.m4.makeScale(r, r, r).setPosition(s.x, s.y, s.z);
      this.speckMesh.setMatrixAt(i, this.m4);
      this.speckMesh.setColorAt(i, this.speckColor.set((s as Speck & { color: string }).color));
    });
    this.speckMesh.count = this.specks.length;
    this.speckMesh.instanceMatrix.needsUpdate = true;
    if (this.speckMesh.instanceColor) this.speckMesh.instanceColor.needsUpdate = true;
    this.shakeAmt *= Math.exp(-dt * 9);
    const a = this.shakeAmt + (hot ? 0.035 : 0);
    this.cam.position.x = (Math.random() - 0.5) * a;
    this.cam.position.y = (Math.random() - 0.5) * a;
    this.renderer.render(this.scene, this.cam);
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
