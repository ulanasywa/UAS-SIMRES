import type { JacobianOut } from "./types";

/** Jacobian padat dari bentuk COO (n ≤ 300, jadi paling banyak 90 ribu elemen). */
export function denseJacobian(j: JacobianOut): Float64Array {
  const d = new Float64Array(j.n * j.n);
  for (let k = 0; k < j.rows.length; k++) d[j.rows[k] * j.n + j.cols[k]] = j.vals[k];
  return d;
}

type M3 = number[][];
const ZERO: M3 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
const fro2 = (m: M3) => m.flat().reduce((s, v) => s + v * v, 0);

/** Blok 3×3 J[sel a, sel b]: baris = persamaan [Ro, Rw, Rg] sel a, kolom = variabel [p, Sw, Sg] sel b. */
export function block3(d: Float64Array, n: number, a: number, b: number): M3 {
  return [0, 1, 2].map((r) => [0, 1, 2].map((c) => d[(3 * a + r) * n + 3 * b + c]));
}

/** Transformasi simetri terhadap sumur: (di, dj) = selisih sel dari sumur, hasilnya selisih sel pasangannya. */
interface Xform {
  key: string;
  label: string;
  square: boolean; // butuh grid persegi dengan sel persegi (dx = dy): menukar sumbu x dan y
  f: (a: number, b: number) => [number, number];
}
const XFORMS: Xform[] = [
  { key: "mx", label: "Cermin kiri–kanan", square: false, f: (a, b) => [-a, b] },
  { key: "my", label: "Cermin atas–bawah", square: false, f: (a, b) => [a, -b] },
  { key: "r180", label: "Putar 180°", square: false, f: (a, b) => [-a, -b] },
  { key: "d1", label: "Cermin diagonal ↘", square: true, f: (a, b) => [b, a] },
  { key: "d2", label: "Cermin diagonal ↗", square: true, f: (a, b) => [-b, -a] },
  { key: "r90", label: "Putar 90°", square: true, f: (a, b) => [-b, a] },
  { key: "r270", label: "Putar 270°", square: true, f: (a, b) => [b, -a] },
];

/** Arah tetangga yang dibandingkan: sel itu sendiri, lalu kiri, kanan, atas, bawah. */
export const DIRS: { key: string; label: string; e: [number, number] }[] = [
  { key: "self", label: "Diagonal (sel itu sendiri)", e: [0, 0] },
  { key: "W", label: "Ke kiri", e: [-1, 0] },
  { key: "E", label: "Ke kanan", e: [1, 0] },
  { key: "S", label: "Ke atas", e: [0, -1] },
  { key: "N", label: "Ke bawah", e: [0, 1] },
];

export interface DirCompare {
  key: string;
  label: string;
  /** Blok J[sel terpilih, tetangganya] */
  a: M3;
  /** Blok padanan pada sel pasangan, J[pasangan, tetangga hasil transformasi]; nol bila tetangganya di luar grid */
  b: M3;
  rel: number;
  /** Arah tetangga pada sel pasangan (setelah transformasi) */
  mapped: string;
}

export interface Partner {
  xform: string;
  label: string;
  cell: number;
  /** Selisih relatif seluruh baris-blok (diagonal + 4 tetangga) */
  rel: number;
  dirs: DirCompare[];
}

const dirKey = (e: [number, number]) => DIRS.find((d) => d.e[0] === e[0] && d.e[1] === e[1])?.key ?? "?";

/**
 * Pasangan simetri sebuah sel menurut bentuk grid: pusat simetri = pusat grid, jadi pojok dipasangkan dengan pojok lain.
 * Tiap transformasi (cermin atau putaran) memetakan sel ke sel lain; bila reservoir homogen dan keadaan seragam, blok Jacobian
 * keduanya identik, juga blok ke tetangganya yang ikut dipetakan. Sumur (atau keadaan yang tidak seragam) memunculkan selisih.
 * Koordinat dipakai dalam bentuk ganda (2i − (nx−1)) supaya pusat grid genap tetap bilangan bulat.
 */
export function symmetryPartners(
  d: Float64Array, n: number, nx: number, ny: number, cell: number, squareCells: boolean,
): Partner[] {
  const ci = cell % nx;
  const cj = Math.floor(cell / nx);
  const inGrid = (i: number, j: number) => i >= 0 && i < nx && j >= 0 && j < ny;
  const dbl = (i: number, j: number): [number, number] => [2 * i - (nx - 1), 2 * j - (ny - 1)];
  const undbl = (a: number, b: number): [number, number] => [(a + nx - 1) / 2, (b + ny - 1) / 2];
  const map = (xf: Xform, i: number, j: number): [number, number] => {
    const [a, b] = dbl(i, j);
    const [pa, pb] = xf.f(a, b);
    return undbl(pa, pb);
  };
  const out: Partner[] = [];
  const seen = new Set<string>();
  for (const xf of XFORMS) {
    if (xf.square && (!squareCells || nx !== ny)) continue;
    const [si, sj] = map(xf, ci, cj);
    if (!inGrid(si, sj) || (si === ci && sj === cj)) continue;
    const s = si + nx * sj;
    const dirs: DirCompare[] = [];
    let num = 0;
    let na = 0;
    let nb = 0;
    for (const dir of DIRS) {
      const ni = ci + dir.e[0];
      const nj = cj + dir.e[1];
      const a = inGrid(ni, nj) ? block3(d, n, cell, ni + nx * nj) : ZERO;
      // tetangga ikut ditransformasikan, juga bila ada di luar grid
      const [ti, tj] = map(xf, ni, nj);
      const b = inGrid(ti, tj) ? block3(d, n, s, ti + nx * tj) : ZERO;
      const diff2 = fro2(a.map((row, r) => row.map((v, c) => v - b[r][c])));
      num += diff2;
      na += fro2(a);
      nb += fro2(b);
      const loc = Math.sqrt(diff2) / Math.max(Math.sqrt(fro2(a)), Math.sqrt(fro2(b)), 1e-300);
      // arah tetangga pasangan = selisih tetangga hasil transformasi terhadap sel pasangan
      const mapped = dirKey([ti - si, tj - sj] as [number, number]);
      dirs.push({ key: dir.key, label: dir.label, a, b, rel: loc, mapped });
    }
    // dua transformasi yang memetakan ke sel yang sama dengan perbandingan sama cukup ditampilkan sekali
    const sig = `${s}:${dirs.map((x) => x.mapped).join("")}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push({ xform: xf.key, label: xf.label, cell: s, rel: Math.sqrt(num) / Math.max(Math.sqrt(na), Math.sqrt(nb), 1e-300), dirs });
  }
  return out;
}

/** Skala warna 3D: log10 norma blok diagonal J[sel, sel]; sel yang simetris terhadap sumur berwarna sama. */
export function diagonalNorms(d: Float64Array, n: number): number[] {
  const cells = n / 3;
  return Array.from({ length: cells }, (_, k) => Math.log10(Math.max(Math.sqrt(fro2(block3(d, n, k, k))), 1e-30)));
}
