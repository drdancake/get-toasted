import * as THREE from 'three';
import { PALETTE, ravGeometry } from './models';

// The Gateway Arch, as a slingshot.
//
// The real one (National Park Service figures): 630 ft tall and 630 ft wide, a weighted catenary,
// with a hollow equilateral-triangle section that tapers from 54 ft a side at the ground to 17 ft
// at the top, skinned in stainless steel plate. Its centroid curve is Saarinen's:
//   y = 693.8597 - 68.7672 * cosh(0.0100333 * x)   (feet, |x| <= 299.2239, apex 625.09)
// and the section's flat face is turned outward, its edge inward. This builds that, to scale.

const XM = 299.2239;
const curveY = (x: number) => 693.8597 - 68.7672 * Math.cosh(0.0100333 * x);
const APEX = curveY(0);
/** How much thicker than the real thing the legs are drawn. */
const FAT = 1.7;

/** Stations along the centroid curve, evenly spaced along its length (so the steep legs get as many as the crown). */
function stations(n: number) {
  const fine: { x: number; y: number; s: number }[] = [];
  let s = 0;
  for (let i = 0; i <= 600; i++) {
    const x = -XM + (2 * XM * i) / 600;
    const y = curveY(x);
    const prev = fine[fine.length - 1];
    if (prev) s += Math.hypot(x - prev.x, y - prev.y);
    fine.push({ x, y, s });
  }
  const out: { x: number; y: number }[] = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const want = (s * i) / n;
    while (j < fine.length - 2 && (fine[j + 1]?.s ?? 0) < want) j++;
    const a = fine[j] ?? { x: 0, y: 0, s: 0 };
    const b = fine[j + 1] ?? a;
    const f = b.s > a.s ? (want - a.s) / (b.s - a.s) : 0;
    out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
  }
  return out;
}

/** The steel's panel seams: a faint line across the face every plate. */
function seamTexture() {
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 8, 64);
    g.fillStyle = '#9aa3a9';
    g.fillRect(0, 0, 8, 2);
    g.fillStyle = '#eef2f4';
    g.fillRect(0, 2, 8, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * The Arch, `size` world units tall (and as wide), standing on y = 0 in the xy plane.
 * `userData.anchor(side, up)` gives a point on a leg (side -1 or 1, up 0..1 of the way to the crown)
 * on its inner edge, for tying things to.
 */
export function archModel(size = 2.6) {
  const k = size / 630;
  const st = stations(72);
  const pos: number[] = [];
  const uv: number[] = [];
  const ring: THREE.Vector3[][] = [];
  const inner: THREE.Vector3[] = [];
  for (let i = 0; i < st.length; i++) {
    const p = st[i] ?? { x: 0, y: 0 };
    const a = st[Math.max(0, i - 1)] ?? p;
    const b = st[Math.min(st.length - 1, i + 1)] ?? p;
    const tx = b.x - a.x;
    const ty = b.y - a.y;
    const tl = Math.hypot(tx, ty) || 1;
    // Outward: square to the curve, pointing away from the middle of the arch.
    let nx = ty / tl;
    let ny = -tx / tl;
    if (nx * p.x + ny * (p.y - 300) < 0) {
      nx = -nx;
      ny = -ny;
    }
    // (The section is drawn fatter than life, the same all the way up, so it reads at the size of a thumbnail. The taper is the real one.)
    const side = (54 + (17 - 54) * (p.y / APEX)) * FAT;
    const rIn = side / (2 * Math.sqrt(3));
    const rOut = side / Math.sqrt(3);
    const c = new THREE.Vector3(p.x * k, (p.y + 4) * k, 0);
    // Flat face outward (two corners), edge inward (one).
    const v0 = c.clone().add(new THREE.Vector3(nx * rIn * k, ny * rIn * k, (side / 2) * k));
    const v1 = c.clone().add(new THREE.Vector3(nx * rIn * k, ny * rIn * k, (-side / 2) * k));
    const v2 = c.clone().add(new THREE.Vector3(-nx * rOut * k, -ny * rOut * k, 0));
    ring.push([v0, v1, v2]);
    inner.push(v2);
  }
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, v0: number, v1: number) => {
    for (const [p, u, v] of [
      [a, 0, v0],
      [b, 1, v0],
      [c, 1, v1],
      [a, 0, v0],
      [c, 1, v1],
      [d, 0, v1],
    ] as [THREE.Vector3, number, number][]) {
      pos.push(p.x, p.y, p.z);
      uv.push(u, v);
    }
  };
  for (let i = 0; i < ring.length - 1; i++) {
    const r0 = ring[i];
    const r1 = ring[i + 1];
    if (!r0 || !r1) continue;
    for (let e = 0; e < 3; e++) {
      const a = r0[e];
      const b = r0[(e + 1) % 3];
      const c = r1[(e + 1) % 3];
      const d = r1[e];
      if (a && b && c && d) quad(a, b, c, d, i * 0.75, (i + 1) * 0.75);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const steel = new THREE.MeshStandardMaterial({ color: '#dfe6ec', metalness: 0.7, roughness: 0.24, map: seamTexture(), side: THREE.DoubleSide, flatShading: true });
  const arch = new THREE.Mesh(geo, steel);
  const g = new THREE.Group();
  g.add(arch);
  // The ground it stands on: two little concrete pads, like the real footings.
  const pad = new THREE.MeshStandardMaterial({ color: '#cfc8bb', roughness: 0.9 });
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.2 * size, 0.035 * size, 0.2 * size), pad);
    m.position.set(sx * XM * k, 0.0175 * size, 0);
    g.add(m);
  }
  g.userData.anchor = (sideSign: number, up: number) => {
    const half = (inner.length - 1) / 2;
    const i = Math.round(sideSign < 0 ? half * up : inner.length - 1 - half * up);
    return (inner[i] ?? new THREE.Vector3()).clone();
  };
  return g;
}

const FLAG = [PALETTE.green, PALETTE.white, PALETTE.red];

/**
 * The slingshot: the Arch, a rubber band in the Italian flag's three stripes tied to its legs, and
 * a leather cup that holds what you've grabbed. The owner places it, feeds it the finger and the
 * count each frame, and lets go.
 */
export class ArchSling {
  readonly group = new THREE.Group();
  private arch: THREE.Group;
  private band: THREE.Mesh;
  private bandPos: THREE.BufferAttribute;
  private cup = new THREE.Group();
  private cupMat: THREE.MeshStandardMaterial;
  private ravs: THREE.Mesh[] = [];
  private age = 0;
  private kick = 0;
  private n = 0;
  /** Since it was let go (it twangs, then it's gone); null while it's held. */
  private gone: number | null = 0.99;
  private lean = 0;
  private pouch = new THREE.Vector3();

  constructor(private size = 2.6) {
    this.arch = archModel(size);
    this.group.add(this.arch);
    // The band: three stripes, each two flat runs (left leg to cup, cup to right leg).
    const geo = new THREE.BufferGeometry();
    this.bandPos = new THREE.BufferAttribute(new Float32Array(3 * 2 * 6 * 3), 3);
    const col = new Float32Array(3 * 2 * 6 * 3);
    FLAG.forEach((hex, s) => {
      const c = new THREE.Color(hex);
      for (let v = 0; v < 12; v++) col.set([c.r, c.g, c.b], (s * 12 + v) * 3);
    });
    geo.setAttribute('position', this.bandPos);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.band = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    this.band.frustumCulled = false;
    this.group.add(this.band);
    // The cup: a leather pouch, its rim bound in the same three colors.
    this.cupMat = new THREE.MeshStandardMaterial({ color: '#8a5527', roughness: 0.78, side: THREE.DoubleSide, emissive: '#000000' });
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), this.cupMat);
    this.cup.add(bowl);
    FLAG.forEach((hex, i) => {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.055, 8, 14, (Math.PI * 2) / 3), new THREE.MeshStandardMaterial({ color: hex, roughness: 0.5 }));
      rim.rotation.x = Math.PI / 2;
      rim.rotation.z = (i * Math.PI * 2) / 3;
      this.cup.add(rim);
    });
    // What's in it: a little pile of frozen ravs, one more showing for each you've grabbed.
    const rg = ravGeometry(0);
    rg.computeBoundingBox();
    const bb = rg.boundingBox;
    const w = bb ? Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z) : 1;
    const frozen = new THREE.MeshStandardMaterial({ color: '#efe3c6', roughness: 0.85 });
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(rg, frozen);
      const a = i * 2.4;
      const r = i === 0 ? 0 : 0.14 + 0.05 * (i % 3);
      m.position.set(Math.cos(a) * r, -0.12 + i * 0.045, Math.sin(a) * r * 0.7);
      m.rotation.set(1.2 + Math.sin(i * 1.7) * 0.5, i * 1.1, Math.cos(i * 2.3) * 0.5);
      m.scale.setScalar(0.42 / w);
      m.visible = false;
      this.ravs.push(m);
      this.cup.add(m);
    }
    this.group.add(this.cup);
    this.group.visible = false;
  }

  /** Stand it up at this spot (its feet straddle x; y is the ground). */
  show(x: number, y: number, z: number) {
    this.group.position.set(x, y, z);
    this.group.visible = true;
    this.age = 0;
    this.gone = null;
    this.n = 0;
    this.kick = 1;
    this.pouch.set(0, this.size * 0.3, 0.2);
  }

  /** Each frame while it's held: where the finger is (world), how many are in the cup, and whether that's the number. */
  hold(dt: number, fx: number, fy: number, n: number, state: 'hit' | 'over' | '') {
    this.pouch.set(fx - this.group.position.x, fy - this.group.position.y, 0.35);
    if (n !== this.n) {
      this.n = n;
      this.kick = 1;
    }
    this.cupMat.emissive.set(state === 'hit' ? '#a87400' : state === 'over' ? '#8a0f0f' : '#000000');
    this.step(dt);
  }

  /** Let go: the band snaps back and the Arch twangs, then it's put away. */
  release() {
    if (this.gone === null) this.gone = 0;
  }

  /** Each frame after it's let go, until it's gone. */
  idle(dt: number) {
    if (this.gone === null || !this.group.visible) return;
    this.gone += dt;
    if (this.gone > 0.55) {
      this.group.visible = false;
      return;
    }
    this.step(dt);
  }

  private step(dt: number) {
    this.age += dt;
    this.kick = Math.max(0, this.kick - dt * 5);
    const held = this.gone === null;
    // It pops up out of the bin with a bounce, and sinks away when it's done.
    const up = Math.min(1, this.age / 0.22);
    const pop = held ? 1 + 0.35 * Math.sin(up * Math.PI) * (1 - up) + (up - 1) * 0 : Math.max(0, 1 - Math.max(0, (this.gone ?? 0) - 0.3) / 0.25);
    this.arch.scale.set(up * pop, up * pop, up * pop);
    // It leans into the pull, and twangs when let go.
    const pull = held ? Math.max(-1, Math.min(1, this.pouch.x / (this.size * 1.2))) : 0;
    const want = held ? pull * 0.16 : 0.22 * Math.exp(-9 * (this.gone ?? 0)) * Math.sin(46 * (this.gone ?? 0));
    this.lean += (want - this.lean) * Math.min(1, dt * (held ? 14 : 60));
    this.arch.rotation.z = -this.lean;
    this.arch.rotation.x = held ? Math.max(0, -this.pouch.y / (this.size * 3)) * 0.5 : 0;
    // The cup: under the finger, fatter the more it holds, squashing as each one lands in it.
    const anchor = this.arch.userData.anchor as (s: number, u: number) => THREE.Vector3;
    const la = anchor(-1, 0.42).applyEuler(this.arch.rotation).multiplyScalar(up * pop);
    const ra = anchor(1, 0.42).applyEuler(this.arch.rotation).multiplyScalar(up * pop);
    const rest = la.clone().add(ra).multiplyScalar(0.5).setZ(0.2);
    const at = held ? this.pouch : rest;
    this.cup.visible = held;
    const fat = 0.62 + Math.min(12, this.n) * 0.045;
    const sq = this.kick * 0.22;
    this.cup.position.copy(at);
    this.cup.scale.set(fat * (1 + sq), fat * (1 - sq), fat * (1 + sq));
    this.ravs.forEach((m, i) => (m.visible = i < this.n));
    // The band: three stripes side by side from each leg to the cup's rim.
    const p = this.bandPos;
    let o = 0;
    const put = (v: THREE.Vector3) => {
      p.setXYZ(o++, v.x, v.y, v.z);
    };
    const wide = 0.05 * this.size * 0.6;
    for (let s = 0; s < 3; s++) {
      for (const [from, sign] of [
        [la, -1],
        [ra, 1],
      ] as [THREE.Vector3, number][]) {
        const to = at.clone().add(new THREE.Vector3(sign * 0.42 * fat * (held ? 1 : 0), 0, 0));
        const dir = to.clone().sub(from);
        const perp = new THREE.Vector3(-dir.y, dir.x, 0).normalize().multiplyScalar(wide);
        const a0 = from.clone().add(perp.clone().multiplyScalar(s - 1.5));
        const a1 = from.clone().add(perp.clone().multiplyScalar(s - 0.5));
        const b0 = to.clone().add(perp.clone().multiplyScalar(s - 1.5));
        const b1 = to.clone().add(perp.clone().multiplyScalar(s - 0.5));
        for (const v of [a0, a1, b1, a0, b1, b0]) put(v.setZ(v.z + 0.02));
      }
    }
    p.needsUpdate = true;
  }
}
