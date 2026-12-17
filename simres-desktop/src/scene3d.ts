import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildInjectionTree, buildPumpjack } from "./wellModels";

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

/** Peta lingkungan studio: logam dan cat model sumur memantulkan cahaya (material Basic pada blok tidak terpengaruh). */
export function addEnvironment(scene: THREE.Scene, renderer: THREE.WebGLRenderer, intensity = 0.85): () => void {
  const pm = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const rt = pm.fromScene(room, 0.04);
  scene.environment = rt.texture;
  scene.environmentIntensity = intensity;
  room.dispose();
  pm.dispose();
  return () => {
    rt.dispose();
    scene.environment = null;
  };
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
let shTex: THREE.CanvasTexture | null = null;
/** Tekstur bayangan lunak (gradasi radial) untuk alas model sumur. */
function shadowTex(): THREE.CanvasTexture | undefined {
  if (shTex) return shTex;
  if (typeof document === "undefined") return undefined;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d");
  if (!x) return undefined;
  const g = x.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, "rgba(0,0,0,.85)");
  g.addColorStop(0.55, "rgba(0,0,0,.35)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return (shTex = new THREE.CanvasTexture(c));
}

/** Model sumur 3D: pumpjack untuk produksi, wellhead Christmas tree untuk injeksi air dan gas. */
export function buildMascot(type: string): THREE.Group {
  const m = type === "oil_producer" ? buildPumpjack(wellHex(type)) : buildInjectionTree(type === "gas_injector" ? "gas" : "water");
  const prod = type === "oil_producer";
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(prod ? 3.4 : 2.6, prod ? 3.0 : 2.4), new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false, opacity: 0.55 }));
  sh.rotation.x = -Math.PI / 2;
  sh.position.set(prod ? 0 : 0.1, 0.004, prod ? -0.1 : 0);
  m.add(sh);
  m.userData.kind = type === "oil_producer" ? "pumpjack" : type === "gas_injector" ? "gas-tree" : "water-tree";
  return m;
}

/** Skala maskot agar muat di dalam satu sel (dan tetap terlihat pada grid rapat). */
export function catScale(geo: BlockGeo, type = "oil_producer", minScale = 0.12): number {
  const cell = Math.min(geo.sizeX / geo.nx, geo.sizeZ / geo.ny);
  const k = type === "oil_producer" ? 0.5 : 0.62; // pumpjack panjang ±1,9 satuan, tree ±1,35: muat di dalam satu sel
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

/** Penanda sumur lengkap: sel berwarna, model sumur 3D (pumpjack / Christmas tree), dan (opsional) nama. */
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
  cat.userData.isCat = true; // penanda model sumur untuk raycast; nama lama dipertahankan
  out.add(cat);
  if (opts.label) {
    const lb = makeLabel(w.name, "#111111", opts.labelScale ?? 0.55);
    lb.position.set(c.x, c.y + 1.45 * sc + 0.35, c.z);
    out.add(lb);
  }
  return out;
}
