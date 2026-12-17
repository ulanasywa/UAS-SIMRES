import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Model 3D sumur: pumpjack (nodding donkey) untuk sumur produksi, dan wellhead Christmas tree untuk sumur injeksi air / gas.
 * Prosedural (tanpa file aset): material PBR dengan tekstur kotor / beton, bodi ber-bevel, baut dan flens, lalu seluruh bagian
 * statis digabung per material (draw call sedikit). Alas di y = 0, sumbu depan = +z.
 * `group.userData.tick(t)` (detik) menggerakkan bagian yang bergerak: pumpjack mengangguk, injeksi menampilkan aliran fluida.
 */

/* ------------------------------------------------------------------ tekstur */
const canvases: Record<string, HTMLCanvasElement | null> = {};
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function canvasOf(key: string, size: number, draw: (c: CanvasRenderingContext2D, s: number, r: () => number) => void, seed = 1): HTMLCanvasElement | null {
  if (key in canvases) return canvases[key];
  if (typeof document === "undefined") return (canvases[key] = null);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return (canvases[key] = null);
  draw(ctx, size, rng(seed));
  return (canvases[key] = c);
}
function texOf(c: HTMLCanvasElement | null, repeat: number, srgb: boolean): THREE.CanvasTexture | undefined {
  if (!c) return undefined;
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Noda, bintik, dan bekas air hujan: dipakai sebagai roughnessMap dan bumpMap logam bercat. */
const grimeCanvas = () =>
  canvasOf("grime", 256, (c, s, r) => {
    c.fillStyle = "#c4c4c4";
    c.fillRect(0, 0, s, s);
    for (let i = 0; i < 70; i++) {
      const x = r() * s, y = r() * s, rad = s * (0.04 + r() * 0.2);
      const g = c.createRadialGradient(x, y, 0, x, y, rad);
      const dark = r() < 0.6;
      g.addColorStop(0, dark ? "rgba(0,0,0,.16)" : "rgba(255,255,255,.14)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = g;
      c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 28; i++) {
      const x = r() * s, w = 1 + r() * 4, h = s * (0.25 + r() * 0.5), y = r() * s * 0.5;
      const g = c.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, "rgba(0,0,0,.14)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = g;
      c.fillRect(x, y, w, h);
    }
    for (let i = 0; i < 5000; i++) {
      c.fillStyle = r() < 0.5 ? "rgba(0,0,0,.16)" : "rgba(255,255,255,.12)";
      c.fillRect(r() * s, r() * s, 1 + r(), 1 + r());
    }
  }, 11);

const concreteCanvas = () =>
  canvasOf("concrete", 512, (c, s, r) => {
    c.fillStyle = "#9d9a93";
    c.fillRect(0, 0, s, s);
    for (let i = 0; i < 90; i++) {
      const x = r() * s, y = r() * s, rad = s * (0.05 + r() * 0.2);
      const g = c.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, r() < 0.6 ? "rgba(50,46,40,.14)" : "rgba(230,228,220,.07)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = g;
      c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 14000; i++) {
      c.fillStyle = r() < 0.55 ? "rgba(40,36,30,.2)" : "rgba(220,218,210,.14)";
      c.fillRect(r() * s, r() * s, 1 + r() * 1.5, 1 + r() * 1.5);
    }
    c.strokeStyle = "rgba(50,45,40,.4)";
    c.lineWidth = 1.1;
    for (let i = 0; i < 6; i++) {
      c.beginPath();
      let x = r() * s, y = r() * s;
      c.moveTo(x, y);
      for (let k = 0; k < 7; k++) { x += (r() - 0.5) * 70; y += (r() - 0.3) * 50; c.lineTo(x, y); }
      c.stroke();
    }
    // oli menetes di sekitar sumur
    const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s * 0.5);
    g.addColorStop(0, "rgba(20,18,16,.18)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, s, s);
  }, 7);

function dialCanvas() {
  return canvasOf("dial", 128, (c, s) => {
    c.fillStyle = "#f6f6f1";
    c.fillRect(0, 0, s, s);
    c.translate(s / 2, s / 2);
    c.strokeStyle = "#1c1f24";
    c.fillStyle = "#1c1f24";
    for (let k = 0; k <= 30; k++) {
      const a = (-225 + (k / 30) * 270) * (Math.PI / 180);
      const major = k % 6 === 0;
      c.lineWidth = major ? 3 : 1.5;
      c.beginPath();
      c.moveTo(Math.cos(a) * (s * 0.4), Math.sin(a) * (s * 0.4));
      c.lineTo(Math.cos(a) * (s * (major ? 0.31 : 0.35)), Math.sin(a) * (s * (major ? 0.31 : 0.35)));
      c.stroke();
    }
    c.font = "bold 14px sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    for (let k = 0; k <= 5; k++) {
      const a = (-225 + (k / 5) * 270) * (Math.PI / 180);
      c.fillText(String(k * 10), Math.cos(a) * s * 0.22, Math.sin(a) * s * 0.22);
    }
    c.font = "bold 11px sans-serif";
    c.fillText("PSI x100", 0, s * 0.3);
    c.fillStyle = "#c0392b";
    c.fillRect(-s * 0.1, s * 0.36, s * 0.2, 3);
  }, 3);
}

function signCanvas(line1: string, line2: string) {
  return canvasOf("sign-" + line1, 256, (c, s) => {
    c.fillStyle = "#f1c40f";
    c.fillRect(0, 0, s, s);
    c.strokeStyle = "#16181c";
    c.lineWidth = 10;
    c.strokeRect(8, 8, s - 16, s - 16);
    c.fillStyle = "#16181c";
    c.textAlign = "center";
    c.beginPath();
    c.moveTo(s / 2, 30);
    c.lineTo(s / 2 + 50, 112);
    c.lineTo(s / 2 - 50, 112);
    c.closePath();
    c.fill();
    c.fillStyle = "#f1c40f";
    c.font = "bold 62px sans-serif";
    c.fillText("!", s / 2, 100);
    c.fillStyle = "#16181c";
    c.font = "bold 30px sans-serif";
    c.fillText(line1, s / 2, 158);
    c.font = "bold 22px sans-serif";
    c.fillText(line2, s / 2, 196);
  }, 5);
}

/* ----------------------------------------------------------------- material */
function mats(paint: number) {
  const grime = () => texOf(grimeCanvas(), 2, false);
  const std = (color: number, metalness: number, roughness: number, bump = 0.5) => {
    const t = grime();
    return new THREE.MeshStandardMaterial({
      color, metalness, roughness, roughnessMap: t, bumpMap: t, bumpScale: bump, envMapIntensity: 0.9,
    });
  };
  const concreteTex = texOf(concreteCanvas(), 3, true);
  return {
    paint: new THREE.MeshPhysicalMaterial({
      color: paint, metalness: 0.2, roughness: 0.5, clearcoat: 0.45, clearcoatRoughness: 0.45,
      roughnessMap: grime(), bumpMap: grime(), bumpScale: 0.6, envMapIntensity: 1,
    }),
    body: new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(paint).lerp(new THREE.Color(0xffffff), 0.12).getHex(), metalness: 0.3, roughness: 0.42,
      clearcoat: 0.4, clearcoatRoughness: 0.4, roughnessMap: grime(), bumpMap: grime(), bumpScale: 0.5,
    }),
    dark: std(0x2a3039, 0.6, 0.5),
    steel: std(0x6b7480, 0.75, 0.4),
    iron: std(0x23272d, 0.5, 0.7, 0.8),
    silver: std(0xd2d8df, 0.95, 0.25, 0.15),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe4e8ee, metalness: 1, roughness: 0.14, envMapIntensity: 1.2 }),
    concrete: new THREE.MeshStandardMaterial({ color: 0xffffff, map: concreteTex, bumpMap: texOf(concreteCanvas(), 3, false), bumpScale: 1.2, roughness: 0.96, metalness: 0 }),
    red: std(0xd7352a, 0.35, 0.4, 0.3),
    yellow: std(0xf1c40f, 0.2, 0.55, 0.3),
    black: std(0x14171c, 0.3, 0.7, 0.3),
    rubber: std(0x15181c, 0.05, 0.9, 0.3),
    motor: new THREE.MeshPhysicalMaterial({ color: 0x2f5f8a, metalness: 0.3, roughness: 0.45, clearcoat: 0.35, roughnessMap: grime(), bumpMap: grime(), bumpScale: 0.4 }),
    gear: std(0x68727e, 0.45, 0.5),
    cabinet: std(0x8a949e, 0.4, 0.45),
    pipe: std(0x707986, 0.7, 0.38, 0.4),
    glass: new THREE.MeshStandardMaterial({ color: 0x9ec4d8, metalness: 0, roughness: 0.1, transparent: true, opacity: 0.5, depthWrite: false }),
    belt: std(0x0e1014, 0.05, 0.92, 0.2),
  };
}
type Mats = ReturnType<typeof mats>;

/* ------------------------------------------------------------------ helper */
type Obj = THREE.Object3D;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function box(g: Obj, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z);
  g.add(o);
  return o;
}
/** Balok dengan sudut membulat (bevel) supaya menangkap cahaya seperti baja tempa. */
function rbox(g: Obj, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, r = 0.012): THREE.Mesh {
  const rr = Math.min(r, Math.min(w, h, d) * 0.45);
  const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, rr), m);
  o.position.set(x, y, z);
  g.add(o);
  return o;
}
function cyl(g: Obj, rt: number, rb: number, h: number, m: THREE.Material, x: number, y: number, z: number, seg = 28): THREE.Mesh {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  o.position.set(x, y, z);
  g.add(o);
  return o;
}
function cylX(g: Obj, r: number, len: number, m: THREE.Material, x: number, y: number, z: number, seg = 20): THREE.Mesh {
  const o = cyl(g, r, r, len, m, x, y, z, seg);
  o.rotation.z = Math.PI / 2;
  return o;
}
function cylZ(g: Obj, r: number, len: number, m: THREE.Material, x: number, y: number, z: number, seg = 20): THREE.Mesh {
  const o = cyl(g, r, r, len, m, x, y, z, seg);
  o.rotation.x = Math.PI / 2;
  return o;
}
function sphere(g: Obj, r: number, m: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const o = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), m);
  o.position.set(x, y, z);
  g.add(o);
  return o;
}

const UP = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3();
/** Letakkan silinder tinggi 1 (sumbu y) dari titik a ke b. */
function place(o: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
  tmp.subVectors(b, a);
  const len = tmp.length();
  o.position.addVectors(a, b).multiplyScalar(0.5);
  o.scale.set(1, Math.max(len, 1e-6), 1);
  o.quaternion.setFromUnitVectors(UP, tmp.divideScalar(len || 1));
}
function between(g: Obj, a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material, seg = 12, keep = false): THREE.Mesh {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, seg), m);
  place(o, a, b);
  if (keep) o.userData.keep = true;
  g.add(o);
  return o;
}
const grp = (parent: Obj, x: number, y: number, z: number, keep = false) => {
  const o = new THREE.Group();
  o.position.set(x, y, z);
  if (keep) o.userData.keep = true;
  parent.add(o);
  return o;
};

/** Cincin baut (kepala segi enam) di atas flens. */
function bolts(g: Obj, m: THREE.Material, y: number, R: number, n: number, r = 0.014, h = 0.02) {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    cyl(g, r, r, h, m, Math.cos(a) * R, y, Math.sin(a) * R, 6);
  }
}
/** Flens pipa melintang sumbu x: cakram + baut. */
function pipeFlange(g: Obj, M: Mats, x: number, y: number, z: number, r: number) {
  cylX(g, r * 1.9, 0.016, M.dark, x, y, z, 24);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    cylX(g, r * 0.22, 0.034, M.silver, x, y + Math.sin(a) * r * 1.5, z + Math.cos(a) * r * 1.5, 6);
  }
}
/** Handwheel: cincin, empat jari-jari, hub, dan mur. `face` = arah sumbu putar. */
function wheel(g: Obj, M: Mats, x: number, y: number, z: number, r: number, face: "z" | "y") {
  const w = new THREE.Group();
  w.position.set(x, y, z);
  w.add(new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.12, 10, 28), M.red));
  for (let k = 0; k < 4; k++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(r * 1.85, r * 0.1, r * 0.1), M.red);
    s.rotation.z = (k * Math.PI) / 4;
    if (k < 2) w.add(s);
  }
  cylZ(w, r * 0.22, r * 0.4, M.dark, 0, 0, 0, 12);
  cylZ(w, r * 0.1, r * 0.55, M.silver, 0, 0, 0, 6);
  if (face === "y") w.rotation.x = Math.PI / 2;
  g.add(w);
  return w;
}
/** Pressure gauge menghadap +z, dengan muka berskala. */
function gauge(g: Obj, M: Mats, x: number, y: number, z: number, scale = 1) {
  const w = new THREE.Group();
  w.position.set(x, y, z);
  w.scale.setScalar(scale);
  cylZ(w, 0.054, 0.034, M.chrome, 0, 0, 0, 28);
  const t = texOf(dialCanvas(), 1, true);
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.046, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, map: t }));
  face.position.z = 0.0175;
  w.add(face);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.046, 28), M.glass);
  lens.position.z = 0.0205;
  w.add(lens);
  const needle = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.036, 0.002), new THREE.MeshBasicMaterial({ color: 0xc0392b }));
  needle.position.set(0.011, 0.011, 0.019);
  needle.rotation.z = -0.78;
  w.add(needle);
  cylZ(w, 0.007, 0.004, M.dark, 0, 0, 0.0195, 8);
  g.add(w);
  return w;
}

/** Sektor cincin di bidang (z, y) dengan tebal sepanjang x. */
function annularSector(r0: number, r1: number, a0: number, a1: number, depth: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.absarc(0, 0, r1, a0, a1, false);
  s.absarc(0, 0, r0, a1, a0, true);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 2, curveSegments: 36 });
  geo.rotateY(-Math.PI / 2);
  geo.translate(depth / 2, 0, 0);
  return geo;
}
/** Poligon (z, y) diekstrusi sepanjang x. */
function plate(pts: [number, number][], depth: number, bevel = 0.004): THREE.ExtrudeGeometry {
  const s = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)));
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 });
  geo.rotateY(-Math.PI / 2);
  geo.translate(depth / 2, 0, 0);
  return geo;
}

/** Gabungkan semua mesh statis di bawah `root` per material (kecuali yang bertanda userData.keep atau berada di grup keep). */
function bake(root: Obj) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const gone: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.userData.keep) return;
    for (let p = o.parent; p && p !== root; p = p.parent) if (p.userData.keep) return;
    const geo = m.geometry.clone();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    const mat = m.material as THREE.Material;
    if (!buckets.has(mat)) buckets.set(mat, []);
    buckets.get(mat)!.push(geo.index ? geo.toNonIndexed() : geo);
    gone.push(m);
  });
  for (const m of gone) {
    m.parent?.remove(m);
    m.geometry.dispose();
  }
  for (const [mat, geos] of buckets) {
    for (const g of geos) { g.deleteAttribute("color"); }
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    const transparent = (mat as THREE.Material).transparent;
    mesh.castShadow = !transparent;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
}
function shadows(root: Obj) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
  });
}

function reducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/* ===================================================================== pumpjack */
export function buildPumpjack(paint: number): THREE.Group {
  const M = mats(paint);
  const g = new THREE.Group();

  const PY = 0.98; // sumbu pivot walking beam
  const WZ = 0.66; // posisi sumur (z)
  const Lb = 0.5; // panjang lengan belakang beam
  const R = 0.64; // jari-jari horsehead
  const CZ = -0.4;
  const CY = 0.34; // sumbu crank
  const rCr = 0.14; // jari-jari crank pin
  const Lp = 0.62; // panjang pitman
  const BAR0 = 0.66;

  /* pondasi beton, skid baja, baut angkur */
  rbox(g, 1.0, 0.05, 1.95, M.concrete, 0, 0.025, -0.12, 0.012);
  for (const s of [-1, 1]) {
    rbox(g, 0.06, 0.055, 1.52, M.dark, s * 0.2, 0.0775, -0.22, 0.01);
    for (const z of [-0.95, -0.45, 0.05, 0.5]) {
      rbox(g, 0.1, 0.012, 0.1, M.dark, s * 0.2, 0.056, z, 0.004);
      bolts(grp(g, s * 0.2, 0.063, z), M.silver, 0.006, 0.03, 4, 0.01, 0.014);
    }
  }
  for (const z of [0.3, -0.7, -0.15]) rbox(g, 0.52, 0.04, 0.05, M.dark, 0, 0.075, z, 0.008);

  /* gearbox: rumah, penutup inspeksi, rusuk, sight glass, breather, poros dan tutup */
  rbox(g, 0.3, 0.36, 0.4, M.gear, 0, 0.23, CZ, 0.025);
  rbox(g, 0.16, 0.014, 0.22, M.steel, 0, 0.417, CZ, 0.005);
  bolts(grp(g, 0, 0.428, CZ), M.silver, 0, 0.09, 6, 0.008, 0.012);
  for (const z of [CZ - 0.13, CZ + 0.13]) rbox(g, 0.28, 0.32, 0.016, M.steel, 0, 0.23, z + (z < CZ ? -0.205 : 0.205), 0.006);
  cyl(g, 0.014, 0.014, 0.05, M.dark, 0.06, 0.44, CZ - 0.1, 12);
  cyl(g, 0.02, 0.02, 0.014, M.silver, 0.06, 0.468, CZ - 0.1, 12);
  cylZ(g, 0.03, 0.02, M.glass, 0, 0.14, CZ + 0.206, 14);
  cylZ(g, 0.04, 0.012, M.dark, 0, 0.14, CZ + 0.2, 14);
  rbox(g, 0.07, 0.04, 0.006, M.chrome, -0.07, 0.3, CZ + 0.205, 0.002);
  cylX(g, 0.04, 0.5, M.chrome, 0, CY, CZ, 24);
  for (const s of [-1, 1]) {
    cylX(g, 0.07, 0.03, M.steel, s * 0.165, CY, CZ, 24);
  }
  // bolt ring pada tutup poros (sumbu x)
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    cylX(g, 0.008, 0.02, M.silver, s * 0.185, CY + Math.sin(a) * 0.055, CZ + Math.cos(a) * 0.055, 6);
  }

  /* samson post: kaki bertabung, pelat dasar, penyangga, dudukan bearing */
  for (const s of [-1, 1]) {
    const x = s * 0.17;
    between(g, V(x, 0.082, 0.3), V(x, PY - 0.1, 0.03), 0.028, M.paint);
    between(g, V(x, 0.082, -0.28), V(x, PY - 0.1, -0.03), 0.028, M.paint);
    between(g, V(x, 0.5, 0.17), V(x, 0.5, -0.16), 0.014, M.paint);
    for (const z of [0.3, -0.28]) {
      rbox(g, 0.1, 0.014, 0.1, M.dark, x, 0.077, z, 0.004);
      bolts(grp(g, x, 0.086, z), M.silver, 0, 0.032, 4, 0.008, 0.012);
    }
    // pelat gusset di titik silang
    rbox(g, 0.012, 0.07, 0.06, M.paint, x, 0.5, 0.17, 0.003);
    rbox(g, 0.012, 0.07, 0.06, M.paint, x, 0.5, -0.16, 0.003);
  }
  between(g, V(-0.17, 0.5, 0.17), V(0.17, 0.5, 0.17), 0.014, M.paint);
  between(g, V(-0.17, 0.5, -0.16), V(0.17, 0.5, -0.16), 0.014, M.paint);
  between(g, V(-0.17, 0.28, 0.23), V(0.17, 0.72, 0.1), 0.009, M.paint, 8);
  between(g, V(0.17, 0.28, 0.23), V(-0.17, 0.72, 0.1), 0.009, M.paint, 8);
  rbox(g, 0.4, 0.04, 0.13, M.dark, 0, PY - 0.105, 0, 0.01);
  rbox(g, 0.16, 0.07, 0.12, M.iron, 0, PY - 0.065, 0, 0.012);
  // ladder tegak di sisi belakang kaki kiri
  for (const s of [-1, 1]) between(g, V(-0.235 + s * 0.04, 0.08, -0.2), V(-0.235 + s * 0.04, 0.82, -0.06), 0.006, M.yellow, 6);
  for (let k = 0; k < 8; k++) {
    const t = 0.08 + k * 0.1;
    between(g, V(-0.275, 0.08 + t * 0.9, -0.2 + t * 0.19), V(-0.195, 0.08 + t * 0.9, -0.2 + t * 0.19), 0.004, M.yellow, 6);
  }

  /* walking beam: balok I dengan penegar, horsehead dengan alur kabel, equalizer */
  const beam = grp(g, 0, PY, 0, true);
  rbox(beam, 0.034, 0.12, 1.06, M.paint, 0, 0, 0.03, 0.004);
  for (const s of [-1, 1]) rbox(beam, 0.11, 0.024, 1.06, M.paint, 0, s * 0.072, 0.03, 0.006);
  for (let k = 0; k < 7; k++) {
    const z = -0.42 + k * 0.14;
    for (const sx of [-1, 1]) rbox(beam, 0.012, 0.11, 0.012, M.paint, sx * 0.025, 0, z, 0.002);
  }
  beam.add(new THREE.Mesh(annularSector(0.4, R, -0.4, 0.4, 0.085), M.paint));
  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(annularSector(R - 0.02, R + 0.004, -0.4, 0.4, 0.014), M.paint);
    side.position.x = sx * 0.05;
    beam.add(side);
  }
  beam.add(new THREE.Mesh(annularSector(R, R + 0.014, -0.4, 0.4, 0.06), M.iron));
  box(beam, 0.46, 0.036, 0.042, M.dark, 0, 0, -Lb);
  rbox(beam, 0.13, 0.1, 0.06, M.dark, 0, 0, -Lb - 0.03, 0.008);
  cylX(beam, 0.042, 0.19, M.chrome, 0, 0, 0, 22);
  for (const s of [-1, 1]) {
    cylX(beam, 0.05, 0.02, M.dark, s * 0.1, 0, 0, 22);
    bolts(grp(beam, s * 0.112, 0, 0), M.silver, 0, 0.036, 4, 0.007, 0.01);
  }
  bake(beam);

  /* crank, lengan, dan counterweight (dua sisi) */
  const cranks: THREE.Group[] = [];
  const cwGeo = (() => {
    const s = new THREE.Shape();
    const a = 0.95;
    s.moveTo(0, 0);
    s.absarc(0, 0, 0.215, -Math.PI / 2 - a, -Math.PI / 2 + a, false);
    s.lineTo(0, 0);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.004, bevelSegments: 1, curveSegments: 24 });
    geo.rotateY(Math.PI / 2);
    geo.translate(-0.025, 0, 0);
    return geo;
  })();
  for (const s of [-1, 1]) {
    const cr = grp(g, s * 0.215, CY, CZ, true);
    cr.add(new THREE.Mesh(plate([[-0.06, 0], [-0.038, rCr], [0.038, rCr], [0.06, 0]], 0.036), M.paint));
    cylX(cr, 0.06, 0.036, M.paint, 0, 0, 0, 24);
    cylX(cr, 0.04, 0.036, M.paint, 0, rCr, 0, 20);
    cr.add(new THREE.Mesh(cwGeo, M.iron));
    cylX(cr, 0.028, 0.1, M.chrome, s * 0.016, rCr, 0, 14);
    cylX(cr, 0.016, 0.012, M.silver, s * 0.07, rCr, 0, 6);
    for (let k = 0; k < 4; k++) {
      const a = -Math.PI / 2 + (k - 1.5) * 0.36;
      cylX(cr, 0.011, 0.056, M.silver, 0, Math.sin(a) * 0.155, Math.cos(a) * 0.155, 6);
    }
    bake(cr);
    cranks.push(cr);
  }
  const pit = [-1, 1].map(() => between(g, V(0, 0, 0), V(0, 1, 0), 0.016, M.steel, 14, true));

  /* motor listrik, sheave, belt, dan pelindung belt */
  rbox(g, 0.42, 0.03, 0.3, M.dark, -0.12, 0.065, -0.88, 0.006);
  cylX(g, 0.076, 0.3, M.motor, -0.12, 0.16, -0.88, 28);
  for (let k = 0; k < 9; k++) cylX(g, 0.081, 0.008, M.motor, -0.23 + k * 0.026, 0.16, -0.88, 28);
  cylX(g, 0.07, 0.06, M.dark, 0.05, 0.16, -0.88, 24);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    box(g, 0.012, 0.005, 0.006, M.silver, 0.082, 0.16 + Math.sin(a) * 0.05, -0.88 + Math.cos(a) * 0.05);
  }
  rbox(g, 0.09, 0.05, 0.09, M.dark, -0.12, 0.248, -0.88, 0.008);
  cylZ(g, 0.01, 0.05, M.silver, -0.12, 0.255, -0.83, 8);
  for (const sx of [-0.2, -0.04]) rbox(g, 0.05, 0.04, 0.16, M.motor, sx, 0.1, -0.88, 0.006);
  rbox(g, 0.002, 0.034, 0.05, M.chrome, -0.12, 0.16, -0.955, 0.0008);
  cylX(g, 0.012, 0.19, M.chrome, -0.245, 0.16, -0.88, 10);
  cylX(g, 0.012, 0.17, M.chrome, -0.235, 0.14, -0.55, 10);
  const sheaves: THREE.Group[] = [];
  for (const [r, z, y] of [[0.09, -0.55, 0.14], [0.036, -0.88, 0.16]] as [number, number, number][]) {
    const sh = grp(g, -0.3, y, z, true);
    cylX(sh, r, 0.012, M.dark, -0.016, 0, 0, 30);
    cylX(sh, r, 0.012, M.dark, 0.016, 0, 0, 30);
    cylX(sh, r * 0.82, 0.04, M.iron, 0, 0, 0, 30);
    cylX(sh, r * 0.38, 0.06, M.chrome, 0, 0, 0, 12);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      cylX(sh, r * 0.11, 0.045, M.dark, 0, Math.sin(a) * r * 0.6, Math.cos(a) * r * 0.6, 8);
    }
    box(sh, 0.056, r * 0.3, r * 0.3, M.red, 0, r * 0.88, 0);
    bake(sh);
    sheaves.push(sh);
  }
  between(g, V(-0.3, 0.23, -0.55), V(-0.3, 0.197, -0.88), 0.008, M.belt, 6);
  between(g, V(-0.3, 0.05, -0.55), V(-0.3, 0.123, -0.88), 0.008, M.belt, 6);
  // pelindung belt: rangka kawat + pelat tembus pandang
  const guard = new THREE.MeshStandardMaterial({ color: 0x59616d, metalness: 0.6, roughness: 0.5, transparent: true, opacity: 0.28, depthWrite: false });
  rbox(g, 0.008, 0.25, 0.44, guard, -0.335, 0.15, -0.72, 0.002);
  for (const dy of [-0.125, 0.125]) box(g, 0.012, 0.01, 0.45, M.dark, -0.335, 0.15 + dy, -0.72);
  for (const dz of [-0.22, 0.22]) box(g, 0.012, 0.26, 0.01, M.dark, -0.335, 0.15, -0.72 + dz);

  /* panel kontrol di tiang, panel surya, dan antena */
  cyl(g, 0.016, 0.016, 0.62, M.steel, 0.42, 0.33, -0.82, 12);
  rbox(g, 0.15, 0.22, 0.08, M.cabinet, 0.42, 0.5, -0.82, 0.01);
  rbox(g, 0.13, 0.2, 0.006, M.steel, 0.42, 0.5, -0.776, 0.003);
  box(g, 0.012, 0.05, 0.012, M.chrome, 0.47, 0.5, -0.772);
  box(g, 0.09, 0.05, 0.008, M.black, 0.42, 0.56, -0.774);
  const solar = new THREE.MeshStandardMaterial({ color: 0x1b3a66, metalness: 0.5, roughness: 0.25, envMapIntensity: 1.2 });
  const sp = grp(g, 0.42, 0.68, -0.82);
  sp.rotation.x = -0.55;
  rbox(sp, 0.24, 0.012, 0.16, M.steel, 0, 0, 0, 0.004);
  rbox(sp, 0.22, 0.008, 0.14, solar, 0, 0.007, 0, 0.002);
  for (const dx of [-0.055, 0, 0.055]) box(sp, 0.002, 0.009, 0.14, M.silver, dx, 0.008, 0);
  cyl(g, 0.004, 0.004, 0.28, M.steel, 0.35, 0.74, -0.82, 6);

  /* wellhead: kolar beton, flens, casing head, tubing head, pumping tee, stuffing box + gland nut */
  cyl(g, 0.14, 0.15, 0.03, M.concrete, 0, 0.065, WZ, 32);
  cyl(g, 0.11, 0.11, 0.022, M.dark, 0, 0.09, WZ, 28);
  bolts(grp(g, 0, 0.108, WZ), M.silver, 0, 0.088, 8, 0.011, 0.016);
  cyl(g, 0.075, 0.075, 0.115, M.steel, 0, 0.1575, WZ, 28);
  cyl(g, 0.092, 0.092, 0.02, M.dark, 0, 0.225, WZ, 28);
  bolts(grp(g, 0, 0.243, WZ), M.silver, 0, 0.072, 8, 0.009, 0.014);
  cyl(g, 0.058, 0.058, 0.06, M.steel, 0, 0.26, WZ, 24);
  rbox(g, 0.11, 0.075, 0.11, M.dark, 0, 0.325, WZ, 0.015);
  cyl(g, 0.038, 0.038, 0.09, M.steel, 0, 0.41, WZ, 20);
  cyl(g, 0.046, 0.046, 0.034, M.iron, 0, 0.463, WZ, 6);
  cyl(g, 0.014, 0.014, 0.02, M.red, 0, 0.485, WZ, 10);
  cyl(g, 0.036, 0.036, 0.09, M.chrome, 0, 0.45, WZ, 16).scale.set(0.34, 1, 0.34);
  gauge(g, M, 0, 0.325, WZ - 0.12 + 0.24, 0.9).rotation.y = 0;
  // flowline: tee -> check valve -> turun -> keluar pad, dengan flens dan penyangga
  cylX(g, 0.026, 0.42, M.pipe, 0.26, 0.31, WZ, 16);
  pipeFlange(g, M, 0.12, 0.31, WZ, 0.026);
  rbox(g, 0.07, 0.07, 0.07, M.paint, 0.2, 0.31, WZ, 0.012);
  cyl(g, 0.03, 0.03, 0.05, M.steel, 0.2, 0.368, WZ, 14);
  wheel(g, M, 0.2, 0.405, WZ, 0.045, "y");
  pipeFlange(g, M, 0.28, 0.31, WZ, 0.026);
  sphere(g, 0.032, M.pipe, 0.45, 0.31, WZ);
  cyl(g, 0.026, 0.026, 0.23, M.pipe, 0.45, 0.19, WZ, 16);
  sphere(g, 0.032, M.pipe, 0.45, 0.075, WZ);
  cylX(g, 0.026, 0.12, M.pipe, 0.51, 0.075, WZ, 16);
  rbox(g, 0.06, 0.02, 0.07, M.dark, 0.45, 0.062, WZ, 0.004);
  pipeFlange(g, M, 0.56, 0.075, WZ, 0.026);

  /* carrier bar, polished rod, bridle, dan polished rod clamp (bergerak) */
  const bar = grp(g, 0, 0.7, WZ, true);
  rbox(bar, 0.17, 0.026, 0.045, M.dark, 0, 0, 0, 0.006);
  cyl(bar, 0.026, 0.026, 0.05, M.chrome, 0, -0.035, 0, 14);
  cyl(bar, 0.032, 0.032, 0.014, M.dark, 0, -0.01, 0, 6);
  for (const s of [-1, 1]) cyl(bar, 0.007, 0.007, 0.04, M.silver, s * 0.06, 0.02, 0, 8);
  bake(bar);
  const rod = between(g, V(0, 0.44, WZ), V(0, 0.7, WZ), 0.0125, M.chrome, 12, true);
  const ropes = [-1, 1].map((s) => between(g, V(s * 0.055, PY, WZ), V(s * 0.055, 0.8, WZ), 0.0055, M.rubber, 6, true));

  bake(g);

  /* gerak: crank berputar, beam mengikuti lewat penutupan mekanisme empat-batang */
  const still = reducedMotion();
  const phase = Math.random() * Math.PI * 2;
  let prevPhi = 0;
  const E = new THREE.Vector3();
  const P = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const tick = (t: number) => {
    const th = still ? 0.9 : phase + t * 1.5;
    const pz = CZ + rCr * Math.sin(th);
    const py = CY + rCr * Math.cos(th);
    const dz = pz;
    const dy = py - PY;
    const d = Math.hypot(dz, dy);
    const aa = (Lb * Lb - Lp * Lp + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, Lb * Lb - aa * aa));
    const mz = (aa * dz) / d;
    const my = PY + (aa * dy) / d;
    let best = prevPhi;
    let bd = Infinity;
    for (const sg of [1, -1]) {
      const ez = mz + (sg * h * dy) / d;
      const ey = my - (sg * h * dz) / d;
      if (ez >= 0) continue;
      const ph = Math.atan2(ey - PY, -ez);
      if (Math.abs(ph - prevPhi) < bd) { bd = Math.abs(ph - prevPhi); best = ph; }
    }
    prevPhi = best;
    beam.rotation.x = best;
    const ez = -Lb * Math.cos(best);
    const ey = PY + Lb * Math.sin(best);
    cranks.forEach((c) => (c.rotation.x = th));
    [-1, 1].forEach((s, i) => {
      E.set(s * 0.215, ey, ez);
      P.set(s * 0.215, py, pz);
      place(pit[i], P, E);
    });
    const barY = BAR0 - R * best;
    bar.position.set(0, barY, WZ);
    a.set(0, 0.44, WZ);
    b.set(0, barY, WZ);
    place(rod, a, b);
    ropes.forEach((r, i) => {
      a.set((i ? 1 : -1) * 0.055, PY, WZ);
      b.set((i ? 1 : -1) * 0.055, barY + 0.012, WZ);
      place(r, a, b);
    });
    sheaves[0].rotation.x = -th * 0.45;
    sheaves[1].rotation.x = -th * 0.45 * (0.09 / 0.036);
  };
  tick(0);
  shadows(g);
  g.userData.tick = still ? undefined : tick;
  return g;
}

/* ======================================================= Christmas tree (injeksi) */
export function buildInjectionTree(kind: "water" | "gas"): THREE.Group {
  const paint = kind === "water" ? 0x2563b0 : 0x1f9d6b;
  const fluid = kind === "water" ? 0x4aa3ff : 0x5be0a8;
  const M = mats(paint);
  const band = new THREE.MeshStandardMaterial({ color: fluid, metalness: 0.2, roughness: 0.45 });
  const g = new THREE.Group();
  const y0 = 0.05;

  /* pad beton dengan tepi, cellar, bollard, dan papan peringatan */
  rbox(g, 1.35, 0.05, 1.0, M.concrete, 0.05, 0.025, 0, 0.012);
  for (const sz of [-1, 1]) rbox(g, 1.35, 0.03, 0.04, M.concrete, 0.05, 0.065, sz * 0.48, 0.008);
  for (const sx of [-1, 1]) rbox(g, 0.04, 0.03, 0.92, M.concrete, 0.05 + sx * 0.655, 0.065, 0, 0.008);
  cyl(g, 0.21, 0.21, 0.012, M.rubber, 0, y0 + 0.006, 0, 36);
  cyl(g, 0.23, 0.23, 0.008, M.dark, 0, y0 + 0.004, 0, 36);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const bx = sx * 0.55 + 0.05;
    const bz = sz * 0.38;
    cyl(g, 0.026, 0.026, 0.22, M.yellow, bx, y0 + 0.11, bz, 14);
    cyl(g, 0.0275, 0.0275, 0.03, M.black, bx, y0 + 0.16, bz, 14);
    sphere(g, 0.026, M.yellow, bx, y0 + 0.22, bz);
  }
  const sign = new THREE.MeshStandardMaterial({
    map: texOf(signCanvas(kind === "water" ? "INJEKSI AIR" : "INJEKSI GAS", "TEKANAN TINGGI"), 1, true), roughness: 0.5, metalness: 0.2,
  });
  cyl(g, 0.012, 0.012, 0.42, M.steel, -0.52, y0 + 0.21, 0.378, 10);
  rbox(g, 0.26, 0.26, 0.012, M.steel, -0.52, y0 + 0.43, 0.394, 0.008);
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), sign);
  signMesh.position.set(-0.52, y0 + 0.43, 0.4015);
  signMesh.userData.keep = true;
  g.add(signMesh);

  let y = y0;
  const section = (r: number, h: number, m: THREE.Material) => {
    cyl(g, r, r, h, m, 0, y + h / 2, 0, 32);
    y += h;
  };
  const flange = (r: number, nb: number) => {
    section(r, 0.032, M.dark);
    bolts(g, M.silver, y + 0.01, r * 0.8, nb, 0.014, 0.022);
  };

  /* casing head + tubing head dengan outlet samping */
  flange(0.17, 12);
  section(0.095, 0.14, M.paint);
  const yo = y - 0.07;
  cylX(g, 0.028, 0.3, M.pipe, 0, yo, 0, 14);
  for (const sx of [-1, 1]) {
    cylX(g, 0.046, 0.022, M.dark, sx * 0.16, yo, 0, 18);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      cylX(g, 0.006, 0.03, M.silver, sx * 0.16, yo + Math.sin(a) * 0.033, Math.cos(a) * 0.033, 6);
    }
  }
  wheel(g, M, -0.2, yo, 0, 0.04, "y");
  cylX(g, 0.012, 0.05, M.chrome, -0.17, yo + 0.03, 0, 8);
  cyl(g, 0.012, 0.012, 0.03, M.chrome, 0.19, yo + 0.03, 0, 8);
  flange(0.15, 10);
  section(0.085, 0.13, M.paint);
  flange(0.13, 10);

  /* master valve bawah dan atas: badan tempa ber-bevel, bonnet dengan stud, gland, stem, handwheel */
  const valve = (hBody: number) => {
    const yc = y + hBody / 2;
    rbox(g, 0.18, hBody, 0.18, M.body, 0, yc, 0, 0.022);
    rbox(g, 0.2, 0.016, 0.2, M.dark, 0, y + 0.008, 0, 0.004);
    rbox(g, 0.2, 0.016, 0.2, M.dark, 0, y + hBody - 0.008, 0, 0.004);
    cylZ(g, 0.064, 0.034, M.dark, 0, yc, 0.105, 22);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      cylZ(g, 0.009, 0.026, M.silver, Math.cos(a) * 0.05, yc + Math.sin(a) * 0.05, 0.125, 6);
    }
    cylZ(g, 0.045, 0.09, M.steel, 0, yc, 0.165, 20);
    cylZ(g, 0.03, 0.02, M.iron, 0, yc, 0.222, 6);
    cylZ(g, 0.013, 0.1, M.chrome, 0, yc, 0.215, 10);
    wheel(g, M, 0, yc, 0.255, 0.075, "z");
    cylZ(g, 0.008, 0.012, M.yellow, 0, yc + 0.065, 0.1, 8);
    y += hBody;
    section(0.115, 0.024, M.dark);
  };
  valve(0.19);
  valve(0.19);

  /* flow cross: wing valve injeksi (aktuator hidrolik) ke +x, kill wing ke -x dengan blind flange dan gauge */
  const yCross = y + 0.075;
  rbox(g, 0.17, 0.15, 0.17, M.body, 0, yCross, 0, 0.02);
  y += 0.15;
  cylX(g, 0.036, 0.12, M.pipe, -0.135, yCross, 0, 14);
  cylX(g, 0.068, 0.03, M.dark, -0.21, yCross, 0, 20);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    cylX(g, 0.007, 0.04, M.silver, -0.21, yCross + Math.sin(a) * 0.05, Math.cos(a) * 0.05, 6);
  }
  cyl(g, 0.011, 0.011, 0.07, M.chrome, -0.21, yCross + 0.05, 0, 8);
  gauge(g, M, -0.21, yCross + 0.12, 0.02);
  cylX(g, 0.036, 0.11, M.pipe, 0.13, yCross, 0, 14);
  rbox(g, 0.15, 0.16, 0.15, M.body, 0.255, yCross, 0, 0.02);
  cylX(g, 0.064, 0.026, M.dark, 0.34, yCross, 0, 20);
  cyl(g, 0.05, 0.05, 0.08, M.steel, 0.255, yCross + 0.12, 0, 20);
  cyl(g, 0.058, 0.058, 0.17, M.red, 0.255, yCross + 0.245, 0, 28);
  cyl(g, 0.064, 0.064, 0.016, M.dark, 0.255, yCross + 0.34, 0, 28);
  cyl(g, 0.012, 0.012, 0.07, M.chrome, 0.255, yCross + 0.385, 0, 8);
  cyl(g, 0.009, 0.009, 0.04, M.yellow, 0.255, yCross + 0.43, 0, 8);
  cyl(g, 0.0065, 0.0065, 0.26, M.silver, 0.2, yCross + 0.15, 0.075, 6).rotation.z = 0.2;
  // flowline: wing valve -> turun -> pad -> keluar, flens, flowmeter, band warna fluida, penyangga
  const lr = kind === "gas" ? 0.042 : 0.034;
  cylX(g, lr, 0.26, M.pipe, 0.48, yCross, 0, 18);
  sphere(g, lr * 1.1, M.pipe, 0.62, yCross, 0);
  cyl(g, lr, lr, yCross - 0.09, M.pipe, 0.62, 0.09 + (yCross - 0.09) / 2, 0, 18);
  sphere(g, lr * 1.1, M.pipe, 0.62, 0.09, 0);
  cylX(g, lr, 0.16, M.pipe, 0.7, 0.09, 0, 18);
  pipeFlange(g, M, 0.36, yCross, 0, lr);
  pipeFlange(g, M, 0.78, 0.09, 0, lr);
  for (const yy of [yCross - 0.25, yCross - 0.5]) cyl(g, lr * 1.14, lr * 1.14, 0.032, band, 0.62, yy, 0, 18);
  cylX(g, lr * 1.14, 0.032, band, 0.46, yCross, 0, 18);
  // flowmeter
  cyl(g, lr * 1.9, lr * 1.9, 0.02, M.dark, 0.62, 0.42, 0, 24);
  cyl(g, lr * 1.9, lr * 1.9, 0.02, M.dark, 0.62, 0.53, 0, 24);
  cyl(g, lr * 1.55, lr * 1.55, 0.09, M.steel, 0.62, 0.475, 0, 24);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    cyl(g, 0.007, 0.007, 0.036, M.silver, 0.62 + Math.cos(a) * lr * 1.5, 0.475, Math.sin(a) * lr * 1.5, 6);
  }
  rbox(g, 0.085, 0.07, 0.06, M.dark, 0.69, 0.475, 0, 0.01);
  rbox(g, 0.058, 0.036, 0.006, new THREE.MeshBasicMaterial({ color: fluid }), 0.69, 0.478, 0.032, 0.002);
  cylX(g, 0.011, 0.07, M.chrome, 0.655, 0.475, 0, 8);
  // penyangga pipa (pipe stand)
  for (const [x, z] of [[0.62, 0.0], [0.74, 0.0]] as [number, number][]) {
    rbox(g, 0.08, 0.012, 0.1, M.dark, x, 0.056, z, 0.004);
    cyl(g, 0.01, 0.01, 0.05, M.dark, x, 0.081, z, 8);
  }

  /* swab valve + top cap + gauge */
  valve(0.17);
  section(0.07, 0.04, M.paint);
  cyl(g, 0.012, 0.012, 0.07, M.chrome, 0, y + 0.035, 0, 8);
  gauge(g, M, 0, y + 0.1, 0.02);

  /* pelat nama pada master valve */
  rbox(g, 0.07, 0.04, 0.004, M.chrome, 0.06, y0 + 0.32, 0.092, 0.001);

  /* aliran fluida: titik kecil menyusuri flowline ke arah sumur */
  const path = [V(0.78, 0.09, 0), V(0.62, 0.09, 0), V(0.62, yCross, 0), V(0.34, yCross, 0)];
  const seg = path.slice(1).map((p, i) => p.distanceTo(path[i]));
  const total = seg.reduce((s, v) => s + v, 0);
  const mPulse = new THREE.MeshBasicMaterial({ color: fluid });
  const pulses = Array.from({ length: 5 }, () => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(lr * 0.7, 12, 8), mPulse);
    m.userData.keep = true;
    g.add(m);
    return m;
  });
  bake(g);
  const still = reducedMotion();
  const tick = (t: number) => {
    pulses.forEach((p, k) => {
      let u = (((still ? 0 : t * 0.16) + k / pulses.length) % 1) * total;
      let i = 0;
      while (i < seg.length - 1 && u > seg[i]) { u -= seg[i]; i++; }
      p.position.lerpVectors(path[i], path[i + 1], Math.min(1, u / seg[i]));
    });
  };
  tick(0);
  shadows(g);
  g.userData.tick = still ? undefined : tick;
  return g;
}

/** Kumpulkan fungsi `tick` dari semua model di bawah `root` (panggil sekali setelah membangun, lalu jalankan tiap frame). */
export function collectTickers(root: THREE.Object3D): ((t: number) => void)[] {
  const out: ((t: number) => void)[] = [];
  root.traverse((o) => {
    const f = o.userData.tick;
    if (typeof f === "function") out.push(f as (t: number) => void);
  });
  return out;
}
