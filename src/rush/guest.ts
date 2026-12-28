import * as THREE from 'three';

// The people at the counter: rubber-hose cartoon heads made of balls and tubes, thick black outlines,
// eyes that follow the food and a mouth that opens for it. Placeholders with the right slots, until Taj's.

const INK = '#1c1210';
const mats = new Map<string, THREE.MeshStandardMaterial>();
const mat = (c: string) => {
  let m = mats.get(c);
  if (!m) mats.set(c, (m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 })));
  return m;
};
const outline = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
const ball = new THREE.SphereGeometry(1, 28, 20);
const low = new THREE.SphereGeometry(1, 14, 10);
const cube = new THREE.BoxGeometry(1, 1, 1);
const dome = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
const disc = new THREE.CylinderGeometry(1, 1, 1, 24);
const spike = new THREE.ConeGeometry(0.3, 0.85, 7);
const arc = new THREE.TorusGeometry(1, 0.2, 8, 18, Math.PI);

function part(g: THREE.BufferGeometry, color: string, pos: [number, number, number], s: [number, number, number], line = 0, rz = 0) {
  const o = new THREE.Group();
  const m = new THREE.Mesh(g, mat(color));
  m.scale.set(...s);
  o.add(m);
  if (line) {
    const l = new THREE.Mesh(g, outline);
    l.scale.set(s[0] + line, s[1] + line, s[2] + line);
    o.add(l);
  }
  o.position.set(...pos);
  o.rotation.z = rz;
  return o;
}

const SKIN = ['#ffd2a8', '#f3b27a', '#c98350', '#8d5632', '#6b3f26', '#ffc2a0', '#e8a06c'];
const SHIRT = ['#1f9d55', '#fff3da', '#3f73b8', '#f5b81f', '#8f6bbf', '#e8573f', '#2aa7a0'];
const HAIR = ['#2a1a12', '#5a3219', '#b5651d', '#e6b34a', '#8d8d92', '#d9d9de', '#c23b22', '#e36bb0'];
const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]!;

/** What's on top: each builds itself around a head of radius 1. */
const TOPS: ((g: THREE.Group, hair: string) => void)[] = [
  // A ball cap.
  (g, h) => {
    g.add(part(dome, h, [0, 0.34, 0], [1.04, 0.82, 1.04], 0.07));
    g.add(part(disc, h, [0, 0.42, 0.85], [0.72, 0.1, 0.5], 0.05));
  },
  // A bun.
  (g, h) => {
    g.add(part(dome, h, [0, 0.22, -0.06], [1.06, 0.9, 1.0], 0.07));
    g.add(part(ball, h, [0, 1.28, -0.1], [0.42, 0.4, 0.4], 0.07));
  },
  // Big and round.
  (g, h) => {
    for (const [x, y, r] of [[-0.85, 0.35, 0.55], [-0.6, 0.95, 0.6], [0, 1.2, 0.68], [0.6, 0.95, 0.6], [0.85, 0.35, 0.55]] as [number, number, number][]) g.add(part(low, h, [x, y, -0.35], [r, r, r * 0.8], 0.08));
  },
  // A beanie with a pom.
  (g, h) => {
    g.add(part(dome, h, [0, 0.3, 0], [1.05, 0.95, 1.05], 0.07));
    g.add(part(disc, '#fff3da', [0, 0.36, 0], [1.1, 0.24, 1.1], 0.05));
    g.add(part(low, '#fff3da', [0, 1.32, 0], [0.26, 0.26, 0.26], 0.06));
  },
  // Going, going...
  (g, h) => {
    for (const x of [-1, 1]) g.add(part(low, h, [x * 0.93, 0.12, -0.1], [0.24, 0.42, 0.4], 0.06));
    g.add(part(arc, h, [0.05, 0.92, 0.1], [0.24, 0.3, 0.2], 0, 0.2));
  },
  // Long, both sides.
  (g, h) => {
    g.add(part(dome, h, [0, 0.2, -0.08], [1.08, 0.94, 1.0], 0.07));
    for (const x of [-1, 1]) g.add(part(ball, h, [x * 0.92, -0.42, -0.35], [0.36, 0.85, 0.4], 0.07));
  },
  // Spikes.
  (g, h) => {
    for (let i = -2; i <= 2; i++) g.add(part(spike, h, [i * 0.36, 1.08 - Math.abs(i) * 0.14, -0.1], [1, 1, 1], 0.16, -i * 0.3));
  },
];

let lastTop = -1;

export class GuestView {
  group = new THREE.Group();
  /** World spot of the mouth, for things flying into it. */
  mouthAt = new THREE.Vector3();
  /** 0 shut, 1 as wide as it goes. */
  open = 0;
  openTo = 0;
  /** Seconds of chewing left. */
  chew = 0;
  /** 0 calm, 1 about to walk. */
  cross = 0;
  joy = 0;
  no = 0;
  state: 'in' | 'here' | 'happy' | 'gone' = 'in';
  t = 0;
  dead = false;
  /** Hold off coming in: whoever was in this seat is still finishing. */
  delay = 0;
  private head = new THREE.Group();
  private mouth = new THREE.Group();
  private smile: THREE.Object3D;
  private eyes: { white: THREE.Object3D; pupil: THREE.Object3D; shut: THREE.Object3D }[] = [];
  private brows: THREE.Object3D[] = [];
  private cheeks: THREE.Object3D[] = [];
  private red: THREE.MeshBasicMaterial;
  private phase = Math.random() * 9;
  private squash = 0;
  private wide = 1;

  constructor(matt: boolean, public homeX: number, public homeY: number, private size: number) {
    const skin = matt ? '#f6cfab' : pick(SKIN);
    const hair = matt ? '#1b1b1d' : pick(HAIR);
    const shirt = matt ? '#1b1b1d' : pick(SHIRT);
    this.wide = matt ? 1.02 : 0.9 + Math.random() * 0.24;
    const tall = matt ? 1 : 1.12 - (this.wide - 0.9) * 0.7;
    const H = this.head;
    H.add(part(ball, skin, [0, 0, 0], [this.wide, tall, 0.9], 0.075));
    for (const x of [-1, 1]) H.add(part(low, skin, [x * this.wide * 1.0, -0.05, -0.1], [0.2, 0.27, 0.15], 0.06));
    if (matt) {
      // The beard, the cap.
      H.add(part(ball, '#1b1b1d', [0, -0.42, 0.13], [0.9, 0.66, 0.86]));
      TOPS[0]!(H, '#1b1b1d');
    } else {
      let i = Math.floor(Math.random() * TOPS.length);
      if (i === lastTop) i = (i + 1) % TOPS.length;
      lastTop = i;
      TOPS[i]!(H, hair);
      if (Math.random() < 0.28) for (const x of [-1, 1]) H.add(part(low, hair, [x * 0.19, -0.2, 0.93], [0.27, 0.1, 0.1], 0, x * -0.25));
    }
    for (const x of [-1, 1]) {
      const at = x * 0.35;
      const white = part(ball, '#ffffff', [at, 0.17, 0.78], [0.27, 0.35, 0.2], 0.055);
      const pupil = part(low, INK, [at, 0.17, 1.02], [0.125, 0.17, 0.06]);
      pupil.add(part(low, '#ffffff', [0.05, 0.07, 0.06], [0.04, 0.05, 0.03]));
      const shut = part(arc, INK, [at, 0.12, 1.04], [0.2, 0.2, 0.2]);
      shut.visible = false;
      const brow = part(cube, matt ? '#1b1b1d' : hair, [at, 0.62, 0.95], [0.4, 0.1, 0.1]);
      H.add(white, pupil, shut, brow);
      this.eyes.push({ white, pupil, shut });
      this.brows.push(brow);
      const cheek = part(low, '#ff8f7a', [x * 0.62, -0.2, 0.7], [0.2, 0.13, 0.08]);
      this.cheeks.push(cheek);
      if (!matt) H.add(cheek);
    }
    H.add(part(low, matt ? skin : '#ff9d7a', [0, -0.05, 1.02], [0.15, 0.13, 0.13], 0.045));
    // The mouth: a hole with a tongue and a row of teeth, scaled open; and a smile for when it's shut.
    this.mouth.add(part(ball, '#5b1010', [0, 0, 0], [0.46, 0.46, 0.1], 0.07));
    this.mouth.add(part(low, '#ff6f73', [0, -0.24, 0.07], [0.27, 0.17, 0.06]));
    this.mouth.add(part(cube, '#ffffff', [0, 0.33, 0.08], [0.5, 0.14, 0.06]));
    this.mouth.position.set(0, -0.45, 1.0);
    this.smile = part(arc, matt ? '#f6cfab' : INK, [0, -0.36, 1.04], [0.24, 0.17, 0.2], 0, Math.PI);
    H.add(this.mouth, this.smile);
    // Steam-red, laid over the face as they run out of patience.
    this.red = new THREE.MeshBasicMaterial({ color: '#ff2a12', transparent: true, opacity: 0, depthWrite: false });
    const flush = new THREE.Mesh(ball, this.red);
    flush.scale.set(this.wide * 1.005, tall * 1.005, 0.905);
    H.add(flush);
    const body = new THREE.Group();
    body.add(part(ball, shirt, [0, -1.85, -0.3], [1.15, 1.0, 0.7], 0.08));
    if (matt) for (const x of [-1, 1]) body.add(part(cube, '#3f73b8', [x * 0.45, -1.3, 0.35], [0.2, 0.9, 0.1], 0.03));
    this.group.add(body, H);
    this.group.scale.setScalar(size);
    this.group.position.set(homeX, homeY - 6, 0);
    this.mouthAt.set(homeX, homeY - 0.45 * size, 1.2 * size);
  }

  leave(happy: boolean) {
    this.state = happy ? 'happy' : 'gone';
    this.t = 0;
    this.openTo = 0;
  }
  bite() {
    this.squash = 1;
    this.chew = 0.45;
  }

  update(dt: number, look: { x: number; y: number } | null, beat: number) {
    if (this.delay > 0) {
      this.delay -= dt;
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    this.t += dt;
    this.phase += dt;
    let y = this.homeY;
    let x = this.homeX;
    let rot = Math.sin(this.phase * 1.9) * 0.04;
    if (this.state === 'in') {
      const p = Math.min(1, this.t / 0.42);
      const e = 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2;
      y = this.homeY - 5.2 * this.size * (1 - e);
      if (p >= 1) this.state = 'here';
    } else if (this.state === 'happy') {
      const p = this.t / 0.75;
      y = this.homeY + Math.sin(Math.min(1, p * 1.5) * Math.PI) * 1.1 - (p > 0.6 ? (p - 0.6) * 15 : 0);
      rot = Math.sin(this.t * 22) * 0.16;
      if (p > 1) this.dead = true;
    } else if (this.state === 'gone') {
      const p = this.t / 0.8;
      x += Math.sin(this.t * 34) * 0.1 * (1 - p);
      y = this.homeY - 5.5 * Math.max(0, p - 0.35) ** 1.4 * 1.6;
      if (p > 1.1) this.dead = true;
    }
    if (this.no > 0) {
      this.no -= dt;
      this.head.rotation.y = Math.sin(this.no * 26) * 0.55;
    } else this.head.rotation.y *= Math.exp(-dt * 12);
    if (this.cross > 0.7 && this.state === 'here') x += Math.sin(this.phase * 40) * 0.045 * (this.cross - 0.5);
    this.squash *= Math.exp(-dt * 13);
    const pump = beat * 0.035 + (this.joy > 0 ? beat * 0.08 : 0);
    this.head.scale.set(1 + this.squash * 0.13 + pump * 0.5, 1 - this.squash * 0.15 + pump, 1);
    this.group.position.set(x, y, 0);
    this.group.rotation.z = rot;
    // The mouth.
    this.chew = Math.max(0, this.chew - dt);
    const to = this.openTo;
    this.open += (to - this.open) * (1 - Math.exp(-dt * 20));
    const chomp = this.chew > 0 && to < 0.5 ? 0.16 + 0.14 * Math.sin(this.phase * 30) : 0;
    const o = Math.max(this.open, chomp);
    this.mouth.visible = o > 0.08;
    this.smile.visible = !this.mouth.visible;
    this.mouth.scale.set(0.62 + o * 0.5, Math.max(0.12, o * 1.12), 1);
    const sad = this.cross > 0.6 || this.state === 'gone';
    this.smile.rotation.z = sad ? 0 : Math.PI;
    this.smile.position.y = sad ? -0.56 : -0.36;
    // The eyes: on the food if there's any, wandering if not.
    const glad = this.state === 'happy' || (this.chew > 0 && to < 0.5);
    const lx = look ? look.x - x : Math.sin(this.phase * 0.7) * 2;
    const ly = look ? look.y - y : -2 + Math.sin(this.phase * 0.5) * 1.5;
    const d = Math.max(1, Math.hypot(lx, ly));
    this.eyes.forEach((e, i) => {
      e.white.visible = e.pupil.visible = !glad;
      e.shut.visible = glad;
      const at = (i ? 1 : -1) * 0.35;
      e.pupil.position.x += (at + (lx / d) * 0.12 - e.pupil.position.x) * (1 - Math.exp(-dt * 16));
      e.pupil.position.y += (0.17 + (ly / d) * 0.15 - e.pupil.position.y) * (1 - Math.exp(-dt * 16));
      const big = 1 + o * 0.18;
      e.white.scale.setScalar(big);
      const b = this.brows[i]!;
      b.rotation.z = (i ? 1 : -1) * (sad ? 0.5 * Math.max(0.6, this.cross) : -0.12);
      b.position.y = 0.62 + o * 0.12 - (sad ? 0.1 : 0);
    });
    this.red.opacity = this.state === 'happy' ? 0 : Math.max(0, this.cross - 0.45) * 0.75;
    const m = this.size;
    this.mouthAt.set(x, y - 0.45 * m, 1.2 * m);
  }
}
