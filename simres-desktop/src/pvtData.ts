/**
 * Data PVT dan batuan, disalin persis dari ressim_NewClass.xlsm
 * (sheet PVT, ROCK, REF). Sama dengan konstanta di src-tauri/src/sim.rs.
 */

export const ALPHA_C = 5.614583; // ft3/rb, konversi Bg dari rcf/scf ke rb/scf

/** Sheet PVT: Pb pada sel B1. */
export const PB_SHEET_PVT = 2800;

/** Sheet REF. */
export const REF = {
  ZREF: 3000,
  PREF: 4790,
  DENOIL: 46.244,
  DENWAT: 63.238,
  DENGAS: 0.0647,
  CROCK: 3e-6,
  PB: 4014.5,
  COREF: 1.47e-5,
  CWREF: 3e-6,
  CGREF: 3e-4,
};

export interface PvtRow {
  p: number;
  bo: number;
  muo: number;
  rso: number;
  bgRcf: number; // rcf/scf, sesuai xlsm
  mug: number;
  bw: number;
  muw: number;
  rsw: number;
}

/** Fluid properties saturated: sheet PVT baris 3 sampai 12. */
export const PVT_SAT: PvtRow[] = [
  { p: 14.7, bo: 1.062, muo: 1.04, rso: 1, bgRcf: 0.9358295, mug: 0.008, bw: 1.04473539, muw: 0.31, rsw: 0 },
  { p: 264.7, bo: 1.15, muo: 0.975, rso: 90.5, bgRcf: 0.0679021, mug: 0.0096, bw: 1.043962905, muw: 0.31, rsw: 0 },
  { p: 514.7, bo: 1.207, muo: 0.91, rso: 180, bgRcf: 0.0352285, mug: 0.0112, bw: 1.04319042, muw: 0.31, rsw: 0 },
  { p: 1014.7, bo: 1.295, muo: 0.83, rso: 371, bgRcf: 0.0179511, mug: 0.014, bw: 1.04164545, muw: 0.31, rsw: 0 },
  { p: 2014.7, bo: 1.435, muo: 0.695, rso: 636, bgRcf: 0.0090626, mug: 0.0189, bw: 1.03855551, muw: 0.31, rsw: 0 },
  { p: 2514.7, bo: 1.5, muo: 0.641, rso: 775, bgRcf: 0.0072658, mug: 0.0208, bw: 1.03701054, muw: 0.31, rsw: 0 },
  { p: 3014.7, bo: 1.565, muo: 0.594, rso: 930, bgRcf: 0.0060642, mug: 0.0228, bw: 1.03546557, muw: 0.31, rsw: 0 },
  { p: 4014.7, bo: 1.695, muo: 0.51, rso: 1270, bgRcf: 0.00455376, mug: 0.0268, bw: 1.03237563, muw: 0.31, rsw: 0 },
  { p: 5014.7, bo: 1.827, muo: 0.449, rso: 1600, bgRcf: 0.003644, mug: 0.0329, bw: 1.02928569, muw: 0.31, rsw: 0 },
  { p: 9014.7, bo: 2.353, muo: 0.203, rso: 2984, bgRcf: 0.00216739, mug: 0.047, bw: 1.01692593, muw: 0.31, rsw: 0 },
];

function interp(rows: PvtRow[], p: number, key: "bo" | "rso" | "bw" | "muo"): number {
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i];
    const b = rows[i + 1];
    if (p >= a.p && p <= b.p) {
      const f = b.p === a.p ? 0 : (p - a.p) / (b.p - a.p);
      return a[key] + (b[key] - a[key]) * f;
    }
  }
  return rows[rows.length - 1][key];
}

export interface UnderRow {
  p: number;
  bo: number;
  muo: number;
  rso: number;
  bw: number;
  muw: number;
}

/**
 * Fluid properties undersaturated (p >= Pb). TIDAK ada di xlsm; mesin (simres_py/model.py, Model.fluid)
 * menghitungnya dengan rumus yang sama dari nilai jenuh di Pb (interpolasi linear tabel PVT)
 * dan kompresibilitas sheet REF:
 *   Bo(p) = Bo(Pb) exp[-c_o (p - Pb)],  Bw(p) = Bw(Pb) exp[-c_w (p - Pb)],  Rso = Rso(Pb),  mu_o = mu_o(Pb).
 */
export function underRows(rows: PvtRow[] = PVT_SAT, pb: number = REF.PB, co: number = REF.COREF, cw: number = REF.CWREF): UnderRow[] {
  if (rows.length < 2) return [];
  const bob = interp(rows, pb, "bo");
  const rsb = interp(rows, pb, "rso");
  const bwb = interp(rows, pb, "bw");
  const muob = interp(rows, pb, "muo");
  const muw = rows[rows.length - 1].muw;
  const ps = [pb, ...[5014.7, 6014.7, 7014.7, 8014.7, 9014.7].filter((p) => p > pb)];
  return ps.map((p) => ({
    p,
    bo: bob * Math.exp(-co * (p - pb)),
    muo: muob,
    rso: rsb,
    bw: bwb * Math.exp(-cw * (p - pb)),
    muw,
  }));
}

export interface SwofRow {
  sw: number;
  krow: number;
  krw: number;
  pcow: number;
}

export interface SgofRow {
  sg: number;
  krog: number;
  krg: number;
  pcog: number;
}

/** Sheet ROCK, bagian OIL-WATER. */
export const SWOF: SwofRow[] = [
  { sw: 0, krow: 1, krw: 0, pcow: 0 },
  { sw: 0.9999, krow: 1, krw: 0, pcow: 0 },
  { sw: 1, krow: 0, krw: 1, pcow: 0 },
];

/** Sheet ROCK, bagian GAS-OIL (judul sheet tertulis GAS-WATER). */
export const SGOF: SgofRow[] = [
  { sg: 0, krog: 1, krg: 0, pcog: 0 },
  { sg: 0.001, krog: 1, krg: 0, pcog: 0 },
  { sg: 0.02, krog: 0.997, krg: 0, pcog: 0 },
  { sg: 0.05, krog: 0.98, krg: 0.005, pcog: 0 },
  { sg: 0.12, krog: 0.7, krg: 0.025, pcog: 0 },
  { sg: 0.2, krog: 0.35, krg: 0.075, pcog: 0 },
  { sg: 0.25, krog: 0.2, krg: 0.125, pcog: 0 },
  { sg: 0.3, krog: 0.09, krg: 0.19, pcog: 0 },
  { sg: 0.4, krog: 0.021, krg: 0.41, pcog: 0 },
  { sg: 0.45, krog: 0.01, krg: 0.6, pcog: 0 },
  { sg: 0.5, krog: 0.001, krg: 0.72, pcog: 0 },
  { sg: 0.6, krog: 0.0001, krg: 0.87, pcog: 0 },
  { sg: 0.7, krog: 0, krg: 0.94, pcog: 0 },
  { sg: 0.85, krog: 0, krg: 0.98, pcog: 0 },
  { sg: 1, krog: 0, krg: 1, pcog: 0 },
];

/** Format angka gaya Indonesia (koma desimal), tanpa pembulatan berlebih. */
export function fmtNum(v: number, sig = 7): string {
  if (!Number.isFinite(v)) return "-";
  if (v === 0) return "0";
  const abs = Math.abs(v);
  if (abs < 1e-4 || abs >= 1e7) return v.toExponential(3).replace(".", ",");
  return String(Number(v.toPrecision(sig))).replace(".", ",");
}

/* ---------------------------------------------------------------- validasi */
const finite = (v: number) => Number.isFinite(v);

function axisIssues(name: string, xs: number[]): string[] {
  const out: string[] = [];
  if (xs.length < 2) out.push(`Tabel ${name} butuh minimal 2 baris.`);
  if (xs.some((v) => !finite(v))) out.push(`Tabel ${name} berisi sel yang bukan angka.`);
  else if (xs.some((v, i) => i > 0 && v <= xs[i - 1])) {
    out.push(`Kolom pertama tabel ${name} harus naik tegas (tanpa duplikat atau urutan terbalik).`);
  }
  return out;
}

/** Aturan yang sama dengan validasi di mesin (sim.rs), supaya masalah terlihat sebelum Run. */
export function pvtIssues(rows: PvtRow[]): string[] {
  const out = axisIssues("PVT", rows.map((r) => r.p));
  if (rows.some((r) => r.p <= 0)) out.push("Tekanan pada tabel PVT harus positif.");
  const pos: [string, (r: PvtRow) => number][] = [
    ["Bo", (r) => r.bo], ["μo", (r) => r.muo], ["Bg", (r) => r.bgRcf],
    ["μg", (r) => r.mug], ["Bw", (r) => r.bw], ["μw", (r) => r.muw],
  ];
  for (const [n, f] of pos) {
    if (rows.some((r) => !finite(f(r)) || f(r) <= 0)) out.push(`${n} harus positif.`);
  }
  if (rows.some((r) => !finite(r.rso) || r.rso < 0)) out.push("Rso tidak boleh negatif.");
  else if (rows.some((r, i) => i > 0 && r.rso <= rows[i - 1].rso)) {
    out.push("Rso harus naik tegas terhadap tekanan (dipakai mesin untuk fasa undersaturated).");
  }
  return out;
}

export function swofIssues(rows: SwofRow[]): string[] {
  const out = axisIssues("oil-water", rows.map((r) => r.sw));
  if (rows.some((r) => !finite(r.krow) || r.krow < 0 || r.krow > 1 || !finite(r.krw) || r.krw < 0 || r.krw > 1)) {
    out.push("Krow dan Krw harus di antara 0 dan 1.");
  }
  return out;
}

export function sgofIssues(rows: SgofRow[]): string[] {
  const out = axisIssues("gas-oil", rows.map((r) => r.sg));
  if (rows.some((r) => !finite(r.krog) || r.krog < 0 || r.krog > 1 || !finite(r.krg) || r.krg < 0 || r.krg > 1)) {
    out.push("Krog dan Krg harus di antara 0 dan 1.");
  }
  return out;
}

/** Salinan dalam tabel bawaan, agar state tidak memutasi konstanta. */
export const clonePvt = (): PvtRow[] => PVT_SAT.map((r) => ({ ...r }));
export const cloneSwof = (): SwofRow[] => SWOF.map((r) => ({ ...r }));
export const cloneSgof = (): SgofRow[] => SGOF.map((r) => ({ ...r }));

/**
 * Sisipkan baris di antara dua baris terakhir (rata-rata tiap kolom), sehingga
 * kolom pertama tetap naik tegas dan tabel tetap valid.
 */
export function insertMid<T extends object>(rows: T[]): T[] {
  const n = rows.length;
  if (n < 2) return rows.length ? [...rows, { ...rows[0] }] : rows;
  const a = rows[n - 2] as Record<string, number>;
  const b = rows[n - 1] as Record<string, number>;
  const mid: Record<string, number> = {};
  for (const k of Object.keys(a)) mid[k] = (a[k] + b[k]) / 2;
  return [...rows.slice(0, n - 1), mid as unknown as T, rows[n - 1]];
}

export const sameRows = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
