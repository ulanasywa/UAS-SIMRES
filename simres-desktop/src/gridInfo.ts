import type { SimParams, SimResult } from "./types";

/**
 * Konten panel penjelasan: cuplikan kode asli + cara kerjanya.
 * Cuplikan Python disalin dari paket simres_py/ di root repo (komentar `#` di dalamnya sengaja
 * ditambahkan untuk menjelaskan). Jika simres_py berubah, cuplikan di sini perlu disesuaikan.
 */
export interface CodeBlock {
  label: string;
  lang: "py" | "rust" | "ts";
  src: string;
  /** Nomor baris (mulai 1) yang disorot. */
  hl?: number[];
}

export interface InfoEntry {
  key: string;
  symbol: string;
  title: string;
  unit?: string;
  /** Satu kalimat pendek: parameter ini apa. */
  what: string;
  code: CodeBlock[];
  /** Langkah singkat cara kodenya bekerja. */
  how: string[];
  /** Hitungan dengan nilai input saat ini (teks biasa). */
  live?: (p: SimParams, r?: SimResult | null) => string;
}

const f = (v: number, sig = 5) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { maximumSignificantDigits: sig }) : "-";

const BETA_C = 0.001127;
const vb = (p: SimParams) => p.dxFt * p.dyFt * p.hFt;
const txGeo = (p: SimParams) => (BETA_C * p.kMd * p.dyFt * p.hFt) / p.dxFt;
const tyGeo = (p: SimParams) => (BETA_C * p.kMd * p.dxFt * p.hFt) / p.dyFt;
const wi = (p: SimParams) => (BETA_C * 2 * Math.PI * p.kMd * p.hFt) / Math.log((0.14 * Math.hypot(p.dxFt, p.dyFt)) / 0.25);
const pvRef = (p: SimParams) => (vb(p) * p.phiRef) / 5.614583;

const PV_FN: CodeBlock = {
  label: "model.py · Model.pv",
  lang: "py",
  src: `def pv(self, p):
    cfg = self.cfg
    phi = cfg.phi_ref * (1.0 + cfg.cr_psi_inv * (p - cfg.p_ref_psia))
    return self.vb * phi / ALPHA_C`,
};

export const WELL_INDEX: CodeBlock = {
  label: "model.py · Model.well_index",
  lang: "py",
  src: `def well_index(self) -> float:
    c = self.cfg
    r0 = 0.14 * math.hypot(c.dx_ft, c.dy_ft)
    rw = max(c.well_rw_ft, 1.0e-3)
    return 2.0 * math.pi * BETA_C * c.k_md * c.h_ft / (math.log(r0 / rw) + c.well_skin)`,
};

export const GRID_INFO: InfoEntry[] = [
  {
    key: "nx",
    symbol: "Nx",
    title: "Jumlah sel arah x",
    what: "Banyak sel ke arah x. Makin banyak, hasil makin rinci tetapi hitungan makin lama.",
    code: [
      {
        label: "model.py · Grid.__init__",
        lang: "py",
        src: `nx, ny = cfg.nx, cfg.ny
n = nx * ny
for j in range(ny):
    for i in range(1, nx):
        ea.append((i - 1) + nx * j)   # sel kiri
        eb.append(i + nx * j)         # sel kanan
        trans.append(BETA_C * cfg.k_md * (cfg.dy_ft * cfg.h_ft) / cfg.dx_ft)`,
        hl: [2, 5, 6],
      },
      {
        label: "model.py · Model.initial_state",
        lang: "py",
        src: `def initial_state(self):
    n = self.grid.n
    x = np.zeros(3 * n)
    x[0::3] = self.cfg.p0_psia
    x[1::3] = self.cfg.sw0
    if self.initial_undersat():  # p0 > Pb dan sg0 = 0: semua sel undersaturated
        sat = np.zeros(n, dtype=bool)
        x[2::3] = rs_sat(Pb)  # Rso, gas terlarut penuh; Sg = 0
    else:
        sat = np.ones(n, dtype=bool)
        x[2::3] = self.cfg.sg0  # Sg
    return x, sat`,
        hl: [3],
      },
    ],
    how: [
      "Sel (i, j) diberi satu nomor, i + nx·j, sehingga seluruh grid menjadi satu daftar 0 sampai n−1.",
      "Loop menghubungkan tiap sel dengan tetangga di kanannya: (Nx−1)·Ny koneksi arah x.",
      "Tiap sel menyimpan 3 unknown berurutan (p, Sw, Sg), jadi vektor solusi x panjangnya 3n. Irisan x[0::3], x[1::3], x[2::3] mengambil tekanan, Sw, dan Sg semua sel.",
    ],
    live: (p) => `n = ${f(p.nx)} × ${f(p.ny)} = ${f(p.nx * p.ny)} sel`,
  },
  {
    key: "ny",
    symbol: "Ny",
    title: "Jumlah sel arah y",
    what: "Banyak sel ke arah y. Bersama Nx menentukan total sel dan ukuran masalah numerik.",
    code: [
      {
        label: "model.py · Grid.__init__",
        lang: "py",
        src: `for j in range(1, ny):
    for i in range(nx):
        ea.append(i + nx * (j - 1))   # sel bawah
        eb.append(i + nx * j)         # sel atas
        trans.append(BETA_C * cfg.k_md * (cfg.dx_ft * cfg.h_ft) / cfg.dy_ft)`,
        hl: [3, 4],
      },
      {
        label: "model.py · Grid.__init__ (posisi sumur)",
        lang: "py",
        src: `self.well = (_clamp(cfg.well_i, 1, nx) - 1) + nx * (_clamp(cfg.well_j, 1, ny) - 1)`,
        hl: [1],
      },
    ],
    how: [
      "Loop menghubungkan tiap sel dengan sel di atasnya: Nx·(Ny−1) koneksi arah y.",
      "Jumlah koneksi total (Nx−1)·Ny + Nx·(Ny−1), tiap koneksi punya transmisibilitasnya sendiri.",
      "Posisi sumur dibatasi (clamp) ke 1…Ny, jadi sumur tidak bisa berada di luar grid.",
    ],
    live: (p) => `koneksi = ${f((p.nx - 1) * p.ny + p.nx * (p.ny - 1))}`,
  },
  {
    key: "dx",
    symbol: "Δx",
    title: "Ukuran sel arah x",
    unit: "ft",
    what: "Panjang satu sel di arah x. Menentukan volume sel dan kemudahan aliran antarsel di arah x.",
    code: [
      {
        label: "model.py · Model.__init__ dan Grid.__init__",
        lang: "py",
        src: `self.vb = cfg.dx_ft * cfg.dy_ft * cfg.h_ft
# koneksi arah x: luas = Δy·h, jarak = Δx
trans.append(BETA_C * cfg.k_md * (cfg.dy_ft * cfg.h_ft) / cfg.dx_ft)`,
        hl: [1, 3],
      },
      {
        label: "model.py · Model.residual",
        lang: "py",
        src: `dp = p[ea] - p[eb]
up = np.where(dp >= 0.0, ea, eb)   # sel hulu
t = self.grid.trans
fo = t * lam_o[up] * dp`,
        hl: [4],
      },
    ],
    how: [
      "Volume sel Vb = Δx·Δy·h dihitung sekali dan dipakai untuk volume pori tiap sel.",
      "Transmisibilitas = konstanta · k · luas / jarak. Δx ada di penyebut, jadi sel lebih panjang membuat aliran antarsel lebih kecil.",
      "Saat simulasi, aliran = T × mobilitas sel hulu (upstream) × selisih tekanan, dihitung untuk semua koneksi sekaligus dengan array numpy.",
    ],
    live: (p) => `Vb = ${f(vb(p))} ft³,  T arah x = ${f(txGeo(p))}`,
  },
  {
    key: "dy",
    symbol: "Δy",
    title: "Ukuran sel arah y",
    unit: "ft",
    what: "Panjang satu sel di arah y. Perannya sama seperti Δx tetapi untuk aliran arah y.",
    code: [
      {
        label: "model.py · Model.__init__ dan Grid.__init__",
        lang: "py",
        src: `self.vb = cfg.dx_ft * cfg.dy_ft * cfg.h_ft
# arah x: luas = Δy·h, jarak = Δx
trans.append(BETA_C * cfg.k_md * (cfg.dy_ft * cfg.h_ft) / cfg.dx_ft)
# arah y: luas = Δx·h, jarak = Δy
trans.append(BETA_C * cfg.k_md * (cfg.dx_ft * cfg.h_ft) / cfg.dy_ft)`,
        hl: [1, 3, 5],
      },
    ],
    how: [
      "Δy ikut mengalikan volume sel Vb.",
      "Di arah y, Δy menjadi penyebut (jarak antarpusat sel), jadi sel lebih panjang membuat aliran vertikal lebih kecil.",
      "Di arah x, Δy justru ada di pembilang sebagai bagian luas penampang aliran.",
    ],
    live: (p) => `T arah y = ${f(tyGeo(p))}`,
  },
  {
    key: "h",
    symbol: "h",
    title: "Ketebalan reservoir",
    unit: "ft",
    what: "Tebal lapisan, seragam di semua sel. Menaikkan volume pori dan kemudahan sumur berproduksi.",
    code: [
      {
        label: "model.py · Model.__init__ dan Grid.__init__",
        lang: "py",
        src: `self.vb = cfg.dx_ft * cfg.dy_ft * cfg.h_ft
trans.append(BETA_C * cfg.k_md * (cfg.dy_ft * cfg.h_ft) / cfg.dx_ft)`,
        hl: [1, 2],
      },
      WELL_INDEX,
    ],
    how: [
      "h mengalikan volume sel Vb dan luas penampang aliran (Δy·h atau Δx·h).",
      "Indeks sumur (Peaceman) berbanding lurus dengan k·h, jadi sumur makin mudah berproduksi.",
      "r0 = 0,14·√(Δx² + Δy²) adalah radius ekuivalen Peaceman sel; rw = 0,25 ft dan skin = 0 adalah nilai bawaan mesin.",
    ],
    live: (p) => `Vb = ${f(vb(p))} ft³,  WI = ${f(wi(p))}`,
  },
  {
    key: "phi",
    symbol: "φ",
    title: "Porositas referensi",
    what: "Fraksi pori batuan pada tekanan referensi. Menentukan berapa banyak fluida yang tersimpan.",
    code: [
      { ...PV_FN, hl: [3, 4] },
      {
        label: "model.py · Model.inventory",
        lang: "py",
        src: `pv = self.pv(p)
ao = pv * so / f.bo
aw = pv * sw / f.bw`,
        hl: [1],
      },
    ],
    how: [
      "Porositas di tekanan p dihitung linear: φ = φref·[1 + cr·(p − pref)].",
      "PV = Vb·φ / 5,614583 mengubah ft³ menjadi barel reservoir (rb).",
      "PV dikali saturasi dan dibagi faktor volume (Bo, Bw) untuk menjadi jumlah fluida di tempat tiap sel.",
    ],
    live: (p) => `PV per sel = ${f(pvRef(p))} rb`,
  },
  {
    key: "pref",
    symbol: "pref",
    title: "Tekanan referensi",
    unit: "psia",
    what: "Tekanan tempat porositas tepat sama dengan φref. Hanya menggeser titik acuan.",
    code: [{ ...PV_FN, hl: [3] }],
    how: [
      "pref hanya muncul pada selisih (p − pref) di dalam faktor [1 + cr·(p − pref)].",
      "Di p = pref, eksponennya nol sehingga φ = φref persis.",
      "Mengubah pref menggeser seluruh kurva porositas terhadap tekanan, tidak mengubah fluida.",
    ],
    live: (p) => `φ pada p₀ = ${f(p.phiRef * (1 + p.crPsiInv * (p.p0Psia - p.pRefPsia)), 6)}`,
  },
  {
    key: "cr",
    symbol: "c_r",
    title: "Kompresibilitas batuan",
    unit: "1/psi",
    what: "Seberapa mudah pori menyusut saat tekanan turun. Nilai besar membuat tekanan turun lebih lambat.",
    code: [{ ...PV_FN, hl: [3] }],
    how: [
      "cr dikali selisih tekanan lalu masuk ke faktor [1 + cr·(p − pref)]: tekanan turun berarti faktor < 1 dan φ mengecil.",
      "Pori yang menyusut mendorong sedikit fluida keluar, sehingga tekanan turun lebih lambat dibanding cr = 0.",
      "cr sangat kecil, jadi penurunan 500 psi hanya mengubah φ sekitar beberapa persen.",
    ],
    live: (p) => `500 psi → φ berubah ≈ ${f(p.crPsiInv * 500 * 100, 3)} %`,
  },
  {
    key: "k",
    symbol: "k",
    title: "Permeabilitas (kx = ky)",
    unit: "mD",
    what: "Kemampuan batuan mengalirkan fluida. Makin besar, tekanan makin cepat merata.",
    code: [
      {
        label: "model.py · Grid.__init__",
        lang: "py",
        src: `trans.append(BETA_C * cfg.k_md * (cfg.dy_ft * cfg.h_ft) / cfg.dx_ft)   # arah x
trans.append(BETA_C * cfg.k_md * (cfg.dx_ft * cfg.h_ft) / cfg.dy_ft)   # arah y`,
        hl: [1, 2],
      },
      WELL_INDEX,
    ],
    how: [
      "k masuk secara linear ke transmisibilitas T dan ke indeks sumur.",
      "k dua kali lipat berarti T dua kali lipat: aliran antarsel dua kali untuk selisih tekanan yang sama.",
      "Karena kx = ky, satu nilai k dipakai di kedua arah.",
    ],
    live: (p) => `T arah x = ${f(txGeo(p))},  WI = ${f(wi(p))}`,
  },
  {
    key: "pv",
    symbol: "PV",
    title: "Volume pori per sel",
    unit: "rb",
    what: "Volume ruang pori satu sel pada tekanan referensi. Nilai turunan, tidak diisi manual.",
    code: [{ ...PV_FN, hl: [4] }],
    how: [
      "Kartu ini memakai rumus yang sama dengan p = pref, jadi faktornya 1 dan PV = Vb·φref / 5,614583.",
      "Saat simulasi berjalan, p berubah per sel sehingga PV ikut berubah sedikit lewat cr.",
    ],
    live: (p) => `PV = ${f(pvRef(p))} rb`,
  },
  {
    key: "cells",
    symbol: "N",
    title: "Jumlah sel",
    what: "Total sel yang dihitung simulator.",
    code: [
      {
        label: "model.py · Grid.__init__ dan Model.residual",
        lang: "py",
        src: `n = nx * ny
# ...
self.n = n
# ...
p, sw, sg = x[0::3], x[1::3], x[2::3]`,
        hl: [1, 5],
      },
    ],
    how: [
      "n = Nx·Ny dihitung sekali di Grid.__init__ dan disimpan sebagai grid.n.",
      "n menjadi panjang semua array per sel: tekanan p, saturasi Sw, dan saturasi Sg.",
    ],
    live: (p) => `${f(p.nx)} × ${f(p.ny)} = ${f(p.nx * p.ny)}`,
  },
  {
    key: "unknown",
    symbol: "3N",
    title: "Jumlah unknown",
    what: "Variabel yang dicari tiap time step: p, Sw, dan Sg di setiap sel.",
    code: [
      {
        label: "model.py · Model.jacobian",
        lang: "py",
        src: `n = self.grid.n
nx = self.grid.nx
dim = 3 * n
m = 3 * nx + 2
jm = BandMatrix.zeros(dim, m)`,
        hl: [3, 4],
      },
      {
        label: "model.py · Model.residual",
        lang: "py",
        src: `r = np.zeros(3 * n)`,
        hl: [1],
      },
    ],
    how: [
      "Tiap sel punya 3 unknown yang disimpan berurutan di x, jadi jumlahnya 3n.",
      "Jacobian berukuran 3n × 3n, tetapi disimpan sebagai matriks pita selebar 3·Nx + 2, karena sel hanya terhubung ke tetangganya.",
      "Setiap iterasi Newton menyelesaikan sistem linear sebesar ini, itu sebabnya grid besar terasa lambat.",
    ],
    live: (p) => `3 × ${f(p.nx * p.ny)} = ${f(3 * p.nx * p.ny)} unknown`,
  },
  {
    key: "domain",
    symbol: "L",
    title: "Ukuran domain",
    unit: "ft",
    what: "Panjang total reservoir di arah x dan y: Nx·Δx kali Ny·Δy.",
    code: [
      {
        label: "model.py · Grid.__init__",
        lang: "py",
        src: `self.lx = nx * cfg.dx_ft
self.ly = ny * cfg.dy_ft`,
        hl: [1, 2],
      },
    ],
    how: [
      "Perhitungan simulasi tidak memakai panjang domain; ia hanya memakai Δx dan Δy tiap sel. lx dan ly hanya ringkasan.",
      "Domain adalah ringkasan Nx·Δx dan Ny·Δy yang ditampilkan di kartu ini.",
      "Pratinjau 3D memakai rasio lx : ly untuk menentukan bentuk balok.",
    ],
    live: (p) => `${f(p.nx * p.dxFt)} × ${f(p.ny * p.dyFt)} ft`,
  },
];

export const INFO_BY_KEY: Record<string, InfoEntry> = Object.fromEntries(GRID_INFO.map((e) => [e.key, e]));
