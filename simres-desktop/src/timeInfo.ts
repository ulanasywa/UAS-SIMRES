import type { CodeBlock, InfoEntry } from "./gridInfo";

/**
 * Panel penjelasan halaman Time step: kode asli + cara kerjanya.
 * Cuplikan Python disalin dari simres_py/simulate.py (komentar `#` sengaja ditambahkan).
 */
const f = (v: number, sig = 6) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { maximumSignificantDigits: sig }) : "-";
const NEED_RUN = "Jalankan simulasi (tombol ▶) untuk mengisi angka ini.";

const GROW: CodeBlock = {
  label: "simulate.py · simulate",
  lang: "py",
  src: `dt = min(cfg.f_grow * dt, cfg.dt_max_day, cfg.t_end_day - t)
if dt < cfg.dt_min_day and t < cfg.t_end_day - 1e-12:
    dt = cfg.dt_min_day`,
};

const CUT: CodeBlock = {
  label: "simulate.py · simulate",
  lang: "py",
  src: `if not out.success:
    # ... catat langkah ditolak
    dt *= cfg.f_cut
    if dt < cfg.dt_min_day:
        message = f"Gagal pada t = {t:.4f} hari: dt < dt_min ({out.reason})"`,
};

export const TIME_INFO: InfoEntry[] = [
  {
    key: "tEnd",
    symbol: "t_end",
    title: "Waktu simulasi",
    unit: "hari",
    what: "Lama waktu yang disimulasikan, dihitung dari t = 0.",
    code: [
      {
        label: "simulate.py · simulate",
        lang: "py",
        src: `while t < cfg.t_end_day - 1e-12:
    step_no += 1
    dt = min(dt, cfg.t_end_day - t)`,
        hl: [1, 3],
      },
      {
        label: "simulate.py · _validate",
        lang: "py",
        src: `if cfg.t_end_day <= 0.0 or cfg.dt_init_day <= 0.0 or cfg.dt_max_day <= 0.0:
    raise SimError("t_end dan dt harus positif")`,
        hl: [1],
      },
    ],
    how: [
      "Loop terus berjalan selama waktu t belum mencapai t_end.",
      "Δt langkah terakhir dipotong menjadi t_end − t, jadi simulasi berhenti tepat di t_end, bukan melewatinya.",
      "t_end dan Δt harus positif; kalau tidak, simulasi ditolak sebelum mulai.",
    ],
    live: (p) => `0 → ${f(p.tEndDay)} hari`,
  },
  {
    key: "dtInit",
    symbol: "Δt awal",
    title: "Langkah waktu awal",
    unit: "hari",
    what: "Ukuran langkah waktu pertama. Setelahnya Δt diatur otomatis.",
    code: [
      {
        label: "simulate.py · simulate",
        lang: "py",
        src: `dt = min(cfg.dt_init_day, cfg.dt_max_day, cfg.t_end_day)`,
        hl: [1],
      },
    ],
    how: [
      "Langkah pertama memakai Δt awal, tetapi tidak boleh melebihi Δt maksimum atau t_end.",
      "Awal simulasi biasanya paling cepat berubah, jadi Δt kecil di sini membuat Newton mudah konvergen.",
      "Setelah langkah berhasil, Δt dikalikan faktor naik sampai mencapai Δt maksimum.",
    ],
    live: (p) => `Δt pertama = ${f(Math.min(p.dtInitDay, p.dtMaxDay, p.tEndDay))} hari`,
  },
  {
    key: "dtMin",
    symbol: "Δt min",
    title: "Langkah waktu minimum",
    unit: "hari",
    what: "Batas bawah Δt. Kalau Δt harus dipotong sampai di bawahnya, simulasi berhenti gagal.",
    code: [CUT, GROW],
    how: [
      "Setiap kali Newton gagal, Δt dikali faktor potong lalu langkah diulang dari t yang sama.",
      "Jika Δt turun di bawah Δt minimum, simulasi dihentikan dan melaporkan kegagalan.",
      "Δt minimum juga jadi lantai saat Δt dinaikkan, sehingga langkah tidak mengecil di bawahnya.",
    ],
    live: (p) => `Δt boleh turun sampai ${f(p.dtMinDay)} hari`,
  },
  {
    key: "dtMax",
    symbol: "Δt max",
    title: "Langkah waktu maksimum",
    unit: "hari",
    what: "Batas atas Δt. Mencegah langkah terlalu besar sehingga hasil kehilangan ketelitian.",
    code: [{ ...GROW, hl: [1] }],
    how: [
      "Setelah langkah berhasil, Δt berikutnya = faktor naik × Δt, tetapi dibatasi min(…, Δt maksimum, sisa waktu).",
      "Δt maksimum menentukan langkah paling besar yang pernah dipakai; makin kecil, makin banyak langkah.",
      "Sisa waktu t_end − t ikut membatasi supaya tidak melewati t_end.",
    ],
    live: (p) => `≥ ${f(Math.ceil(p.tEndDay / p.dtMaxDay))} langkah untuk ${f(p.tEndDay)} hari`,
  },
  {
    key: "fGrow",
    symbol: "f_naik",
    title: "Faktor naik Δt",
    what: "Pengali Δt setelah satu langkah berhasil. Di atas 1 berarti langkah makin besar.",
    code: [{ ...GROW, hl: [1] }],
    how: [
      "Δt berikutnya = f_naik × Δt sekarang, dengan batas Δt maksimum.",
      "Nilai besar (mis. 2) mempercepat simulasi tetapi lebih sering memicu Newton gagal.",
      "Nilai 1 membuat Δt tetap konstan.",
    ],
    live: (p) => `Δt: ${f(p.dtInitDay)} → ${f(p.dtInitDay * p.fGrow)} → ${f(p.dtInitDay * p.fGrow * p.fGrow)} …`,
  },
  {
    key: "fCut",
    symbol: "f_potong",
    title: "Faktor potong Δt",
    what: "Pengali Δt saat Newton gagal. Di bawah 1 berarti langkah diperkecil lalu diulang.",
    code: [{ ...CUT, hl: [3] }],
    how: [
      "Kalau Newton tidak konvergen, hasil langkah itu dibuang dan dicatat sebagai step ditolak.",
      "Δt dikali f_potong, lalu langkah yang sama dicoba lagi dari t yang sama.",
      "Nilai 0,5 berarti Δt dipangkas separuh setiap kegagalan.",
    ],
    live: (p) => `Δt ${f(p.dtMaxDay)} → ${f(p.dtMaxDay * p.fCut)} → ${f(p.dtMaxDay * p.fCut * p.fCut)} …`,
  },
  {
    key: "accepted",
    symbol: "ok",
    title: "Step diterima",
    what: "Jumlah langkah waktu yang berhasil dihitung dan dipakai.",
    code: [
      {
        label: "simulate.py · _make_summary",
        lang: "py",
        src: `accepted = sum(1 for s in steps if s.accepted)`,
        hl: [1],
      },
    ],
    how: [
      "Setiap langkah dicatat di daftar steps dengan penanda accepted.",
      "Jumlah yang bernilai True adalah step diterima; ini sama dengan jumlah titik waktu di hasil.",
    ],
    live: (_p, r) => (r ? `${f(r.summary.acceptedSteps)} langkah diterima` : NEED_RUN),
  },
  {
    key: "rejected",
    symbol: "gagal",
    title: "Step ditolak",
    what: "Jumlah langkah yang gagal konvergen lalu diulang dengan Δt lebih kecil.",
    code: [
      {
        label: "simulate.py · _make_summary",
        lang: "py",
        src: `rejected = len(steps) - accepted`,
        hl: [1],
      },
      { ...CUT, hl: [1, 3] },
    ],
    how: [
      "Step ditolak = semua langkah yang dicatat dikurangi yang diterima.",
      "Angka 0 berarti Δt dan faktor naik sudah aman. Banyak penolakan berarti faktor naik terlalu agresif atau Δt awal terlalu besar.",
    ],
    live: (_p, r) => (r ? `${f(r.summary.rejectedSteps)} langkah ditolak` : NEED_RUN),
  },
  {
    key: "newton",
    symbol: "Newton",
    title: "Iterasi Newton rata-rata",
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
      "Jumlah iterasi Newton tiap langkah diterima dikumpulkan, lalu dirata-rata.",
      "Rata-rata tinggi (mendekati batas iterasi) adalah tanda Δt terlalu besar untuk langkah itu.",
    ],
    live: (_p, r) => (r ? `rata-rata ${f(r.summary.meanNewtonIter, 3)} iterasi` : NEED_RUN),
  },
];

export const TIME_BY_KEY: Record<string, InfoEntry> = Object.fromEntries(TIME_INFO.map((e) => [e.key, e]));
