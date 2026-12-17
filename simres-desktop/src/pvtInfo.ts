import type { SimParams } from "./types";
import type { InfoEntry } from "./gridInfo";
import { ALPHA_C } from "./pvtData";

/**
 * Panel penjelasan halaman PVT (Fluid): kode asli simres_py/tables.py dan model.py.
 * Kalimat sengaja pendek; istilah teknis tetap bahasa Inggris.
 */
const f = (v: number, sig = 6) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { maximumSignificantDigits: sig }) : "-";

/** Interpolasi linear dengan penjepit di ujung, sama dengan `interp` di tables.py. */
function lin(xs: number[], ys: number[], x: number): number {
  const n = xs.length;
  if (n < 2) return ys[0] ?? NaN;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  let lo = 0;
  while (lo < n - 2 && xs[lo + 1] <= x) lo++;
  const t = (x - xs[lo]) / (xs[lo + 1] - xs[lo]);
  return ys[lo] + t * (ys[lo + 1] - ys[lo]);
}
const col = (p: SimParams, k: "p" | "bo" | "muo" | "rso" | "bgRcf" | "mug" | "bw" | "muw") => p.pvt.map((r) => r[k]);
const at = (p: SimParams, k: "bo" | "muo" | "rso" | "bgRcf" | "mug" | "bw" | "muw", x: number) => lin(col(p, "p"), col(p, k), x);

const PROPS: InfoEntry["code"][number] = {
  label: "tables.py · Tables.props",
  lang: "py",
  src: `def props(self, p) -> Props:
    loc = _Loc(self.p, p)
    return Props(
        bo=_apply(self.bo, loc),
        bw=_apply(self.bw, loc),
        bg=_apply(self.bg, loc),
        muo=_apply(self.muo, loc),
        muw=_apply(self.muw, loc),
        mug=_apply(self.mug, loc),
        rso=_apply(self.rso, loc),
    )`,
};

export const PVT_INFO: InfoEntry[] = [
  {
    key: "pb",
    symbol: "P_b",
    title: "Bubble point",
    unit: "psia",
    what: "Tekanan saat gas mulai keluar dari oil. Di atasnya oil undersaturated, di bawahnya saturated.",
    code: [
      {
        label: "model.py · Model.initial_state",
        lang: "py",
        src: `def initial_state(self) -> tuple[np.ndarray, np.ndarray]:
    n = self.grid.n
    x = np.zeros(3 * n)
    x[0::3] = self.cfg.p0_psia
    x[1::3] = self.cfg.sw0
    if self.initial_undersat():
        sat = np.zeros(n, dtype=bool)
        x[2::3] = float(self.tables.rs_sat(self.cfg.pb_psia))
    else:
        sat = np.ones(n, dtype=bool)
        x[2::3] = self.cfg.sg0
    return x, sat`,
        hl: [6, 8, 9, 11],
      },
      {
        label: "model.py · Model.initial_undersat",
        lang: "py",
        src: `def initial_undersat(self) -> bool:
    return self.cfg.p0_psia > self.cfg.pb_psia`,
      },
    ],
    how: [
      "Bila p₀ > Pb, semua sel mulai undersaturated: unknown ketiga X = Rso(Pb) dan Sg0 diabaikan.",
      "Bila p₀ ≤ Pb, semua sel mulai saturated: X = Sg0 dan properti oil diambil dari tabel saturated.",
      "Selama run, tiap sel berpindah fasa sendiri saat tekanannya melewati bubble point sel itu.",
    ],
    live: (p) =>
      p.p0Psia > p.pb
        ? `p₀ ${f(p.p0Psia)} > Pb ${f(p.pb)} psia: mulai undersaturated`
        : `p₀ ${f(p.p0Psia)} ≤ Pb ${f(p.pb)} psia: mulai saturated, Sg0 = ${f(p.sg0)}`,
  },
  {
    key: "interp",
    symbol: "y(p)",
    title: "Interpolasi tabel",
    what: "Semua properti fluida dibaca dari tabel PVT lewat interpolasi linear pada tekanan sel.",
    code: [
      {
        label: "tables.py · _apply",
        lang: "py",
        src: `def _apply(ys: np.ndarray, loc: "_Loc"):
    y = ys[loc.lo] + loc.t * (ys[loc.hi] - ys[loc.lo])
    y = np.where(loc.below, ys[0], y)
    return np.where(loc.above, ys[-1], y)`,
        hl: [2, 3, 4],
      },
      {
        label: "tables.py · interp",
        lang: "py",
        src: `def interp(xs: np.ndarray, ys: np.ndarray, x):
    return _apply(ys, _Loc(xs, x))`,
      },
    ],
    how: [
      "_Loc mencari dua baris tabel yang mengapit p dan bobot t = (p − p_lo) / (p_hi − p_lo).",
      "Nilai = y_lo + t (y_hi − y_lo).",
      "Di luar rentang tabel, nilai dijepit ke ujung tabel (tidak ekstrapolasi).",
    ],
    live: (p) => {
      const ps = col(p, "p");
      return ps.length >= 2 ? `rentang tabel ${f(ps[0])} sampai ${f(ps[ps.length - 1])} psia, ${ps.length} baris` : undefined;
    },
  },
  {
    key: "bo",
    symbol: "B_o",
    title: "Oil formation volume factor",
    unit: "rb/STB",
    what: "Volume oil di reservoir per 1 STB oil di permukaan.",
    code: [
      PROPS,
      {
        label: "model.py · Model.fluid (oil undersaturated)",
        lang: "py",
        src: `pbc = t.p_of_rs(x[2::3])
bo_u = interp(t.p, t.bo, pbc) * np.exp(-cfg.co_psi_inv * (p - pbc))
muo_u = interp(t.p, t.muo, pbc)`,
        hl: [2],
      },
    ],
    how: [
      "Sel saturated: Bo dari tabel pada tekanan sel.",
      "Sel undersaturated: Bo(Pb_sel) dari tabel, lalu menyusut mengikuti c_o: Bo = Bo(Pb_sel) exp[−c_o (p − Pb_sel)].",
      "Bo dipakai di akumulasi (Vp·So/Bo) dan mobilitas λo = Kro / (μo·Bo).",
    ],
    live: (p) => `Bo(p₀) = ${f(at(p, "bo", p.p0Psia))} rb/STB`,
  },
  {
    key: "muo",
    symbol: "μ_o",
    title: "Oil viscosity",
    unit: "cP",
    what: "Kekentalan oil. Semakin besar, semakin sulit oil mengalir.",
    code: [
      PROPS,
      {
        label: "model.py · Model.fluid (oil undersaturated)",
        lang: "py",
        src: `pbc = t.p_of_rs(x[2::3])
bo_u = interp(t.p, t.bo, pbc) * np.exp(-cfg.co_psi_inv * (p - pbc))
muo_u = interp(t.p, t.muo, pbc)`,
        hl: [3],
      },
    ],
    how: [
      "Sel saturated: μo dari tabel pada tekanan sel.",
      "Sel undersaturated: μo tetap sama dengan nilainya di Pb_sel (tidak berubah terhadap tekanan).",
      "μo masuk ke mobilitas λo = Kro / (μo·Bo) pada setiap fluks.",
    ],
    live: (p) => `μo(p₀) = ${f(at(p, "muo", p.p0Psia))} cP`,
  },
  {
    key: "rso",
    symbol: "R_so",
    title: "Solution gas-oil ratio",
    unit: "scf/STB",
    what: "Gas yang terlarut dalam 1 STB oil pada tekanan itu.",
    code: [
      {
        label: "tables.py · Tables.rs_sat",
        lang: "py",
        src: `def rs_sat(self, p):
    return interp(self.p, self.rso, p)`,
      },
      {
        label: "tables.py · Tables.p_of_rs",
        lang: "py",
        src: `def p_of_rs(self, rs):
    return interp(self.rso, self.p, rs)`,
      },
    ],
    how: [
      "Sel saturated: Rso(p) dibaca dari tabel; gas yang berlebih menjadi free gas (Sg).",
      "Sel undersaturated: Rso menjadi unknown X dan tidak berubah sampai tekanan turun ke Pb_sel.",
      "p_of_rs membalik tabel: dari Rso terlarut dicari Pb_sel, sehingga Rso harus naik tegas terhadap p.",
    ],
    live: (p) => `Rso(p₀) = ${f(at(p, "rso", p.p0Psia))} scf/STB`,
  },
  {
    key: "bg",
    symbol: "B_g",
    title: "Gas formation volume factor",
    unit: "rcf/scf → rb/scf",
    what: "Volume free gas di reservoir per 1 scf gas di permukaan.",
    code: [
      {
        label: "tables.py · Tables.from_cfg (Bg)",
        lang: "py",
        src: `t.bg = _col(rows, "bgRcf", "bg_rcf") / ALPHA_C`,
      },
      {
        label: "model.py · Model.inventory",
        lang: "py",
        src: `ag = pv * (sg / f.bg + f.rso * so / f.bo)`,
      },
    ],
    how: [
      "Tabel menyimpan Bg dalam rcf/scf; mesin membaginya dengan 5,614583 ft³/bbl menjadi rb/scf.",
      "Gas total sel = free gas (Vp·Sg/Bg) + gas terlarut (Vp·Rso·So/Bo).",
      "Bg dipakai juga di mobilitas λg = Krg / (μg·Bg).",
    ],
    live: (p) => `Bg(p₀) = ${f(at(p, "bgRcf", p.p0Psia))} rcf/scf = ${f(at(p, "bgRcf", p.p0Psia) / ALPHA_C)} rb/scf`,
  },
  {
    key: "mug",
    symbol: "μ_g",
    title: "Gas viscosity",
    unit: "cP",
    what: "Kekentalan free gas; gas jauh lebih encer dari oil.",
    code: [
      PROPS,
      {
        label: "model.py · Model.residual (mobilitas)",
        lang: "py",
        src: `lam_o = kro / (f.muo * f.bo)
lam_w = krw / (f.muw * f.bw)
lam_g = krg / (f.mug * f.bg)`,
        hl: [3],
      },
    ],
    how: [
      "μg dibaca dari tabel pada tekanan sel.",
      "Dipakai di λg = Krg / (μg·Bg); gas baru mengalir bila Sg melewati saturasi kritis (Krg > 0).",
      "Sel undersaturated tidak punya free gas, jadi Krg dipaksa 0.",
    ],
    live: (p) => `μg(p₀) = ${f(at(p, "mug", p.p0Psia))} cP`,
  },
  {
    key: "bw",
    symbol: "B_w",
    title: "Water formation volume factor",
    unit: "rb/STB",
    what: "Volume air di reservoir per 1 STB air di permukaan.",
    code: [
      {
        label: "model.py · Model.fluid (air)",
        lang: "py",
        src: `pb = cfg.pb_psia
bw = np.where(p > pb, float(t.props(pb).bw) * np.exp(-cfg.cw_psi_inv * (p - pb)), f.bw)`,
        hl: [2],
      },
    ],
    how: [
      "Sampai Pb, Bw dari tabel pada tekanan sel.",
      "Di atas Pb, Bw(Pb) menyusut mengikuti c_w: Bw = Bw(Pb) exp[−c_w (p − Pb)].",
      "Dipakai di akumulasi air (Vp·Sw/Bw) dan mobilitas λw.",
    ],
    live: (p) => `Bw(p₀) = ${f(at(p, "bw", p.p0Psia))} rb/STB`,
  },
  {
    key: "muw",
    symbol: "μ_w",
    title: "Water viscosity",
    unit: "cP",
    what: "Kekentalan air formasi. Bawaan konstan 0,31 cP.",
    code: [PROPS],
    how: [
      "μw dibaca dari tabel pada tekanan sel (bawaan: satu nilai di semua baris).",
      "Dipakai di λw = Krw / (μw·Bw).",
    ],
    live: (p) => `μw(p₀) = ${f(at(p, "muw", p.p0Psia))} cP`,
  },
  {
    key: "rsw",
    symbol: "R_sw",
    title: "Gas solubility in water",
    unit: "scf/STB",
    what: "Gas terlarut dalam air. Kolom ini belum dipakai mesin.",
    code: [
      {
        label: "tables.py · Tables.props",
        lang: "py",
        src: `def props(self, p) -> Props:
    loc = _Loc(self.p, p)`,
      },
    ],
    how: [
      "Mesin tidak membaca Rsw: air dianggap tidak melarutkan gas.",
      "Mengubah kolom ini tidak mempengaruhi hasil simulasi.",
    ],
  },
  {
    key: "co",
    symbol: "c_o",
    title: "Oil compressibility",
    unit: "1/psi",
    what: "Seberapa besar oil undersaturated menyusut saat tekanan naik.",
    code: [
      {
        label: "model.py · Model.fluid (oil undersaturated)",
        lang: "py",
        src: `bo_u = interp(t.p, t.bo, pbc) * np.exp(-cfg.co_psi_inv * (p - pbc))`,
      },
    ],
    how: [
      "Hanya dipakai di sel undersaturated (p di atas Pb_sel).",
      "Bo = Bo(Pb_sel) exp[−c_o (p − Pb_sel)]: makin besar c_o, Bo turun makin cepat terhadap tekanan.",
    ],
    live: (p) => `c_o = ${f(p.coPsiInv)} 1/psi`,
  },
  {
    key: "cw",
    symbol: "c_w",
    title: "Water compressibility",
    unit: "1/psi",
    what: "Seberapa besar air menyusut saat tekanan naik di atas Pb.",
    code: [
      {
        label: "model.py · Model.fluid (air)",
        lang: "py",
        src: `bw = np.where(p > pb, float(t.props(pb).bw) * np.exp(-cfg.cw_psi_inv * (p - pb)), f.bw)`,
      },
    ],
    how: [
      "Hanya berlaku untuk p > Pb; di bawah Pb, Bw dari tabel.",
      "Bw = Bw(Pb) exp[−c_w (p − Pb)].",
    ],
    live: (p) => `c_w = ${f(p.cwPsiInv)} 1/psi`,
  },
  {
    key: "cg",
    symbol: "c_g",
    title: "Gas compressibility",
    unit: "1/psi",
    what: "Kompresibilitas gas. Belum dipakai mesin.",
    code: [
      {
        label: "tables.py · Tables.props",
        lang: "py",
        src: `bg=_apply(self.bg, loc),`,
      },
    ],
    how: [
      "Sifat gas sudah lengkap di tabel Bg dan μg, sehingga c_g tidak dibaca.",
      "Mengubah nilai ini tidak mempengaruhi hasil.",
    ],
  },
  {
    key: "rho",
    symbol: "ρ",
    title: "Densitas fluida",
    unit: "lb/ft³",
    what: "Densitas oil, air, dan gas. Belum dipakai mesin.",
    code: [
      {
        label: "model.py · Model.residual (fluks)",
        lang: "py",
        src: `fo = t * lam_o[up] * dp
fw = t * lam_w[up] * dp
fg = t * lam_g[up] * dp + rso[up] * fo`,
      },
    ],
    how: [
      "Fluks hanya memakai selisih tekanan dp; tidak ada suku gravitasi (ρ g Δz), sehingga densitas tidak dibaca.",
      "Mengubah nilai ini tidak mempengaruhi hasil.",
    ],
  },
];

export const PVT_BY_KEY: Record<string, InfoEntry> = Object.fromEntries(PVT_INFO.map((e) => [e.key, e]));
