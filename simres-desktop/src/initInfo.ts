import type { CodeBlock, InfoEntry } from "./gridInfo";
import type { SimParams, SimResult } from "./types";
import { inPlace } from "./inPlace";

/**
 * Panel penjelasan halaman Initial condition: kode asli + cara kerjanya.
 * Cuplikan Python disalin dari paket simres_py/ (komentar `#` sengaja ditambahkan).
 */
const f = (v: number, sig = 6) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { maximumSignificantDigits: sig }) : "-";
const NEED_RUN = "Jalankan simulasi (tombol ▶) untuk mengisi angka ini.";

const INITIAL_STATE: CodeBlock = {
  label: "model.py · Model.initial_state",
  lang: "py",
  src: `def initial_state(self):
    n = self.grid.n
    x = np.zeros(3 * n)
    x[0::3] = self.cfg.p0_psia
    x[1::3] = self.cfg.sw0
    if self.initial_undersat():  # p0 > Pb: semua sel undersaturated
        sat = np.zeros(n, dtype=bool)
        x[2::3] = rs_sat(Pb)  # Rso, gas terlarut penuh; Sg = 0
    else:
        sat = np.ones(n, dtype=bool)
        x[2::3] = self.cfg.sg0  # Sg
    return x, sat`,
};

const SAT_CHECK: CodeBlock = {
  label: "simulate.py · _validate",
  lang: "py",
  src: `if cfg.sw0 < 0.0 or cfg.sg0 < 0.0 or cfg.sw0 + cfg.sg0 >= 1.0:
    raise SimError("Saturasi awal tidak valid")`,
  hl: [1],
};

const PV_FN: CodeBlock = {
  label: "model.py · Model.pv",
  lang: "py",
  src: `def pv(self, p):
    cfg = self.cfg
    phi = cfg.phi_ref * (1.0 + cfg.cr_psi_inv * (p - cfg.p_ref_psia))
    return self.vb * phi / ALPHA_C`,
};

export const INIT_INFO: InfoEntry[] = [
  {
    key: "p0",
    symbol: "p₀",
    title: "Tekanan awal",
    unit: "psia",
    what: "Tekanan reservoir saat t = 0, sama di semua sel. Titik awal iterasi Newton untuk tekanan.",
    code: [
      { ...INITIAL_STATE, hl: [4] },
      {
        label: "simulate.py · _validate",
        lang: "py",
        src: `if cfg.p0_psia < pmin or cfg.p0_psia > pmax:
    raise SimError("p0 di luar domain PVT")`,
        hl: [1],
      },
    ],
    how: [
      "p0 ditulis ke slot tekanan semua sel lewat x[0::3] (setiap elemen ke-3 mulai dari 0), jadi kondisi awal seragam.",
      "pmin dan pmax adalah ujung tabel PVT. Di luar rentang itu simulasi ditolak, karena properti fluida tidak terdefinisi.",
      "Bo, μ, dan Rso di awal diambil dari tabel PVT pada p0 lewat interpolasi linear.",
    ],
    live: (p) =>
      p.pvt.length >= 2
        ? `p₀ = ${f(p.p0Psia)} psia, rentang PVT ${f(p.pvt[0].p)} – ${f(p.pvt[p.pvt.length - 1].p)} psia`
        : `p₀ = ${f(p.p0Psia)} psia`,
  },
  {
    key: "sw0",
    symbol: "S_w0",
    title: "Saturasi air awal",
    what: "Fraksi ruang pori yang berisi air saat t = 0, seragam di semua sel.",
    code: [{ ...INITIAL_STATE, hl: [5] }, SAT_CHECK],
    how: [
      "sw0 ditulis ke slot Sw semua sel lewat x[1::3].",
      "Syaratnya sw0 ≥ 0 dan sw0 + sg0 < 1, supaya saturasi oil masih positif. Kalau tidak, simulasi ditolak.",
      "Sw menentukan permeabilitas relatif air (Krw) dan jumlah air di tempat (WIP).",
    ],
    live: (p) => `S_w0 = ${f(p.sw0)},  S_o0 = ${f(1 - p.sw0 - p.sg0)}`,
  },
  {
    key: "sg0",
    symbol: "S_g0",
    title: "Saturasi gas awal",
    what: "Fraksi ruang pori yang berisi free gas saat t = 0, seragam di semua sel.",
    code: [
      { ...INITIAL_STATE, hl: [6, 11] },
      {
        label: "model.py · Model.inventory",
        lang: "py",
        src: `ag = pv * (sg / f.bg + f.rso * so / f.bo)`,
        hl: [1],
      },
    ],
    how: [
      "Kalau p0 > Pb, semua sel mulai undersaturated: slot ketiga berisi Rso(Pb) dan sg0 diabaikan (oil belum jenuh, free gas tidak stabil).",
      "Kalau p0 ≤ Pb, semua sel mulai saturated: sg0 ditulis ke slot Sg semua sel lewat x[2::3].",
      "Gas di tempat = free gas (Sg / Bg) ditambah gas terlarut dalam oil (Rso · So / Bo).",
      "Jadi GIP awal tetap ada walaupun Sg0 = 0, karena oil mengandung gas terlarut.",
    ],
    live: (p) => `S_g0 = ${f(p.sg0)},  S_o0 = ${f(1 - p.sw0 - p.sg0)}`,
  },
  {
    key: "so0",
    symbol: "S_o0",
    title: "Saturasi oil awal",
    what: "Turunan, bukan input: sisa ruang pori setelah dikurangi air dan gas.",
    code: [
      {
        label: "model.py · Model.inventory",
        lang: "py",
        src: `so = 1.0 - sw - sg
pv = self.pv(p)
f = self.tables.props(p)
ao = pv * so / f.bo`,
        hl: [1, 4],
      },
      {
        label: "simulate.py · _validate",
        lang: "py",
        src: `if cfg.sw0 < 0.0 or cfg.sg0 < 0.0 or cfg.sw0 + cfg.sg0 >= 1.0:  # So0 harus > 0`,
        hl: [1],
      },
      {
        label: "simulate.py · simulate",
        lang: "py",
        src: `so_now = 1.0 - sw_now - sg_now
if so_now.min() <= 1.0e-9 and t < cfg.t_end_day - 1e-12:  # So = 0: sel penuh air
    # ...
    converged = False
    break  # simulasi berhenti`,
        hl: [2],
      },
    ],
    how: [
      "So selalu dihitung dari 1 − Sw − Sg, tidak disimpan sebagai unknown (itu sebabnya unknown hanya p, Sw, Sg).",
      "Oil di tempat tiap sel = PV · So / Bo.",
      "Jika Sw0 + Sg0 melebihi 1, So0 negatif dan kondisi awal tidak fisik, jadi ditolak.",
    ],
    live: (p) => `S_o0 = 1 − ${f(p.sw0)} − ${f(p.sg0)} = ${f(1 - p.sw0 - p.sg0)}`,
  },
  {
    key: "oip",
    symbol: "OIP",
    title: "Oil in place awal",
    unit: "STB",
    what: "Jumlah oil di reservoir pada t = 0, diukur di kondisi standar (STB).",
    code: [
      {
        label: "model.py · Model.inventory dan simulate.py · simulate",
        lang: "py",
        src: `ao = pv * so / f.bo
# ...
ao0, aw0, ag0 = model.inventory(x, sat)
n0_o, n0_w, n0_g = _seq_sum(ao0), _seq_sum(aw0), _seq_sum(ag0)`,
        hl: [1, 4],
      },
    ],
    how: [
      "Tiap sel: volume pori × So, dibagi Bo untuk mengubah barel reservoir menjadi STB.",
      "OIP awal n0_o = jumlah nilai itu di seluruh sel (_seq_sum), dihitung sekali dari kondisi awal.",
      "Dipakai sebagai pembanding untuk recovery factor dan cek kekekalan massa.",
    ],
    live: (p) => { const v = inPlace(p); return v ? `OIP = ${f(v.oipStb)} STB` : "S_o0 negatif, tidak dihitung"; },
  },
  {
    key: "wip",
    symbol: "WIP",
    title: "Water in place awal",
    unit: "STB",
    what: "Jumlah air di reservoir pada t = 0, diukur di kondisi standar.",
    code: [
      {
        label: "model.py · Model.inventory dan simulate.py · simulate",
        lang: "py",
        src: `aw = pv * sw / f.bw
# ...
ao0, aw0, ag0 = model.inventory(x, sat)
n0_o, n0_w, n0_g = _seq_sum(ao0), _seq_sum(aw0), _seq_sum(ag0)`,
        hl: [1, 4],
      },
    ],
    how: [
      "Tiap sel: volume pori × Sw, dibagi Bw.",
      "WIP awal n0_w = jumlah di seluruh sel.",
    ],
    live: (p) => { const v = inPlace(p); return v ? `WIP = ${f(v.wipStb)} STB` : "S_o0 negatif, tidak dihitung"; },
  },
  {
    key: "gip",
    symbol: "GIP",
    title: "Gas in place awal",
    unit: "scf",
    what: "Total gas di reservoir pada t = 0: free gas ditambah gas terlarut dalam oil.",
    code: [
      {
        label: "model.py · Model.inventory dan simulate.py · simulate",
        lang: "py",
        src: `ag = pv * (sg / f.bg + f.rso * so / f.bo)
# ...
ao0, aw0, ag0 = model.inventory(x, sat)
n0_o, n0_w, n0_g = _seq_sum(ao0), _seq_sum(aw0), _seq_sum(ag0)`,
        hl: [1, 4],
      },
    ],
    how: [
      "Free gas = PV · Sg / Bg. Gas terlarut = PV · So / Bo · Rso.",
      "GIP awal n0_g = jumlah keduanya di seluruh sel, dalam scf.",
    ],
    live: (p) => { const v = inPlace(p); return v ? `GIP = ${f(v.gipScf / 1e8, 4)} × 10⁸ scf` : "S_o0 negatif, tidak dihitung"; },
  },
];

export const INIT_BY_KEY: Record<string, InfoEntry> = Object.fromEntries(INIT_INFO.map((e) => [e.key, e]));
