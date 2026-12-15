import * as THREE from "three";

/** Warna per tipe sumur (hex untuk three.js dan CSS). */
export const WELL_HEX: Record<string, number> = {
  oil_producer: 0xe0662c,
  water_injector: 0x2f6fe4,
  gas_injector: 0x1f9d6b,
};
export const wellHex = (t: string) => WELL_HEX[t] ?? WELL_HEX.oil_producer;
export const wellCss = (t: string) => `#${wellHex(t).toString(16).padStart(6, "0")}`;

export const MAX_SIZE = 10;

export function makeLabel(text: string, color: string, scale = 1): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.font = "600 30px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = color;
  g.fillText(text, 128, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set(2.6 * scale, 0.65 * scale, 1);
  return sp;
}

function disposeMat(m: THREE.Material) {
  (m as THREE.SpriteMaterial).map?.dispose();
  m.dispose();
}
export function disposeTree(obj: THREE.Object3D) {
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((x) => disposeMat(x));
    else if (mat) disposeMat(mat);
  });
}

export function addLights(scene: THREE.Scene) {
  scene.add(new THREE.AmbientLight(0xffffff, 1.25));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(6, 12, 8);
  scene.add(sun);
}

/* ------------------------------------------------------------------ blok */
export interface BlockGeo {
  nx: number;
  ny: number;
  sizeX: number;
  sizeZ: number;
  thick: number;
  topY: number;
  xs: number[];
  zs: number[];
}

/** Balok reservoir proporsional Nx·Δx × Ny·Δy dengan garis sel dan sumbu i / j. */
export function buildBlock(
  group: THREE.Group,
  p: { nx: number; ny: number; dxFt: number; dyFt: number; hFt: number },
): BlockGeo {
  const nx = Math.max(1, Math.min(400, Math.round(p.nx) || 1));
  const ny = Math.max(1, Math.min(400, Math.round(p.ny) || 1));
  const dx = p.dxFt > 0 ? p.dxFt : 1;
  const dy = p.dyFt > 0 ? p.dyFt : 1;
  const h = p.hFt > 0 ? p.hFt : 1;

  const lx = nx * dx;
  const ly = ny * dy;
  const s = MAX_SIZE / Math.max(lx, ly);
  const sizeX = lx * s;
  const sizeZ = ly * s;
  const thick = Math.min(2.2, Math.max(0.35, h * s * 3));
  const topY = thick;

  const xs = Array.from({ length: nx + 1 }, (_, i) => (i / nx - 0.5) * sizeX);
  const zs = Array.from({ length: ny + 1 }, (_, j) => (j / ny - 0.5) * sizeZ);

  const top = new THREE.MeshBasicMaterial({ color: 0xe6edf5, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const sideA = new THREE.MeshBasicMaterial({ color: 0xc3cedb });
  const sideB = new THREE.MeshBasicMaterial({ color: 0xaebbca });
  const box = new THREE.Mesh(new THREE.BoxGeometry(sizeX, thick, sizeZ), [sideB, sideB, top, sideA, sideA, sideA]);
  box.position.y = thick / 2;
  group.add(box);

  const dense = Math.max(nx, ny) > 60;
  const topPts: number[] = [];
  const sidePts: number[] = [];
  for (const x of xs) {
    topPts.push(x, topY + 0.004, -sizeZ / 2, x, topY + 0.004, sizeZ / 2);
    sidePts.push(x, 0, -sizeZ / 2, x, topY, -sizeZ / 2, x, 0, sizeZ / 2, x, topY, sizeZ / 2);
  }
  for (const z of zs) {
    topPts.push(-sizeX / 2, topY + 0.004, z, sizeX / 2, topY + 0.004, z);
    sidePts.push(-sizeX / 2, 0, z, -sizeX / 2, topY, z, sizeX / 2, 0, z, sizeX / 2, topY, z);
  }
  const lines = (pts: number[], opacity: number) =>
    new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(pts, 3)),
      new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity }),
    );
  group.add(lines(topPts, dense ? 0.16 : 0.4));
  group.add(lines(sidePts, dense ? 0.1 : 0.22));

  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(sizeX, thick, sizeZ)),
    new THREE.LineBasicMaterial({ color: 0x111111 }),
  );
  edges.position.y = thick / 2;
  group.add(edges);

  // sumbu i (→ x) dan j (→ y), dari pojok grid
  const ox = -sizeX / 2 - 0.5;
  const oz = sizeZ / 2 + 0.5;
  const origin = new THREE.Vector3(ox, 0.02, oz);
  const axLen = Math.min(2.4, Math.max(1.4, MAX_SIZE * 0.22));
  group.add(new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), origin, axLen, 0x111111, 0.35, 0.2));
  group.add(new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), origin, axLen, 0x111111, 0.35, 0.2));
  const li = makeLabel("i (x)", "#111111", 0.5);
  li.position.set(ox + axLen + 0.7, 0.2, oz);
  const lj = makeLabel("j (y)", "#111111", 0.5);
  lj.position.set(ox, 0.2, oz - axLen - 0.5);
  group.add(li, lj);

  return { nx, ny, sizeX, sizeZ, thick, topY, xs, zs };
}

/* ---------------------------------------------------------------- maskot */
const mat = (c: number) => new THREE.MeshLambertMaterial({ color: c });
const mix = (c: number, to: number, t: number) => new THREE.Color(c).lerp(new THREE.Color(to), t).getHex();

/** Helper kecil: tambah mesh ke grup dengan posisi dan skala. */
function part(
  g: THREE.Group, geo: THREE.BufferGeometry, m: THREE.Material,
  x: number, y: number, z: number, sx = 1, sy = 1, sz = 1,
): THREE.Mesh {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.scale.set(sx, sy, sz);
  g.add(o);
  return o;
}

/** Mata besar berkilau, pipi merah muda, dan senyum kecil; dipakai kucing. */
function addFace(
  g: THREE.Group, cx: number, cy: number, cz: number, spread: number, r: number,
  mouth: { y: number; z: number } = { y: cy - r * 1.6, z: cz + r * 0.2 },
) {
  const dark = mat(0x1b1f27);
  const white = mat(0xffffff);
  const pink = mat(0xf59ab0);
  for (const sx of [-1, 1]) {
    part(g, new THREE.SphereGeometry(r, 16, 12), dark, cx + sx * spread, cy, cz, 1, 1.3, 0.6); // mata
    part(g, new THREE.SphereGeometry(r * 0.38, 10, 8), white, cx + sx * spread - sx * r * 0.2, cy + r * 0.45, cz + r * 0.5); // kilau besar
    part(g, new THREE.SphereGeometry(r * 0.2, 8, 6), white, cx + sx * spread + sx * r * 0.3, cy - r * 0.35, cz + r * 0.5); // kilau kecil
    part(g, new THREE.SphereGeometry(r * 0.9, 12, 8), pink, cx + sx * (spread + r * 1.9), cy - r * 1.3, cz - r * 0.9, 1, 0.65, 0.4); // pipi
  }
  // senyum "w" dari dua busur kecil
  for (const sx of [-1, 1]) {
    const arc = part(g, new THREE.TorusGeometry(r * 0.55, r * 0.11, 6, 14, Math.PI), dark, cx + sx * r * 0.55, mouth.y, mouth.z);
    arc.rotation.z = Math.PI;
  }
}

/**
 * Kucing chibi (untuk sumur produksi): kepala besar bulat, telinga dengan bagian dalam merah muda, mata besar
 * berkilau, kumis, dan ekor yang berdiri tegak dengan ujung melengkung. Alas di y = 0, menghadap +z, tinggi sekitar 1,5.
 */
export function buildCat(color: number): THREE.Group {
  const g = new THREE.Group();
  const fur = mat(color);
  const belly = mat(mix(color, 0xffffff, 0.65));
  const stripe = mat(mix(color, 0x000000, 0.28));
  const pink = mat(0xf59ab0);

  part(g, new THREE.SphereGeometry(0.28, 24, 18), fur, 0, 0.28, -0.02, 1, 0.95, 0.92); // badan mungil
  part(g, new THREE.SphereGeometry(0.2, 18, 14), belly, 0, 0.26, 0.15, 0.9, 1, 0.55); // perut
  part(g, new THREE.SphereGeometry(0.36, 28, 20), fur, 0, 0.8, 0.04, 1.14, 0.96, 1); // kepala besar

  for (const sx of [-1, 1]) {
    const ear = part(g, new THREE.ConeGeometry(0.12, 0.24, 4), fur, sx * 0.22, 1.12, 0.0);
    ear.rotation.z = -sx * 0.3;
    ear.rotation.y = Math.PI / 4;
    const inner = part(g, new THREE.ConeGeometry(0.07, 0.16, 4), pink, sx * 0.215, 1.1, 0.045);
    inner.rotation.z = -sx * 0.3;
    inner.rotation.y = Math.PI / 4;
    part(g, new THREE.SphereGeometry(0.075, 14, 10), belly, sx * 0.13, 0.05, 0.2, 1, 0.65, 1.35); // kaki depan
    part(g, new THREE.SphereGeometry(0.085, 14, 10), fur, sx * 0.2, 0.08, -0.08, 1, 0.8, 1.2); // kaki belakang
    // kumis
    for (const dy of [-0.025, 0.025]) {
      const w = part(g, new THREE.CylinderGeometry(0.004, 0.004, 0.2, 4), mat(0x2a2f38), sx * 0.3, 0.73 + dy, 0.29);
      w.rotation.z = Math.PI / 2 + sx * dy * 2.4;
      w.rotation.y = -sx * 0.35;
    }
  }
  part(g, new THREE.SphereGeometry(0.03, 10, 8), pink, 0, 0.77, 0.395, 1.3, 0.9, 0.8); // hidung
  addFace(g, 0, 0.84, 0.375, 0.15, 0.058);
  // belang di dahi
  for (const x of [-0.07, 0, 0.07]) part(g, new THREE.BoxGeometry(0.025, 0.1, 0.01), stripe, x, 1.09, 0.28).rotation.x = -0.5;

  // ekor berdiri tegak, ujung melengkung manis
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.12, -0.24),
    new THREE.Vector3(0, 0.2, -0.45),
    new THREE.Vector3(0, 0.55, -0.52),
    new THREE.Vector3(0, 0.95, -0.48),
    new THREE.Vector3(0, 1.25, -0.44),
    new THREE.Vector3(0.1, 1.45, -0.4),
    new THREE.Vector3(0.2, 1.4, -0.38),
  ]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.062, 12, false), fur));
  part(g, new THREE.SphereGeometry(0.062, 12, 10), belly, 0.2, 1.4, -0.38); // ujung ekor terang
  return g;
}

/** Titik pada permukaan bola (pusat c, jari-jari r) di atas posisi (x, y); dipakai agar garis menempel di wajah. */
const onSphere = (c: THREE.Vector3, r: number, x: number, y: number, lift = 0.012): THREE.Vector3 => {
  const dx = x - c.x, dy = y - c.y;
  const z = Math.sqrt(Math.max(0.0001, r * r - dx * dx - dy * dy));
  return new THREE.Vector3(x, y, c.z + z + lift);
};

/** Garis tipis melengkung (tabung) melalui titik-titik; untuk mulut, kumis, dan lipatan. */
function lineTube(g: THREE.Group, pts: THREE.Vector3[], color: number, radius: number) {
  const curve = new THREE.CatmullRomCurve3(pts);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, radius, 6, false), mat(color)));
}

/**
 * Doraemon (untuk sumur injeksi air): kucing robot biru dengan wajah putih bulat, hidung merah, kumis, kerah merah
 * berlonceng kuning, perut putih berkantong, tangan dan kaki putih bulat, serta ekor merah. Dibangun dari primitif
 * three.js. Alas di y = 0, menghadap +z, tinggi sekitar 1,5.
 */
export function buildDoraemon(): THREE.Group {
  const g = new THREE.Group();
  const blue = new THREE.MeshLambertMaterial({ color: 0x0f9ae0, emissive: 0x03405e });
  const white = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x8a8f98 });
  const red = mat(0xe5252a);
  const yellow = mat(0xf9d71c);
  const black = mat(0x1b1f27);

  const h = new THREE.Group(); // seluruh kepala dikelompokkan agar bisa dinaikkan sedikit di atas kerah
  g.add(h);
  h.position.y = 0.13;
  // kepala biru besar + wajah putih lebar yang hampir menutupi seluruh bagian depan (menyisakan cincin biru)
  part(h, new THREE.SphereGeometry(0.52, 40, 28), blue, 0, 1.0, 0, 1.0, 0.95, 0.88);
  const fc = new THREE.Vector3(0, 0.99, 0.066);
  const fr = 0.484;
  part(h, new THREE.SphereGeometry(fr, 40, 28), white, fc.x, fc.y, fc.z, 1.0, 0.95, 1.0);
  const face = (x: number, y: number, lift = 0.0) => onSphere(new THREE.Vector3(fc.x, fc.y, fc.z), fr, x, fc.y + (y - fc.y) / 0.95, lift);

  // mata: dua oval putih besar bergaris hitam yang menempel di tengah atas wajah, pupil hitam di sisi dalam
  for (const sx of [-1, 1]) {
    const e = face(sx * 0.115, 1.25, -0.012);
    part(h, new THREE.SphereGeometry(0.125, 24, 18), black, e.x, e.y, e.z, 1.0, 1.2, 0.16);
    part(h, new THREE.SphereGeometry(0.113, 24, 18), white, e.x, e.y, e.z + 0.006, 1.0, 1.2, 0.18);
    const p = face(sx * 0.082, 1.235, -0.012);
    part(h, new THREE.SphereGeometry(0.036, 14, 10), black, p.x, p.y, p.z + 0.022, 0.9, 1.35, 0.35);
    part(h, new THREE.SphereGeometry(0.013, 8, 6), white, p.x - sx * 0.006, p.y + 0.022, p.z + 0.036);
  }
  // hidung merah mengkilap di bawah mata, garis tengah ke mulut, mulut besar tersenyum lebar
  const nz = face(0, 1.12, 0.03);
  part(h, new THREE.SphereGeometry(0.06, 20, 16), red, nz.x, nz.y, nz.z);
  part(h, new THREE.SphereGeometry(0.016, 8, 6), white, nz.x - 0.02, nz.y + 0.025, nz.z + 0.048);
  lineTube(h, [face(0, 1.07, 0.008), face(0, 0.97, 0.008), face(0, 0.87, 0.008)], 0x1b1f27, 0.008);
  const mouth: THREE.Vector3[] = [];
  for (let k = 0; k <= 16; k++) {
    const x = -0.38 + (k * 0.76) / 16;
    mouth.push(face(x, 0.74 + 0.2 * Math.pow(x / 0.38, 2), 0.008));
  }
  lineTube(h, mouth, 0x1b1f27, 0.011);
  // kumis: tiga garis di tiap pipi
  for (const sx of [-1, 1])
    for (const dy of [-0.065, 0, 0.065]) {
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 3; k++) pts.push(face(sx * (0.2 + k * 0.07), 1.0 + dy * (0.5 + k * 0.5), 0.008));
      lineTube(h, pts, 0x1b1f27, 0.006);
    }

  // badan biru, perut putih, dan kantong ajaib
  part(g, new THREE.SphereGeometry(0.34, 28, 20), blue, 0, 0.42, -0.02, 1.0, 1.05, 0.92);
  const bc = new THREE.Vector3(0, 0.4, 0.04);
  part(g, new THREE.SphereGeometry(0.28, 26, 18), white, bc.x, bc.y, bc.z + 0.07, 0.9, 0.92, 0.55);
  const pocket: THREE.Vector3[] = [];
  for (let k = 0; k <= 14; k++) {
    const a = Math.PI + (k * Math.PI) / 14;
    const x = Math.cos(a) * 0.15, y = 0.36 + Math.sin(a) * 0.15;
    const dx = x / (0.28 * 0.9), dy = (y - bc.y) / (0.28 * 0.92);
    const z = bc.z + 0.07 + 0.28 * 0.55 * Math.sqrt(Math.max(0.01, 1 - dx * dx - dy * dy)) + 0.008;
    pocket.push(new THREE.Vector3(x, y, z));
  }
  lineTube(g, pocket, 0x9aa3b2, 0.011);
  lineTube(g, [pocket[0], pocket[pocket.length - 1]], 0x9aa3b2, 0.011);

  // kerah merah dan lonceng kuning
  const collar = part(g, new THREE.TorusGeometry(0.27, 0.05, 10, 32), red, 0, 0.64, -0.01);
  collar.rotation.x = Math.PI / 2 - 0.12;
  part(g, new THREE.SphereGeometry(0.065, 16, 12), yellow, 0, 0.6, 0.27);
  part(g, new THREE.BoxGeometry(0.09, 0.012, 0.012), black, 0, 0.605, 0.33);
  part(g, new THREE.SphereGeometry(0.012, 8, 6), black, 0, 0.575, 0.33);

  // lengan biru pendek dengan tangan putih bulat, kaki biru dengan telapak putih lonjong
  for (const sx of [-1, 1]) {
    const arm = part(g, new THREE.CapsuleGeometry(0.075, 0.16, 6, 12), blue, sx * 0.34, 0.5, 0.1);
    arm.rotation.z = sx * 0.95;
    part(g, new THREE.SphereGeometry(0.105, 18, 14), white, sx * 0.47, 0.42, 0.15);
    part(g, new THREE.SphereGeometry(0.15, 18, 14), blue, sx * 0.17, 0.17, 0.02, 1, 0.85, 1);
    part(g, new THREE.SphereGeometry(0.14, 18, 14), white, sx * 0.17, 0.065, 0.12, 1.0, 0.5, 1.35);
  }

  // ekor: batang merah tipis yang keluar dari punggung bawah lalu naik, dengan bola merah kecil di ujungnya
  lineTube(
    g,
    [new THREE.Vector3(0, 0.27, -0.24), new THREE.Vector3(0, 0.28, -0.4), new THREE.Vector3(0, 0.34, -0.5), new THREE.Vector3(0, 0.44, -0.52)],
    0xe5252a,
    0.026,
  );
  part(g, new THREE.SphereGeometry(0.055, 14, 10), red, 0, 0.48, -0.52);
  return g;
}

function starShape(r: number, ri: number): THREE.Shape {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const ang = Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? r : ri;
    const x = Math.cos(ang) * rad, y = Math.sin(ang) * rad;
    if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
  }
  sh.closePath();
  return sh;
}

function shieldShape(w: number, h: number): THREE.Shape {
  const sh = new THREE.Shape();
  sh.moveTo(-w / 2, h / 2);
  sh.lineTo(w / 2, h / 2);
  sh.lineTo(w / 2, 0);
  sh.quadraticCurveTo(w / 2, -h / 2, 0, -h / 2);
  sh.quadraticCurveTo(-w / 2, -h / 2, -w / 2, 0);
  sh.closePath();
  return sh;
}

const extrude = (shape: THREE.Shape, depth: number) =>
  new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 });

/** Titik di permukaan elipsoid (pusat c, jari-jari rx, ry, rz) di atas posisi (x, y), digeser `lift` ke depan. */
const onEllipsoid = (c: THREE.Vector3, rx: number, ry: number, rz: number, x: number, y: number, lift = 0): THREE.Vector3 => {
  const dx = (x - c.x) / rx, dy = (y - c.y) / ry;
  return new THREE.Vector3(x, y, c.z + rz * Math.sqrt(Math.max(0.0004, 1 - dx * dx - dy * dy)) + lift);
};

/**
 * Anjing polisi (untuk sumur injeksi gas), terinspirasi karakter anjing gembala animasi: topi polisi biru berlencana,
 * telinga runcing cokelat berbagian dalam merah muda, topeng cokelat di dahi, moncong krem, mata cokelat besar,
 * senyum lebar, kerah hitam, rompi biru dengan ritsleting putih dan lencana bintang, ransel berlampu biru, ekor cokelat.
 * Dibangun dari primitif three.js (bukan dari gambar). Alas di y = 0, menghadap +z, tinggi sekitar 1,75.
 */
export function buildPoliceDog(): THREE.Group {
  const g = new THREE.Group();
  const tan = mat(0xe8ae52);
  const tanLight = mat(0xf3c978);
  const brown = mat(0x7b3b19);
  const navy = mat(0x22337a);
  const navyDark = mat(0x172457);
  const black = mat(0x1d1410);
  const white = mat(0xffffff);
  const pink = mat(0xe79a9a);
  const gold = mat(0xf0d23a);
  const silver = mat(0xc9ced8);

  // --- badan berompi biru
  const bc = new THREE.Vector3(0, 0.52, -0.05);
  const [brx, bry, brz] = [0.4, 0.37, 0.46];
  part(g, new THREE.SphereGeometry(1, 30, 22), navy, bc.x, bc.y, bc.z, brx, bry, brz);
  part(g, new THREE.SphereGeometry(1, 24, 16), navyDark, 0, 0.34, -0.03, 0.37, 0.22, 0.44); // perut rompi
  // ritsleting putih di tengah dada
  for (let k = 0; k < 8; k++) {
    const p = onEllipsoid(bc, brx, bry, brz, 0, 0.8 - k * 0.07, 0.004);
    const zip = part(g, new THREE.BoxGeometry(0.024, 0.06, 0.014), white, p.x, p.y, p.z);
    zip.rotation.x = -((p.y - bc.y) / bry) * 0.7;
  }
  // lencana bintang di dada
  const bp = onEllipsoid(bc, brx, bry, brz, 0.15, 0.66, 0.0);
  const tilt = -0.4;
  const shield = new THREE.Mesh(extrude(shieldShape(0.18, 0.21), 0.022), silver);
  shield.position.copy(bp); shield.rotation.set(tilt, 0.2, 0); g.add(shield);
  const inner = new THREE.Mesh(extrude(shieldShape(0.14, 0.17), 0.012), navy);
  inner.position.copy(bp).add(new THREE.Vector3(0.005, -0.004, 0.018)); inner.rotation.copy(shield.rotation); g.add(inner);
  const star = new THREE.Mesh(extrude(starShape(0.055, 0.023), 0.012), gold);
  star.position.copy(bp).add(new THREE.Vector3(0.005, -0.002, 0.03)); star.rotation.copy(shield.rotation); g.add(star);

  // --- kerah hitam
  const collar = part(g, new THREE.TorusGeometry(0.3, 0.04, 10, 30), black, 0, 0.78, -0.02);
  collar.rotation.x = Math.PI / 2 - 0.3;

  // --- ransel biru dengan lampu
  part(g, new THREE.BoxGeometry(0.34, 0.3, 0.2), navy, 0, 0.72, -0.45);
  part(g, new THREE.SphereGeometry(0.065, 14, 10), new THREE.MeshBasicMaterial({ color: 0x7fd0ff }), 0.17, 0.78, -0.45, 0.6, 1, 1);

  // --- kepala besar
  const hc = new THREE.Vector3(0, 1.12, 0.08);
  const [hrx, hry, hrz] = [0.44, 0.38, 0.4];
  part(g, new THREE.SphereGeometry(1, 36, 26), tan, hc.x, hc.y, hc.z, hrx, hry, hrz);
  part(g, new THREE.SphereGeometry(0.25, 20, 14), brown, 0, 1.34, 0.18, 1.35, 0.5, 0.95); // topeng dahi
  for (const sx of [-1, 1]) {
    part(g, new THREE.SphereGeometry(0.18, 18, 12), tan, sx * 0.22, 0.9, 0.28); // pipi
    // alis cokelat di atas mata
    const ab = onEllipsoid(hc, hrx, hry, hrz, sx * 0.17, 1.3, 0.0);
    part(g, new THREE.SphereGeometry(0.075, 12, 10), brown, ab.x, ab.y, ab.z, 1.5, 0.6, 0.5);
  }
  part(g, new THREE.SphereGeometry(0.24, 22, 16), tanLight, 0, 1.0, 0.4, 1.1, 0.8, 1.15); // moncong
  part(g, new THREE.SphereGeometry(0.085, 16, 12), black, 0, 1.06, 0.66, 1.3, 0.9, 1); // hidung
  part(g, new THREE.SphereGeometry(0.022, 8, 6), white, -0.025, 1.09, 0.73, 1, 0.6, 0.6); // kilau hidung

  // --- mata cokelat besar
  for (const sx of [-1, 1]) {
    const e = onEllipsoid(hc, hrx, hry, hrz, sx * 0.17, 1.2, 0.004);
    part(g, new THREE.SphereGeometry(0.095, 18, 14), white, e.x, e.y, e.z, 1, 1.15, 0.5);
    part(g, new THREE.SphereGeometry(0.07, 16, 12), mat(0x7a3418), e.x - sx * 0.005, e.y - 0.005, e.z + 0.03, 1, 1.1, 0.5);
    part(g, new THREE.SphereGeometry(0.036, 12, 10), black, e.x - sx * 0.005, e.y - 0.005, e.z + 0.052, 1, 1.1, 0.5);
    part(g, new THREE.SphereGeometry(0.015, 8, 6), white, e.x - sx * 0.025, e.y + 0.025, e.z + 0.07);
  }
  for (const dx of [-0.05, 0, 0.05]) { // bintik di moncong
    part(g, new THREE.SphereGeometry(0.008, 6, 5), brown, -0.14 + dx, 0.96 - Math.abs(dx), 0.6);
    part(g, new THREE.SphereGeometry(0.008, 6, 5), brown, 0.14 + dx, 0.96 - Math.abs(dx), 0.6);
  }

  // --- senyum lebar dengan gigi dan lidah
  const smile = part(g, new THREE.TorusGeometry(0.135, 0.014, 6, 22, Math.PI), black, 0, 0.9, 0.61);
  smile.rotation.z = Math.PI;
  smile.rotation.x = -0.15;
  part(g, new THREE.BoxGeometry(0.18, 0.03, 0.012), white, 0, 0.845, 0.615).rotation.x = -0.15;
  part(g, new THREE.SphereGeometry(0.1, 14, 10), pink, 0, 0.8, 0.595, 1.1, 0.45, 0.7);

  // --- telinga runcing tegak berpangkal lebar, bagian dalam merah muda
  for (const sx of [-1, 1]) {
    const ear = part(g, new THREE.ConeGeometry(0.2, 0.5, 4), brown, sx * 0.31, 1.5, -0.03, 1, 1, 0.42);
    ear.rotation.z = -sx * 0.2;
    const earIn = part(g, new THREE.ConeGeometry(0.135, 0.38, 4), pink, sx * 0.305, 1.47, 0.01, 1, 1, 0.4);
    earIn.rotation.z = -sx * 0.2;
  }

  // --- topi polisi biru dengan pita kuning, visor, dan lencana perak berkaki anjing
  const dome = part(g, new THREE.SphereGeometry(0.3, 26, 16, 0, Math.PI * 2, 0, Math.PI / 2), navy, 0, 1.36, 0.06, 1.12, 0.85, 1.1);
  dome.rotation.x = -0.08;
  const band = part(g, new THREE.TorusGeometry(0.31, 0.017, 8, 32), gold, 0, 1.385, 0.065, 1.11, 1.1, 1);
  band.rotation.x = Math.PI / 2 - 0.08;
  const brim = part(g, new THREE.CylinderGeometry(0.34, 0.34, 0.03, 28, 1, false, -Math.PI / 2, Math.PI), navyDark, 0, 1.36, 0.12, 1.0, 1, 1.05);
  brim.rotation.x = 0.14;
  const capShield = new THREE.Mesh(extrude(shieldShape(0.15, 0.18), 0.02), silver);
  capShield.position.set(0, 1.52, 0.37);
  capShield.rotation.x = -0.35;
  g.add(capShield);
  const paw = new THREE.Group();
  part(paw, new THREE.SphereGeometry(0.03, 10, 8), white, 0, -0.012, 0, 1.2, 1, 0.5);
  for (const [dx, dy] of [[-0.036, 0.022], [-0.013, 0.04], [0.013, 0.04], [0.036, 0.022]] as const)
    part(paw, new THREE.SphereGeometry(0.0115, 8, 6), white, dx, dy, 0, 1, 1, 0.5);
  paw.position.set(0, 1.52, 0.395);
  paw.rotation.x = -0.35;
  g.add(paw);

  // --- kaki depan: tungkai cokelat tebal, kaus kaki krem, telapak krem berjari
  for (const sx of [-1, 1]) {
    part(g, new THREE.CapsuleGeometry(0.09, 0.2, 6, 12), brown, sx * 0.2, 0.3, 0.3);
    part(g, new THREE.CapsuleGeometry(0.1, 0.06, 6, 12), tan, sx * 0.2, 0.12, 0.31);
    part(g, new THREE.SphereGeometry(0.12, 16, 12), tan, sx * 0.2, 0.06, 0.37, 1.05, 0.55, 1.45);
    for (const dx of [-0.05, 0, 0.05]) part(g, new THREE.SphereGeometry(0.032, 8, 6), tanLight, sx * 0.2 + dx, 0.04, 0.52, 1, 0.8, 1.2);
    // kaki belakang: paha cokelat besar, telapak krem
    part(g, new THREE.SphereGeometry(0.19, 18, 14), brown, sx * 0.28, 0.33, -0.3, 0.85, 1.05, 1.1);
    part(g, new THREE.SphereGeometry(0.11, 14, 10), tan, sx * 0.27, 0.055, -0.16, 1.05, 0.55, 1.5);
  }

  // --- ekor cokelat melengkung ke atas
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.4, -0.5),
    new THREE.Vector3(0, 0.5, -0.7),
    new THREE.Vector3(0, 0.76, -0.82),
    new THREE.Vector3(0, 1.02, -0.76),
    new THREE.Vector3(0, 1.14, -0.66),
  ]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 24, 0.07, 10, false), brown));
  part(g, new THREE.SphereGeometry(0.07, 12, 10), tan, 0, 1.14, -0.66);
  return g;
}

/** Maskot sumur: kucing untuk produksi, Doraemon untuk injeksi air, anjing polisi untuk injeksi gas. */
export function buildMascot(type: string): THREE.Group {
  const m = type === "oil_producer" ? buildCat(wellHex(type)) : type === "gas_injector" ? buildPoliceDog() : buildDoraemon();
  m.userData.kind = type === "oil_producer" ? "cat" : type === "gas_injector" ? "dog" : "doraemon";
  return m;
}

/** Skala maskot agar muat di dalam satu sel (dan tetap terlihat pada grid rapat). */
export function catScale(geo: BlockGeo, type = "oil_producer", minScale = 0.12): number {
  const cell = Math.min(geo.sizeX / geo.nx, geo.sizeZ / geo.ny);
  const k = type === "oil_producer" ? 0.85 : type === "gas_injector" ? 0.6 : 0.58; // maskot injeksi lebih lebar, diperkecil agar muat di sel
  return Math.min(1.4, Math.max(minScale, cell * k));
}

export function cellCenter(geo: BlockGeo, i1: number, j1: number): THREE.Vector3 {
  const i = Math.min(Math.max(1, i1), geo.nx) - 1;
  const j = Math.min(Math.max(1, j1), geo.ny) - 1;
  return new THREE.Vector3((geo.xs[i] + geo.xs[i + 1]) / 2, geo.topY, (geo.zs[j] + geo.zs[j + 1]) / 2);
}

/** Sorotan sel (isi transparan + garis tepi) pada permukaan atas. */
export function cellMarker(geo: BlockGeo, i1: number, j1: number, color: number, opacity = 0.4): THREE.Group {
  const i = Math.min(Math.max(1, i1), geo.nx) - 1;
  const j = Math.min(Math.max(1, j1), geo.ny) - 1;
  const x0 = geo.xs[i], x1 = geo.xs[i + 1], z0 = geo.zs[j], z1 = geo.zs[j + 1];
  const y = geo.topY;
  const out = new THREE.Group();
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(x1 - x0, z1 - z0),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
  );
  fill.rotation.x = -Math.PI / 2;
  fill.position.set((x0 + x1) / 2, y + 0.008, (z0 + z1) / 2);
  out.add(fill);
  out.add(
    new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x0, y + 0.012, z0),
        new THREE.Vector3(x1, y + 0.012, z0),
        new THREE.Vector3(x1, y + 0.012, z1),
        new THREE.Vector3(x0, y + 0.012, z1),
      ]),
      new THREE.LineBasicMaterial({ color }),
    ),
  );
  return out;
}

/** Penanda sumur lengkap: sel berwarna, maskot (kucing / Doraemon / anjing polisi), dan (opsional) nama. */
export function buildWellMarker(
  geo: BlockGeo,
  w: { i: number; j: number; type: string; name: string },
  opts: { label?: boolean; labelScale?: number; minScale?: number } = {},
): THREE.Group {
  const col = wellHex(w.type);
  const out = new THREE.Group();
  out.add(cellMarker(geo, w.i, w.j, col));
  const cat = buildMascot(w.type);
  const sc = catScale(geo, w.type, opts.minScale);
  cat.scale.setScalar(sc);
  const c = cellCenter(geo, w.i, w.j);
  cat.position.copy(c);
  cat.position.y += 0.01;
  cat.userData.isCat = true; // penanda maskot untuk raycast; nama lama dipertahankan
  out.add(cat);
  if (opts.label) {
    const lb = makeLabel(w.name, "#111111", opts.labelScale ?? 0.55);
    lb.position.set(c.x, c.y + (w.type === "gas_injector" ? 1.75 : 1.5) * sc + 0.35, c.z);
    out.add(lb);
  }
  return out;
}
