import type { SimParams, SimResult } from "./types";
import type { InfoEntry } from "./gridInfo";

/**
 * Panel penjelasan halaman Hasil, Saturasi, Numerik, dan Validasi.
 * Kode asli simres_py/simulate.py, model.py, dan (untuk Theis/Thiem) src/validation.ts.
 * Kalimat sengaja pendek; istilah teknis tetap bahasa Inggris.
 */
const f = (v: number, sig = 6) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { maximumSignificantDigits: sig }) : "-";
const last = (r?: SimResult | null) => (r && r.history.length ? r.history[r.history.length - 1] : null);

const HIST: InfoEntry["code"][number] = {
  label: "simulate.py · _make_hist",
  lang: "py",
  src: `p_well=float(p[model.grid.well]), p_avg=_seq_sum(p) / n,
p_min=float(p.min()), p_max=float(p.max()),`,
};

export const RESULT_INFO: InfoEntry[] = [
  // ------------------------------------------------------------- ringkasan (kartu atas)
  {
    key: "pw",
    symbol: "p_w",
    title: "Tekanan sumur",
    unit: "psia",
    what: "Tekanan di blok tempat sumur berada, pada akhir simulasi.",
    code: [{ ...HIST, hl: [1] }],
    how: [
      "Tiap time step diterima, tekanan blok sumur (indeks grid.well) dicatat ke history.",
      "Turun dari p₀ = pengurangan tekanan akibat produksi (atau naik bila injeksi).",
    ],
    live: (p, r) => (last(r) ? `p_w = ${f(last(r)!.pWell)} psia, turun ${f(p.p0Psia - last(r)!.pWell)} psi dari p₀` : undefined),
  },
  {
    key: "pa",
    symbol: "p̄",
    title: "Tekanan rata-rata",
    unit: "psia",
    what: "Rata-rata tekanan semua blok; ukuran seberapa tersedot reservoir secara keseluruhan.",
    code: [{ ...HIST, hl: [1] }],
    how: [
      "p̄ = jumlah tekanan semua blok dibagi jumlah blok N.",
      "Dicatat tiap time step; nilai akhir tampil di kartu ini.",
    ],
    live: (_p, r) => (last(r) ? `p̄ = ${f(last(r)!.pAvg)} psia` : undefined),
  },
  {
    key: "npo",
    symbol: "N_p",
    title: "Oil terproduksi",
    unit: "STB",
    what: "Total oil yang keluar dari sumur sejak t = 0 (cumulative production).",
    code: [
      {
        label: "simulate.py · simulate (kumulatif)",
        lang: "py",
        src: `qo, qw, qg = _seq_sum(qo_v), _seq_sum(qw_v), _seq_sum(qg_v)
cum_o += qo * dt
cum_w += qw * dt
cum_g += qg * dt`,
        hl: [2],
      },
      {
        label: "simulate.py · simulate (history)",
        lang: "py",
        src: `h.np_o_stb, h.np_w_stb, h.np_g_scf = -cum_o, -cum_w, -cum_g`,
      },
    ],
    how: [
      "Laju sumur qo (negatif bila produksi) dikali dt, dijumlahkan tiap step diterima.",
      "Tanda dibalik agar produksi tampil positif.",
    ],
    live: (_p, r) => (last(r) ? `N_p = ${f(last(r)!.npOStb)} STB` : undefined),
  },
  {
    key: "npg",
    symbol: "G_p",
    title: "Gas terproduksi",
    unit: "MMscf",
    what: "Total gas yang keluar dari sumur: gas terlarut dalam oil ditambah free gas.",
    code: [
      {
        label: "model.py · Model.well_rates (gas produser)",
        lang: "py",
        src: `q = -rate
qo[w] += q
if lam_o > TINY:
    qw[w] += q * lam_w / lam_o
    qg[w] += q * lam_g / lam_o
qg[w] += fl.rso * q`,
        hl: [5, 6],
      },
    ],
    how: [
      "Gas sumur = free gas (mengikuti rasio mobilitas λg/λo) + gas terlarut Rso × qo.",
      "Dijumlahkan terhadap waktu seperti oil, lalu dibagi 10⁶ untuk MMscf.",
    ],
    live: (_p, r) => (last(r) ? `G_p = ${f(last(r)!.npGScf / 1e6)} MMscf` : undefined),
  },
  {
    key: "rf",
    symbol: "RF",
    title: "Recovery factor",
    unit: "%",
    what: "Bagian fluida awal di tempat (OIP atau GIP) yang sudah terproduksi.",
    code: [
      {
        label: "simulate.py · simulate (fluida awal)",
        lang: "py",
        src: `ao0, aw0, ag0 = model.inventory(x, sat)
n0_o, n0_w, n0_g = _seq_sum(ao0), _seq_sum(aw0), _seq_sum(ag0)`,
        hl: [2],
      },
    ],
    how: [
      "OIP, WIP, dan GIP awal dihitung sekali dari kondisi awal (inventory).",
      "RF = N_p / OIP × 100%, dan sama untuk gas: G_p / GIP × 100%.",
    ],
    live: (_p, r) => (last(r) && r!.summary.oipStb > 0 ? `RF oil = ${f((100 * last(r)!.npOStb) / r!.summary.oipStb)}% dari OIP ${f(r!.summary.oipStb)} STB` : undefined),
  },
  {
    key: "inj",
    symbol: "W_i",
    title: "Injeksi air atau gas",
    what: "Total fluida yang dimasukkan sumur injeksi sejak t = 0.",
    code: [
      {
        label: "model.py · Model.well_rates (injektor)",
        lang: "py",
        src: `rate = max(rate, 0.0)
if wtype == "water_injector":
    qw[w] += rate
elif wtype == "gas_injector":
    qg[w] += rate`,
        hl: [3, 5],
      },
    ],
    how: [
      "Injeksi bertanda positif: injektor air menambah qw, injektor gas menambah qg.",
      "Dijumlahkan terhadap waktu; ditampilkan sebagai nilai positif.",
    ],
  },
  {
    key: "it",
    symbol: "N_it",
    title: "Iterasi Newton",
    what: "Rata-rata iterasi Newton per time step diterima, dan jumlah step yang ditolak lalu diulang.",
    code: [
      {
        label: "simulate.py · _make_summary",
        lang: "py",
        src: `iters = [s.newton_iter for s in steps if s.accepted]
accepted = sum(1 for s in steps if s.accepted)
rejected = len(steps) - accepted
mean_it = sum(iters) / len(iters) if iters else 0.0`,
        hl: [3, 4],
      },
    ],
    how: [
      "Hanya step diterima yang dihitung untuk rata-rata iterasi.",
      "Step ditolak (Newton tidak konvergen) diulang dengan dt dipotong f_cut.",
      "Rata-rata kecil dan step ditolak nol menandakan dt masih aman.",
    ],
    live: (_p, r) => (r ? `rata-rata ${f(r.summary.meanNewtonIter)} iterasi, ${r.summary.rejectedSteps} step ditolak` : undefined),
  },
  {
    key: "conv",
    symbol: "✓",
    title: "Status konvergensi",
    what: "Konvergen bila simulasi sampai t_end tanpa gagal; selain itu berhenti dengan pesan alasannya.",
    code: [
      {
        label: "simulate.py · simulate (pesan akhir)",
        lang: "py",
        src: `message = stop_msg or (f"Selesai t = {t:.3f} hari" if t >= cfg.t_end_day - 1e-9 else f"Berhenti pada t = {t:.3f} hari")`,
      },
      {
        label: "simulate.py · simulate (sel penuh air)",
        lang: "py",
        src: `so_now = 1.0 - sw_now - sg_now
if so_now.min() <= 1.0e-9 and t < cfg.t_end_day - 1e-12:`,
        hl: [2],
      },
    ],
    how: [
      "Gagal bila dt turun di bawah dt_min saat step terus ditolak.",
      "Berhenti juga bila ada sel penuh air (So = 0): persamaan oil sel itu kehilangan turunan.",
    ],
    live: (_p, r) => (r ? r.message : undefined),
  },
  {
    key: "snap",
    symbol: "min/max",
    title: "Statistik snapshot",
    what: "Nilai di blok sumur, rata-rata, terendah, dan tertinggi pada waktu yang dipilih di tab 3D.",
    code: [{ ...HIST, hl: [1, 2] }],
    how: [
      "Besaran (tekanan, Sw, Sg, So) dan waktu mengikuti pilihan di tampilan 3D.",
      "Rata-rata, minimum, dan maksimum dihitung dari semua blok pada snapshot itu.",
    ],
  },
  // ------------------------------------------------------------------ tab hasil
  {
    key: "maps",
    symbol: "p, S",
    title: "Peta dan profil",
    what: "Nilai tekanan, Sw, Sg, atau So tiap blok pada waktu tertentu.",
    code: [
      {
        label: "simulate.py · simulate (snapshot)",
        lang: "py",
        src: `p_now, sw_now, sg_now = x[0::3].copy(), x[1::3].copy(), model.sg_of(x, sat)`,
      },
      {
        label: "model.py · Model.sg_of",
        lang: "py",
        src: `def sg_of(x: np.ndarray, sat: np.ndarray) -> np.ndarray:
    return np.where(sat, x[2::3], 0.0)`,
        hl: [2],
      },
    ],
    how: [
      "Tiap step diterima, p dan Sw tiap blok disimpan; Sg = X di sel saturated, 0 di undersaturated.",
      "So = 1 − Sw − Sg dihitung saat ditampilkan.",
      "Profil memotong baris sumur dari kiri ke kanan.",
    ],
  },
  {
    key: "ptime",
    symbol: "p(t)",
    title: "Tekanan vs waktu",
    unit: "psia",
    what: "Tekanan blok sumur, rata-rata, minimum, dan maksimum di tiap time step.",
    code: [{ ...HIST, hl: [1, 2] }],
    how: [
      "Satu titik per time step diterima.",
      "Selisih antara p_w dan p̄ menunjukkan seberapa besar drawdown di sekitar sumur.",
    ],
  },
  {
    key: "cum",
    symbol: "N_p(t)",
    title: "Produksi kumulatif",
    what: "Oil (STB) dan gas (MMscf) terproduksi terhadap waktu.",
    code: [
      {
        label: "simulate.py · simulate (kumulatif)",
        lang: "py",
        src: `cum_o += qo * dt
cum_w += qw * dt
cum_g += qg * dt`,
        hl: [1, 3],
      },
    ],
    how: [
      "Laju sumur × dt dijumlahkan tiap step diterima.",
      "Kurva oil pada laju tetap berupa garis lurus; gas melengkung karena Rso dan free gas berubah.",
    ],
  },
  {
    key: "jac",
    symbol: "J",
    title: "Matriks Jacobian",
    what: "Turunan residual terhadap unknown (p, Sw, X) pada step terakhir; yang diselesaikan solver tiap iterasi.",
    code: [
      {
        label: "simulate.py · _build_jacobian_view",
        lang: "py",
        src: `nnz = int(np.count_nonzero(np.abs(v) > 1.0e-30))
max_abs = float(np.abs(v).max())`,
      },
      {
        label: "simulate.py · _build_jacobian_view (hasil)",
        lang: "py",
        src: `n=dim, bandwidth=3 * nx + 2, nnz=nnz, max_abs=max_abs,`,
      },
    ],
    how: [
      "Ukuran = 3N × 3N (tiga unknown tiap blok).",
      "Hanya entri tak nol yang dikirim ke tampilan; bandwidth = 3 Nx + 2.",
      "Warna menunjukkan besar nilai; diagonal terisi, di luarnya hanya blok tetangga.",
    ],
    live: (_p, r) => (r?.jacobian ? `${r.jacobian.n} × ${r.jacobian.n}, ${r.jacobian.nnz} entri tak nol, bandwidth ${r.jacobian.bandwidth}` : undefined),
  },
  {
    key: "sym",
    symbol: "η",
    title: "Simetri Jacobian",
    what: "Seberapa dekat Jacobian dengan matriks simetris (η_T) dan simetris terhadap putaran grid 180° (η_P).",
    code: [
      {
        label: "simulate.py · _build_jacobian_view (simetri)",
        lang: "py",
        src: `norm = max(float(np.sqrt((v * v).sum())), 1.0e-300)
asym = float(np.sqrt(((v - v.T) ** 2).sum()))
ref = float(np.sqrt(((v - v[np.ix_(perm, perm)]) ** 2).sum()))`,
        hl: [2, 3],
      },
    ],
    how: [
      "η_T = ‖J − Jᵀ‖ / ‖J‖: bernilai 0 bila J simetris.",
      "η_P = ‖J − J(cermin)‖ / ‖J‖: blok dipetakan ke cerminannya (rotasi 180°).",
      "Nilai kecil berarti metode solver untuk matriks simetris cukup layak; Jacobian black-oil umumnya tidak simetris.",
    ],
    live: (_p, r) => (r?.jacobian ? `η_T = ${f(r.jacobian.etaT)}, η_P = ${f(r.jacobian.etaP)}` : undefined),
  },
  // --------------------------------------------------------------- halaman saturasi
  {
    key: "avgs",
    symbol: "S̄",
    title: "Saturasi rata-rata",
    what: "Rata-rata Sw, Sg, atau So dari semua blok terhadap waktu.",
    code: [
      {
        label: "model.py · Model.sg_of",
        lang: "py",
        src: `def sg_of(x: np.ndarray, sat: np.ndarray) -> np.ndarray:
    return np.where(sat, x[2::3], 0.0)`,
      },
      {
        label: "simulate.py · simulate (sel penuh air)",
        lang: "py",
        src: `so_now = 1.0 - sw_now - sg_now`,
      },
    ],
    how: [
      "Sw adalah unknown; Sg = X di sel saturated, 0 di undersaturated.",
      "So = 1 − Sw − Sg, sehingga So + Sw + Sg = 1 di tiap sel.",
      "Rata-rata dihitung dari snapshot tiap time step.",
    ],
  },
  {
    key: "phase",
    symbol: "n_u",
    title: "Kondisi fasa tiap sel",
    what: "Sel saturated punya free gas; sel undersaturated tidak, dan gasnya terlarut penuh.",
    code: [
      {
        label: "simulate.py · _make_hist (jumlah undersaturated)",
        lang: "py",
        src: `e_o_pct=e_o, e_w_pct=e_w, e_g_pct=e_g, n_undersat=int(np.count_nonzero(~sat)),`,
      },
      {
        label: "model.py · Model.rs_of",
        lang: "py",
        src: `def rs_of(self, x: np.ndarray, sat: np.ndarray) -> np.ndarray:
    return np.where(sat, self.tables.rs_sat(x[0::3]), x[2::3])`,
        hl: [2],
      },
    ],
    how: [
      "Array sat bernilai True bila sel saturated.",
      "Saturated: X = Sg dan Rso(p) dari tabel. Undersaturated: X = Rso dan Sg = 0.",
      "Sel berpindah fasa saat tekanannya melewati bubble point sel itu.",
    ],
    live: (_p, r) => (last(r) && last(r)!.nUndersat != null ? `${last(r)!.nUndersat} sel undersaturated di akhir run` : undefined),
  },
  {
    key: "gor",
    symbol: "GOR",
    title: "Gas-oil ratio produksi",
    unit: "scf/STB",
    what: "Gas yang keluar per 1 STB oil terproduksi.",
    code: [
      {
        label: "model.py · Model.well_rates (gas produser)",
        lang: "py",
        src: `qw[w] += q * lam_w / lam_o
qg[w] += q * lam_g / lam_o
qg[w] += fl.rso * q`,
        hl: [2, 3],
      },
    ],
    how: [
      "GOR = laju gas qg / laju oil qo di sumur.",
      "Selama oil undersaturated, GOR = Rso; setelah free gas bergerak (Krg > 0), GOR naik tajam.",
    ],
    live: (_p, r) => {
      const h = last(r);
      return h && h.qoStbd !== 0 ? `GOR akhir = ${f(h.qgScfd / h.qoStbd)} scf/STB` : undefined;
    },
  },
  {
    key: "rsot",
    symbol: "R_so(t)",
    title: "Rso terhadap waktu",
    unit: "scf/STB",
    what: "Gas terlarut dalam oil di blok sumur, dibaca dari tabel PVT pada tekanan sel.",
    code: [
      {
        label: "tables.py · Tables.rs_sat",
        lang: "py",
        src: `def rs_sat(self, p):
    return interp(self.p, self.rso, p)`,
      },
    ],
    how: [
      "Rso(p) = interpolasi tabel saturated pada tekanan sel.",
      "Tekanan turun → Rso turun → gas keluar dari larutan menjadi free gas.",
    ],
  },
  // ------------------------------------------------------------- halaman numerik
  {
    key: "log",
    symbol: "dt",
    title: "Log time step",
    what: "Daftar semua percobaan time step: waktu, dt, iterasi Newton, residual η_r, status, dan alasannya.",
    code: [
      {
        label: "simulate.py · simulate (step ditolak)",
        lang: "py",
        src: `dt *= cfg.f_cut
if dt < cfg.dt_min_day:`,
      },
      {
        label: "simulate.py · simulate (step berikutnya)",
        lang: "py",
        src: `dt = min(cfg.f_grow * dt, cfg.dt_max_day, cfg.t_end_day - t)`,
      },
    ],
    how: [
      "Step diterima: dt berikutnya dikalikan f_grow, dibatasi dt_max dan sisa waktu.",
      "Step ditolak: dt dikalikan f_cut lalu diulang dari kondisi sebelumnya.",
      "Gagal bila dt < dt_min.",
    ],
    live: (_p, r) => (r ? `${r.summary.acceptedSteps} diterima, ${r.summary.rejectedSteps} ditolak` : undefined),
  },
  {
    key: "cpu",
    symbol: "ms",
    title: "CPU time",
    unit: "ms",
    what: "Waktu hitung per tahap: residual, Jacobian, factor, solve, check, update, log.",
    code: [
      {
        label: "simulate.py · _profile",
        lang: "py",
        src: `keys = ("residual", "jacobian", "factor", "solve", "check", "update", "log")
prof = {k: round(sum(s.timing.get(k, 0.0) for s in steps), 3) for k in keys}`,
        hl: [2],
      },
    ],
    how: [
      "Tiap step menyimpan waktu dinding tiap tahap.",
      "Total tahap dijumlahkan di seluruh step; sisanya masuk kategori other.",
      "Jacobian numerik biasanya tahap terbesar karena butuh banyak evaluasi residual.",
    ],
    live: (_p, r) => (r ? `total ${f(r.elapsedMs)} ms` : undefined),
  },
  {
    key: "mb",
    symbol: "ε_MB",
    title: "Material balance",
    unit: "%",
    what: "Selisih antara isi reservoir sekarang dan (isi awal + total yang masuk atau keluar lewat sumur).",
    code: [
      {
        label: "simulate.py · simulate (galat material balance)",
        lang: "py",
        src: `e_o = 100.0 * abs(n_o - n0_o - cum_o) / max(abs(n0_o), abs(cum_o), 1.0)
e_w = 100.0 * abs(n_w - n0_w - cum_w) / max(abs(n0_w), abs(cum_w), 1.0)
e_g = 100.0 * abs(n_g - n0_g - cum_g) / max(abs(n0_g), abs(cum_g), 1.0)`,
        hl: [1],
      },
    ],
    how: [
      "n adalah inventory fluida di reservoir sekarang, n0 yang awal, cum total sumur (produksi negatif).",
      "Bila perhitungan konservatif, n − n0 − cum = 0 untuk oil, air, dan gas.",
      "Galat kecil (mendekati 0) berarti tidak ada fluida yang hilang atau muncul dari numerik.",
    ],
    live: (_p, r) => (r ? `galat maks: oil ${f(r.summary.maxEOPct)}%, air ${f(r.summary.maxEWPct)}%, gas ${f(r.summary.maxEGPct)}%` : undefined),
  },
  {
    key: "alpha",
    symbol: "α",
    title: "Faktor koreksi Newton",
    what: "Pengali koreksi tiap iterasi. Di mesin ini selalu 1: koreksi penuh, tanpa damping.",
    code: [
      {
        label: "newton.py · newton_step (iterasi)",
        lang: "py",
        src: `logs.append(IterLog(iter=k, eta_r=eta, alpha=1.0,
                    max_dp=inf_norm(step[0::3]),`,
        hl: [1],
      },
    ],
    how: [
      "x_baru = x + α·dx dengan α = 1.",
      "Bila koreksi terlalu besar, step ditolak dan dt dipotong, bukan koreksinya diredam.",
    ],
  },
  // ------------------------------------------------------------------ validasi
  {
    key: "theis",
    symbol: "E₁",
    title: "Theis (line source)",
    what: "Solusi analitik penurunan tekanan oil satu fase di reservoir tak terbatas; pembanding hasil simulator.",
    code: [
      {
        label: "validation.ts · theisField",
        lang: "ts",
        src: `const A = (70.6 * p.wellRate * pr.bo * pr.muo) / (pr.keff * p.hFt);
const kx = 948 * pr.phi * pr.muo * pr.ct / (pr.keff * 24 * tDay);`,
      },
      {
        label: "validation.ts · theisField (jumlah gambar)",
        lang: "ts",
        src: `const xx = kx * r2;
if (xx < 40) s += expint1(xx);`,
      },
    ],
    how: [
      "Drop = A · Σ E₁(kx r²), dengan A = 70,6 q Bo μo / (k h).",
      "Tepi no-flow dibuat dengan sumur bayangan (pencerminan), jadi berlaku di seluruh waktu.",
      "Simulator lulus bila selisih terhadap rumus ini kecil.",
    ],
  },
  {
    key: "e1",
    symbol: "E₁(x)",
    title: "Exponential integral",
    what: "Fungsi E₁(x) = ∫ e^(−u)/u du dari x sampai tak hingga, inti dari solusi Theis.",
    code: [
      {
        label: "validation.ts · expint1",
        lang: "ts",
        src: `if (x < 1) {
  let sum = -EULER - Math.log(x);
  let term = 1;
  for (let k = 1; k <= 80; k++) {
    term *= -x / k;
    const d = term / k;
    sum -= d;`,
      },
    ],
    how: [
      "x < 1: deret pangkat E₁ = −γ − ln x − Σ (−x)ᵏ / (k·k!).",
      "x ≥ 1: pecahan berlanjut (Lentz), lebih stabil untuk x besar.",
      "x > 700: nilai dianggap 0.",
    ],
  },
  {
    key: "r0",
    symbol: "r₀",
    title: "Jari-jari ekuivalen Peaceman",
    unit: "ft",
    what: "Jarak tempat tekanan analitik sama dengan tekanan blok sumur.",
    code: [
      {
        label: "model.py · Model.well_index",
        lang: "py",
        src: `r0 = 0.14 * math.hypot(c.dx_ft, c.dy_ft)`,
      },
    ],
    how: [
      "r₀ = 0,14 √(Δx² + Δy²) pada grid persegi.",
      "Di blok sumur, rumus analitik dievaluasi pada r₀, bukan pada jarak nol.",
    ],
    live: (p) => `r₀ = ${f(0.14 * Math.hypot(p.dxFt, p.dyFt))} ft`,
  },
  {
    key: "thiem",
    symbol: "ln r",
    title: "Thiem (steady state)",
    what: "Solusi analitik tekanan saat aliran sudah steady, untuk produser dan sumber tekanan tetap.",
    code: [
      {
        label: "validation.ts · thiemSteady",
        lang: "ts",
        src: `const A = (141.2 * p.wellRate * pr.bo * pr.muo) / (pr.keff * p.hFt);`,
      },
      {
        label: "validation.ts · thiemSteady (konstanta C)",
        lang: "ts",
        src: `const pSource = p.well2BhpPsia - A * (Math.log(pr.r0 / rw) + p.wellSkin);
const Fs = F(ws[0], ws[1], "s");
const C = pSource - A * Fs;`,
      },
      {
        label: "validation.ts · thiemSteady (tekanan blok)",
        lang: "ts",
        src: `const v = C + A * F(x, y, tag);`,
      },
    ],
    how: [
      "p(x) = C + A Σ s_k ln r_k, dengan s = +1 untuk produser dan −1 untuk sumber (masing-masing dengan bayangannya).",
      "C ditentukan dari tekanan blok sumber: BHP dikurangi drop Peaceman.",
      "Pada steady, laju masuk dari sumber sama dengan laju produksi.",
    ],
  },
  {
    key: "pass",
    symbol: "ε",
    title: "Galat perbandingan",
    unit: "%",
    what: "Selisih relatif tekanan simulator terhadap solusi analitik, di blok sumur dan rata-rata.",
    code: [
      {
        label: "validation.ts · errPct",
        lang: "ts",
        src: `const errPct = (sim: number, ref: number) => (100 * Math.abs(sim - ref)) / Math.abs(ref);`,
      },
    ],
    how: [
      "ε = 100 |p_sim − p_ref| / |p_ref|.",
      "Lulus bila galat maksimum pada titik yang diperiksa di bawah batas yang ditetapkan.",
    ],
  },
];

export const RESULT_BY_KEY: Record<string, InfoEntry> = Object.fromEntries(RESULT_INFO.map((e) => [e.key, e]));
export type ResultInfoParams = SimParams;
