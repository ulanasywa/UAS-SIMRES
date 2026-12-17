import type { SimParams } from "./types";
import { INFO_BY_KEY, type InfoEntry } from "./gridInfo";

/**
 * Panel penjelasan halaman Rock (permeabilitas relatif): kode asli simres_py/model.py.
 * Kalimat sengaja pendek; istilah teknis tetap bahasa Inggris.
 */
const f = (v: number, sig = 5) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { maximumSignificantDigits: sig }) : "-";

function lin(xs: number[], ys: number[], x: number): number {
  const n = xs.length;
  if (n < 2) return NaN;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  let lo = 0;
  while (lo < n - 2 && xs[lo + 1] <= x) lo++;
  return ys[lo] + ((x - xs[lo]) / (xs[lo + 1] - xs[lo])) * (ys[lo + 1] - ys[lo]);
}
const sw = (p: SimParams, k: "krow" | "krw") => lin(p.swof.map((r) => r.sw), p.swof.map((r) => r[k]), p.sw0);
const sg = (p: SimParams, k: "krog" | "krg") => lin(p.sgof.map((r) => r.sg), p.sgof.map((r) => r[k]), p.sg0);

const RELPERM_TABLE = {
  label: "model.py · Model.relperm_table",
  lang: "py" as const,
  src: `def relperm_table(self, sw, sg):
    t = self.tables
    krow = interp(t.sw, t.krow, sw)
    krw = interp(t.sw, t.krw, sw)
    krog = interp(t.sg, t.krog, sg)
    krg = interp(t.sg, t.krg, sg)
    return _stone2(krow, krw, krog, krg, float(t.krow[0]))`,
};

export const ROCK_INFO: InfoEntry[] = [
  {
    key: "krw",
    symbol: "K_rw",
    title: "Water relative permeability",
    what: "Seberapa mudah air mengalir dibanding bila batuan penuh air (0 sampai 1).",
    code: [
      { ...RELPERM_TABLE, hl: [4] },
      {
        label: "model.py · Model.residual (mobilitas)",
        lang: "py",
        src: `kro, krw, krg = self.relperm(sw, sg)
lam_w = krw / (f.muw * f.bw)`,
        hl: [2],
      },
    ],
    how: [
      "Krw dibaca dari tabel Oil-water pada Sw sel dengan interpolasi linear.",
      "Mobilitas air λw = Krw / (μw·Bw); Krw = 0 berarti air tidak mengalir.",
    ],
    live: (p) => `Krw(Sw0 = ${f(p.sw0)}) = ${f(sw(p, "krw"))}`,
  },
  {
    key: "krow",
    symbol: "K_row",
    title: "Oil relative permeability (oil-water)",
    what: "Kr oil bila hanya ada oil dan air, tanpa free gas.",
    code: [{ ...RELPERM_TABLE, hl: [3] }],
    how: [
      "Krow dibaca dari tabel Oil-water pada Sw sel.",
      "Nilai ini digabung dengan Krog lewat Stone II untuk mendapat Kro tiga fasa.",
      "Krow pada Sw terkecil tabel menjadi kro_cw, batas atas Kro.",
    ],
    live: (p) => `Krow(Sw0 = ${f(p.sw0)}) = ${f(sw(p, "krow"))}`,
  },
  {
    key: "krg",
    symbol: "K_rg",
    title: "Gas relative permeability",
    what: "Seberapa mudah free gas mengalir (0 sampai 1).",
    code: [
      { ...RELPERM_TABLE, hl: [6] },
      {
        label: "model.py · Model.residual (undersaturated)",
        lang: "py",
        src: `krg = np.where(sat, krg, 0.0)`,
      },
    ],
    how: [
      "Krg dibaca dari tabel Gas-oil pada Sg sel.",
      "Sel undersaturated tidak punya free gas, jadi Krg dipaksa 0.",
      "Gas baru bergerak setelah Sg melewati saturasi kritis (Krg > 0).",
    ],
    live: (p) => `Krg(Sg0 = ${f(p.sg0)}) = ${f(sg(p, "krg"))}`,
  },
  {
    key: "krog",
    symbol: "K_rog",
    title: "Oil relative permeability (gas-oil)",
    what: "Kr oil bila ada oil dan free gas, tanpa air bergerak.",
    code: [{ ...RELPERM_TABLE, hl: [5] }],
    how: [
      "Krog dibaca dari tabel Gas-oil pada Sg sel.",
      "Digabung dengan Krow lewat Stone II untuk Kro tiga fasa.",
    ],
    live: (p) => `Krog(Sg0 = ${f(p.sg0)}) = ${f(sg(p, "krog"))}`,
  },
  {
    key: "stone2",
    symbol: "K_ro",
    title: "Kro tiga fasa (Stone II)",
    what: "Kr oil bila air dan gas ada bersamaan, dihitung dari empat kurva di tabel.",
    code: [
      {
        label: "model.py · _stone2",
        lang: "py",
        src: `def _stone2(krow, krw, krog, krg, kcw):
    kcw = max(kcw, 1.0e-12)
    kro = kcw * ((krow / kcw + krw) * (krog / kcw + krg) - (krw + krg))
    return np.clip(kro, 0.0, kcw), np.clip(krw, 0.0, 1.0), np.clip(krg, 0.0, 1.0)`,
        hl: [3],
      },
    ],
    how: [
      "kcw = Krow pada Sw terkecil (oil pada Swc).",
      "Kro = kcw [(Krow/kcw + Krw)(Krog/kcw + Krg) − (Krw + Krg)].",
      "Hasilnya dipotong ke [0, kcw]; Krw dan Krg dipotong ke [0, 1].",
    ],
  },
  {
    key: "mode",
    symbol: "Kr",
    title: "Mode Kr",
    what: "Pilihan sumber Kr: tabel Dataset 1 atau rumus Corey.",
    code: [
      {
        label: "model.py · Model.relperm",
        lang: "py",
        src: `def relperm(self, sw, sg):
    if self.cfg.relperm_mode == "corey":
        return self.relperm_corey(sw, sg)
    return self.relperm_table(sw, sg)`,
        hl: [2, 3, 4],
      },
      {
        label: "model.py · Model.relperm_corey",
        lang: "py",
        src: `krw = c["krw0"] * frac(sw - c["swc"], 1.0 - c["swc"] - c["sorw"]) ** c["nw"]
krow = c["kro0"] * frac(1.0 - sw - c["sorw"], 1.0 - c["swc"] - c["sorw"]) ** c["no"]
krg = c["krg0"] * frac(sg - c["sgc"], 1.0 - c["swc"] - c["sorg"] - c["sgc"]) ** c["ng"]
krog = c["kro0"] * frac(1.0 - sg - c["swc"] - c["sorg"], 1.0 - c["swc"] - c["sorg"]) ** c["nog"]
return _stone2(krow, krw, krog, krg, c["kro0"])`,
      },
    ],
    how: [
      "Dataset 1 memakai tabel SWOF dan SGOF di halaman ini.",
      "Corey memakai rumus pangkat dengan Swc, Sorw, Sorg, Sgc dan eksponen tetap, tabel tidak dibaca.",
      "Keduanya digabung dengan Stone II untuk Kro.",
    ],
    live: (p) => (p.relpermMode === "corey" ? "Mode Corey" : "Mode Dataset 1 (tabel)"),
  },
  {
    key: "pc",
    symbol: "P_c",
    title: "Capillary pressure",
    unit: "psi",
    what: "Tekanan kapiler (Pcow, Pcog). Belum dipakai mesin.",
    code: [
      {
        label: "model.py · Model.residual (fluks)",
        lang: "py",
        src: `dp = p[ea] - p[eb]
up = np.where(dp >= 0.0, ea, eb)`,
      },
    ],
    how: [
      "Fluks hanya memakai selisih tekanan oil dp; tidak ada suku Pc.",
      "Kolom Pcow dan Pcog tidak dibaca, mengubahnya tidak mempengaruhi hasil.",
    ],
  },
  {
    key: "upwind",
    symbol: "λ↑",
    title: "Upstream weighting",
    what: "Mobilitas fluks diambil dari sel hulu, yaitu sel bertekanan lebih tinggi.",
    code: [
      {
        label: "model.py · Model.residual (fluks)",
        lang: "py",
        src: `dp = p[ea] - p[eb]
up = np.where(dp >= 0.0, ea, eb)
t = self.grid.trans
fo = t * lam_o[up] * dp
fw = t * lam_w[up] * dp
fg = t * lam_g[up] * dp + rso[up] * fo`,
        hl: [2, 4, 5, 6],
      },
    ],
    how: [
      "dp = p_a − p_b; sel hulu = sel dengan tekanan lebih tinggi.",
      "Fluks fase = T · λ(hulu) · dp.",
      "Gas total = fluks free gas + Rso(hulu) × fluks oil (gas terlarut ikut oil).",
    ],
  },
  // konstanta batuan: memakai ulang penjelasan di halaman Grid, kuncinya diberi awalan
  ...(["phi", "cr", "k"] as const).map((k) => ({ ...INFO_BY_KEY[k], key: k })),
  {
    key: "pref",
    symbol: "p_ref",
    title: "Reference pressure",
    unit: "psia",
    what: "Tekanan tempat porositas sama dengan φ ref.",
    code: [
      {
        label: "model.py · Model.pv",
        lang: "py",
        src: `def pv(self, p):
    cfg = self.cfg
    phi = cfg.phi_ref * (1.0 + cfg.cr_psi_inv * (p - cfg.p_ref_psia))
    return self.vb * phi / ALPHA_C`,
        hl: [3],
      },
    ],
    how: [
      "Porositas φ(p) = φ_ref [1 + c_r (p − p_ref)].",
      "Di p = p_ref, φ sama dengan φ_ref; di bawahnya batuan memampat dan pore volume mengecil.",
    ],
    live: (p) => `p_ref = ${f(p.pRefPsia)} psia, φ_ref = ${f(p.phiRef)}`,
  },
  {
    key: "zref",
    symbol: "ZREF",
    title: "Reference depth",
    unit: "ft",
    what: "Kedalaman referensi tekanan. Belum dipakai mesin.",
    code: [
      {
        label: "model.py · Model.pv",
        lang: "py",
        src: `return self.vb * phi / ALPHA_C`,
      },
    ],
    how: [
      "Mesin tidak memakai kedalaman: tidak ada suku gravitasi di fluks.",
      "Mengubah nilai ini tidak mempengaruhi hasil.",
    ],
  },
];

export const ROCK_BY_KEY: Record<string, InfoEntry> = Object.fromEntries(ROCK_INFO.map((e) => [e.key, e]));
