import * as THREE from 'three';
import { flatten, shared } from './dispose';
import { DONENESS_RAMP } from '../config/look';

// Procedural low-poly stand-ins for Taj's models. Everything here is built from
// primitives in code so it weighs nothing; swap any of it for a GLB later.

/** Deterministic hash so shared vertices on face seams move together (no cracks). */
function hash3(x: number, y: number, z: number) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * A toasted ravioli: a square pillow with a domed middle, a thin flat flange
 * and a crimped (zigzag) cut edge. Unit size: 1 across. Vertex colors carry
 * the breadcrumb speckle; tint it with the material color for doneness.
 */
export function ravGeometry(variant: number) {
  const seg = 10;
  const g = new THREE.BoxGeometry(1, 0.3, 1, seg, 1, seg);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const colors: number[] = [];
  const v = variant * 3.17;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const s = Math.max(Math.abs(x), Math.abs(z)) / 0.5; // 0 center, 1 cut edge
    const top = y > 0;
    let ny: number;
    let nx = x;
    let nz = z;
    if (s > 0.79) {
      ny = y * 0.32; // flange
      if (s > 0.99) {
        // Crimp: alternate cut-edge vertices in and out.
        const t = Math.abs(x) >= Math.abs(z) ? z : x;
        const k = Math.round((t + 0.5) * seg);
        const push = k % 2 === 0 ? 1.05 : 0.97;
        if (Math.abs(x) >= Math.abs(z)) nx *= push;
        if (Math.abs(z) >= Math.abs(x)) nz *= push;
      }
    } else {
      const dome = 1 - (s / 0.79) ** 2;
      ny = top ? y * (0.55 + 1.5 * dome) : y * (0.5 + 0.5 * dome);
    }
    const j = hash3(x + v, y, z);
    nx += (hash3(z, x + v, y) - 0.5) * 0.035;
    nz += (hash3(y, z, x + v) - 0.5) * 0.035;
    ny += (j - 0.5) * 0.03 * (top ? 1 : 0.3);
    pos.setXYZ(i, nx, ny, nz);
    const c = 0.78 + j * 0.3; // breadcrumb speckle
    colors.push(c, c * 0.97, c * 0.92);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return shared(g);
}

/** Doneness 0..1 to the ramp color. */
const RAMP = DONENESS_RAMP.map((s) => ({ at: s.at, color: new THREE.Color(s.color) }));
export function rampColor(d: number, out = new THREE.Color()) {
  for (let i = 1; i < RAMP.length; i++) {
    const a = RAMP[i - 1];
    const b = RAMP[i];
    if (!a || !b) continue;
    if (d <= b.at || i === RAMP.length - 1) {
      const t = THREE.MathUtils.clamp((d - a.at) / Math.max(b.at - a.at, 1e-6), 0, 1);
      return out.copy(a.color).lerp(b.color, t);
    }
  }
  return out.copy(RAMP[0]?.color ?? new THREE.Color('#fff'));
}

const steel = () => new THREE.MeshStandardMaterial({ color: '#c4cad0', metalness: 0.35, roughness: 0.32 });

function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

/**
 * The basket on the one stage, seen from the front: as wide as the catch basket, running back into
 * the screen, its handle coming toward you. Origin at the floor center.
 */
export function stageBasketModel(w: number, wall: number, depth = 1.9, taper = 0.7) {
  const g = new THREE.Group();
  // Tapered like the real ones (the floor is smaller than the rim), which is why they nest.
  const m = taperBasket(fryerBasket(depth, w, wall, false), wall, taper);
  m.rotation.y = -Math.PI / 2;
  g.add(m);
  // The handle, like the ones on the line: steel rods up the front of the basket, then straight out
  // toward you, level with the rim, into a long teal loop you grab.
  const z0 = depth / 2;
  const y = wall + 0.05;
  const zt = z0 * taper;
  for (const sx of [-1.5, -0.5, 0.5, 1.5]) {
    g.add(rod(new THREE.Vector3(sx * 0.07, wall * 0.2, zt + (z0 - zt) * 0.2 + 0.02), new THREE.Vector3(sx * 0.07, y, z0 + 0.04), 0.018, BASKET_STEEL));
    g.add(rod(new THREE.Vector3(sx * 0.07, y, z0 + 0.04), new THREE.Vector3(sx * 0.06, y, z0 + 0.55), 0.018, BASKET_STEEL));
  }
  const a0 = z0 + 0.5;
  const a1 = z0 + 1.45;
  for (const sx of [-1, 1]) g.add(rod(new THREE.Vector3(sx * 0.15, y, a0), new THREE.Vector3(sx * 0.15, y, a1), 0.06, BASKET_GRIP));
  g.add(rod(new THREE.Vector3(-0.15, y, a1), new THREE.Vector3(0.15, y, a1), 0.06, BASKET_GRIP));
  g.add(rod(new THREE.Vector3(-0.15, y, a0), new THREE.Vector3(0.15, y, a0), 0.06, BASKET_GRIP));
  // Hooks at the back rim, for the hanger rail.
  for (const sx of [-1, 1]) g.add(rod(new THREE.Vector3(sx * w * 0.3, wall, -z0), new THREE.Vector3(sx * w * 0.3, wall + 0.2, -z0 - 0.08), 0.016, BASKET_STEEL));
  // One mesh per material: five of these are on screen all shift.
  return flatten(g);
}

/** Narrow a basket toward its floor, baked into a few meshes (one per material). */
function taperBasket(src: THREE.Group, wall: number, k: number) {
  return flatten(src, (p) => {
    const f = k + (1 - k) * Math.max(0, Math.min(1, p.y / wall));
    p.x *= f;
    p.z *= f;
  });
}

/** Wire fryer basket, side view: long along x, handle out the right (+x), hooks at the left. Origin at the floor center. */
export function basketModel(w: number, wall: number, depth = 0.9) {
  return fryerBasket(w, depth, wall);
}

/** Styrofoam clamshell with wax paper (the low-poly one). Origin at the floor center. */
export function boxModel(w: number, wall: number, depth = 1.1) {
  return clamshellModel(w, wall, depth, { paper: true });
}

/** Text on a canvas, for labels. */
function labelTexture(text: string, bg: string, fg: string) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 96);
    ctx.fillStyle = fg;
    ctx.font = '900 46px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 50);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The Ziploc bag of frozen ravs. Origin at the bottom center. */
export function bagModel(label: string, ravGeo: THREE.BufferGeometry, tint = '#d33b2c') {
  const g = new THREE.Group();
  const w = 1.3;
  const h = 1.15;
  const d = 0.7;
  const inside = new THREE.MeshStandardMaterial({ color: '#f3ead6', vertexColors: true, flatShading: true, roughness: 0.85 });
  const spots: [number, number, number, number][] = [
    [-0.3, 0.15, 0.05, 0.4],
    [0.25, 0.14, -0.1, -0.6],
    [0, 0.32, 0.1, 1.2],
    [-0.15, 0.5, -0.05, 2.2],
    [0.3, 0.45, 0.12, -1.6],
  ];
  for (const [x, y, z, r] of spots) {
    const m = new THREE.Mesh(ravGeo, inside);
    m.scale.setScalar(0.46);
    m.position.set(x, y, z);
    m.rotation.set(r * 0.4, r, r * 0.3);
    g.add(m);
  }
  const plastic = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d, 2, 2, 1),
    new THREE.MeshStandardMaterial({ color: '#eaf4ff', transparent: true, opacity: 0.32, roughness: 0.15, metalness: 0 }),
  );
  plastic.position.y = h / 2;
  g.add(plastic);
  g.add(box(w * 1.02, 0.08, d * 1.02, new THREE.MeshStandardMaterial({ color: tint, roughness: 0.5 }), 0, h, 0));
  const tag = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 0.8, w * 0.3),
    new THREE.MeshBasicMaterial({ map: labelTexture(label, '#ffffff', tint), transparent: true }),
  );
  tag.position.set(0, h * 0.72, d / 2 + 0.01);
  g.add(tag);
  return g;
}

/**
 * A bin of frozen ravs in the cooler: a frosted tub with a fat colored lid and a label you can read
 * across the room (big white letters on the flavor's color). Origin at its floor center.
 */
/** Kitchen tongs: two steel arms sprung from a hinge, scalloped tips, the handle half dipped in aqua. Lying flat, hinge to the left. */
export function tongsModel() {
  const g = new THREE.Group();
  const steelM = new THREE.MeshStandardMaterial({ color: '#d9dee2', metalness: 0.45, roughness: 0.3, flatShading: true });
  const aqua = new THREE.MeshStandardMaterial({ color: '#2fc4c0', roughness: 0.45, flatShading: true });
  for (const sz of [-1, 1]) {
    const arm = new THREE.Group();
    arm.add(box(3.3, 0.2, 0.5, steelM, 1.65, 0, 0));
    arm.add(box(1.8, 0.32, 0.64, aqua, 0.95, 0, 0));
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.44, 0.22, 7), steelM);
    tip.position.set(3.35, 0, 0);
    arm.add(tip);
    arm.position.set(-1.7, 0.14, sz * 0.16);
    arm.rotation.y = -sz * 0.26;
    g.add(arm);
  }
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.4, 8), aqua);
  hinge.position.set(-1.72, 0.14, 0);
  g.add(hinge);
  return g;
}

/** The thermometer: a bright yellow body with a little dark readout, and a steel stem folded out. */
export function thermoModel() {
  const g = new THREE.Group();
  const yellow = new THREE.MeshStandardMaterial({ color: '#ffd21f', roughness: 0.4, flatShading: true });
  const steelM = new THREE.MeshStandardMaterial({ color: '#d9dee2', metalness: 0.45, roughness: 0.3 });
  g.add(box(1.7, 0.4, 1.1, yellow, -0.75, 0.2, 0.25));
  g.add(box(0.8, 0.05, 0.42, new THREE.MeshStandardMaterial({ color: '#1c1210', roughness: 0.5 }), -0.85, 0.37, 0.25));
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.06, 2.3, 6), steelM);
  stem.rotation.z = Math.PI / 2;
  stem.rotation.y = 0.5;
  stem.position.set(0.95, 0.2, -0.3);
  g.add(stem);
  const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.36, 8), steelM);
  pivot.position.set(-0.05, 0.18, 0.2);
  g.add(pivot);
  return g;
}

/** White vertex colors, so a plain geometry takes the doneness tint the way a rav does. */
function whiten(g: THREE.BufferGeometry) {
  const n = (g.attributes.position as THREE.BufferAttribute).count;
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  return g;
}

let stickGeo: THREE.BufferGeometry | null = null;
let cutletGeo: THREE.BufferGeometry | null = null;

/**
 * The shape of a piece of food, about one unit across: a rav (crimped square), a mozzarella stick
 * (a breaded log with rounded ends, a little lumpy), or a chicken cutlet (flat, an uneven oval,
 * fatter at one end).
 */
export function foodGeometry(model: 'stick' | 'cutlet' | undefined, variant = 0): THREE.BufferGeometry {
  if (model === 'stick') {
    if (!stickGeo) {
      const g = new THREE.CapsuleGeometry(0.21, 1.25, 3, 9);
      g.rotateZ(Math.PI / 2);
      const p = g.attributes.position as THREE.BufferAttribute;
      // Breading isn't smooth: push each vertex in or out a touch.
      for (let k = 0; k < p.count; k++) {
        const w = 1 + 0.07 * Math.sin(k * 12.9898) * Math.cos(k * 4.1414);
        p.setY(k, p.getY(k) * w);
        p.setZ(k, p.getZ(k) * w);
      }
      g.computeVertexNormals();
      stickGeo = whiten(g);
    }
    return stickGeo;
  }
  if (model === 'cutlet') {
    if (!cutletGeo) {
      const g = new THREE.CylinderGeometry(0.5, 0.5, 0.16, 14, 1);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k);
        const z = p.getZ(k);
        const a = Math.atan2(z, x);
        // Long one way, fat at one end and tapering at the other, with a ragged edge.
        const r = 1 + 0.16 * Math.cos(a) + 0.07 * Math.sin(a * 3 + 0.6) + 0.04 * Math.sin(a * 7);
        p.setX(k, x * 1.55 * r);
        p.setZ(k, z * 0.98 * r);
      }
      g.computeVertexNormals();
      cutletGeo = whiten(g);
    }
    return cutletGeo;
  }
  return ravGeometry(variant);
}

/**
 * A freezer bin: a clear square tub (a Cambro) with the food piled in it where you can see it, and
 * a colored lid with what's in it written on top. The lid is `userData.lid`: the freezer pops it
 * off and stands it in front when you reach in, and puts it back when you're done.
 */
export function binModel(label: string, foodGeo: THREE.BufferGeometry, tint = '#d33b2c', pile = 0.5) {
  const g = new THREE.Group();
  const w = 1.5;
  const h = 1.15;
  const d = 1.25;
  const inside = new THREE.MeshStandardMaterial({ color: '#f1dcb4', flatShading: true, roughness: 0.85, vertexColors: true });
  // What's in it, heaped.
  for (let k = 0; k < 9; k++) {
    const m = new THREE.Mesh(foodGeo, inside);
    m.scale.setScalar(pile);
    const a = k * 2.399;
    m.position.set(Math.cos(a) * 0.36 * (k % 3 ? 1 : 0.4), 0.22 + (k % 4) * 0.2, Math.sin(a) * 0.3);
    m.rotation.set(Math.sin(k * 1.7) * 0.6, a, Math.cos(k * 2.3) * 0.5);
    g.add(m);
  }
  const clear = new THREE.MeshStandardMaterial({ color: '#e8f4fa', roughness: 0.15, transparent: true, opacity: 0.3, depthWrite: false });
  const tub = box(w, h, d, clear, 0, h / 2, 0);
  tub.renderOrder = 3;
  g.add(tub);
  // The thick rim round the top, and a floor.
  const rimMat = new THREE.MeshStandardMaterial({ color: '#dbe7ee', roughness: 0.3, transparent: true, opacity: 0.85 });
  for (const sx of [-1, 1]) g.add(box(0.07, 0.1, d + 0.08, rimMat, (sx * w) / 2, h, 0));
  for (const sz of [-1, 1]) g.add(box(w + 0.08, 0.1, 0.07, rimMat, 0, h, (sz * d) / 2));
  g.add(box(w, 0.05, d, rimMat, 0, 0.03, 0));
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 300;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, 512, 300);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 14;
    ctx.strokeRect(12, 12, 488, 276);
    const lines = label.split(' ');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    let size = lines.length > 1 ? 128 : 150;
    ctx.font = `900 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    while (Math.max(...lines.map((l) => ctx.measureText(l).width)) > 440 && size > 40) {
      size -= 6;
      ctx.font = `900 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    }
    lines.forEach((l, i) => {
      const y = 150 + (i - (lines.length - 1) / 2) * size * 0.98;
      ctx.lineWidth = 12;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.strokeText(l, 256, y);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(l, 256, y);
    });
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  // The lid: the flavor's color, with the name on top and on its front edge (so it reads shut, too).
  const lid = new THREE.Group();
  const lidMat = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.45 });
  lid.add(box(w * 1.1, 0.16, d * 1.1, lidMat, 0, 0, 0));
  const top = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.0, d * 0.98), new THREE.MeshBasicMaterial({ map: tex }));
  top.rotation.x = -Math.PI / 2;
  top.position.y = 0.085;
  lid.add(top);
  const edge = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.0, 0.5), new THREE.MeshBasicMaterial({ map: tex }));
  edge.position.set(0, -0.3, (d * 1.1) / 2 + 0.01);
  lid.add(box(w * 1.1, 0.5, 0.06, lidMat, 0, -0.3, (d * 1.1) / 2 - 0.03), edge);
  lid.position.set(0, h + 0.1, 0);
  g.add(lid);
  g.userData.lid = lid;
  g.userData.lidShut = new THREE.Vector3(0, h + 0.1, 0);
  g.userData.lidOff = new THREE.Vector3(0, 0.62, d / 2 + 0.62);
  return g;
}

/** The fryer vat between two x positions, oil surface at oilY. Returns the group and the oil material. */
export function fryerModel(left: number, right: number, oilY: number, bottomY: number) {
  const g = new THREE.Group();
  const w = right - left;
  const cx = (left + right) / 2;
  const depth = 2.2;
  const zc = -0.3;
  const s = steel();
  const h = oilY - bottomY;
  // Back and sides stand a little above the oil; the front lip sits at the oil line.
  g.add(box(w + 0.3, h + 0.7, 0.15, s, cx, bottomY + (h + 0.7) / 2, zc - depth / 2));
  g.add(box(0.15, h + 0.5, depth, s, left - 0.08, bottomY + (h + 0.5) / 2, zc));
  g.add(box(0.15, h + 0.5, depth, s, right + 0.08, bottomY + (h + 0.5) / 2, zc));
  const front = box(w + 0.3, h + 0.02, 0.15, steel(), cx, bottomY + h / 2, zc + depth / 2);
  (front.material as THREE.MeshStandardMaterial).color.set('#aeb5bb');
  g.add(front);
  // A darker panel line and a control knob row on the front, for read.
  g.add(box(w * 0.9, 0.05, 0.02, new THREE.MeshStandardMaterial({ color: '#6c737a' }), cx, bottomY + h * 0.35, zc + depth / 2 + 0.08));
  for (const kx of [-0.33, 0.33]) {
    const knob = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.08, 10),
      new THREE.MeshStandardMaterial({ color: '#222', roughness: 0.5 }),
    );
    knob.rotation.x = Math.PI / 2;
    knob.position.set(cx + kx * w, bottomY + h * 0.18, zc + depth / 2 + 0.1);
    g.add(knob);
  }
  const oilMat = new THREE.MeshStandardMaterial({
    color: '#8a4d0f',
    emissive: '#3a1a02',
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: 0.45,
  });
  const oil = new THREE.Mesh(new THREE.PlaneGeometry(w, depth), oilMat);
  oil.rotation.x = -Math.PI / 2;
  oil.position.set(cx, oilY, zc);
  g.add(oil);
  // Dark oil body under the surface.
  const deep = box(w, h * 0.6, depth * 0.95, new THREE.MeshStandardMaterial({ color: '#2b1503', roughness: 0.3 }), cx, bottomY + h * 0.3, zc);
  g.add(deep);
  return { group: g, oil: oilMat };
}

/** Counter slab and the cabinet below it. */
/** The house palette: the Italian flag, checkerboard, and warm wood under it all. */
export const PALETTE = { red: '#d7282f', green: '#1f9d55', white: '#fffdf6', cream: '#fff3da', ink: '#2a1d12', wood: '#dba463' };

let woodTex: THREE.CanvasTexture | null = null;
/** Butcher block: warm planks, drawn simply. One texture, shared. */
export function woodTexture() {
  if (woodTex) return woodTex;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d');
  if (x) {
    // Edge-grain butcher block: narrow strips glued side by side, each strip made of short blocks
    // with staggered ends, every block its own shade of honey.
    const rows = 16;
    const rh = 512 / rows;
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let r = 0; r < rows; r++) {
      let bx = -rnd() * 120;
      while (bx < 512) {
        const len = 90 + rnd() * 130;
        const v = rnd() * 2 - 1;
        x.fillStyle = `rgb(${Math.round(224 + v * 16)}, ${Math.round(172 + v * 16)}, ${Math.round(108 + v * 14)})`;
        x.fillRect(bx, r * rh, len, rh);
        // A whisper of grain along each block.
        x.strokeStyle = 'rgba(150, 96, 44, 0.13)';
        x.lineWidth = 1.5;
        for (let j = 0; j < 2; j++) {
          const gy = r * rh + 6 + rnd() * (rh - 12);
          x.beginPath();
          x.moveTo(bx + 4, gy);
          x.bezierCurveTo(bx + len * 0.3, gy + 3, bx + len * 0.6, gy - 3, bx + len - 4, gy + 1);
          x.stroke();
        }
        // The glue line at the block's end.
        x.fillStyle = 'rgba(120, 72, 30, 0.4)';
        x.fillRect(bx + len - 1, r * rh, 1.5, rh);
        bx += len;
      }
      // The glue line between strips.
      x.fillStyle = 'rgba(120, 72, 30, 0.4)';
      x.fillRect(0, r * rh, 512, 1.5);
    }
  }
  woodTex = shared(new THREE.CanvasTexture(c));
  woodTex.colorSpace = THREE.SRGBColorSpace;
  woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
  return woodTex;
}

/** A butcher-block material, the planks this many times across. */
export function woodMaterial(repeatX = 2, repeatY = 1) {
  const map = woodTexture().clone();
  map.repeat.set(repeatX, repeatY);
  map.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.62 });
}

export function counterModel(left: number, right: number, topY: number, bottomY: number) {
  const g = new THREE.Group();
  const w = right - left + 2;
  const cx = (left + right) / 2;
  // A butcher-block table, not steel: the warm thing everything sits on.
  g.add(box(w, 0.25, 2.4, woodMaterial(w / 5, 0.5), cx, topY - 0.125, -0.1));
  const cab = box(w, topY - bottomY, 0.2, woodMaterial(w / 5, (topY - bottomY) / 5), cx, (topY + bottomY) / 2 - 0.125, 1.0);
  g.add(cab);
  return g;
}

/** Kitchen wall: red brick with pale mortar, like the Hill. */
export function wallModel(width: number, height: number, cy: number) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#dcc7ac';
    ctx.fillRect(0, 0, 256, 256);
    const tw = 64;
    const th = 32;
    for (let row = 0; row < 8; row++) {
      const off = row % 2 ? tw / 2 : 0;
      for (let col = -1; col < 5; col++) {
        const x = col * tw + off + 2;
        const y = row * th + 2;
        const grad = ctx.createLinearGradient(x, y, x, y + th);
        // No two bricks quite the same red.
        const v = ((row * 7 + (col + 1) * 13) % 5) - 2;
        grad.addColorStop(0, `rgb(${170 + v * 7}, ${70 + v * 4}, ${54 + v * 3})`);
        grad.addColorStop(1, `rgb(${152 + v * 7}, ${58 + v * 4}, ${44 + v * 3})`);
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, tw - 4, th - 4);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(width / 2.4, height / 2.4);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }));
  m.position.set(0, cy, -1.6);
  return m;
}


/**
 * Fryer basket seen from above, going in long-ways: narrow across (x), long
 * front to back (z), handle sticking out toward the viewer (+z). Origin at the
 * floor center.
 */
export function longBasketModel(w: number, d: number, wall: number) {
  // The same basket turned to point at you: handle toward the viewer (+z), hooks at the back.
  const g = new THREE.Group();
  const b = fryerBasket(d, w, wall);
  b.rotation.y = -Math.PI / 2;
  g.add(b);
  return g;
}

/** Heights of the back panel's hanger bars above the oil. */
export const HANG_BAR_TOP = 1.1;
export const HANG_BAR_LOW = 0.72;

/** One fryer of the bank, oil surface at y = 0, two slots wide. Returns the group and its oil material. */
export function fryerUnit(w: number, d: number, temp: number, hot: boolean) {
  const g = new THREE.Group();
  const s = steel();
  const rim = 0.14;
  g.add(box(w + rim * 2, 0.12, rim, s, 0, 0.02, -d / 2 - rim / 2));
  g.add(box(w + rim * 2, 0.12, rim, s, 0, 0.02, d / 2 + rim / 2));
  g.add(box(rim, 0.12, d, s, -w / 2 - rim / 2, 0.02, 0));
  g.add(box(rim, 0.12, d, s, w / 2 + rim / 2, 0.02, 0));
  // Divider between the two baskets.
  g.add(box(0.04, 0.05, d, new THREE.MeshStandardMaterial({ color: '#9aa1a7', metalness: 0.4, roughness: 0.4 }), 0, -0.02, 0));
  const oil = new THREE.MeshStandardMaterial({
    color: hot ? '#a5541a' : '#8a4d0f',
    emissive: hot ? '#4a1c04' : '#3a1a02',
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: 0.5,
  });
  const surf = new THREE.Mesh(new THREE.PlaneGeometry(w, d), oil);
  surf.rotation.x = -Math.PI / 2;
  g.add(surf);
  const deep = box(w, 0.6, d, new THREE.MeshStandardMaterial({ color: '#2b1503', roughness: 0.3 }), 0, -0.65, 0);
  g.add(deep);
  // Back panel with two hanger bars: baskets hook on the top bar and rest on the lower one.
  const panelH = 1.5;
  g.add(box(w + rim * 2, panelH, 0.08, s, 0, panelH / 2, -d / 2 - rim - 0.04));
  const bar = new THREE.MeshStandardMaterial({ color: '#d9dee2', metalness: 0.6, roughness: 0.25 });
  for (const y of [HANG_BAR_TOP, HANG_BAR_LOW]) {
    const rodBar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, w * 0.92, 8), bar);
    rodBar.rotation.z = Math.PI / 2;
    rodBar.position.set(0, y, -d / 2 - rim + 0.06);
    g.add(rodBar);
  }
  // Front panel with the temperature plate.
  const front = box(w + rim * 2, 1.6, 0.1, new THREE.MeshStandardMaterial({ color: '#aeb5bb', metalness: 0.35, roughness: 0.35 }), 0, -0.8, d / 2 + rim);
  g.add(front);
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 0.34),
    new THREE.MeshBasicMaterial({ map: labelTexture(`${temp}°`, hot ? '#b5372b' : '#26302f', '#ffffff') }),
  );
  plate.position.set(0, -0.32, d / 2 + rim + 0.06);
  g.add(plate);
  return { group: g, oil };
}

/** Freezer interior: frosty back wall, a wire shelf for the bags, a floor. */
export function freezerModel(width: number, shelfY: number, floorY: number, topY: number) {
  const g = new THREE.Group();
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#dfeef6');
    grad.addColorStop(1, '#b9d3e2');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#a8c4d4';
    ctx.lineWidth = 2;
    for (let x = 0; x <= 128; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 128);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const h = topY - floorY + 6;
  tex.repeat.set(width / 2, h / 2);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(width * 2, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
  wall.position.set(0, (topY + floorY) / 2, -1.6);
  g.add(wall);
  const wire = new THREE.MeshStandardMaterial({ color: '#d7dde2', metalness: 0.5, roughness: 0.35 });
  g.add(box(width * 1.2, 0.06, 1.6, wire, 0, shelfY - 0.03, -0.3));
  for (let i = -6; i <= 6; i++) g.add(box(0.03, 0.03, 1.6, wire, i * 0.55, shelfY, -0.3));
  g.add(box(width * 1.2, 0.3, 2.6, new THREE.MeshStandardMaterial({ color: '#c3ccd2', metalness: 0.3, roughness: 0.5 }), 0, floorY - 0.15, -0.2));
  return g;
}

/**
 * The chest freezer that swings open across the bottom of the fryer screen: a white enamel box with a
 * frosty inside, the bags sitting on its floor, and a lid hinged at the back (userData.lid: rotate it
 * on x from 0, shut, to about -1.9, standing open). Origin: the middle of its floor.
 */
export function chestFreezerModel(width: number, frontH: number, bottom: number, opts: { lidLen?: number; decal?: string; gauge?: { x: number; y: number; r: number; min: number; max: number; warn: number; danger: number } } = {}) {
  const g = new THREE.Group();
  const enamel = new THREE.MeshStandardMaterial({ color: '#eef2f4', roughness: 0.35, metalness: 0.1 });
  // Inside: a deep cooler blue with a little glow, so the bins and their labels pop.
  const frost = new THREE.MeshStandardMaterial({ color: '#2b6482', roughness: 0.9, emissive: '#0f3a52', emissiveIntensity: 0.6 });
  const trim = new THREE.MeshStandardMaterial({ color: '#d7282f', roughness: 0.4 });
  const depth = 2.2;
  g.add(box(width, 0.06, depth, frost, 0, -0.03, -0.4));
  g.add(box(width, frontH + 0.6, 0.08, frost, 0, (frontH + 0.6) / 2, -0.4 - depth / 2));
  // A strip of light under the back rim.
  g.add(box(width * 0.96, 0.06, 0.06, new THREE.MeshBasicMaterial({ color: '#cfefff' }), 0, frontH + 0.5, -0.4 - depth / 2 + 0.07));
  // The front: a white enamel wall up to just under the bins' middles, down past the screen's bottom.
  const fh = frontH - bottom;
  g.add(box(width, fh, 0.14, enamel, 0, bottom + fh / 2, 0.75));
  g.add(box(width, 0.07, 0.2, trim, 0, frontH, 0.75));
  g.add(box(width * 0.3, 0.09, 0.08, trim, 0, frontH - 0.35, 0.84));
  // A green and red stripe along the front, under the rim.
  g.add(box(width, 0.08, 0.02, new THREE.MeshStandardMaterial({ color: '#1f9d55', roughness: 0.5 }), 0, frontH - 0.16, 0.83));
  if (opts.gauge) {
    // A dial thermometer on the front: cold on the left, the danger zone in red on the right.
    const { x, y, r, min, max, warn, danger } = opts.gauge;
    const sweep = (v: number) => Math.PI * (1.25 - 1.5 * ((v - min) / (max - min)));
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#f7f7f2';
      ctx.beginPath();
      ctx.arc(128, 128, 126, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 9;
      ctx.strokeStyle = '#6b7780';
      ctx.stroke();
      const arc = (a: number, b: number, color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 22;
        ctx.beginPath();
        // Canvas angles run clockwise from +x, y down: flip ours.
        ctx.arc(128, 128, 92, -sweep(a), -sweep(b));
        ctx.stroke();
      };
      arc(min, warn, '#3f8fd0');
      arc(warn, danger, '#e9a23b');
      arc(danger, max, '#d8362a');
      ctx.fillStyle = '#1c1c1c';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 44px system-ui, sans-serif';
      for (const v of [min, danger]) {
        const a = sweep(v);
        ctx.fillText(String(v), 128 + Math.cos(a) * 48, 128 - Math.sin(a) * 48);
      }
      ctx.font = '900 34px system-ui, sans-serif';
      ctx.fillText('°F', 128, 196);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    face.position.set(x, y, 0.83);
    g.add(face);
    const needle = new THREE.Group();
    needle.position.set(x, y, 0.85);
    needle.add(box(r * 0.82, r * 0.09, 0.02, new THREE.MeshBasicMaterial({ color: '#b3201a' }), r * 0.33, 0, 0));
    const hub = new THREE.Mesh(new THREE.CircleGeometry(r * 0.13, 16), new THREE.MeshBasicMaterial({ color: '#1c1c1c' }));
    hub.position.z = 0.02;
    needle.add(hub);
    g.add(needle);
    g.userData.needle = needle;
    g.userData.sweep = sweep;
  }
  // The lid, hinged along the back top edge.
  const len = opts.lidLen ?? depth + 1.2;
  const hinge = new THREE.Group();
  hinge.position.set(0, frontH + 0.6, -0.4 - depth / 2);
  hinge.add(box(width, 0.16, len, enamel, 0, 0.08, len / 2));
  hinge.add(box(width * 0.3, 0.09, 0.08, trim, 0, 0.2, len - 0.1));
  if (opts.decal) {
    // On the underside, which faces you when the lid stands open: it's what you push to shut it.
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#5d7a8a';
      ctx.font = '900 64px system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(opts.decal, 256, 68);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const d = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(width * 0.5, 3.4), Math.min(width * 0.5, 3.4) / 4), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide }));
    d.rotation.set(Math.PI / 2, 0, 0);
    d.position.set(0, -0.012, len * 0.5);
    hinge.add(d);
    // A gasket line round the underside.
    hinge.add(box(width * 0.94, 0.02, 0.05, trim, 0, -0.01, len - 0.12));
  }
  g.add(hinge);
  g.userData.lid = hinge;
  return g;
}

/** A stainless mixing bowl, the salt bowl at the pass. */
/**
 * The profile of a big round restaurant mixing bowl: a small flat foot, then a deep round belly up to
 * the rim (a slice of a squashed sphere). r is the rim radius, depth the height, foot the base radius.
 */
export function mixingBowlProfile(r: number, depth: number, foot = r * 0.32, y0 = 0) {
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, y0), new THREE.Vector2(foot * 0.9, y0)];
  // A quarter of a squashed circle from the foot out to the rim.
  const a0 = Math.asin(Math.min(0.99, foot / r));
  const c0 = Math.cos(a0);
  for (let i = 0; i <= 16; i++) {
    const a = a0 + ((Math.PI / 2 - a0) * i) / 16;
    pts.push(new THREE.Vector2(Math.sin(a) * r, y0 + ((c0 - Math.cos(a)) / c0) * depth));
  }
  return pts;
}

/** The steel rolled rim on a bowl. */
export function bowlRim(r: number, y: number, mat: THREE.Material) {
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.05, 8, 48), mat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = y;
  return rim;
}

/**
 * What polished steel in this kitchen has to reflect: a painted room, wrapped all the way round. The
 * ceiling with its strip lights (the bright bars are what make chrome read as chrome), the brick wall
 * with the flag stripe, the fryers' steel, the wood floor. Nothing is ever shown of it directly.
 */
function kitchenReflection() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  if (g) {
    const sky = g.createLinearGradient(0, 0, 0, 256);
    sky.addColorStop(0, '#fffaf0');
    sky.addColorStop(0.3, '#f3e7d2');
    sky.addColorStop(0.36, '#c9552e');
    sky.addColorStop(0.52, '#a8381f');
    sky.addColorStop(0.56, '#8d949a');
    sky.addColorStop(0.66, '#5d646a');
    // (Below the horizon it's steel table and shadow, not the wood floor: a bowl that mirrored the floor read as a wooden bowl.)
    sky.addColorStop(0.7, '#c4cacf');
    sky.addColorStop(0.86, '#8a9197');
    sky.addColorStop(1, '#4d5358');
    g.fillStyle = sky;
    g.fillRect(0, 0, 512, 256);
    // Strip lights across the ceiling, and a window's worth of daylight off to one side.
    g.fillStyle = '#ffffff';
    for (const x of [30, 150, 270, 390]) g.fillRect(x, 26, 84, 12);
    for (const x of [90, 330]) g.fillRect(x, 58, 60, 8);
    g.fillStyle = '#f4fbff';
    g.fillRect(440, 84, 56, 44);
    // The flag stripe on the wall, all the way round.
    g.fillStyle = '#1f9d55';
    g.fillRect(0, 110, 512, 4);
    g.fillStyle = '#fffdf6';
    g.fillRect(0, 114, 512, 4);
    g.fillStyle = '#d7282f';
    g.fillRect(0, 118, 512, 4);
    // Steel catching the light along the fryers' edge.
    g.fillStyle = '#eef2f4';
    g.fillRect(0, 144, 512, 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * The salt bowl: mirror-polished stainless, like a kitchen's mixing bowls (Dan, 2026-12-02: "make the salt
 * bowl chrome"). Fully metal and nearly smooth, with the room above to reflect.
 */
export const BOWL_STEEL = new THREE.MeshStandardMaterial({ color: '#f1f4f6', metalness: 1, roughness: 0.07, envMap: kitchenReflection(), envMapIntensity: 1.25, side: THREE.DoubleSide });

/** The salt bowl on the bench: a big round steel mixing bowl. */
export function bowlModel() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.LatheGeometry(mixingBowlProfile(1.2, 0.95, 0.42, -0.6), 40), BOWL_STEEL));
  g.add(bowlRim(1.2, 0.35, BOWL_STEEL));
  // A little salt in the bottom.
  const salt = new THREE.Mesh(new THREE.CircleGeometry(0.4, 16), new THREE.MeshStandardMaterial({ color: '#f4f4f0', roughness: 1 }));
  salt.rotation.x = -Math.PI / 2;
  salt.position.y = -0.58;
  g.add(salt);
  return g;
}

// ---------- The styrofoam clamshell, low poly like the ravs ----------

const FOAM = new THREE.MeshStandardMaterial({ color: '#fbf8f0', roughness: 0.95, flatShading: true });
const FOAM_SHADE = new THREE.MeshStandardMaterial({ color: '#ece7da', roughness: 0.95, flatShading: true });

/** A foam slab: a box with a few segments and a little jitter so it catches light in facets. */
function foamSlab(w: number, h: number, d: number, mat = FOAM) {
  const g = new THREE.BoxGeometry(w, h, d, 3, 1, 3);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const j = (hash3(x * 7 + w, y * 7, z * 7 + d) - 0.5) * 0.03;
    p.setXYZ(i, x + j, y + j * 0.5, z - j);
  }
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

/** A mesh moved into place. */
function placed(m: THREE.Mesh, x: number, y: number, z: number) {
  m.position.set(x, y, z);
  return m;
}

let checkerTex: THREE.CanvasTexture | null = null;
/** Checkerboard wax paper. */
function checker() {
  if (checkerTex) return checkerTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f3efe4';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#2d2d2f';
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if ((x + y) % 2) ctx.fillRect(x * 32, y * 32, 32, 32);
  }
  checkerTex = shared(new THREE.CanvasTexture(c));
  checkerTex.colorSpace = THREE.SRGBColorSpace;
  checkerTex.magFilter = THREE.NearestFilter;
  return checkerTex;
}

/** Sauce colors in the cups: marinara red, ranch cream, lemon berry mascarpone with its swirl. */
export const SAUCE_COLORS: Record<string, string> = { marinara: '#c8341d', ranch: '#f4f0e2', mascarpone: '#e9c9d9' };

/**
 * A portion cup with sauce and a clear lid. Origin at its bottom center. Two sizes, like the line:
 * the big black cup (10s, 3 gooey) and the small clear one you can see the sauce through.
 */
/** An empty portion cup, no lid: a clear shell with a bright rim and a bare bottom. */
export function emptyCupModel(r = 0.17) {
  const g = new THREE.Group();
  const clear = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.1, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.8, r * 0.95, 14, 1, true), clear);
  body.position.y = r * 0.48;
  const white = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.09, 6, 20), white);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = r * 0.95;
  const base = new THREE.Mesh(new THREE.TorusGeometry(r * 0.8, r * 0.06, 6, 18), white);
  base.rotation.x = Math.PI / 2;
  base.position.y = 0.02;
  g.add(body, rim, base);
  return g;
}

export function cupModel(sauce: string, r = 0.17, big = true) {
  const g = new THREE.Group();
  const shell = big
    ? new THREE.MeshStandardMaterial({ color: '#1b1b1d', roughness: 0.5, flatShading: true })
    : new THREE.MeshStandardMaterial({ color: SAUCE_COLORS[sauce] ?? '#c8341d', roughness: 0.25, flatShading: true, transparent: true, opacity: 0.85 });
  if (!big) r *= 0.78;
  // (A two-ounce ramekin: wider than it's tall, black, with a clear lid. Dan, 2026-12-02: "they look like thimbles".)
  const tall = big ? 0.72 : 0.95;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.8, r * tall, 18), shell);
  body.position.y = r * tall * 0.5;
  g.add(body);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r * 0.92, 0.02, 10), new THREE.MeshStandardMaterial({ color: SAUCE_COLORS[sauce] ?? '#c8341d', roughness: 0.4, flatShading: true, emissive: SAUCE_COLORS[sauce] ?? '#c8341d', emissiveIntensity: 0.25 }));
  top.position.y = r * tall * 0.94;
  g.add(top);
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.04, r * 1.04, 0.025, 10), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.1, transparent: true, opacity: 0.35 }));
  lid.position.y = r * tall * 1.04;
  g.add(lid);
  return g;
}

/** The order in Sharpie, the way it goes on the lid: the name top left, the order top right. */
function lidLabel(name: string, order: string) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#121214';
    ctx.font = '700 56px "Marker Felt", "Comic Sans MS", "Chalkboard SE", cursive';
    ctx.textBaseline = 'top';
    ctx.save();
    ctx.translate(20, 26);
    ctx.rotate(-0.05);
    ctx.fillText(name, 0, 0);
    ctx.restore();
    ctx.font = '700 44px "Marker Felt", "Comic Sans MS", "Chalkboard SE", cursive';
    ctx.textAlign = 'right';
    order.split('\n').forEach((line, i) => ctx.fillText(line, 240, 104 + i * 48));
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface ClamshellOpts {
  /** Lined with checkerboard wax paper. */
  paper?: boolean;
  /** Sauce cups set in the front corners. */
  cups?: string[];
  /** How many cups this box's order calls for: any not in yet show as an empty cup in its corner. */
  cupSlots?: number;
  /** The big black cups (a 10, or 3 gooey) instead of the small clear ones. */
  bigCups?: boolean;
  /** Sharpied on the outside of the lid: the player's own ink if there is any, else typed. */
  label?: { name: string; order: string; ink?: HTMLCanvasElement };
  /** The small burger-style box: taller, with stepped ridges on the lid (default: by width). */
  small?: boolean;
  /** How far the lid is open (radians from closed). */
  lidOpen?: number;
}

/**
 * A styrofoam clamshell: tray with a low front wall (so you can see what's in it), a lip, and a
 * hinged lid with the raised square panel. Faceted and a little lumpy, like the ravs. Origin at the
 * floor center.
 */
export function clamshellModel(w: number, wall: number, depth = 1.1, opts: ClamshellOpts = {}) {
  const g = new THREE.Group();
  const small = opts.small ?? w < 1.6;
  // The tray: tapered walls (narrower at the floor), rounded corners, a lip round the top.
  const r = Math.min(w, depth) * 0.16;
  const th = small ? wall * 1.1 : wall;
  g.add(new THREE.Mesh(foamFrustum(w * 0.84, depth * 0.84, w, depth, th, r, true), FOAM_SIDE));
  g.add(placed(new THREE.Mesh(foamFrustum(w, depth, w + 0.1, depth + 0.1, 0.005, r, false), FOAM_SHADE_SIDE), 0, th, 0));
  // Lid, hinged at the back: a shallow dome with a latch tab at the front (medium and large),
  // or a tall stepped dome (small, ridges on top).
  const hinge = new THREE.Group();
  hinge.position.set(0, th, -depth / 2);
  hinge.rotation.x = -(opts.lidOpen ?? Math.PI * 0.62);
  const lid = new THREE.Group();
  const lw = w + 0.1;
  const ld = depth + 0.1;
  const lh = small ? th * 0.95 : th * 0.42;
  lid.add(placed(new THREE.Mesh(foamFrustum(lw, ld, lw * 0.9, ld * 0.9, lh, r * 1.1, true, true), FOAM_SIDE), 0, 0, depth / 2));
  if (small) {
    // The ridges: two stepped tiers on top.
    lid.add(placed(new THREE.Mesh(foamFrustum(lw * 0.78, ld * 0.78, lw * 0.68, ld * 0.68, lh * 0.22, r * 0.8, false, true), FOAM), 0, lh, depth / 2));
    lid.add(placed(new THREE.Mesh(foamFrustum(lw * 0.56, ld * 0.56, lw * 0.46, ld * 0.46, lh * 0.18, r * 0.6, false, true), FOAM), 0, lh * 1.22, depth / 2));
  } else {
    // The latch tab at the front edge.
    lid.add(placed(foamSlab(0.32, 0.03, 0.14, FOAM_SHADE), 0, -0.01, depth + 0.1));
  }
  if (opts.label) {
    // On top of the closed lid, reading from the front: you see it when you shut the box.
    const ink = opts.label.ink;
    const map = ink ? new THREE.CanvasTexture(ink) : lidLabel(opts.label.name, opts.label.order);
    map.colorSpace = THREE.SRGBColorSpace;
    const top = small ? lh * 1.42 : lh;
    const k = small ? 0.5 : 0.78;
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(lw * k, ld * k * (ink ? 0.92 : 0.8)),
      new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
    );
    label.rotation.x = -Math.PI / 2;
    label.position.set(0, top + 0.006, depth / 2);
    lid.add(label);
  }
  hinge.add(lid);
  g.add(hinge);
  g.userData.hinge = hinge;
  const t = 0.02;
  // Wax paper: a slightly crooked checkerboard sheet.
  if (opts.paper) {
    const paper = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 0.74, depth * 0.76),
      new THREE.MeshStandardMaterial({ map: checker(), roughness: 0.7, side: THREE.DoubleSide }),
    );
    paper.rotation.set(-Math.PI / 2, 0, 0.04);
    paper.position.y = t + 0.025;
    g.add(paper);
  }
  // Sauce cups in the front corners: the first front right, by the single rav (the 3 / 2 / 1 + cup layout).
  // A box that's still owed a cup has the empty one sitting in its corner, waiting: clear, no lid,
  // nothing in it. Filled, it's the sauce's color under a lid. You can tell from across the room.
  const cups = opts.cups ?? [];
  const slots = Math.max(cups.length, opts.cupSlots ?? 0);
  const cr = Math.min(0.5, w * 0.245);
  for (let i = 0; i < slots; i++) {
    const s = cups[i];
    const cup = s ? cupModel(s, cr, opts.bigCups ?? true) : emptyCupModel(cr);
    // A dark ring round the rim so it reads against white foam (ranch especially), and it stands
    // as tall as the tray wall so it isn't hidden behind it.
    const ring = new THREE.Mesh(new THREE.TorusGeometry(cr * 1.06, cr * 0.1, 6, 20), CUP_RING);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = cr * (s ? 1.02 : 0.95);
    cup.add(ring);
    if (s) {
      // Full to the rim with its sauce, flat color, so there's no mistaking a full cup for an empty one.
      const full = new THREE.Mesh(new THREE.CircleGeometry(cr * 1.0, 20), new THREE.MeshBasicMaterial({ color: SAUCE_COLORS[s] ?? '#c8341d' }));
      full.rotation.x = -Math.PI / 2;
      full.position.y = cr * 1.03;
      cup.add(full);
    }
    cup.scale.y = Math.max(1, (wall * 1.05) / cr);
    cup.position.set((i === 0 ? 1 : -1) * (w / 2 - cr - 0.06), t, depth / 2 - cr - 0.06);
    g.add(cup);
  }
  return g;
}

const CUP_RING = new THREE.MeshBasicMaterial({ color: '#2a1d12' });
const FOAM_SIDE = new THREE.MeshStandardMaterial({ color: '#fbf8f0', roughness: 0.95, flatShading: true, side: THREE.DoubleSide });
const FOAM_SHADE_SIDE = new THREE.MeshStandardMaterial({ color: '#ece7da', roughness: 0.95, flatShading: true, side: THREE.DoubleSide });

/** A rounded-rectangle outline (x, z), counterclockwise, a few points per corner. */
function roundedRect(w: number, d: number, r: number, seg = 3) {
  const pts: [number, number][] = [];
  const cs: [number, number, number][] = [
    [w / 2 - r, d / 2 - r, 0],
    [-w / 2 + r, d / 2 - r, Math.PI / 2],
    [-w / 2 + r, -d / 2 + r, Math.PI],
    [w / 2 - r, -d / 2 + r, (Math.PI * 3) / 2],
  ];
  for (const [cx, cz, a0] of cs) for (let i = 0; i <= seg; i++) {
    const a = a0 + (i / seg) * (Math.PI / 2);
    pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
  }
  return pts;
}

/**
 * Foam walls between a rounded rectangle at the bottom (wb x db) and one at the top (wt x dt), h
 * apart, with an optional cap: the floor (or, flipped, the lid's top). Faceted, like the ravs.
 */
function foamFrustum(wb: number, db: number, wt: number, dt: number, h: number, r: number, cap: boolean, capTop = false) {
  const lo = roundedRect(wb, db, Math.min(r, wb / 2, db / 2));
  const hi = roundedRect(wt, dt, Math.min(r, wt / 2, dt / 2));
  const pos: number[] = [];
  const n = lo.length;
  for (let i = 0; i < n; i++) {
    const a = lo[i] ?? [0, 0];
    const b = lo[(i + 1) % n] ?? [0, 0];
    const c = hi[i] ?? [0, 0];
    const d = hi[(i + 1) % n] ?? [0, 0];
    pos.push(a[0], 0, a[1], b[0], 0, b[1], d[0], h, d[1], a[0], 0, a[1], d[0], h, d[1], c[0], h, c[1]);
  }
  if (cap) {
    const ring = capTop ? hi : lo;
    const y = capTop ? h : 0;
    for (let i = 0; i < n; i++) {
      const a = ring[i] ?? [0, 0];
      const b = ring[(i + 1) % n] ?? [0, 0];
      pos.push(0, y, 0, b[0], y, b[1], a[0], y, a[1]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

// ---------- The real fryer basket ----------

let meshTex: THREE.CanvasTexture | null = null;
/** Fine square wire mesh, as an alpha texture (you see the ravs and the oil through it). */
function wireMesh() {
  if (meshTex) return meshTex;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 32, 32);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 32, 5);
    ctx.fillRect(0, 0, 5, 32);
  }
  meshTex = shared(new THREE.CanvasTexture(c));
  meshTex.wrapS = meshTex.wrapT = THREE.RepeatWrapping;
  meshTex.anisotropy = 4;
  return meshTex;
}

/** Steel the oil has been at: a little warm, a little brassy. */
const BASKET_STEEL = new THREE.MeshStandardMaterial({ color: '#dfe5ea', metalness: 0.7, roughness: 0.26, emissive: '#2a3238', emissiveIntensity: 0.35 });
const BASKET_GRIP = new THREE.MeshStandardMaterial({ color: '#1f9d55', roughness: 0.45 });

/** A rod between two points. */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material) {
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}

/**
 * The fryer basket off the line (see Dan's photos): long and narrow with tall walls, fine square
 * mesh, a heavier rim, the front (handle) end raked back at the bottom, two hooks up off the back
 * end for the bar, and a long handle: four rods running out nearly level from the front rim into a
 * flat teal loop grip. Long along x (L), wide along z (W), wall high along y. Origin at the floor
 * center; handle out the +x end, hooks at the -x end.
 */
export function fryerBasket(L: number, W: number, wall: number, handle = true) {
  const g = new THREE.Group();
  const cell = 0.07;
  // Walls read as one surface (a faint steel veil with fine wire), not as a second outline: from
  // above, crisp wire on tall walls looked like two baskets nested.
  const panel = (w: number, h: number, floor = false) => {
    const g2 = new THREE.Group();
    const tex = wireMesh().clone();
    tex.needsUpdate = true;
    tex.repeat.set(Math.max(1, w / cell), Math.max(1, h / cell));
    g2.add(
      new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshStandardMaterial({ color: floor ? '#7d868c' : '#d3dadf', metalness: 0.5, roughness: 0.35, alphaMap: tex, transparent: true, opacity: floor ? 0.55 : 0.48, alphaTest: 0.3, side: THREE.DoubleSide, depthWrite: false }),
      ),
    );
    if (!floor) g2.add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color: '#c6ced4', metalness: 0.4, roughness: 0.45, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false })));
    return g2;
  };
  const hx = L / 2;
  const hz = W / 2;
  // The front end rakes back toward the bottom.
  const rake = Math.min(0.18, wall * 0.25);
  // No wire on the floor: seen from above, a floor grid under the rim reads as a second basket.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(L - rake, W), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.1, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(-rake / 2, 0.01, 0);
  g.add(floor);
  // Sides: a trapezoid of mesh (the raked front corner cut off).
  for (const sz of [-1, 1]) {
    const shape = new THREE.Shape();
    shape.moveTo(-hx, 0);
    shape.lineTo(hx - rake, 0);
    shape.lineTo(hx, wall);
    shape.lineTo(-hx, wall);
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + hx) / cell, pos.getY(i) / cell);
    const tex = wireMesh().clone();
    tex.needsUpdate = true;
    const side = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#d3dadf', metalness: 0.5, roughness: 0.35, alphaMap: tex, transparent: true, opacity: 0.48, alphaTest: 0.3, side: THREE.DoubleSide, depthWrite: false }));
    side.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#c6ced4', metalness: 0.4, roughness: 0.45, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false })));
    side.position.z = (sz * W) / 2;
    g.add(side);
  }
  const back = panel(W, wall);
  back.rotation.y = Math.PI / 2;
  back.position.set(-hx, wall / 2, 0);
  g.add(back);
  const front = panel(W, Math.hypot(wall, rake));
  front.rotation.set(0, Math.PI / 2, 0);
  front.rotateX(-Math.atan2(rake, wall));
  front.position.set(hx - rake / 2, wall / 2, 0);
  g.add(front);
  // Frame: heavy rim at the top, lighter wire round the bottom, posts at the corners.
  const c = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const fx = hx - rake;
  for (const z of [-hz, hz]) {
    g.add(rod(c(-hx, wall, z), c(hx, wall, z), 0.028, BASKET_STEEL));
    g.add(rod(c(-hx, 0, z), c(-hx, wall, z), 0.016, BASKET_STEEL));
    g.add(rod(c(fx, 0, z), c(hx, wall, z), 0.016, BASKET_STEEL));
  }
  g.add(rod(c(-hx, wall, -hz), c(-hx, wall, hz), 0.028, BASKET_STEEL));
  g.add(rod(c(hx, wall, -hz), c(hx, wall, hz), 0.028, BASKET_STEEL));
  // Two hooks standing up off the back end: a bracket that goes over the fryer's bar.
  for (const sz of [-0.3, 0.3]) {
    const z = sz * W;
    g.add(rod(c(-hx, wall, z), c(-hx, wall + 0.26, z), 0.015, BASKET_STEEL));
    g.add(rod(c(-hx, wall + 0.26, z), c(-hx - 0.1, wall + 0.26, z), 0.015, BASKET_STEEL));
    g.add(rod(c(-hx - 0.1, wall + 0.26, z), c(-hx - 0.1, wall + 0.17, z), 0.015, BASKET_STEEL));
  }
  g.add(rod(c(-hx, wall + 0.26, -0.3 * W), c(-hx, wall + 0.26, 0.3 * W), 0.015, BASKET_STEEL));
  if (!handle) return g;
  // The handle: four rods out of the front rim, nearly level, gathering into a flat teal loop.
  const reach = L * 0.33;
  const lift = 0.06;
  const neck = c(hx + reach, wall + lift, 0);
  for (let i = 0; i < 4; i++) {
    const z = (i - 1.5) * 0.05;
    g.add(rod(c(hx, wall, z * 1.4), c(neck.x, neck.y, z * 0.7), 0.011, BASKET_STEEL));
  }
  const grip = new THREE.Group();
  grip.position.copy(neck);
  grip.rotation.z = lift / reach;
  const gl = L * 0.3;
  const gw = Math.min(0.24, W * 0.3);
  const tr = 0.03;
  // A solid collar where the rods go in, then the open loop.
  const collar = new THREE.Mesh(new THREE.BoxGeometry(gl * 0.3, 0.05, gw * 0.7), BASKET_GRIP);
  collar.position.x = gl * 0.15;
  grip.add(collar);
  for (const sz of [-1, 1]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(tr, tr, gl * 0.7, 6), BASKET_GRIP);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(gl * 0.3 + gl * 0.35, 0, (sz * gw) / 2);
    grip.add(bar);
  }
  const end = new THREE.Mesh(new THREE.TorusGeometry(gw / 2, tr, 6, 10, Math.PI), BASKET_GRIP);
  end.rotation.set(Math.PI / 2, 0, -Math.PI / 2);
  end.position.x = gl;
  grip.add(end);
  g.add(grip);
  return g;
}

// ---------- Supplies on the table (real objects, not buttons) ----------

/** A leaning stack of closed clamshells, the way they come out of the sleeve. */
export function boxStackModel(w: number, d: number, n = 9) {
  // The way they sit on the line: open clamshells nested into each other in a tall tower, lids
  // flopped back, each one a hair off from the one under it.
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const b = clamshellModel(w, 0.32, d, { lidOpen: Math.PI * 0.98, small: false });
    b.position.set((i % 3) * 0.012 - 0.012, i * 0.07, (i % 2) * 0.012);
    b.rotation.y = ((i % 3) - 1) * 0.015;
    g.add(b);
  }
  return g;
}

/** A messy pile of checkerboard wax paper sheets. */
export function waxPileModel(size: number, n = 14) {
  // A clear acrylic holder with the checkerboard sheets standing in it, leaning back a little.
  const g = new THREE.Group();
  const acrylic = new THREE.MeshStandardMaterial({ color: '#dfe9ee', roughness: 0.1, transparent: true, opacity: 0.28, side: THREE.DoubleSide });
  const hw = size * 0.55;
  const hh = size * 0.62;
  const hd = 0.28;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, hh), acrylic);
  back.position.set(0, hh / 2, -hd / 2);
  g.add(back);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, hh * 0.55), acrylic);
  front.position.set(0, hh * 0.275, hd / 2);
  g.add(front);
  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(hd, hh), acrylic);
    side.rotation.y = Math.PI / 2;
    side.position.set(sx * hw, hh / 2, 0);
    g.add(side);
  }
  for (let i = 0; i < n; i++) {
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map: checker(), roughness: 0.7, side: THREE.DoubleSide }));
    sheet.rotation.set(-0.22 - i * 0.004, 0, ((i % 3) - 1) * 0.02);
    sheet.position.set(((i % 2) - 0.5) * 0.02, size / 2 + 0.02, -hd / 2 + 0.03 + (i / n) * (hd - 0.06));
    g.add(sheet);
  }
  return g;
}

/** A little huddle of lidded portion cups of one sauce. */
/** A sleeve of empty portion cups, nested, with a couple loose beside it. */
export function cupStackModel() {
  const g = new THREE.Group();
  const clear = new THREE.MeshStandardMaterial({ color: '#f4f7f9', roughness: 0.2, transparent: true, opacity: 0.8 });
  const rim = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 });
  const cup = (x: number, y: number, z: number, tilt = 0) => {
    const c = new THREE.Group();
    c.add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.22, 14, 1, true), clear));
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.014, 6, 18), rim);
    r.rotation.x = Math.PI / 2;
    r.position.y = 0.11;
    c.add(r);
    c.position.set(x, y, z);
    c.rotation.z = tilt;
    g.add(c);
  };
  for (let i = 0; i < 7; i++) cup(-0.12, 0.11 + i * 0.075, 0);
  cup(0.32, 0.11, 0.12);
  cup(0.4, 0.14, -0.2, 0.5);
  return g;
}

export function cupClusterModel(sauce: string) {
  const g = new THREE.Group();
  [
    [-0.24, 0, 0.1],
    [0.22, 0, 0.12],
    [0, 0, -0.16],
    [0.02, 0.17, 0.02],
  ].forEach(([x, y, z]) => {
    const c = cupModel(sauce, 0.2, false);
    c.position.set(x ?? 0, y ?? 0, z ?? 0);
    g.add(c);
  });
  return g;
}
