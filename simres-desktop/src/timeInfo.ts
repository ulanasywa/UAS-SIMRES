import type { CodeBlock, InfoEntry } from "./gridInfo";

/**
 * Panel penjelasan halaman Time step: kode asli + cara kerjanya.
 * Cuplikan Python disalin dari simres_py/simulate.py (komentar `#` sengaja ditambahkan).
 */
const f = (v: number, sig = 6) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { maximumSignificantDigits: sig }) : "-";

/** Perkiraan jadwal Δt bila semua langkah berhasil; meniru aturan naik/potong di simulate.py. */
export function timeSchedule(p: { dtInitDay: number; dtMinDay: number; dtMaxDay: number; tEndDay: number; fGrow: number }) {
  const { dtInitDay, dtMinDay, dtMaxDay, tEndDay, fGrow } = p;
  if (!(tEndDay > 0 && dtInitDay > 0 && dtMaxDay > 0)) return null;
  let t = 0;
  let dt = Math.min(dtInitDay, dtMaxDay, tEndDay);
  let n = 0;
  let reachT: number | null = null;
  let reachStep: number | null = null;
  while (t < tEndDay - 1e-12 && n < 1_000_000) {
    n += 1;
    if (reachT == null && dt >= dtMaxDay * (1 - 1e-9)) { reachT = t; reachStep = n; }
    dt = Math.min(dt, tEndDay - t);
    t += dt;
    dt = Math.min(fGrow * dt, dtMaxDay, tEndDay - t);
    if (dt < dtMinDay && t < tEndDay - 1e-12) dt = dtMinDay;
  }
  return { steps: n, meanDt: tEndDay / n, reachT, reachStep };
}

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
    key: "estSteps",
    symbol: "Σ langkah",
    title: "Perkiraan jumlah langkah",
    what: "Banyak langkah waktu bila semua langkah berhasil (tanpa penolakan), dihitung dari Δt awal, faktor naik, Δt maksimum, dan t_end.",
    code: [{ ...GROW, hl: [1] }],
    how: [
      "Δt dimulai dari Δt awal, lalu tiap langkah dikali faktor naik sampai tertahan di Δt maksimum.",
      "Langkah terakhir dipotong supaya berhenti tepat di t_end.",
      "Angka ini batas bawah: tiap penolakan Newton menambah langkah karena Δt dipotong lalu diulang.",
    ],
    live: (p) => {
      const sc = timeSchedule(p);
      return sc ? `≈ ${f(sc.steps)} langkah untuk ${f(p.tEndDay)} hari` : "Input waktu belum valid.";
    },
  },
  {
    key: "estReach",
    symbol: "t(Δt max)",
    title: "Δt mencapai maksimum",
    unit: "hari",
    what: "Waktu simulasi saat Δt pertama kali menyentuh Δt maksimum. Sesudah itu langkah konstan.",
    code: [{ ...GROW, hl: [1] }],
    how: [
      "Δt naik geometris dengan faktor naik, jadi cepat atau lambatnya ditentukan faktor itu.",
      "Bila faktor naik ≤ 1 dan Δt awal di bawah Δt maksimum, Δt tidak pernah mencapainya.",
    ],
    live: (p) => {
      const sc = timeSchedule(p);
      if (!sc) return "Input waktu belum valid.";
      return sc.reachT == null ? "Tidak tercapai dalam waktu simulasi" : `Langkah #${f(sc.reachStep ?? 0)} pada t = ${f(sc.reachT)} hari`;
    },
  },
  {
    key: "estMean",
    symbol: "Δt rata2",
    title: "Δt rata-rata",
    unit: "hari",
    what: "Waktu simulasi dibagi perkiraan jumlah langkah. Gambaran kasar seberapa besar langkah yang dipakai.",
    code: [{ ...GROW, hl: [1] }],
    how: [
      "Dihitung dari jadwal Δt yang sama dengan perkiraan jumlah langkah.",
      "Makin dekat ke Δt maksimum, makin sedikit langkah dan makin cepat run selesai.",
    ],
    live: (p) => {
      const sc = timeSchedule(p);
      return sc ? `${f(sc.meanDt, 4)} hari per langkah` : "Input waktu belum valid.";
    },
  },
];

export const TIME_BY_KEY: Record<string, InfoEntry> = Object.fromEntries(TIME_INFO.map((e) => [e.key, e]));
