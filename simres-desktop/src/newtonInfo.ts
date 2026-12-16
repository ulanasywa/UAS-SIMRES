import type { InfoEntry } from "./gridInfo";

/**
 * Panel penjelasan halaman Newton iteration: kode asli simres_py/newton.py, model.py, dan simulate.py
 * (komentar `#` sengaja ditambahkan).
 */
const f = (v: number, sig = 6) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { maximumSignificantDigits: sig }) : "-";
const NEED_RUN = "Jalankan simulasi (tombol ▶) untuk mengisi angka ini.";

const CONVERGE = {
  label: "newton.py · newton_step",
  lang: "py" as const,
  src: `if eta <= cfg.tol_res:
    return _check_step_limits(model, xn, satn, x, sat, k, eta, "konvergen", logs, lin_total)`,
};

const CLIP = {
  label: "newton.py · _check_step_limits",
  lang: "py" as const,
  src: `if dp > cfg.dp_max_iter_psia or dsw > cfg.ds_max_iter or dsg > cfg.ds_max_iter:
    return NewtonOut(False, x, sat, k, eta, why, logs, lin_iter=lin_total)  # Δt dipotong`,
};

export const NEWTON_INFO: InfoEntry[] = [
  {
    key: "maxIter",
    symbol: "N_maks",
    title: "Iterasi maksimum",
    what: "Batas iterasi Newton dalam satu langkah waktu. Kalau belum konvergen, langkah itu ditolak.",
    code: [
      {
        label: "newton.py · newton_step",
        lang: "py",
        src: `if k >= cfg.newton_max_iter:
    return NewtonOut(False, x, sat, k, eta, "batas iterasi Newton", logs, lin_iter=lin_total)
k += 1  # satu iterasi Newton lagi`,
        hl: [1, 2],
      },
    ],
    how: [
      "Tiap iterasi menyusun Jacobian, menyelesaikan sistem linear, lalu memperbarui p, Sw, dan Sg.",
      "Kalau sampai iterasi terakhir belum konvergen, hasilnya dibuang dan Δt dipotong lewat faktor potong.",
      "Nilai kecil membuat langkah gagal lebih cepat; nilai besar memberi Newton lebih banyak kesempatan.",
    ],
    live: (p) => `maks ${f(p.newtonMaxIter)} iterasi per langkah`,
  },
  {
    key: "tolRes",
    symbol: "η_r",
    title: "MaxResidErr (galat residual)",
    what: "Galat residual tak berdimensi terbesar yang masih diterima: bagian volume pori sel yang belum seimbang dalam satu langkah.",
    code: [
      {
        label: "newton.py · newton_step",
        lang: "py",
        src: `# eps = dt * |R_p| * B_p / Vp, maksimum di semua sel dan fasa (o, w, g)
eta = model.resid_error(r, x, sat, dt)
if eta <= cfg.tol_res:
    # konvergen`,
        hl: [2, 3],
      },
      CONVERGE,
    ],
    how: [
      "Residual minyak, air, dan gas beda satuan, jadi dikali Δt dan faktor volume lalu dibagi volume pori sel (tak berdimensi).",
      "Konvergen bila nilai terbesar di semua sel dan fasa ≤ MaxResidErr (Workflow langkah 6).",
      "Kalau residual awal sudah di bawah batas, langkah selesai tanpa iterasi.",
    ],
    live: (p) => `η_r ≤ ${p.tolRes.toExponential(1)}`,
  },
  {
    key: "dpMax",
    symbol: "Δp_maks",
    title: "Batas Δp per langkah waktu",
    unit: "psi",
    what: "Setelah Newton konvergen, tekanan tiap sel tidak boleh berubah lebih dari ini sejak awal langkah waktu. Bila melebihi, Δt dipotong.",
    code: [{ ...CLIP, hl: [1, 2] }],
    how: [
      "dp adalah selisih tekanan terbesar antara akhir dan awal langkah waktu (Workflow langkah 6, konstrain 3).",
      "Bila melebihi batas, hasil langkah dibuang dan Δt ← f_potong × Δt, lalu diulang dari tebakan awal.",
      "Ini menjaga akurasi waktu orde 1 (Backward Euler) dan kestabilan.",
    ],
    live: (p) => `Δp per langkah ≤ ${f(p.dpMaxIterPsia)} psi`,
  },
  {
    key: "dsMax",
    symbol: "ΔS_maks",
    title: "Batas ΔSw, ΔSg per langkah waktu",
    what: "Sama seperti batas Δp, tetapi untuk perubahan Sw dan Sg sejak awal langkah waktu.",
    code: [{ ...CLIP, hl: [3, 4] }],
    how: [
      "dsw dan dsg diperiksa terpisah terhadap batas yang sama.",
      "Bila salah satu melebihi batas, langkah dibuang dan Δt dipotong.",
    ],
    live: (p) => `ΔSw, ΔSg per langkah ≤ ${f(p.dsMaxIter)}`,
  },
  {
    key: "pertP",
    symbol: "ε_p",
    title: "Perturbasi p (relatif)",
    what: "Ukuran gangguan relatif pada tekanan saat Jacobian dihitung secara numerik.",
    code: [
      {
        label: "model.py · Model.jacobian",
        lang: "py",
        src: `eps = max(cfg.perturb_dp_rel * abs(x[col]), cfg.perturb_dp_min_psia)
xp[col] += eps  # beda maju`,
        hl: [1],
      },
    ],
    how: [
      "Tiap kolom Jacobian dihitung dari selisih terhingga: (residual terganggu − residual awal) / ε.",
      "ε untuk tekanan = maksimum dari (perturbasi relatif × p) dan perturbasi minimum (notebook: 1e-4 × max(|p|, 1)).",
      "Terlalu kecil membuat galat pembulatan besar; terlalu besar membuat turunan kurang akurat.",
    ],
    live: (p) => `ε untuk p = 3000 psia: ${f(Math.max(p.perturbDpRel * 3000, p.perturbDpMinPsia))} psi`,
  },
  {
    key: "pertPMin",
    symbol: "ε_p,min",
    title: "Perturbasi p (minimum)",
    unit: "psi",
    what: "Lantai ukuran gangguan tekanan, supaya tetap berarti saat tekanan sangat rendah.",
    code: [
      {
        label: "model.py · Model.jacobian",
        lang: "py",
        src: `e = max(cfg.perturb_dp_rel * abs(x[col]), cfg.perturb_dp_min_psia)`,
        hl: [1],
      },
    ],
    how: [
      "Bila p kecil, perturbasi relatif menjadi terlalu mungil; lantai ini mencegahnya.",
      "Pada tekanan reservoir biasa (ribuan psia), perturbasi relatif yang menang.",
    ],
    live: (p) => `lantai ε_p = ${f(p.perturbDpMinPsia)} psi`,
  },
  {
    key: "pertS",
    symbol: "ε_S",
    title: "Perturbasi S",
    what: "Ukuran gangguan pada Sw dan Sg untuk turunan numerik (beda maju).",
    code: [
      {
        label: "model.py · Model.jacobian",
        lang: "py",
        src: `eps = cfg.perturb_ds
xp[col] += eps  # So = 1 - Sw - Sg ikut berubah di residual()`,
        hl: [1, 2],
      },
    ],
    how: [
      "Saturasi diganggu sebesar ε_S tetap (bukan relatif).",
      "So = 1 − Sw − Sg dihitung ulang saat residual dievaluasi, jadi ikut berubah (Workflow 4a).",
    ],
    live: (p) => `ε_S = ${f(p.perturbDs)}`,
  },
  {
    key: "meanNewton",
    symbol: "N̄",
    title: "Newton rata-rata",
    unit: "iterasi",
    what: "Rata-rata iterasi Newton per langkah yang diterima. Makin kecil, Δt makin nyaman.",
    code: [
      {
        label: "simulate.py · _make_summary",
        lang: "py",
        src: `iters = [s.newton_iter for s in steps if s.accepted]
mean_it = sum(iters) / len(iters) if iters else 0.0`,
        hl: [2],
      },
    ],
    how: [
      "Jumlah iterasi tiap langkah diterima dikumpulkan, lalu dirata-rata.",
      "Biasanya 2 sampai 4 untuk kasus sehat; naik tajam menandakan Δt terlalu besar.",
    ],
    live: (_p, r) => (r ? `rata-rata ${f(r.summary.meanNewtonIter, 3)} iterasi` : NEED_RUN),
  },
  {
    key: "maxNewton",
    symbol: "N_maks",
    title: "Newton maksimum",
    unit: "iterasi",
    what: "Iterasi terbanyak yang dipakai satu langkah yang diterima.",
    code: [
      {
        label: "simulate.py · _make_summary",
        lang: "py",
        src: `max_it = max(iters) if iters else 0`,
        hl: [1],
      },
    ],
    how: [
      "Diambil dari daftar iterasi langkah yang diterima.",
      "Bila mendekati iterasi maksimum, simulasi hampir gagal di langkah itu.",
    ],
    live: (_p, r) => (r ? `${f(r.summary.maxNewtonIter)} iterasi` : NEED_RUN),
  },
  {
    key: "maxEta",
    symbol: "η_r,maks",
    title: "η_r maksimum",
    what: "Residual akhir terbesar di seluruh langkah. Seharusnya selalu di bawah toleransi.",
    code: [
      {
        label: "simulate.py · _make_summary",
        lang: "py",
        src: `max_eta_r=max((h.eta_r for h in body), default=0.0),`,
        hl: [1],
      },
    ],
    how: [
      "Tiap langkah menyimpan η_r pada iterasi terakhirnya.",
      "Nilai terbesar di antaranya dilaporkan; jauh di bawah toleransi berarti persamaan terpenuhi dengan baik.",
    ],
    live: (_p, r) => (r ? `η_r maks = ${r.summary.maxEtaR.toExponential(2)}` : NEED_RUN),
  },
];

export const NEWTON_BY_KEY: Record<string, InfoEntry> = Object.fromEntries(NEWTON_INFO.map((e) => [e.key, e]));
