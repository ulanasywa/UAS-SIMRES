/**
 * Validasi mesin simulator terhadap solusi analitik Theis (transien) dan Thiem (steady state).
 * Yang dibandingkan hanya tekanan: blok sumur dan rata-rata semua blok. Kriteria diterima: galat < 0,1 %.
 *
 * Kasus uji satu fasa (oil undersaturated, air immobile) pada grid tertutup (no-flow).
 * Batas no-flow dibuat persis dengan superposisi sumur bayangan (pencerminan di keempat sisi),
 * jadi solusi analitiknya berlaku di seluruh waktu, bukan hanya selama periode infinite-acting.
 */
import { REF, type PvtRow, type SwofRow } from "./pvtData";
import { defaultParams, type SimParams, type SimResult } from "./types";

export type ValKind = "theis" | "thiem";

/** Batas galat relatif (persen) terhadap tekanan absolut (psia). */
export const TOL_PCT = 0.1;
/** Theis: pengecekan mulai t ≥ 1 hari; sebelum itu grid kasar belum dapat menyelesaikan gradien di sekitar sumur. */
export const THEIS_T_MIN_DAY = 1;

const BETA_C = 0.001127; // rb.cP / (hari.psi.mD.ft), sama dengan mesin
const EULER = 0.5772156649015329;

/* ------------------------------------------------------------------ kasus uji */
/** Isian kasus uji yang bisa diubah di halaman validasi. Grid persegi panjang, sumur di blok mana pun. */
export interface CaseCfg {
  nx: number;
  ny: number;
  /** Δx = Δy (ft) */
  dx: number;
  h: number;
  k: number;
  phi: number;
  /** laju produser (STB/hari) */
  q: number;
  wi: number;
  wj: number;
  tEnd: number;
  /** Thiem saja: blok sumber tekanan tetap dan BHP-nya (psia) */
  w2i: number;
  w2j: number;
  bhp: number;
}

export const MAX_CELLS = 625;

export function defaultCfg(kind: ValKind): CaseCfg {
  const base = { nx: 21, ny: 21, dx: 200, h: 50, k: 100, phi: 0.2, w2i: 16, w2j: 11, bhp: 3100 };
  return kind === "theis"
    ? { ...base, q: 500, wi: 11, wj: 11, tEnd: 60 }
    : { ...base, q: 300, wi: 6, wj: 11, tEnd: 1500 };
}

/** Parameter simulator untuk kasus uji: satu fasa (oil undersaturated di atas Pb, air immobile), tanpa free gas. */
export function buildCase(kind: ValKind, c: CaseCfg): SimParams {
  const p: SimParams = {
    ...defaultParams,
    nx: c.nx, ny: c.ny, dxFt: c.dx, dyFt: c.dx, hFt: c.h,
    phiRef: c.phi, pRefPsia: 3000, p0Psia: 3000, kMd: c.k,
    pb: 2000, sw0: 0.25, sg0: 0,
    wellI: c.wi, wellJ: c.wj, wellName: "Produser", wellType: "oil_producer", wellControl: "rate", wellRate: c.q,
    wellRwFt: 0.25, wellSkin: 0,
    well2Enabled: false, extraWells: [], relpermMode: "base",
    dtInitDay: 0.01, dtMaxDay: kind === "theis" ? 2 : 50, tEndDay: c.tEnd,
  };
  if (kind === "thiem") {
    // sumber tekanan tetap: sumur oil berkontrol BHP di atas tekanan reservoir, jadi mensuplai oil sampai steady
    Object.assign(p, {
      well2Enabled: true, well2I: c.w2i, well2J: c.w2j, well2Name: "Sumber p tetap",
      well2Type: "oil_producer", well2Control: "bhp", well2BhpPsia: c.bhp, well2Rate: 0,
    });
  }
  return p;
}

export const theisCase = (): SimParams => buildCase("theis", defaultCfg("theis"));
export const thiemCase = (): SimParams => buildCase("thiem", defaultCfg("thiem"));
export const caseOf = (k: ValKind): SimParams => (k === "theis" ? theisCase() : thiemCase());

/** Masalah pada isian; kosong berarti boleh dijalankan. */
export function cfgIssues(kind: ValKind, c: CaseCfg): string[] {
  const out: string[] = [];
  const int = (v: number) => Number.isInteger(v) && v >= 1;
  if (!int(c.nx) || !int(c.ny)) out.push("Nx dan Ny harus bilangan bulat ≥ 1.");
  else if (c.nx * c.ny > MAX_CELLS) out.push(`Grid terlalu besar untuk validasi (maks ${MAX_CELLS} blok).`);
  if (!(c.dx > 0) || !(c.h > 0) || !(c.k > 0) || !(c.q > 0) || !(c.tEnd > 0)) out.push("Δx, h, k, q, dan durasi harus positif.");
  if (!(c.phi > 0 && c.phi < 1)) out.push("Porositas harus antara 0 dan 1.");
  const inside = (i: number, j: number) => int(i) && int(j) && i <= c.nx && j <= c.ny;
  if (!inside(c.wi, c.wj)) out.push("Posisi sumur di luar grid.");
  if (kind === "thiem") {
    if (!inside(c.w2i, c.w2j)) out.push("Posisi sumber tekanan di luar grid.");
    else if (c.w2i === c.wi && c.w2j === c.wj) out.push("Sumber tekanan tidak boleh di blok yang sama dengan sumur.");
    if (!(c.bhp > 3000)) out.push("BHP sumber harus di atas tekanan awal (3.000 psia).");
  }
  return out;
}

/** Ambil geometri, batuan, posisi sumur, dan laju dari simulator utama; fluida tetap dipaksa satu fasa. */
export function cfgFromMain(kind: ValKind, main: SimParams, cur: CaseCfg): CaseCfg {
  const wi = Math.min(Math.max(1, main.wellI), main.nx);
  const wj = Math.min(Math.max(1, main.wellJ), main.ny);
  const next: CaseCfg = {
    ...cur,
    nx: main.nx, ny: main.ny, dx: main.dxFt, h: main.hFt, k: main.kMd, phi: main.phiRef,
    wi, wj, q: main.wellRate > 0 ? main.wellRate : cur.q,
  };
  if (kind === "thiem") {
    const ok = (i: number, j: number) => i >= 1 && j >= 1 && i <= next.nx && j <= next.ny && !(i === wi && j === wj);
    if (!ok(next.w2i, next.w2j)) {
      // taruh sumber di sisi seberang sumur
      next.w2i = Math.max(1, next.nx + 1 - wi);
      next.w2j = Math.max(1, next.ny + 1 - wj);
      if (next.w2i === wi && next.w2j === wj) next.w2i = wi === next.nx ? Math.max(1, wi - 1) : wi + 1;
    }
  }
  return next;
}

/* ------------------------------------------------------------ fungsi matematika */
/** Integral eksponensial E1(x), x > 0. */
export function expint1(x: number): number {
  if (!(x > 0)) return Infinity;
  if (x > 700) return 0;
  if (x < 1) {
    let sum = -EULER - Math.log(x);
    let term = 1;
    for (let k = 1; k <= 80; k++) {
      term *= -x / k;
      const d = term / k;
      sum -= d;
      if (Math.abs(d) < 1e-17 * Math.abs(sum)) break;
    }
    return sum;
  }
  // pecahan berlanjut (Lentz)
  let b = x + 1;
  let c = 1 / 1e-300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 300; i++) {
    const a = -i * i;
    b += 2;
    d = 1 / (a * d + b);
    c = b + a / c;
    const del = c * d;
    h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return h * Math.exp(-x);
}

function lerp(xs: number[], ys: number[], x: number): number {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) {
    if (x <= xs[i]) {
      const f = (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
      return ys[i - 1] + f * (ys[i] - ys[i - 1]);
    }
  }
  return ys[ys.length - 1];
}

/* ------------------------------------------------------------ sifat fluida */
export interface CaseProps {
  bo: number; // rb/STB pada p0
  muo: number; // cP
  ct: number; // 1/psi
  phi: number;
  kro: number;
  keff: number; // mD
  r0: number; // ft, jari-jari ekuivalen Peaceman blok sumur
}

/** Sifat yang dipakai solusi analitik; sama dengan yang dipakai mesin (tabel PVT, SWOF, c_o, c_w, c_r). */
export function caseProps(p: SimParams): CaseProps {
  const pvt: PvtRow[] = p.pvt;
  const swof: SwofRow[] = p.swof;
  const ps = pvt.map((r) => r.p);
  const boPb = lerp(ps, pvt.map((r) => r.bo), p.pb);
  const muo = lerp(ps, pvt.map((r) => r.muo), p.pb);
  const bo = boPb * Math.exp(-p.coPsiInv * (p.p0Psia - p.pb));
  const kro = lerp(swof.map((r) => r.sw), swof.map((r) => r.krow), p.sw0);
  const so = 1 - p.sw0;
  const ct = so * p.coPsiInv + p.sw0 * p.cwPsiInv + p.crPsiInv;
  const phi = p.phiRef * (1 + p.crPsiInv * (p.p0Psia - p.pRefPsia));
  const r0 = 0.14 * Math.hypot(p.dxFt, p.dyFt);
  return { bo, muo, ct, phi, kro, keff: p.kMd * kro, r0 };
}

/* ---------------------------------------------------------- solusi analitik */
interface Cell { i: number; j: number } // 1-based

function cellXY(p: SimParams, c: Cell): [number, number] {
  return [(c.i - 0.5) * p.dxFt, (c.j - 0.5) * p.dyFt];
}

function allCells(p: SimParams): Cell[] {
  const out: Cell[] = [];
  for (let j = 1; j <= p.ny; j++) for (let i = 1; i <= p.nx; i++) out.push({ i, j });
  return out;
}

/**
 * Theis dengan sumur bayangan: penurunan tekanan (psi) di pusat tiap blok pada waktu t.
 * Urutan sama dengan hasil mesin (indeks i + nx·j, mulai dari 0).
 * Sumur dan bayangannya (pencerminan terhadap tepi no-flow) berada di (±xw + 2mLx, ±yw + 2nLy).
 */
export function theisField(p: SimParams, pr: CaseProps, tDay: number): number[] {
  const A = (70.6 * p.wellRate * pr.bo * pr.muo) / (pr.keff * p.hFt);
  const kx = 948 * pr.phi * pr.muo * pr.ct / (pr.keff * 24 * tDay);
  const Lx = p.nx * p.dxFt;
  const Ly = p.ny * p.dyFt;
  const [xw, yw] = cellXY(p, { i: p.wellI, j: p.wellJ });
  // gambar yang x = kx r² > 40 sumbangannya < 1e-19, tidak perlu dihitung
  const rCut = Math.sqrt(40 / kx);
  const Nx = Math.min(14, Math.ceil(rCut / (2 * Lx)) + 1);
  const Ny = Math.min(14, Math.ceil(rCut / (2 * Ly)) + 1);
  const px: number[] = [];
  const py: number[] = [];
  for (let m = -Nx; m <= Nx; m++) for (const sx of [1, -1]) px.push(sx * xw + 2 * m * Lx);
  for (let n = -Ny; n <= Ny; n++) for (const sy of [1, -1]) py.push(sy * yw + 2 * n * Ly);
  const self = (a: number, b: number) => px[a] === xw && py[b] === yw;
  const out: number[] = [];
  for (const c of allCells(p)) {
    const [x, y] = cellXY(p, c);
    const isWell = c.i === p.wellI && c.j === p.wellJ;
    let s = 0;
    for (let a = 0; a < px.length; a++) {
      const dx = x - px[a];
      for (let b = 0; b < py.length; b++) {
        const dy = y - py[b];
        let r2 = dx * dx + dy * dy;
        if (isWell && self(a, b)) r2 = pr.r0 * pr.r0;
        const xx = kx * r2;
        if (xx < 40) s += expint1(xx);
      }
    }
    out.push(A * s);
  }
  return out;
}

/** Penurunan tekanan Theis di blok sumur dan rata-rata semua blok pada waktu t. */
export function theisDrop(p: SimParams, pr: CaseProps, tDay: number): { well: number; avg: number } {
  const f = theisField(p, pr, tDay);
  return { well: f[p.wellI - 1 + p.nx * (p.wellJ - 1)], avg: f.reduce((a, b) => a + b, 0) / f.length };
}

/** Jarak (ft) tiap blok ke pusat blok sumur; blok sumur sendiri diberi r0 (jari-jari ekuivalen Peaceman). */
export function cellRadii(p: SimParams, pr: CaseProps): number[] {
  const [xw, yw] = cellXY(p, { i: p.wellI, j: p.wellJ });
  return allCells(p).map((c) => {
    if (c.i === p.wellI && c.j === p.wellJ) return pr.r0;
    const [x, y] = cellXY(p, c);
    return Math.hypot(x - xw, y - yw);
  });
}

/** Thiem untuk pasangan sumur (produser laju tetap + sumber p tetap) pada grid no-flow, keadaan steady. */
export function thiemSteady(p: SimParams, pr: CaseProps): { well: number; avg: number; source: number; cells: number[] } {
  const A = (141.2 * p.wellRate * pr.bo * pr.muo) / (pr.keff * p.hFt);
  const Lx = p.nx * p.dxFt;
  const Ly = p.ny * p.dyFt;
  const wp = cellXY(p, { i: p.wellI, j: p.wellJ });
  const ws = cellXY(p, { i: p.well2I, j: p.well2J });
  const N = 5;
  // F(x, y) = Σ s_k ln r_k: +1 untuk produser dan bayangannya, −1 untuk sumber dan bayangannya
  const F = (x: number, y: number, selfCell: "p" | "s" | null): number => {
    let s = 0;
    for (const [w, sign, tag] of [[wp, 1, "p"], [ws, -1, "s"]] as const) {
      for (let m = -N; m <= N; m++) {
        for (const sx of [1, -1]) {
          const ix = sx * w[0] + 2 * m * Lx;
          const dx = x - ix;
          for (let n = -N; n <= N; n++) {
            for (const sy of [1, -1]) {
              const iy = sy * w[1] + 2 * n * Ly;
              const dy = y - iy;
              let r2 = dx * dx + dy * dy;
              if (selfCell === tag && ix === w[0] && iy === w[1]) r2 = pr.r0 * pr.r0;
              s += sign * 0.5 * Math.log(r2);
            }
          }
        }
      }
    }
    return s;
  };
  const rw = Math.max(p.wellRwFt, 1e-3);
  // tekanan blok sumber: BHP − turun tekanan Peaceman pada laju produser (steady: laju masuk = laju keluar)
  const pSource = p.well2BhpPsia - A * (Math.log(pr.r0 / rw) + p.wellSkin);
  const Fs = F(ws[0], ws[1], "s");
  const C = pSource - A * Fs;
  const Fp = F(wp[0], wp[1], "p");
  let tot = 0;
  const cells: number[] = [];
  for (const c of allCells(p)) {
    const [x, y] = cellXY(p, c);
    const tag = c.i === p.wellI && c.j === p.wellJ ? "p" : c.i === p.well2I && c.j === p.well2J ? "s" : null;
    const v = C + A * F(x, y, tag);
    cells.push(v);
    tot += v;
  }
  return { well: C + A * Fp, avg: tot / (p.nx * p.ny), source: pSource, cells };
}

/* --------------------------------------------------------------- perbandingan */
export interface ValPoint {
  t: number;
  pwSim: number;
  pwRef: number;
  paSim: number;
  paRef: number;
  pwErr: number; // persen
  paErr: number;
}

export interface ValOutcome {
  kind: ValKind;
  points: ValPoint[];
  /** titik yang menentukan lulus/tidak (Theis: t ≥ 1 hari; Thiem: keadaan akhir). */
  checked: ValPoint[];
  maxWell: number;
  maxAvg: number;
  pass: boolean;
  props: CaseProps;
  /** Thiem: laju perubahan p rata-rata pada langkah terakhir (psi/hari), penanda sudah steady atau belum. */
  drift?: number;
  sourceRef?: number;
  sourceSim?: number;
}

const errPct = (sim: number, ref: number) => (100 * Math.abs(sim - ref)) / Math.abs(ref);

/** Satu titik perbandingan dari tekanan simulator dan tekanan analitik (blok sumur dan rata-rata). */
export function makePoint(
  t: number,
  sim: { well: number; avg: number },
  ref: { well: number; avg: number },
): ValPoint {
  return {
    t, pwSim: sim.well, pwRef: ref.well, paSim: sim.avg, paRef: ref.avg,
    pwErr: errPct(sim.well, ref.well), paErr: errPct(sim.avg, ref.avg),
  };
}

/** Ringkasan lulus/tidak dari kumpulan titik; dipakai juga selama run (titik bertambah) supaya tampilannya sama dengan akhir. */
export function outcomeFrom(kind: ValKind, points: ValPoint[], props: CaseProps, extra: Partial<ValOutcome> = {}): ValOutcome {
  const ok = (x: ValPoint) => Number.isFinite(x.pwErr) && Number.isFinite(x.paErr);
  const checked = (kind === "theis" ? points.filter((x) => x.t >= THEIS_T_MIN_DAY) : points.slice(-1)).filter(ok);
  const maxWell = checked.length ? Math.max(...checked.map((x) => x.pwErr)) : NaN;
  const maxAvg = checked.length ? Math.max(...checked.map((x) => x.paErr)) : NaN;
  return {
    kind, points, checked, maxWell, maxAvg, props,
    pass: checked.length > 0 && maxWell < TOL_PCT && maxAvg < TOL_PCT,
    ...extra,
  };
}

export function evaluate(kind: ValKind, p: SimParams, res: SimResult): ValOutcome {
  const pr = caseProps(p);
  const h = res.history;
  const pt = (t: number, ref: { well: number; avg: number }, row: SimResult["history"][number]) =>
    makePoint(t, { well: row.pWell, avg: row.pAvg }, ref);

  if (kind === "theis") {
    const points: ValPoint[] = [];
    for (const row of h) {
      if (row.tDay <= 0) {
        points.push(pt(0, { well: p.p0Psia, avg: p.p0Psia }, row));
        continue;
      }
      const d = theisDrop(p, pr, row.tDay);
      points.push(pt(row.tDay, { well: p.p0Psia - d.well, avg: p.p0Psia - d.avg }, row));
    }
    return outcomeFrom(kind, points, pr);
  }

  const st = thiemSteady(p, pr);
  const points = h.map((row) => pt(row.tDay, { well: st.well, avg: st.avg }, row));
  const prev = h.length > 1 ? h[h.length - 2] : h[h.length - 1];
  const lastRow = h[h.length - 1];
  const dt = Math.max(lastRow.tDay - prev.tDay, 1e-9);
  const drift = Math.abs(lastRow.pAvg - prev.pAvg) / dt + Math.abs(lastRow.pWell - prev.pWell) / dt;
  return outcomeFrom(kind, points, pr, { drift, sourceRef: st.source, sourceSim: lastRow.pMax });
}
