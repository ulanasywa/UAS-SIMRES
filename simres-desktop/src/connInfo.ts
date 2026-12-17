import type { SimParams } from "./types";
import type { InfoEntry } from "./gridInfo";

/**
 * Panel penjelasan halaman Connectivity: kode asli simres_py/model.py (kelas Grid dan Model).
 * Kalimat sengaja pendek; istilah teknis tetap bahasa Inggris.
 */
const f = (v: number, sig = 6) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { maximumSignificantDigits: sig }) : "-";
const BETA_C = 0.001127;

export const CONN_INFO: InfoEntry[] = [
  {
    key: "index",
    symbol: "n",
    title: "Nomor blok",
    what: "Tiap blok (i, j) diberi satu nomor n untuk indeks unknown dan matriks.",
    code: [
      {
        label: "model.py · Grid.__init__ (indeks sumur)",
        lang: "py",
        src: `self.well = (_clamp(cfg.well_i, 1, nx) - 1) + nx * (_clamp(cfg.well_j, 1, ny) - 1)`,
      },
      {
        label: "model.py · Grid.__init__ (koneksi x)",
        lang: "py",
        src: `for j in range(ny):
    for i in range(1, nx):
        ea.append((i - 1) + nx * j)
        eb.append(i + nx * j)`,
        hl: [3, 4],
      },
    ],
    how: [
      "Blok dihitung baris demi baris: n = (i − 1) + Nx (j − 1), mulai dari 0 di kode (di layar mulai dari 1).",
      "Tiap blok punya 3 unknown berurutan [p, Sw, X] di vektor x pada posisi 3n, 3n + 1, 3n + 2.",
    ],
    live: (p) => `grid ${p.nx} × ${p.ny}: n = i + ${p.nx}(j − 1), n = 1 sampai ${p.nx * p.ny}`,
  },
  {
    key: "nbr",
    symbol: "N(n)",
    title: "Tetangga",
    what: "Blok yang berbagi sisi dengan blok ini: kiri, kanan, bawah, atas.",
    code: [
      {
        label: "model.py · Grid.__init__ (daftar tetangga)",
        lang: "py",
        src: `neighbors: list[list[int]] = [[] for _ in range(n)]
for a, b in zip(ea, eb):
    neighbors[a].append(b)
    neighbors[b].append(a)
for v in neighbors:
    v.sort()`,
        hl: [3, 4],
      },
    ],
    how: [
      "Tiap koneksi (a, b) saling mendaftarkan: a menjadi tetangga b dan sebaliknya.",
      "Blok di pinggir hanya punya 2 atau 3 tetangga; sisi tanpa tetangga adalah batas no-flow.",
      "Daftar diurutkan agar pola Jacobian selalu sama.",
    ],
  },
  {
    key: "nconn",
    symbol: "N_conn",
    title: "Jumlah koneksi",
    what: "Banyaknya pasangan blok bersebelahan; tiap pasangan satu fluks.",
    code: [
      {
        label: "model.py · Grid.__init__ (koneksi y)",
        lang: "py",
        src: `for j in range(1, ny):
    for i in range(nx):
        ea.append(i + nx * (j - 1))
        eb.append(i + nx * j)`,
      },
      {
        label: "model.py · Model.residual (fluks)",
        lang: "py",
        src: `ea, eb = self.grid.ea, self.grid.eb
if len(ea):
    dp = p[ea] - p[eb]`,
        hl: [3],
      },
    ],
    how: [
      "Arah x: (Nx − 1) Ny koneksi; arah y: Nx (Ny − 1) koneksi.",
      "Residual menghitung satu fluks per koneksi, sekaligus untuk semuanya (vektor).",
    ],
    live: (p) => {
      const cx = (p.nx - 1) * p.ny;
      const cy = p.nx * (p.ny - 1);
      return `${cx} (x) + ${cy} (y) = ${cx + cy} koneksi`;
    },
  },
  {
    key: "tx",
    symbol: "T_x",
    title: "Transmissibility arah x",
    unit: "rb·cP/(hari·psi)",
    what: "Bobot aliran antara dua blok bersebelahan di arah x; makin besar makin mudah mengalir.",
    code: [
      {
        label: "model.py · Grid.__init__ (koneksi x)",
        lang: "py",
        src: `trans.append(BETA_C * cfg.k_md * (cfg.dy_ft * cfg.h_ft) / cfg.dx_ft)`,
      },
    ],
    how: [
      "T_x = β_c · k · (Δy · h) / Δx.",
      "(Δy · h) adalah luas sisi yang dilewati aliran, Δx adalah jarak antar pusat blok.",
      "β_c = 0,001127 mengubah satuan lapangan; k seragam, jadi tidak ada rata-rata harmonik.",
    ],
    live: (p) => `T_x = ${f((BETA_C * p.kMd * p.dyFt * p.hFt) / p.dxFt)}`,
  },
  {
    key: "ty",
    symbol: "T_y",
    title: "Transmissibility arah y",
    unit: "rb·cP/(hari·psi)",
    what: "Bobot aliran antara dua blok bersebelahan di arah y.",
    code: [
      {
        label: "model.py · Grid.__init__ (koneksi y)",
        lang: "py",
        src: `trans.append(BETA_C * cfg.k_md * (cfg.dx_ft * cfg.h_ft) / cfg.dy_ft)`,
      },
    ],
    how: [
      "T_y = β_c · k · (Δx · h) / Δy.",
      "Sama dengan T_x, tetapi luas sisi dan jaraknya ditukar.",
    ],
    live: (p) => `T_y = ${f((BETA_C * p.kMd * p.dxFt * p.hFt) / p.dyFt)}`,
  },
  {
    key: "upstream",
    symbol: "λ↑",
    title: "Upstream weighting",
    what: "Mobilitas di fluks diambil dari blok hulu, yaitu blok dengan tekanan lebih tinggi.",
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
      "dp = p_a − p_b; blok hulu = blok dengan tekanan lebih tinggi (dp = 0: blok pertama).",
      "Fluks fase = T · λ(hulu) · dp.",
      "Gas total = fluks free gas + Rso(hulu) × fluks oil.",
    ],
  },
  {
    key: "boundary",
    symbol: "No-flow",
    title: "Batas luar",
    what: "Sisi grid paling luar tertutup: tidak ada fluida masuk atau keluar.",
    code: [
      {
        label: "model.py · Grid.__init__ (koneksi x)",
        lang: "py",
        src: `for j in range(ny):
    for i in range(1, nx):`,
      },
    ],
    how: [
      "Koneksi hanya dibuat antar blok di dalam grid (i dari 1, bukan 0), jadi sisi luar tidak punya koneksi.",
      "Satu-satunya jalan keluar fluida adalah lewat sumur.",
    ],
  },
  {
    key: "pattern",
    symbol: "J",
    title: "Pola nonzero Jacobian",
    what: "Baris blok n hanya bergantung pada blok n dan tetangganya, bukan seluruh grid.",
    code: [
      {
        label: "model.py · Model.__init__ (pola Jacobian)",
        lang: "py",
        src: `self._rows_of_block = []
for b in range(self.grid.n):
    heads = [b] + self.grid.neighbors[b]
    self._rows_of_block.append(
        np.array([3 * h + ph for h in heads for ph in range(3)], dtype=np.intp)
    )`,
        hl: [3, 5],
      },
    ],
    how: [
      "Mengganggu unknown blok b hanya mengubah baris blok b dan tetangganya.",
      "Tiap blok punya 3 baris (oil, air, gas), jadi satu gangguan memengaruhi 3 × (1 + jumlah tetangga) baris.",
      "Pola ini membuat Jacobian numerik bisa dihitung dengan sedikit evaluasi residual.",
    ],
    live: (p) => `blok dalam: ${3 * 5} baris terpengaruh per unknown; grid ${p.nx} × ${p.ny}`,
  },
  {
    key: "blocks",
    symbol: "N+2N_c",
    title: "Blok 3×3 terisi",
    what: "Jumlah blok 3×3 yang tidak nol di Jacobian: diagonal ditambah dua arah tiap koneksi.",
    code: [
      {
        label: "simulate.py · _build_jacobian_view",
        lang: "py",
        src: `nnz = int(np.count_nonzero(np.abs(v) > 1.0e-30))`,
      },
    ],
    how: [
      "Tiap blok 3×3 punya 9 entri (3 persamaan × 3 unknown).",
      "Diagonal: N blok. Tiap koneksi menambah dua blok (a→b dan b→a).",
      "Jumlah entri tak nol di akhir run dihitung dari matriks asli (nnz) dan bisa lebih kecil dari 9 × blok.",
    ],
    live: (p) => {
      const nc = (p.nx - 1) * p.ny + p.nx * (p.ny - 1);
      return `${p.nx * p.ny} + 2 × ${nc} = ${p.nx * p.ny + 2 * nc} blok`;
    },
  },
];

export const CONN_BY_KEY: Record<string, InfoEntry> = Object.fromEntries(CONN_INFO.map((e) => [e.key, e]));
export type ConnParams = SimParams;
